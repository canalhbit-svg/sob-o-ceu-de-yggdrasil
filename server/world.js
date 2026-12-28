'use strict';

const PLAYER_RADIUS = 15;
const ENEMY_RADIUS = 17;
const PLAYER_RESPAWN_MS = 3500;
const DOWNED_DURATION_MS = 15000;
const REVIVE_CHANNEL_MS = 2000;
const REVIVE_RANGE = 110;
const TICK_MS = 50;

function round1(n) {
  return Math.round(n * 10) / 10;
}

function xpForNextLevel(level) {
  return level * 100;
}

class WorldEngine {
  constructor({
    io,
    database,
    mapsManager,
    inventorySystem,
    combatSystem,
    questSystem,
    partyManager,
    getNpcsInMap,
    enemiesById,
    itemsById,
    activePlayers,
    getCurrentSky,
    serializePlayer
  }) {
    this.io = io;
    this.database = database;
    this.mapsManager = mapsManager;
    this.inventorySystem = inventorySystem;
    this.combatSystem = combatSystem;
    this.questSystem = questSystem;
    this.partyManager = partyManager || null;
    this.getNpcsInMap = getNpcsInMap;
    this.enemiesById = enemiesById;
    this.itemsById = itemsById;
    this.activePlayers = activePlayers;
    this.getCurrentSky = getCurrentSky;
    this.serializePlayer = serializePlayer;

    this.enemies = [];
    this.projectiles = [];
    this.turrets = [];
    this.zones = [];
    this.pendingTelegraphs = [];
    this.entitySeq = 1;
    this.lastTickAt = Date.now();
    this.lastPartySyncAt = 0;

    this.initEnemies();
  }

  nextId(prefix) {
    this.entitySeq += 1;
    return `${prefix}_${this.entitySeq}`;
  }

  initEnemies() {
    this.enemies.length = 0;
    for (const map of this.mapsManager.getAllMaps()) {
      // Enemies ONLY spawn in adventure maps (safeZone: false)
      if (map.safeZone) continue;
      for (const spawn of map.spawns || map.enemySpawns || []) {
        const def = this.enemiesById[spawn.enemyId];
        if (!def) continue;
        const difficulty = def.difficulty || map.dificuldade || 'facil';
        const profile = this.combatSystem.getDifficultyProfile(difficulty);
        const isBoss = Boolean(def.isBoss || /capit[aã]o|chefe|colosso|arconte|lorde|guardi[aã]o/i.test(def.nome || ''));
        const scaledHp = def.difficulty ? def.hp : Math.round(def.hp * profile.hpMult);
        const scaledDmg = def.difficulty ? def.dano : Math.round(def.dano * profile.dmgMult);
        const enemyDef = typeof def.def === 'number' ? def.def : profile.defBonus;

        this.enemies.push({
          id: this.nextId(def.id),
          templateId: def.id,
          mapId: map.id,
          nome: def.nome,
          difficulty,
          isBoss,
          def: enemyDef,
          titleReward: def.titleReward || null,
          enraged: false,
          nextTelegraphAt: 0,
          x: spawn.x,
          y: spawn.y,
          homeX: spawn.x,
          homeY: spawn.y,
          facing: Math.PI,
          hp: scaledHp,
          maxHp: scaledHp,
          baseMaxHp: scaledHp,
          dano: scaledDmg,
          velocidade: def.velocidade,
          alcance: def.alcance || 44,
          agro: def.agro || 215,
          recargaMs: def.recargaMs || 1000,
          respawnMs: def.respawnMs || 6500,
          xp: def.xp,
          goldMin: def.goldMin,
          goldMax: def.goldMax,
          lootTable: def.lootTable || [],
          cor: def.cor || '#dc2626',
          corDetalhe: def.corDetalhe || '#facc15',
          alive: true,
          respawnAt: 0,
          lastAttackAt: 0,
          swingUntil: 0,
          stunnedUntil: 0,
          rootedUntil: 0,
          patrolAngle: Math.random() * Math.PI * 2,
          patrolChangeAt: 0,
          contributors: new Map()
        });
      }
    }
  }

  getPlayersInMapObjects(mapId) {
    const out = [];
    for (const p of this.activePlayers.values()) {
      if (p.mapId === mapId) out.push(p);
    }
    return out;
  }

  getPlayersInMap(mapId, now = Date.now()) {
    return this.getPlayersInMapObjects(mapId).map((p) => this.serializePlayer(p, now));
  }

  emitVfx(mapId, payload) {
    this.io.to(this.mapsManager.getRoomName(mapId)).emit('vfx', { mapId, ...payload });
  }

  emitFloatingText(mapId, x, y, text, color, kind = 'damage') {
    this.io.to(this.mapsManager.getRoomName(mapId)).emit('floatingText', {
      mapId,
      x: round1(x),
      y: round1(y),
      text,
      color,
      kind
    });
  }

