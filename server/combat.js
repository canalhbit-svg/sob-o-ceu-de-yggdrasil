'use strict';

const RANGED_WEAPON_TYPES = new Set(['arco', 'cajado', 'besta']);
const CRIT_MULTIPLIER = 1.75;
const ENEMY_RADIUS = 17;
const PLAYER_RADIUS = 15;

const DIFFICULTY_PROFILES = {
  facil: {
    id: 'facil',
    hpMult: 1.0,
    dmgMult: 1.0,
    defBonus: 0,
    enrageAtPct: 0,
    enrageSpeedMult: 1.0,
    enrageDmgMult: 1.0,
    telegraphEnabled: false,
    telegraphRadius: 0,
    telegraphDelayMs: 1200,
    telegraphCooldownMs: 0
  },
  moderado: {
    id: 'moderado',
    hpMult: 1.15,
    dmgMult: 1.1,
    defBonus: 2,
    enrageAtPct: 0,
    enrageSpeedMult: 1.0,
    enrageDmgMult: 1.0,
    telegraphEnabled: false,
    telegraphRadius: 72,
    telegraphDelayMs: 1250,
    telegraphCooldownMs: 9000
  },
  dificil: {
    id: 'dificil',
    hpMult: 1.35,
    dmgMult: 1.25,
    defBonus: 5,
    enrageAtPct: 0.4,
    enrageSpeedMult: 1.15,
    enrageDmgMult: 1.2,
    telegraphEnabled: false,
    telegraphRadius: 82,
    telegraphDelayMs: 1200,
    telegraphCooldownMs: 7600
  },
  muito_dificil: {
    id: 'muito_dificil',
    hpMult: 1.65,
    dmgMult: 1.45,
    defBonus: 11,
    enrageAtPct: 0.5,
    enrageSpeedMult: 1.28,
    enrageDmgMult: 1.32,
    telegraphEnabled: true,
    telegraphRadius: 92,
    telegraphDelayMs: 1200,
    telegraphCooldownMs: 6200
  },
  quase_impossivel: {
    id: 'quase_impossivel',
    hpMult: 2.25,
    dmgMult: 1.75,
    defBonus: 18,
    enrageAtPct: 0.5,
    enrageSpeedMult: 1.38,
    enrageDmgMult: 1.45,
    telegraphEnabled: true,
    telegraphRadius: 108,
    telegraphDelayMs: 1150,
    telegraphCooldownMs: 4900
  }
};

function getDifficultyProfile(difficulty) {
  return DIFFICULTY_PROFILES[difficulty] || DIFFICULTY_PROFILES.facil;
}

function computeEnemyDefenseFactor(enemy) {
  const def = Math.max(0, Number(enemy && enemy.def) || 0);
  return 100 / (100 + def * 3.5);
}

