'use strict';

const EQUIPMENT_SLOTS = ['arma', 'secundaria', 'armadura', 'elmo', 'botas', 'acessorio'];
const ATTRIBUTE_KEYS = ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR'];
const MAX_INVENTORY_SIZE = 24;

const STARTER_WEAPON_BY_CLASS = {
  barbaro: 'machado_grande',
  bardo: 'espada_curta',
  bruxo: 'cajado_arcano',
  clerigo: 'maca_ferro',
  druida: 'cajado_arcano',
  feiticeiro: 'cajado_arcano',
  guerreiro: 'espada_curta',
  ladino: 'adaga_costeira',
  mago: 'cajado_arcano',
  monge: 'manoplas_vento',
  paladino: 'espada_curta',
  patrulheiro: 'arco_curto',
  artifice: 'besta_runica'
};

function createInventorySystem({ itemsById, classesById, racesById }) {
  function getStarterLoadout(classId) {
    const starterWeapon = STARTER_WEAPON_BY_CLASS[classId] || 'espada_curta';
    return {
      equipment: {
        arma: itemsById[starterWeapon] ? starterWeapon : null,
        secundaria: null,
        armadura: null,
        elmo: null,
        botas: null,
        acessorio: null
      },
      inventory: ['pocao_vida_menor', 'pocao_vida_menor', 'pocao_mana_menor']
    };
  }

  function getEquipmentBonusSummary(equipment) {
    const bonus = {
      atk: 0,
      def: 0,
      hp: 0,
      mp: 0,
      speed: 0,
      crit: 0,
      FOR: 0,
      DES: 0,
      CON: 0,
      INT: 0,
      SAB: 0,
      CAR: 0
    };

    for (const slot of EQUIPMENT_SLOTS) {
      const itemId = equipment && equipment[slot];
      if (!itemId) continue;
      const item = itemsById[itemId];
      if (!item || !item.statsBonus) continue;
      for (const [k, v] of Object.entries(item.statsBonus)) {
        if (typeof bonus[k] === 'number' && typeof v === 'number') {
          bonus[k] += v;
        }
      }
    }
    return bonus;
  }

  function getEffectiveAttributes(player) {
    const eqBonus = getEquipmentBonusSummary(player.equipment);
    const eff = {};
    for (const key of ATTRIBUTE_KEYS) {
      eff[key] = (player.attributes[key] || 10) + (eqBonus[key] || 0);
    }
    return eff;
  }

  function recalculatePlayerStats(player) {
    const cls = classesById[player.classId] || Object.values(classesById)[0];
    const race = racesById[player.raceId] || Object.values(racesById)[0];
    const raceMod = (race && race.modificadores) || {};
    const eqBonus = getEquipmentBonusSummary(player.equipment);
    const effAttrs = getEffectiveAttributes(player);
    const levelSteps = Math.max(0, (player.level || 1) - 1);

    const mainAttr = cls.atributoPrincipal || 'FOR';
    const mainDelta = Math.max(0, (effAttrs[mainAttr] || 10) - 10);

    const maxHp = Math.round(
      cls.hpBase +
        (effAttrs.CON - 10) * 8 +
        (effAttrs.SAB - 10) * 2 +
        (raceMod.bonusHp || 0) +
        eqBonus.hp +
        levelSteps * 14
    );

    const maxMp = Math.round(
      (cls.mpBase || 50) +
        (effAttrs.INT - 10) * 5 +
        (effAttrs.SAB - 10) * 5 +
        (effAttrs.CAR - 10) * 3 +
        eqBonus.mp +
        levelSteps * 6
    );

    const rawAtk = cls.danoBase + mainDelta * 2 + eqBonus.atk + levelSteps * 2.5;
    const atk = Math.max(6, Math.round(rawAtk * (1 + (raceMod.bonusDano || 0))));

    const def = Math.max(0, Math.round(eqBonus.def + Math.max(0, effAttrs.CON - 10) * 0.5));

    const speed = Math.round(
      cls.velocidade + (effAttrs.DES - 10) * 5 + (raceMod.bonusSpeed || 0) + eqBonus.speed
    );

    const critChance = Math.min(
      0.7,
      Number(
        (
          0.1 +
          (effAttrs.DES - 10) * 0.015 +
          (effAttrs.CAR - 10) * 0.01 +
          (raceMod.bonusCrit || 0) +
          eqBonus.crit
        ).toFixed(3)
      )
    );

    const cooldownReduction = Math.min(
      0.45,
      Number(
        (
          (effAttrs.INT - 10) * 0.02 +
          (effAttrs.SAB - 10) * 0.015 +
          (raceMod.reducaoCooldown || 0)
        ).toFixed(3)
      )
    );

    const damageReduction = Math.min(0.6, raceMod.reducaoDano || 0);
    const xpMultiplier = Number((1 + (raceMod.bonusXp || 0)).toFixed(2));

    player.maxHp = maxHp;
    player.maxMp = maxMp;
    player.hp = Math.max(0, Math.min(player.hp ?? maxHp, maxHp));
    player.mp = Math.max(0, Math.min(player.mp ?? maxMp, maxMp));

    player.stats = {
      maxHp,
      maxMp,
      atk,
      def,
      speed,
      critChance,
      cooldownReduction,
      damageReduction,
      xpMultiplier,
      effectiveAttributes: effAttrs
    };

    return player.stats;
  }

  function checkItemRequirements(player, item) {
    const reasons = [];
    const req = item.requirements || {};

    if (req.minLevel && player.level < req.minLevel) {
      reasons.push(`Requer Nível ${req.minLevel} (atual: ${player.level})`);
    }

    if (Array.isArray(req.allowedClasses) && req.allowedClasses.length > 0) {
      if (!req.allowedClasses.includes(player.classId)) {
        const names = req.allowedClasses
          .map((id) => (classesById[id] ? classesById[id].nome : id))
          .join(', ');
        reasons.push(`Classe não permitida (apenas: ${names})`);
      }
    }

    if (req.minStats && typeof req.minStats === 'object') {
      const effAttrs = getEffectiveAttributes(player);
      for (const [stat, minVal] of Object.entries(req.minStats)) {
        const current = effAttrs[stat] || 10;
        if (current < minVal) {
          reasons.push(`Requer ${stat} ${minVal} (atual: ${current})`);
        }
      }
    }

    if (req.minReputation && typeof req.minReputation === 'object') {
      for (const [faction, minRep] of Object.entries(req.minReputation)) {
        const current = (player.reputation && player.reputation[faction]) || 0;
        if (current < minRep) {
          reasons.push(`Requer Reputação ${faction} ${minRep} (atual: ${current})`);
        }
      }
    }

    return { ok: reasons.length === 0, reasons };
  }

  function addItemToInventory(player, itemId) {
    if (!itemsById[itemId]) return false;
    if (!Array.isArray(player.inventory)) player.inventory = [];
    if (player.inventory.length >= MAX_INVENTORY_SIZE) return false;
    player.inventory.push(itemId);
    return true;
  }

  function equipItem(player, itemIndex) {
    const idx = Number(itemIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= player.inventory.length) {
      return { ok: false, error: 'Item inválido na mochila.' };
    }

    const itemId = player.inventory[idx];
    const item = itemsById[itemId];
    if (!item) {
      return { ok: false, error: 'Item não encontrado no catálogo.' };
    }
    if (item.tipo === 'consumivel' || !item.slot || !EQUIPMENT_SLOTS.includes(item.slot)) {
      return { ok: false, error: `${item.nome} não é um equipamento.` };
    }

    const reqCheck = checkItemRequirements(player, item);
    if (!reqCheck.ok) {
      return { ok: false, error: `Não é possível equipar ${item.nome}: ${reqCheck.reasons.join('; ')}.` };
    }

    // If equipping an off-hand while wielding a two-handed main weapon, inform the player clearly
    if (item.slot === 'secundaria' && player.equipment.arma) {
      const mainWeapon = itemsById[player.equipment.arma];
      if (mainWeapon && mainWeapon.twoHanded) {
        return {
          ok: false,
          error: `Desequipe ${mainWeapon.nome} (duas mãos) antes de equipar ${item.nome}.`
        };
      }
    }

    // Remove item from bag
    player.inventory.splice(idx, 1);

    // Swap currently equipped item in the target slot back to inventory
    const previousInSlot = player.equipment[item.slot];
    if (previousInSlot) {
      player.inventory.push(previousInSlot);
    }

    // Two-handed weapons automatically unequip the secondary slot
    let unequippedSecondary = null;
    if (item.slot === 'arma' && item.twoHanded && player.equipment.secundaria) {
      unequippedSecondary = itemsById[player.equipment.secundaria];
      player.inventory.push(player.equipment.secundaria);
      player.equipment.secundaria = null;
    }

    player.equipment[item.slot] = item.id;
    recalculatePlayerStats(player);

    return {
      ok: true,
      item,
      unequippedSecondary
    };
  }

  function unequipItem(player, slot) {
    if (!EQUIPMENT_SLOTS.includes(slot)) {
      return { ok: false, error: 'Slot de equipamento inválido.' };
    }
    const itemId = player.equipment[slot];
    if (!itemId) {
      return { ok: false, error: 'Não há item equipado nesse slot.' };
    }
    if (player.inventory.length >= MAX_INVENTORY_SIZE) {
      return { ok: false, error: 'Sua mochila está cheia.' };
    }

    player.equipment[slot] = null;
    player.inventory.push(itemId);
    recalculatePlayerStats(player);

    return { ok: true, item: itemsById[itemId] };
  }

  function useConsumable(player, itemIndex) {
    const idx = Number(itemIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= player.inventory.length) {
      return { ok: false, error: 'Item inválido na mochila.' };
    }
    const itemId = player.inventory[idx];
    const item = itemsById[itemId];
    if (!item || item.tipo !== 'consumivel') {
      return { ok: false, error: 'Esse item não é consumível.' };
    }
    if (player.dead) {
      return { ok: false, error: 'Você não pode usar poções enquanto está caído.' };
    }

    const effect = item.efeito || {};
    let healedHp = 0;
    let healedMp = 0;

    if (effect.healHp) {
      if (player.hp >= player.maxHp && !effect.healMp) {
        return { ok: false, error: 'Seu HP já está no máximo.' };
      }
      const before = player.hp;
      player.hp = Math.min(player.maxHp, player.hp + effect.healHp);
      healedHp = player.hp - before;
    }

    if (effect.healMp) {
      if (player.mp >= player.maxMp && !effect.healHp) {
        return { ok: false, error: 'Seu MP já está no máximo.' };
      }
      const before = player.mp;
      player.mp = Math.min(player.maxMp, player.mp + effect.healMp);
      healedMp = player.mp - before;
    }

    player.inventory.splice(idx, 1);
    return { ok: true, item, healedHp, healedMp };
  }

  function allocateStatPoint(player, statKey) {
    if (!ATTRIBUTE_KEYS.includes(statKey)) {
      return { ok: false, error: 'Atributo inválido.' };
    }
    if (!player.statPoints || player.statPoints <= 0) {
      return { ok: false, error: 'Você não possui pontos de atributo disponíveis.' };
    }

    player.statPoints -= 1;
    player.attributes[statKey] = (player.attributes[statKey] || 10) + 1;
    recalculatePlayerStats(player);
    return { ok: true, statKey, newValue: player.attributes[statKey] };
  }

  function ensureStarterLoadout(player) {
    let changed = false;
    if (!player.equipment) {
      player.equipment = {
        arma: null,
        secundaria: null,
        armadura: null,
        elmo: null,
        botas: null,
        acessorio: null
      };
      changed = true;
    }
    if (!Array.isArray(player.inventory)) {
      player.inventory = [];
      changed = true;
    }

    const hasWeaponInBag = player.inventory.some((id) => itemsById[id]?.slot === 'arma');
    if (!player.equipment.arma && !hasWeaponInBag) {
      const kit = getStarterLoadout(player.classId);
      player.equipment.arma = kit.equipment.arma;
      if (player.inventory.length === 0) {
        player.inventory.push(...kit.inventory);
      }
      changed = true;
    }

    return changed;
  }

  return {
    EQUIPMENT_SLOTS,
    ATTRIBUTE_KEYS,
    getStarterLoadout,
    ensureStarterLoadout,
    getEffectiveAttributes,
    recalculateStats: recalculatePlayerStats,
    recalculatePlayerStats,
    checkItemRequirements,
    addItemToInventory,
    equipItem,
    unequipItem,
    useConsumable,
    allocateStatPoint
  };
}

module.exports = {
  EQUIPMENT_SLOTS,
  ATTRIBUTE_KEYS,
  createInventorySystem
};