  spawnProjectile(proj) {
    const inferredVisual =
      proj.visualType ||
      (proj.kind === 'arrow'
        ? 'arrow'
        : proj.kind === 'rune_bolt'
          ? 'runic_bolt'
          : proj.kind === 'fireball'
            ? 'fireball'
            : 'arcane_bolt');
    this.projectiles.push({
      id: this.nextId('proj'),
      startX: proj.x,
      startY: proj.y,
      vx: Math.cos(proj.angle) * proj.speed,
      vy: Math.sin(proj.angle) * proj.speed,
      visualType: inferredVisual,
      ...proj
    });
  }

  spawnZone(zone) {
    this.zones.push({
      id: this.nextId('zone'),
      nextTickAt: Date.now() + 900,
      ...zone
    });
  }

  spawnTurret(turret) {
    for (let i = this.turrets.length - 1; i >= 0; i -= 1) {
      if (this.turrets[i].ownerId === turret.ownerId) {
        this.turrets.splice(i, 1);
      }
    }

    const map = this.mapsManager.getMap(turret.mapId);
    const tx = Math.max(20, Math.min(map.width - 20, turret.x));
    const ty = Math.max(20, Math.min(map.height - 20, turret.y));
    const placeX = this.mapsManager.isWalkable(turret.mapId, tx, ty, 12) ? tx : map.spawn.x;
    const placeY = this.mapsManager.isWalkable(turret.mapId, tx, ty, 12) ? ty : map.spawn.y;

    this.turrets.push({
      id: this.nextId('turret'),
      ...turret,
      x: placeX,
      y: placeY,
      nextFireAt: Date.now() + 220
    });

    this.emitVfx(turret.mapId, {
      type: 'ring',
      x: round1(placeX),
      y: round1(placeY),
      radius: 42,
      color: turret.color
    });
  }

  removePlayerEntities(socketId) {
    for (let i = this.turrets.length - 1; i >= 0; i -= 1) {
      if (this.turrets[i].ownerId === socketId) {
        this.turrets.splice(i, 1);
      }
    }
  }

  healPlayer(player, amount) {
    if (!player || player.dead || amount <= 0) return;
    const before = player.hp;
    player.hp = Math.min(player.maxHp, player.hp + Math.round(amount));
    const healed = player.hp - before;
    if (healed > 0) {
      this.emitFloatingText(player.mapId, player.x, player.y - 22, `+${healed}`, '#4ade80', 'heal');
    }
  }

  grantXp(player, rawXp, now = Date.now(), { applyMultiplier = false } = {}) {
    if (!player || !this.activePlayers.has(player.socketId) || rawXp <= 0) return 0;
    const gainedXp = Math.max(
      1,
      Math.round(rawXp * (applyMultiplier ? (player.stats.xpMultiplier || 1) : 1))
    );
    player.xp += gainedXp;
    this.emitFloatingText(player.mapId, player.x, player.y - 26, `+${gainedXp} XP`, '#fde047', 'xp');

    let leveledUp = false;
    const newlyUnlockedAll = [];
    while (player.xp >= xpForNextLevel(player.level)) {
      player.xp -= xpForNextLevel(player.level);
      player.level += 1;
      player.statPoints = (player.statPoints || 0) + 1;
      this.inventorySystem.recalculatePlayerStats(player);
      player.hp = player.maxHp;
      player.mp = player.maxMp;
      const unlocked = this.combatSystem.syncUnlockedSkills(player);
      newlyUnlockedAll.push(...unlocked);
      leveledUp = true;
    }

    if (leveledUp) {
      this.emitFloatingText(player.mapId, player.x, player.y - 44, `NÍVEL ${player.level}! (+1 PT)`, '#38bdf8', 'levelup');
      this.emitVfx(player.mapId, {
        type: 'levelup',
        x: round1(player.x),
        y: round1(player.y),
        radius: 56,
        color: '#38bdf8'
      });
      this.io.emit('chat', {
        system: true,
        text: `${player.name} alcançou o Nível ${player.level}! (+1 ponto de atributo disponível na Ficha [C]).`
      });
      if (newlyUnlockedAll.length > 0) {
        const sock = this.io.sockets.sockets.get(player.socketId);
        if (sock) {
          sock.emit('chat', {
            system: true,
            text: `Novas habilidades liberadas no Grimório (K): ${newlyUnlockedAll.map((s) => s.nome).join(', ')}!`
          });
        }
      }
    }

    return gainedXp;
  }