function angleDiff(a, b) {
  let diff = a - b;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

function resolveProjectileVisualType(player, weapon, skill) {
  const clsId = player && player.classId ? player.classId : '';
  const wType = weapon && weapon.weaponType ? weapon.weaponType : '';
  const skillText = `${(skill && skill.id) || ''} ${(skill && skill.nome) || ''}`.toLowerCase();

  if (skill && skill.requiredWeaponType === 'arco') return 'arrow';
  if (skill && skill.requiredWeaponType === 'besta') return 'runic_bolt';
  if (skill && skill.requiredWeaponType === 'adaga') return 'dagger_throw';

  if (skill && (skill.explosionRadius > 0 || /fogo|chama|caotic|explos|brasa|incendi/.test(skillText))) {
    return 'fireball';
  }
  if (/adaga|arremess|lamin|kunai|punhal/.test(skillText) || clsId === 'ladino') {
    return 'dagger_throw';
  }
  if (clsId === 'bruxo' || /sombra|maldic|vazio|treva/.test(skillText)) {
    return 'shadow_orb';
  }
  if (clsId === 'clerigo' || clsId === 'paladino' || /luz|divin|sagrad|celest|solar/.test(skillText)) {
    return 'holy_ray';
  }
  if (wType === 'arco' || clsId === 'patrulheiro') return 'arrow';
  if (wType === 'besta' || clsId === 'artifice') return 'runic_bolt';
  if (clsId === 'feiticeiro') return 'fireball';
  return 'arcane_bolt';
}

function createCombatSystem({ itemsById, skillsById, skillsList, classesById }) {
  function checkSkillRequirements(player, skill, { checkWeapon = true } = {}) {
    const reasons = [];

    if (Array.isArray(skill.allowedClasses) && skill.allowedClasses.length > 0) {
      if (!skill.allowedClasses.includes(player.classId)) {
        reasons.push('Habilidade exclusiva de outra classe');
      }
    }

    if (skill.minLevel && player.level < skill.minLevel) {
      reasons.push(`Requer Nível ${skill.minLevel} (atual: ${player.level})`);
    }

    if (skill.minStats && typeof skill.minStats === 'object') {
      const effAttrs = (player.stats && player.stats.effectiveAttributes) || player.attributes;
      for (const [stat, minVal] of Object.entries(skill.minStats)) {
        const current = effAttrs[stat] || 10;
        if (current < minVal) {
          reasons.push(`Requer ${stat} ${minVal} (atual: ${current})`);
        }
      }
    }

    if (skill.requiresTome && !(player.learnedSkills || []).includes(skill.id)) {
      reasons.push('Requer tomo de aprendizado');
    }

    if (checkWeapon && skill.requiredWeaponType) {
      const equippedWeapon = player.equipment && player.equipment.arma ? itemsById[player.equipment.arma] : null;
      if (!equippedWeapon || equippedWeapon.weaponType !== skill.requiredWeaponType) {
        reasons.push(`Requer arma equipada do tipo: ${skill.requiredWeaponType}`);
      }
    }

    return { ok: reasons.length === 0, reasons };
  }

  function syncUnlockedSkills(player) {
    if (!Array.isArray(player.learnedSkills)) player.learnedSkills = [];
    const newlyUnlocked = [];
    for (const skill of skillsList) {
      if (!skill.allowedClasses.includes(player.classId)) continue;
      if (skill.requiresTome) continue;
      if (player.learnedSkills.includes(skill.id)) continue;

      const check = checkSkillRequirements(player, skill, { checkWeapon: false });
      if (check.ok) {
        player.learnedSkills.push(skill.id);
        newlyUnlocked.push(skill);
      }
    }
    return newlyUnlocked;
  }

  function getPlayerCombatModifiers(player, now) {
    let damageMult = 1;
    let speedMult = 1;
    let extraDamageReduction = 0;

    for (const [key, buff] of Object.entries(player.buffs || {})) {
      if (!buff || buff.until <= now) {
        delete player.buffs[key];
        continue;
      }
      if (buff.bonusDano) damageMult += buff.bonusDano;
      if (buff.bonusVelocidade) speedMult += buff.bonusVelocidade;
      if (buff.reducaoDano) extraDamageReduction += buff.reducaoDano;
    }

    return {
      damageMult,
      speedMult,
      damageReduction: Math.min(0.75, (player.stats.damageReduction || 0) + extraDamageReduction)
    };
  }

  function findAimAngle(world, player, maxRange) {
    let bestAngle = player.facing;
    let bestDist = Infinity;
    for (const enemy of world.enemies) {
      if (!enemy.alive || enemy.mapId !== player.mapId) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRange) continue;
      const angle = Math.atan2(dy, dx);
      if (angleDiff(angle, player.facing) <= 0.7 && dist < bestDist) {
        bestDist = dist;
        bestAngle = angle;
      }
    }
    return bestAngle;
  }

  function meleeHitEnemies(world, player, range, arc, rawDamage, now, options = {}) {
    const hits = [];
    for (const enemy of world.enemies) {
      if (!enemy.alive || enemy.mapId !== player.mapId) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > range + ENEMY_RADIUS) continue;
      const angle = Math.atan2(dy, dx);
      if (dist <= 40 || angleDiff(angle, player.facing) <= arc * 0.55) {
        world.damageEnemy(enemy, player, rawDamage, now, options);
        hits.push(enemy);
      }
    }
    return hits;
  }

  function getSupportTargets(world, caster, radius) {
    const inMap = world.getPlayersInMapObjects(caster.mapId);
    const casterInParty = world.partyManager && Boolean(world.partyManager.getPartyOf(caster.socketId));
    return inMap.filter((ally) => {
      if (ally.dead || ally.downed) return false;
      if (Math.hypot(ally.x - caster.x, ally.y - caster.y) > radius) return false;
      if (ally.socketId === caster.socketId) return true;
      if (casterInParty) {
        return world.partyManager.areAllies(caster.socketId, ally.socketId);
      }
      return true;
    });
  }

  function performBasicAttack(world, socket, player, now, aimAngleOverride = null) {
    if (player.dead || player.downed) return;
    const map = world.mapsManager.getMap(player.mapId);
    if (map && map.safeZone) {
      socket?.emit('errorMsg', 'Combate bloqueado em Zona Segura! Viaje para o Cabo dos Naufrágios.');
      return;
    }
    if (now < (player.nextBasicAttackAt || 0)) return;

    const hasExplicitAim = typeof aimAngleOverride === 'number' && Number.isFinite(aimAngleOverride);
    if (hasExplicitAim) {
      player.facing = aimAngleOverride;
      player.aimAngle = aimAngleOverride;
    }

    const cls = classesById[player.classId];
    const weapon = player.equipment && player.equipment.arma ? itemsById[player.equipment.arma] : null;
    const isRanged = weapon
      ? RANGED_WEAPON_TYPES.has(weapon.weaponType)
      : (cls && cls.alcanceAtaque >= 140);

    const baseCooldown = weapon && weapon.weaponType === 'adaga'
      ? 380
      : weapon && weapon.weaponType === 'manopla'
        ? 330
        : weapon && weapon.twoHanded && !isRanged
          ? 560
          : 470;

    const cooldown = Math.max(220, Math.round(baseCooldown * (1 - (player.stats.cooldownReduction || 0) * 0.4)));
    player.nextBasicAttackAt = now + cooldown;
    player.swingUntil = now + 260;
    player.actionKind = 'attack';

    const mods = getPlayerCombatModifiers(player, now);
    const damage = Math.max(4, Math.round(player.stats.atk * mods.damageMult));
    const range = (weapon && weapon.alcance) || (cls && cls.alcanceAtaque) || 58;

    if (!isRanged) {
      player.aimAngle = player.facing;
      world.emitVfx(player.mapId, {
        type: 'slash',
        x: Math.round(player.x),
        y: Math.round(player.y),
        angle: player.facing,
        range,
        arc: 1.45,
        color: player.color || '#f8fafc'
      });
      meleeHitEnemies(world, player, range, 1.45, damage, now);
      return;
    }

    const aimAngle = hasExplicitAim ? aimAngleOverride : findAimAngle(world, player, range);
    player.facing = aimAngle;
    player.aimAngle = aimAngle;
    const visualType = resolveProjectileVisualType(player, weapon, null);
    const projKind = visualType === 'arrow'
      ? 'arrow'
      : visualType === 'runic_bolt'
        ? 'rune_bolt'
        : visualType === 'fireball'
          ? 'fireball'
          : 'orb';

    world.spawnProjectile({
      ownerId: player.socketId,
      mapId: player.mapId,
      x: player.x + Math.cos(aimAngle) * 24,
      y: player.y - 10 + Math.sin(aimAngle) * 18,
      angle: aimAngle,
      speed: visualType === 'arrow' ? 520 : visualType === 'runic_bolt' ? 490 : 445,
      range,
      radius: 6,
      damage,
      color: player.color || '#38bdf8',
      kind: projKind,
      visualType
    });
  }

  function assignHotbarSkill(player, slotIndex, skillId) {
    const slot = Number(slotIndex);
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) {
      return { ok: false, error: 'Slot de hotbar inválido.' };
    }

    if (!skillId) {
      player.hotbar[slot] = null;
      return { ok: true };
    }

    const skill = skillsById[skillId];
    if (!skill) {
      return { ok: false, error: 'Habilidade não encontrada.' };
    }

    const check = checkSkillRequirements(player, skill, { checkWeapon: false });
    if (!check.ok) {
      return { ok: false, error: `${skill.nome} travada: ${check.reasons.join('; ')}.` };
    }

    // Avoid duplicating the same skill across two hotbar slots
    for (let i = 0; i < 4; i += 1) {
      if (player.hotbar[i] === skill.id) {
        player.hotbar[i] = null;
      }
    }
    player.hotbar[slot] = skill.id;
    if (!player.learnedSkills.includes(skill.id)) {
      player.learnedSkills.push(skill.id);
    }
    return { ok: true, skill };
  }

  function useHotbarSkill(world, socket, player, slotIndex, now, aimAngleOverride = null) {
    if (player.dead || player.downed) {
      socket.emit('errorMsg', 'Você está caído e não pode usar habilidades.');
      return false;
    }

    const hasExplicitAim = typeof aimAngleOverride === 'number' && Number.isFinite(aimAngleOverride);
    if (hasExplicitAim) {
      player.facing = aimAngleOverride;
      player.aimAngle = aimAngleOverride;
    }

    const slot = Number(slotIndex);
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) return false;

    const skillId = player.hotbar && player.hotbar[slot];
    if (!skillId) {
      socket.emit('errorMsg', `Slot ${slot + 1} da hotbar está vazio. Equipe uma habilidade no Grimório (K).`);
      return false;
    }

    const skill = skillsById[skillId];
    if (!skill) {
      socket.emit('errorMsg', 'Habilidade inválida.');
      return false;
    }

    const map = world.mapsManager.getMap(player.mapId);
    const offensiveTypes = new Set(['melee', 'projectile', 'aoe', 'cone', 'dash', 'turret']);
    if (map && map.safeZone && offensiveTypes.has(skill.tipo)) {
      socket.emit('errorMsg', 'Habilidades ofensivas bloqueadas em Zona Segura!');
      return false;
    }

    const reqCheck = checkSkillRequirements(player, skill, { checkWeapon: true });
    if (!reqCheck.ok) {
      socket.emit('errorMsg', `${skill.nome} indisponível: ${reqCheck.reasons.join('; ')}.`);
      return false;
    }

    if (!player.skillCooldowns) player.skillCooldowns = {};
    const readyAt = player.skillCooldowns[skill.id] || 0;
    if (now < readyAt) {
      const rem = ((readyAt - now) / 1000).toFixed(1);
      socket.emit('errorMsg', `${skill.nome} em recarga (${rem}s).`);
      return false;
    }

    if (player.mp < skill.mpCost) {
      socket.emit('errorMsg', `MP insuficiente para ${skill.nome} (requer ${skill.mpCost} MP).`);
      return false;
    }

    player.mp = Math.max(0, player.mp - skill.mpCost);
    const effectiveCd = Math.max(
      1200,
      Math.round(skill.cooldownMs * (1 - (player.stats.cooldownReduction || 0)))
    );
    player.skillCooldowns[skill.id] = now + effectiveCd;
    player.swingUntil = now + 280;
    player.actionKind = (skill.tipo === 'heal' || skill.tipo === 'buff' || skill.tipo === 'aoe' || skill.tipo === 'turret') ? 'cast' : 'attack';
    if (!hasExplicitAim) player.aimAngle = player.facing;

    const effAttrs = player.stats.effectiveAttributes || player.attributes;
    const scaleAttr = skill.atributoEscala || 'FOR';
    const scaleBonus = Math.max(0, (effAttrs[scaleAttr] || 10) - 10) * 3 + (player.level - 1) * 3;
    const mods = getPlayerCombatModifiers(player, now);
    const skillDamage = Math.round(((skill.danoBase || 0) + player.stats.atk * 0.45 + scaleBonus) * mods.damageMult);
    const skillHeal = Math.round((skill.curaBase || 0) + scaleBonus * 1.4);

    world.emitFloatingText(player.mapId, player.x, player.y - 34, skill.nome.toUpperCase(), skill.cor || '#facc15', 'skill');

    switch (skill.tipo) {
      case 'melee': {
        world.emitVfx(player.mapId, {
          type: 'slash',
          x: Math.round(player.x),
          y: Math.round(player.y),
          angle: player.facing,
          range: skill.alcance || 68,
          arc: 1.75,
          color: skill.cor || '#60a5fa'
        });
        meleeHitEnemies(world, player, skill.alcance || 68, 1.75, skillDamage, now, {
          knockback: skill.knockback || 0,
          stunMs: skill.stunMs || 0,
          guaranteedCrit: Boolean(skill.guaranteedCrit),
          color: skill.cor
        });

        if (skill.healSelfPct) {
          world.healPlayer(player, Math.round(player.maxHp * skill.healSelfPct));
        }
        if (skill.allyHealRadius && skill.curaAliados) {
          world.emitVfx(player.mapId, {
            type: 'ring',
            x: Math.round(player.x),
            y: Math.round(player.y),
            radius: skill.allyHealRadius,
            color: '#fde047'
          });
          for (const ally of getSupportTargets(world, player, skill.allyHealRadius)) {
            world.healPlayer(ally, skill.curaAliados + Math.round(scaleBonus * 0.6));
          }
        }
        break;
      }

      case 'projectile': {
        const range = skill.alcance || 270;
        const aimAngle = findAimAngle(world, player, range);
        player.facing = aimAngle;
        const weapon = player.equipment && player.equipment.arma ? itemsById[player.equipment.arma] : null;
        const visualType = resolveProjectileVisualType(player, weapon, skill);
        world.spawnProjectile({
          ownerId: player.socketId,
          mapId: player.mapId,
          x: player.x + Math.cos(aimAngle) * 18,
          y: player.y + Math.sin(aimAngle) * 18,
          angle: aimAngle,
          speed: skill.explosionRadius ? 350 : visualType === 'arrow' ? 510 : 465,
          range,
          radius: skill.explosionRadius ? 10 : 7,
          damage: skillDamage,
          color: skill.cor || '#38bdf8',
          kind: skill.explosionRadius ? 'fireball' : visualType === 'arrow' ? 'arrow' : 'orb',
          visualType,
          explosionRadius: skill.explosionRadius || 0,
          stunMs: skill.stunMs || 0
        });
        break;
      }

      case 'cone': {
        const range = skill.alcance || 260;
        const centerAngle = findAimAngle(world, player, range);
        player.facing = centerAngle;
        const weapon = player.equipment && player.equipment.arma ? itemsById[player.equipment.arma] : null;
        const visualType = resolveProjectileVisualType(player, weapon, skill);
        const count = skill.quantidade || 5;
        const spread = count >= 7 ? 0.92 : 0.7;
        for (let i = 0; i < count; i += 1) {
          const offset = count === 1 ? 0 : -spread / 2 + (spread * i) / (count - 1);
          const angle = centerAngle + offset;
          world.spawnProjectile({
            ownerId: player.socketId,
            mapId: player.mapId,
            x: player.x + Math.cos(angle) * 16,
            y: player.y + Math.sin(angle) * 16,
            angle,
            speed: 500,
            range,
            radius: 5,
            damage: skillDamage,
            color: skill.cor || '#34d399',
            kind: visualType === 'arrow' ? 'arrow' : 'orb',
            visualType
          });
        }
        break;
      }

      case 'aoe': {
        const map = world.mapsManager.getMap(player.mapId);
        let cx = player.x;
        let cy = player.y;
        const radius = skill.radius || skill.alcance || 90;

        if (!skill.selfCentered) {
          const dist = Math.min(skill.alcance || 140, 165);
          const aimAngle = findAimAngle(world, player, dist + 80);
          player.facing = aimAngle;
          cx = Math.max(20, Math.min(map.width - 20, player.x + Math.cos(aimAngle) * dist));
          cy = Math.max(20, Math.min(map.height - 20, player.y + Math.sin(aimAngle) * dist));
        }

        if (skill.curseZoneMs) {
          world.spawnZone({
            ownerId: player.socketId,
            mapId: player.mapId,
            kind: 'curse',
            x: cx,
            y: cy,
            radius,
            color: skill.cor || '#7c3aed',
            damageMultiplier: 1.35,
            dotDamage: Math.max(6, Math.round(skillDamage * 0.28)),
            expiresAt: now + skill.curseZoneMs
          });
        } else if (skill.rootMs) {
          world.spawnZone({
            ownerId: player.socketId,
            mapId: player.mapId,
            kind: 'vines',
            x: cx,
            y: cy,
            radius,
            color: skill.cor || '#22c55e',
            expiresAt: now + skill.rootMs
          });
        }

        world.emitVfx(player.mapId, {
          type: 'explosion',
          x: Math.round(cx),
          y: Math.round(cy),
          radius,
          color: skill.cor || '#f43f5e'
        });

        for (const enemy of world.enemies) {
          if (!enemy.alive || enemy.mapId !== player.mapId) continue;
          if (Math.hypot(enemy.x - cx, enemy.y - cy) <= radius + ENEMY_RADIUS) {
            world.damageEnemy(enemy, player, skillDamage, now, {
              knockback: skill.knockback || 0,
              stunMs: skill.stunMs || 0,
              rootMs: skill.rootMs || 0,
              color: skill.cor
            });
          }
        }
        break;
      }

      case 'heal': {
        const radius = skill.alcance || 150;
        world.emitVfx(player.mapId, {
          type: 'ring',
          x: Math.round(player.x),
          y: Math.round(player.y),
          radius,
          color: skill.cor || '#4ade80'
        });
        for (const ally of getSupportTargets(world, player, radius)) {
          world.healPlayer(ally, skillHeal);
        }
        break;
      }

      case 'buff': {
        const dur = skill.duracaoMs || 6000;
        const buffData = {
          until: now + dur,
          bonusDano: skill.bonusDano || 0,
          reducaoDano: skill.reducaoDano || 0,
          bonusVelocidade: skill.bonusVelocidade || 0
        };

        if (skill.allyRadius) {
          world.emitVfx(player.mapId, {
            type: 'ring',
            x: Math.round(player.x),
            y: Math.round(player.y),
            radius: skill.allyRadius,
            color: skill.cor || '#f0abfc'
          });
          for (const ally of getSupportTargets(world, player, skill.allyRadius)) {
            if (!ally.buffs) ally.buffs = {};
            ally.buffs[skill.id] = { ...buffData };
            world.emitFloatingText(ally.mapId, ally.x, ally.y - 24, 'FORTALECIDO!', skill.cor || '#f0abfc', 'buff');
          }
        } else {
          if (!player.buffs) player.buffs = {};
          player.buffs[skill.id] = buffData;
          world.emitVfx(player.mapId, {
            type: 'ring',
            x: Math.round(player.x),
            y: Math.round(player.y),
            radius: 62,
            color: skill.cor || '#ef4444'
          });
        }
        break;
      }

      case 'dash': {
        const startX = player.x;
        const startY = player.y;
        const dashDist = skill.alcance || 125;
        const aimAngle = findAimAngle(world, player, dashDist + 65);
        player.facing = aimAngle;
        const steps = 10;
        for (let i = 0; i < steps; i += 1) {
          world.mapsManager.moveEntity(
            player,
            Math.cos(aimAngle) * (dashDist / steps),
            Math.sin(aimAngle) * (dashDist / steps),
            PLAYER_RADIUS
          );
        }
        world.emitVfx(player.mapId, {
          type: 'dash',
          fromX: Math.round(startX),
          fromY: Math.round(startY),
          x: Math.round(player.x),
          y: Math.round(player.y),
          color: skill.cor || '#cbd5e1'
        });
        world.emitVfx(player.mapId, {
          type: 'slash',
          x: Math.round(player.x),
          y: Math.round(player.y),
          angle: player.facing,
          range: 64,
          arc: 1.9,
          color: skill.guaranteedCrit ? '#facc15' : skill.cor || '#38bdf8'
        });
        meleeHitEnemies(world, player, 66, 2.3, skillDamage, now, {
          guaranteedCrit: Boolean(skill.guaranteedCrit),
          knockback: skill.knockback || 0,
          stunMs: skill.stunMs || 0,
          color: skill.cor
        });
        break;
      }

      case 'turret': {
        world.spawnTurret({
          ownerId: player.socketId,
          ownerName: player.name,
          mapId: player.mapId,
          x: player.x + Math.cos(player.facing) * 26,
          y: player.y + Math.sin(player.facing) * 26,
          range: skill.alcance || 220,
          fireIntervalMs: skill.cadenciaMs || 750,
          damage: Math.max(8, Math.round(skillDamage * 0.72)),
          expiresAt: now + (skill.duracaoMs || 6000),
          color: skill.cor || '#38bdf8'
        });
        break;
      }

      default:
        break;
    }

    return true;
  }

  return {
    CRIT_MULTIPLIER,
    DIFFICULTY_PROFILES,
    getDifficultyProfile,
    computeEnemyDefenseFactor,
    checkSkillRequirements,
    syncUnlockedSkills,
    getPlayerCombatModifiers,
    performBasicAttack,
    assignHotbarSkill,
    useHotbarSkill
  };
}

module.exports = {
  createCombatSystem,
  DIFFICULTY_PROFILES,
  getDifficultyProfile,
  computeEnemyDefenseFactor
};