  awardXpAndLoot(player, enemy, isKiller, now, { partyMult = 1, sharedPartyGold = 0, shareQuestOnly = false } = {}) {
    if (!player || !this.activePlayers.has(player.socketId)) return;

    const baseXp = isKiller ? enemy.xp : Math.round(enemy.xp * (partyMult > 1 ? 0.85 : 0.55));
    const gainedXp = this.grantXp(player, Math.round(baseXp * partyMult), now, { applyMultiplier: true });

    const sock = this.io.sockets.sockets.get(player.socketId);
    if (this.questSystem) {
      this.questSystem.onEnemyKilled(player, enemy.templateId, { socket: sock });
    }

    if (isKiller || sharedPartyGold > 0) {
      const goldDrop = sharedPartyGold > 0
        ? sharedPartyGold
        : Math.round(
            (enemy.goldMin + Math.floor(Math.random() * Math.max(1, enemy.goldMax - enemy.goldMin + 1))) *
              partyMult
          );
      player.gold += goldDrop;
      this.emitFloatingText(player.mapId, player.x + 14, player.y - 14, `+${goldDrop} Ouro`, '#facc15', 'gold');

      const droppedNames = [];
      if (isKiller && !shareQuestOnly) {
        for (const entry of enemy.lootTable || []) {
          if (Math.random() <= entry.chance) {
            const item = this.itemsById[entry.itemId];
            if (!item) continue;
            if (this.inventorySystem.addItemToInventory(player, item.id)) {
              droppedNames.push(item.nome);
            } else if (sock) {
              sock.emit('errorMsg', `Mochila cheia! Não foi possível coletar ${item.nome}.`);
            }
          }
        }
      }

      if (enemy.titleReward && this.questSystem && this.questSystem.grantTitle(player, enemy.titleReward)) {
        droppedNames.push(`Título "${enemy.titleReward}"`);
      }

      if (sock) {
        const dropText = droppedNames.length
          ? ` e obteve: ${droppedNames.join(', ')}!`
          : '.';
        const bonusNote = partyMult > 1 ? ` (Bônus Grupo +${Math.round((partyMult - 1) * 100)}%)` : '';
        sock.emit('chat', {
          system: true,
          text: `${isKiller ? 'Você derrotou' : 'O grupo derrotou'} ${enemy.nome} (+${gainedXp} XP, +${goldDrop} Ouro${bonusNote})${dropText}`
        });
      }
    }

    if (sock) {
      sock.emit('playerSync', this.serializePlayer(player, now));
    }

    Promise.resolve(this.database.saveCharacterState(player)).catch((err) => {
      console.error('Erro ao salvar personagem após combate:', err.message);
    });
  }

  startRevive(reviver, targetSocketId, now = Date.now()) {
    if (!reviver || reviver.dead || reviver.downed) return { ok: false, error: 'Você não pode reviver agora.' };
    const target = this.activePlayers.get(targetSocketId);
    if (!target || !target.downed || target.mapId !== reviver.mapId) {
      return { ok: false, error: 'Aliado caído não encontrado neste mapa.' };
    }
    if (this.partyManager && !this.partyManager.areAllies(reviver.socketId, target.socketId)) {
      return { ok: false, error: 'Você só pode reviver membros do seu grupo.' };
    }
    if (Math.hypot(reviver.x - target.x, reviver.y - target.y) > REVIVE_RANGE) {
      return { ok: false, error: 'Aproxime-se mais do aliado caído para revivê-lo.' };
    }
    reviver.revivingTargetId = target.socketId;
    reviver.reviveStartAt = now;
    reviver.reviveDoneAt = now + REVIVE_CHANNEL_MS;
    this.emitFloatingText(reviver.mapId, target.x, target.y - 36, 'REVIVENDO...', '#22d3ee', 'heal');
    return { ok: true, targetName: target.name };
  }

  cancelRevive(reviver) {
    if (!reviver) return;
    reviver.revivingTargetId = null;
    reviver.reviveStartAt = 0;
    reviver.reviveDoneAt = 0;
  }

  getEnemyCurseMultiplier(enemy, now) {
    let mult = 1;
    for (const z of this.zones) {
      if (z.mapId !== enemy.mapId || z.kind !== 'curse' || z.expiresAt <= now) continue;
      if (Math.hypot(enemy.x - z.x, enemy.y - z.y) <= z.radius + ENEMY_RADIUS) {
        mult = Math.max(mult, z.damageMultiplier || 1.35);
      }
    }
    return mult;
  }

  damageEnemy(enemy, attacker, rawDamage, now, options = {}) {
    if (!enemy || !enemy.alive) return;

    const critChance = attacker && attacker.stats ? attacker.stats.critChance : 0.1;
    const isCrit = Boolean(options.guaranteedCrit) || Math.random() < critChance;
    const curseMult = this.getEnemyCurseMultiplier(enemy, now);
    const defenseFactor = this.combatSystem.computeEnemyDefenseFactor(enemy);
    const finalDamage = Math.max(
      1,
      Math.round(rawDamage * (isCrit ? this.combatSystem.CRIT_MULTIPLIER : 1) * curseMult * defenseFactor)
    );

    enemy.hp = Math.max(0, enemy.hp - finalDamage);
    if (attacker) {
      attacker.lastCombatAt = now;
      enemy.contributors.set(attacker.socketId, now);
    }

    // Phase 2 Enrage trigger (< 50% HP for Muito Difícil / Quase Impossível or bosses)
    const profile = this.combatSystem.getDifficultyProfile(enemy.difficulty);
    if (
      enemy.hp > 0 &&
      !enemy.enraged &&
      profile.enrageAtPct > 0 &&
      (enemy.isBoss || enemy.difficulty === 'muito_dificil' || enemy.difficulty === 'quase_impossivel') &&
      enemy.hp <= enemy.maxHp * profile.enrageAtPct
    ) {
      enemy.enraged = true;
      this.emitFloatingText(enemy.mapId, enemy.x, enemy.y - 46, '⚡ FÚRIA! ⚡', '#ef4444', 'crit');
      this.emitVfx(enemy.mapId, {
        type: 'ring',
        x: round1(enemy.x),
        y: round1(enemy.y),
        radius: 95,
        color: '#ef4444'
      });
      this.io.to(this.mapsManager.getRoomName(enemy.mapId)).emit('chat', {
        system: true,
        text: `☠ ${enemy.nome} entrou em FÚRIA (Fase 2)! Velocidade aumentada e ataques em área telegrafados ativados!`
      });
    }

    this.emitFloatingText(
      enemy.mapId,
      enemy.x + (Math.random() - 0.5) * 14,
      enemy.y - 18,
      isCrit ? `${finalDamage}!` : `${finalDamage}`,
      options.color || (isCrit ? '#facc15' : '#ffffff'),
      isCrit ? 'crit' : 'damage'
    );

    if (options.knockback && attacker) {
      const dx = enemy.x - attacker.x;
      const dy = enemy.y - attacker.y;
      const dist = Math.hypot(dx, dy) || 1;
      for (let i = 0; i < 4; i += 1) {
        this.mapsManager.moveEntity(
          enemy,
          (dx / dist) * (options.knockback / 4),
          (dy / dist) * (options.knockback / 4),
          ENEMY_RADIUS
        );
      }
    }

    if (options.stunMs) {
      enemy.stunnedUntil = Math.max(enemy.stunnedUntil, now + options.stunMs);
      this.emitFloatingText(enemy.mapId, enemy.x, enemy.y - 34, 'ATORDOADO', '#2dd4bf', 'status');
    }

    if (options.rootMs) {
      enemy.rootedUntil = Math.max(enemy.rootedUntil, now + options.rootMs);
      this.emitFloatingText(enemy.mapId, enemy.x, enemy.y - 34, 'PRESO', '#4ade80', 'status');
    }

    if (enemy.hp <= 0) {
      enemy.alive = false;
      enemy.enraged = false;
      enemy.respawnAt = now + enemy.respawnMs;
      enemy.stunnedUntil = 0;
      enemy.rootedUntil = 0;

      const rewarded = new Set();
      if (attacker) {
        const partyMembersHere = this.partyManager
          ? this.partyManager.getPartyMembersInMap(attacker.socketId, enemy.mapId)
          : [attacker];
        const partyMult = this.partyManager
          ? this.partyManager.getPartyBonusMultiplier(partyMembersHere.length)
          : 1.0;

        if (partyMembersHere.length >= 2) {
          const rawTotalGold = Math.round(
            (enemy.goldMin + Math.floor(Math.random() * Math.max(1, enemy.goldMax - enemy.goldMin + 1))) *
              partyMult
          );
          const goldPerMember = Math.max(1, Math.round(rawTotalGold / partyMembersHere.length));
          for (const member of partyMembersHere) {
            rewarded.add(member.socketId);
            const isKiller = member.socketId === attacker.socketId;
            this.awardXpAndLoot(member, enemy, isKiller, now, {
              partyMult,
              sharedPartyGold: goldPerMember
            });
          }
        } else {
          rewarded.add(attacker.socketId);
          this.awardXpAndLoot(attacker, enemy, true, now);
        }
      }
      for (const [contribId, hitAt] of enemy.contributors.entries()) {
        if (rewarded.has(contribId)) continue;
        if (now - hitAt > 10000) continue;
        const ally = this.activePlayers.get(contribId);
        if (ally && ally.mapId === enemy.mapId) {
          rewarded.add(contribId);
          this.awardXpAndLoot(ally, enemy, false, now);
        }
      }
      enemy.contributors.clear();
    }
  }

  damagePlayer(player, enemy, rawDamage, now) {
    if (!player || player.dead || player.downed || now < (player.invulnUntil || 0)) return;
    const mods = this.combatSystem.getPlayerCombatModifiers(player, now);
    const def = (player.stats && player.stats.def) || 0;
    const armorFactor = 100 / (100 + def * 5);
    const reduced = Math.max(1, Math.round(rawDamage * armorFactor * (1 - mods.damageReduction)));

    player.hp = Math.max(0, player.hp - reduced);
    player.lastCombatAt = now;
    this.emitFloatingText(player.mapId, player.x, player.y - 18, `-${reduced}`, '#f87171', 'hurt');

    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.mapsManager.moveEntity(player, (dx / dist) * 10, (dy / dist) * 10, PLAYER_RADIUS);

    if (player.hp <= 0) {
      this.cancelRevive(player);
      const standingAllies = this.partyManager
        ? this.partyManager
            .getPartyMembersInMap(player.socketId, player.mapId)
            .filter((m) => m.socketId !== player.socketId && !m.dead && !m.downed)
        : [];

      if (standingAllies.length > 0) {
        player.downed = true;
        player.downedUntil = now + DOWNED_DURATION_MS;
        player.input = { up: false, down: false, left: false, right: false };
        this.emitFloatingText(player.mapId, player.x, player.y - 38, '🆘 CAÍDO! (15s)', '#f87171', 'hurt');
        const pid = this.partyManager.getPartyId(player.socketId);
        if (pid) {
          this.partyManager.emitPartySystemMessage(
            pid,
            `🆘 ${player.name} caiu! Aproxime-se e aperte F (ou Reviver) por 2s para reerguê-lo antes de 15s!`
          );
          this.partyManager.broadcastPartyUpdate(pid, now);
        }
        return;
      }

      player.dead = true;
      player.downed = false;
      player.respawnAt = now + PLAYER_RESPAWN_MS;
      player.input = { up: false, down: false, left: false, right: false };
      this.io.emit('chat', {
        system: true,
        text: `${player.name} tombou diante de ${enemy.nome} e despertará em Porto Valenmar.`
      });
    }
  }

  detonateProjectile(proj, now) {
    const owner = this.activePlayers.get(proj.ownerId) || null;
    this.emitVfx(proj.mapId, {
      type: 'explosion',
      x: round1(proj.x),
      y: round1(proj.y),
      radius: proj.explosionRadius,
      color: proj.color
    });
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.mapId !== proj.mapId) continue;
      if (Math.hypot(enemy.x - proj.x, enemy.y - proj.y) <= proj.explosionRadius + ENEMY_RADIUS) {
        this.damageEnemy(enemy, owner, proj.damage, now, { color: proj.color });
      }
    }
  }

  tick(dt, now) {
    // 1. Update players (movement, passive regen, portals, respawn)
    for (const player of this.activePlayers.values()) {
      const map = this.mapsManager.getMap(player.mapId);

      if (player.dead) {
        if (now >= player.respawnAt) {
          player.dead = false;
          player.downed = false;
          player.downedUntil = 0;
          player.hp = player.maxHp;
          player.mp = player.maxMp;
          player.invulnUntil = now + 1500;
          const safeMap = this.mapsManager.getMap(this.mapsManager.getDefaultMapId());
          const sock = this.io.sockets.sockets.get(player.socketId);
          if (sock && player.mapId !== safeMap.id) {
            this.mapsManager.teleportPlayer({
              io: this.io,
              socket: sock,
              player,
              portal: {
                targetMapId: safeMap.id,
                targetX: safeMap.spawn.x,
                targetY: safeMap.spawn.y
              },
              database: this.database,
              getPlayersInMap: (mid) => this.getPlayersInMap(mid, now),
              getNpcsInMap: this.getNpcsInMap,
              serializePlayer: (p) => this.serializePlayer(p, now),
              currentSky: this.getCurrentSky()
            });
          } else {
            player.x = safeMap.spawn.x;
            player.y = safeMap.spawn.y;
          }
        }
        continue;
      }

      if (player.downed) {
        if (now >= (player.downedUntil || 0)) {
          player.downed = false;
          player.downedUntil = 0;
          player.dead = true;
          player.respawnAt = now + PLAYER_RESPAWN_MS;
          this.io.emit('chat', {
            system: true,
            text: `${player.name} não foi socorrido a tempo e despertará em Porto Valenmar.`
          });
        }
        continue;
      }

      // Check active revive channel (~2s)
      if (player.revivingTargetId) {
        const target = this.activePlayers.get(player.revivingTargetId);
        if (!target || !target.downed || target.mapId !== player.mapId || Math.hypot(player.x - target.x, player.y - target.y) > REVIVE_RANGE) {
          this.cancelRevive(player);
        } else if (now >= (player.reviveDoneAt || 0)) {
          this.cancelRevive(player);
          target.downed = false;
          target.downedUntil = 0;
          target.hp = Math.max(1, Math.round(target.maxHp * 0.30));
          target.invulnUntil = now + 2200;
          this.emitVfx(target.mapId, {
            type: 'ring',
            x: round1(target.x),
            y: round1(target.y),
            radius: 56,
            color: '#4ade80'
          });
          this.emitFloatingText(target.mapId, target.x, target.y - 34, '✦ REVIVIDO!', '#4ade80', 'heal');
          const pid = this.partyManager ? this.partyManager.getPartyId(player.socketId) : null;
          if (pid) {
            this.partyManager.emitPartySystemMessage(pid, `✦ ${player.name} reviveu ${target.name} com 30% de HP!`);
            this.partyManager.broadcastPartyUpdate(pid, now);
          }
        }
      }

      // Passive HP regen (only out of combat or in safeZone) and passive MP regen
      const outOfCombat = map.safeZone || now - (player.lastCombatAt || 0) >= 5000;
      const hpRegenRate = map.safeZone ? 6 : outOfCombat ? 2.2 : 0;
      const mpRegenRate = map.safeZone ? 8 : 3.2;
      player.regenHpCarry = (player.regenHpCarry || 0) + hpRegenRate * dt;
      player.regenMpCarry = (player.regenMpCarry || 0) + mpRegenRate * dt;
      if (player.regenHpCarry >= 1) {
        const gain = Math.floor(player.regenHpCarry);
        player.regenHpCarry -= gain;
        player.hp = Math.min(player.maxHp, player.hp + gain);
      }
      if (player.regenMpCarry >= 1) {
        const gain = Math.floor(player.regenMpCarry);
        player.regenMpCarry -= gain;
        player.mp = Math.min(player.maxMp, player.mp + gain);
      }

      // Movement
      let ix = 0;
      let iy = 0;
      if (player.input.left) ix -= 1;
      if (player.input.right) ix += 1;
      if (player.input.up) iy -= 1;
      if (player.input.down) iy += 1;
      const len = Math.hypot(ix, iy);
      if (len > 0) {
        const mods = this.combatSystem.getPlayerCombatModifiers(player, now);
        const speed = Math.round((player.stats.speed || 168) * mods.speedMult);
        const nx = ix / len;
        const ny = iy / len;
        player.facing = Math.atan2(ny, nx);
        this.mapsManager.moveEntity(player, nx * speed * dt, ny * speed * dt, PLAYER_RADIUS);
      }

      // Portal check
      if (now >= (player.portalCooldownUntil || 0)) {
        const portal = this.mapsManager.findPortalCollision(player, PLAYER_RADIUS);
        if (portal) {
          const sock = this.io.sockets.sockets.get(player.socketId);
          if (sock) {
            this.mapsManager.teleportPlayer({
              io: this.io,
              socket: sock,
              player,
              portal,
              database: this.database,
              getPlayersInMap: (mid) => this.getPlayersInMap(mid, now),
              getNpcsInMap: this.getNpcsInMap,
              serializePlayer: (p) => this.serializePlayer(p, now),
              currentSky: this.getCurrentSky()
            });
          }
        }
      }
    }

    // 2. Active zones
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const z = this.zones[i];
      if (now >= z.expiresAt) {
        this.zones.splice(i, 1);
        continue;
      }
      if (z.kind === 'curse' && now >= z.nextTickAt) {
        z.nextTickAt = now + 1000;
        const owner = this.activePlayers.get(z.ownerId) || null;
        for (const enemy of this.enemies) {
          if (!enemy.alive || enemy.mapId !== z.mapId) continue;
          if (Math.hypot(enemy.x - z.x, enemy.y - z.y) <= z.radius + ENEMY_RADIUS) {
            this.damageEnemy(enemy, owner, z.dotDamage, now, { color: '#c084fc' });
          }
        }
      }
    }

    // 3. Runic Turrets (Artífice)
    for (let i = this.turrets.length - 1; i >= 0; i -= 1) {
      const t = this.turrets[i];
      if (now >= t.expiresAt) {
        this.turrets.splice(i, 1);
        continue;
      }
      if (now < t.nextFireAt) continue;

      let closest = null;
      let bestDist = Infinity;
      for (const enemy of this.enemies) {
        if (!enemy.alive || enemy.mapId !== t.mapId) continue;
        const dist = Math.hypot(enemy.x - t.x, enemy.y - t.y);
        if (dist <= t.range && dist < bestDist) {
          bestDist = dist;
          closest = enemy;
        }
      }
      if (closest) {
        t.nextFireAt = now + t.fireIntervalMs;
        const angle = Math.atan2(closest.y - t.y, closest.x - t.x);
        this.spawnProjectile({
          ownerId: t.ownerId,
          mapId: t.mapId,
          x: t.x,
          y: t.y - 6,
          angle,
          speed: 480,
          range: t.range + 20,
          radius: 5,
          damage: t.damage,
          color: '#38bdf8',
          kind: 'rune_bolt',
          visualType: 'runic_bolt'
        });
      }
    }

    // 4. Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const pr = this.projectiles[i];
      const map = this.mapsManager.getMap(pr.mapId);
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      const traveled = Math.hypot(pr.x - pr.startX, pr.y - pr.startY);
      const out = pr.x < 0 || pr.y < 0 || pr.x > map.width || pr.y > map.height;

      let hitEnemy = null;
      for (const enemy of this.enemies) {
        if (!enemy.alive || enemy.mapId !== pr.mapId) continue;
        if (Math.hypot(enemy.x - pr.x, enemy.y - pr.y) <= ENEMY_RADIUS + pr.radius) {
          hitEnemy = enemy;
          break;
        }
      }

      if (hitEnemy) {
        if (pr.explosionRadius > 0) {
          this.detonateProjectile(pr, now);
        } else {
          this.emitVfx(pr.mapId, {
            type: 'proj_impact',
            x: round1(pr.x),
            y: round1(pr.y),
            vx: round1(pr.vx),
            vy: round1(pr.vy),
            visualType: pr.visualType || 'arcane_bolt',
            color: pr.color
          });
          const owner = this.activePlayers.get(pr.ownerId) || null;
          this.damageEnemy(hitEnemy, owner, pr.damage, now, {
            stunMs: pr.stunMs || 0,
            color: pr.color
          });
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      if (traveled >= pr.range || out) {
        if (pr.explosionRadius > 0) {
          this.detonateProjectile(pr, now);
        } else if (!out && (pr.visualType === 'arrow' || pr.visualType === 'dagger_throw')) {
          this.emitVfx(pr.mapId, {
            type: 'arrow_land',
            x: round1(pr.x),
            y: round1(pr.y),
            visualType: pr.visualType
          });
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 5. Enemy AI (only in non-safeZone maps) + Dynamic Boss Party Scaling
    const mapPlayerCounts = new Map();
    for (const p of this.activePlayers.values()) {
      if (!p.dead) mapPlayerCounts.set(p.mapId, (mapPlayerCounts.get(p.mapId) || 0) + 1);
    }

    for (const enemy of this.enemies) {
      const map = this.mapsManager.getMap(enemy.mapId);
      if (!map || map.safeZone) continue;

      // Dynamic Party Scaling (+20% maxHP per active player beyond 2) for Muito Difícil / Quase Impossível
      if (enemy.alive && (enemy.difficulty === 'muito_dificil' || enemy.difficulty === 'quase_impossivel')) {
        const playersHere = mapPlayerCounts.get(enemy.mapId) || 1;
        const extra = Math.max(0, Math.min(4, playersHere - 2));
        const desiredMax = Math.round((enemy.baseMaxHp || enemy.maxHp) * (1 + extra * 0.20));
        if (desiredMax !== enemy.maxHp) {
          const ratio = enemy.hp / Math.max(1, enemy.maxHp);
          enemy.maxHp = desiredMax;
          enemy.hp = Math.max(1, Math.min(desiredMax, Math.round(desiredMax * ratio)));
        }
      }

      if (!enemy.alive) {
        if (now >= enemy.respawnAt) {
          enemy.alive = true;
          enemy.enraged = false;
          enemy.nextTelegraphAt = 0;
          enemy.hp = enemy.maxHp;
          enemy.x = enemy.homeX;
          enemy.y = enemy.homeY;
          enemy.contributors.clear();
        }
        continue;
      }

      if (now < enemy.stunnedUntil) continue;
      const rooted = now < enemy.rootedUntil;
      const profile = this.combatSystem.getDifficultyProfile(enemy.difficulty);
      const effSpeed = Math.round(enemy.velocidade * (enemy.enraged ? profile.enrageSpeedMult : 1));
      const effDamage = Math.round(enemy.dano * (enemy.enraged ? profile.enrageDmgMult : 1));

      let target = null;
      let bestDist = Infinity;
      for (const p of this.activePlayers.values()) {
        if (p.dead || p.downed || p.mapId !== enemy.mapId) continue;
        const dist = Math.hypot(p.x - enemy.x, p.y - enemy.y);
        if (dist <= enemy.agro && dist < bestDist) {
          bestDist = dist;
          target = p;
        }
      }

      const distHome = Math.hypot(enemy.x - enemy.homeX, enemy.y - enemy.homeY);

      if (target && distHome < 310) {
        const dx = target.x - enemy.x;
        const dy = target.y - enemy.y;
        const dist = Math.hypot(dx, dy) || 1;
        enemy.facing = Math.atan2(dy, dx);

        // Telegraphed AoE danger zone for Muito Difícil / Quase Impossível / Enraged Bosses
        const canTelegraph =
          (profile.telegraphEnabled || (enemy.isBoss && enemy.enraged)) &&
          profile.telegraphCooldownMs > 0 &&
          now >= (enemy.nextTelegraphAt || 0) &&
          dist <= 220;

        if (canTelegraph) {
          const delayMs = profile.telegraphDelayMs || 1200;
          const radius = (profile.telegraphRadius || 88) + (enemy.enraged ? 14 : 0);
          const cd = enemy.enraged ? Math.round(profile.telegraphCooldownMs * 0.72) : profile.telegraphCooldownMs;
          enemy.nextTelegraphAt = now + cd;
          const tx = round1(target.x);
          const ty = round1(target.y);
          this.pendingTelegraphs.push({
            enemyId: enemy.id,
            enemyName: enemy.nome,
            mapId: enemy.mapId,
            x: tx,
            y: ty,
            radius,
            damage: Math.round(effDamage * 1.65),
            detonateAt: now + delayMs
          });
          this.emitVfx(enemy.mapId, {
            type: 'telegraph',
            x: tx,
            y: ty,
            radius,
            delayMs,
            color: '#ef4444'
          });
        }

        if (!rooted && dist > enemy.alcance - 6) {
          const step = Math.min(dist - (enemy.alcance - 10), effSpeed * dt);
          this.mapsManager.moveEntity(enemy, (dx / dist) * step, (dy / dist) * step, ENEMY_RADIUS);
        }

        if (dist <= enemy.alcance && now - enemy.lastAttackAt >= enemy.recargaMs) {
          enemy.lastAttackAt = now;
          enemy.swingUntil = now + 220;
          this.damagePlayer(target, enemy, effDamage, now);
        }
      } else if (!rooted) {
        if (distHome > 54) {
          const dx = enemy.homeX - enemy.x;
          const dy = enemy.homeY - enemy.y;
          const dist = Math.hypot(dx, dy) || 1;
          enemy.facing = Math.atan2(dy, dx);
          this.mapsManager.moveEntity(
            enemy,
            (dx / dist) * (enemy.velocidade * 0.55) * dt,
            (dy / dist) * (enemy.velocidade * 0.55) * dt,
            ENEMY_RADIUS
          );
        } else {
          if (now >= enemy.patrolChangeAt) {
            enemy.patrolChangeAt = now + 1800 + Math.random() * 1400;
            enemy.patrolAngle = Math.random() * Math.PI * 2;
          }
          const px = Math.cos(enemy.patrolAngle) * (enemy.velocidade * 0.24) * dt;
          const py = Math.sin(enemy.patrolAngle) * (enemy.velocidade * 0.24) * dt;
          if (Math.hypot(enemy.x + px - enemy.homeX, enemy.y + py - enemy.homeY) <= 54) {
            enemy.facing = enemy.patrolAngle;
            this.mapsManager.moveEntity(enemy, px, py, ENEMY_RADIUS);
          }
        }
      }
    }

    // 5B. Resolve pending telegraphed AoE impacts (players outside radius dodge cleanly!)
    for (let i = this.pendingTelegraphs.length - 1; i >= 0; i -= 1) {
      const tg = this.pendingTelegraphs[i];
      if (now < tg.detonateAt) continue;
      this.pendingTelegraphs.splice(i, 1);

      const caster = this.enemies.find((e) => e.id === tg.enemyId);
      if (!caster || !caster.alive || caster.mapId !== tg.mapId) continue;

      this.emitVfx(tg.mapId, {
        type: 'explosion',
        x: tg.x,
        y: tg.y,
        radius: tg.radius,
        color: '#ef4444'
      });

      for (const p of this.activePlayers.values()) {
        if (p.dead || p.mapId !== tg.mapId) continue;
        if (Math.hypot(p.x - tg.x, p.y - tg.y) <= tg.radius + PLAYER_RADIUS * 0.7) {
          this.damagePlayer(p, caster, tg.damage, now);
        }
      }
    }

    // 5C. Periodic lightweight party HUD sync (every 500ms)
    if (this.partyManager && now - this.lastPartySyncAt >= 500) {
      this.lastPartySyncAt = now;
      this.partyManager.syncAllParties(now);
    }

    // 6. Broadcast room-scoped state per map
    const sky = this.getCurrentSky();
    for (const map of this.mapsManager.getAllMaps()) {
      const mapId = map.id;
      const room = this.mapsManager.getRoomName(mapId);
      this.io.to(room).emit('mapState', {
        mapId,
        sky,
        players: this.getPlayersInMap(mapId, now),
        enemies: this.enemies
          .filter((e) => e.mapId === mapId)
          .map((e) => ({
            id: e.id,
            templateId: e.templateId,
            nome: e.nome,
            x: round1(e.x),
            y: round1(e.y),
            facing: round1(e.facing),
            hp: e.hp,
            maxHp: e.maxHp,
            difficulty: e.difficulty || 'facil',
            isBoss: Boolean(e.isBoss),
            enraged: Boolean(e.enraged),
            cor: e.cor,
            corDetalhe: e.corDetalhe,
            alive: e.alive,
            respawnMs: e.alive ? 0 : Math.max(0, e.respawnAt - now),
            swingMs: Math.max(0, e.swingUntil - now),
            stunned: now < e.stunnedUntil,
            rooted: now < e.rootedUntil
          })),
        projectiles: this.projectiles
          .filter((p) => p.mapId === mapId)
          .map((p) => ({
            id: p.id,
            x: round1(p.x),
            y: round1(p.y),
            vx: round1(p.vx),
            vy: round1(p.vy),
            angle: round1(p.angle),
            radius: p.radius,
            color: p.color,
            kind: p.kind,
            visualType: p.visualType || 'arcane_bolt'
          })),
        turrets: this.turrets
          .filter((t) => t.mapId === mapId)
          .map((t) => ({
            id: t.id,
            x: round1(t.x),
            y: round1(t.y),
            remainingMs: Math.max(0, t.expiresAt - now),
            color: t.color
          })),
        zones: this.zones
          .filter((z) => z.mapId === mapId)
          .map((z) => ({
            id: z.id,
            kind: z.kind,
            x: round1(z.x),
            y: round1(z.y),
            radius: z.radius,
            color: z.color
          }))
      });
    }
  }

  start() {
    this.lastTickAt = Date.now();
    this.timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;
      this.tick(dt, now);
    }, TICK_MS);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

module.exports = {
  WorldEngine,
  xpForNextLevel
};
