'use strict';

const LEVEL3_REWARD_BY_CLASS = {
  guerreiro: 'lamina_valenmar',
  paladino: 'lamina_valenmar',
  barbaro: 'cota_malha',
  bardo: 'orbe_celeste',
  bruxo: 'orbe_celeste',
  clerigo: 'cota_malha',
  druida: 'orbe_celeste',
  feiticeiro: 'orbe_celeste',
  ladino: 'adaga_sombras',
  mago: 'orbe_celeste',
  monge: 'adaga_sombras',
  patrulheiro: 'arco_longo',
  artifice: 'cota_malha'
};

function createQuestSystem({ questsList, questsById, itemsById, inventorySystem }) {
  function ensureQuestStruct(player) {
    if (!player.quests || typeof player.quests !== 'object') {
      player.quests = { active: {}, completed: [] };
    }
    if (!player.quests.active || typeof player.quests.active !== 'object') {
      player.quests.active = {};
    }
    if (!Array.isArray(player.quests.completed)) {
      player.quests.completed = [];
    }
    return player.quests;
  }

  function countItemInInventory(player, itemId) {
    return (player.inventory || []).filter((id) => id === itemId).length;
  }

  function getObjectiveCount(player, quest, obj) {
    const q = ensureQuestStruct(player);
    if (obj.tipo === 'item') {
      return Math.min(obj.required, countItemInInventory(player, obj.itemId));
    }
    const entry = q.active[quest.id];
    const raw = (entry && entry.progress && entry.progress[obj.id]) || 0;
    return Math.min(obj.required, raw);
  }

  function isQuestReady(player, quest) {
    const q = ensureQuestStruct(player);
    if (!q.active[quest.id]) return false;
    return (quest.objetivos || []).every((obj) => getObjectiveCount(player, quest, obj) >= obj.required);
  }

  function canAcceptQuest(player, quest) {
    const q = ensureQuestStruct(player);
    if (!quest.repeatable && q.completed.includes(quest.id)) return false;
    if (q.active[quest.id]) return false;
    if (quest.prereqQuestId && !q.completed.includes(quest.prereqQuestId)) return false;
    return true;
  }

  function getNpcQuestContext(player, npcId) {
    const q = ensureQuestStruct(player);
    const npcQuests = questsList.filter((quest) => quest.npcId === npcId || quest.boardNpcId === npcId);

    // 1. Prioritize ready-to-turn-in quest
    for (const quest of npcQuests) {
      if (q.active[quest.id] && isQuestReady(player, quest)) {
        return { status: 'turnin', quest };
      }
    }
    // 2. Next, available quest to accept
    for (const quest of npcQuests) {
      if (canAcceptQuest(player, quest)) {
        return { status: 'available', quest };
      }
    }
    // 3. Next, active in-progress quest
    for (const quest of npcQuests) {
      if (q.active[quest.id]) {
        return { status: 'active', quest };
      }
    }
    return { status: null, quest: null };
  }

  function acceptQuest(player, questId) {
    const quest = questsById[questId];
    if (!quest) {
      return { ok: false, error: 'Missão não encontrada.' };
    }
    if (!canAcceptQuest(player, quest)) {
      return { ok: false, error: 'Você ainda não pode aceitar esta missão.' };
    }

    const q = ensureQuestStruct(player);
    const progress = {};
    for (const obj of quest.objetivos || []) {
      progress[obj.id] = obj.tipo === 'item' ? countItemInInventory(player, obj.itemId) : 0;
    }

    q.active[quest.id] = {
      acceptedAt: Date.now(),
      progress
    };

    return { ok: true, quest };
  }

  function onEnemyKilled(player, enemyTemplateId, { socket } = {}) {
    const q = ensureQuestStruct(player);
    let updated = false;

    for (const [questId, state] of Object.entries(q.active)) {
      const quest = questsById[questId];
      if (!quest) continue;
      if (!state.progress) state.progress = {};

      let questTouched = false;
      for (const obj of quest.objetivos || []) {
        if (obj.tipo === 'kill' && obj.enemyId === enemyTemplateId) {
          const prev = state.progress[obj.id] || 0;
          if (prev < obj.required) {
            state.progress[obj.id] = prev + 1;
            questTouched = true;
            updated = true;
            if (socket) {
              socket.emit('chat', {
                system: true,
                text: `[Missão: ${quest.nome}] ${obj.label}: ${state.progress[obj.id]}/${obj.required}`
              });
            }
          }
        }
        if (obj.tipo === 'item' && Array.isArray(obj.dropFromEnemies) && obj.dropFromEnemies.includes(enemyTemplateId)) {
          const currentQty = countItemInInventory(player, obj.itemId);
          if (currentQty < obj.required) {
            const added = inventorySystem.addItemToInventory(player, obj.itemId);
            if (added) {
              state.progress[obj.id] = currentQty + 1;
              questTouched = true;
              updated = true;
              if (socket) {
                const itemDef = itemsById[obj.itemId];
                socket.emit('chat', {
                  system: true,
                  text: `[Missão: ${quest.nome}] Coletado: ${itemDef ? itemDef.nome : obj.label} (${currentQty + 1}/${obj.required})`
                });
              }
            } else if (socket) {
              socket.emit('errorMsg', `Mochila cheia! Libere espaço para coletar ${obj.label}.`);
            }
          }
        }
      }

      // Special guaranteed quest item drop: Capitão do Naufrágio -> Pedra Oval Azul-Safira
      if (quest.id === 'quest_pedra_safira' && enemyTemplateId === 'capitao_naufragio') {
        if (countItemInInventory(player, 'pedra_oval_safira') === 0) {
          const added = inventorySystem.addItemToInventory(player, 'pedra_oval_safira');
          if (added) {
            state.progress.item_pedra = 1;
            questTouched = true;
            updated = true;
            if (socket) {
              socket.emit('chat', {
                system: true,
                text: 'Você recuperou o item de missão: Pedra Oval Azul-Safira! Leve-a a Mestre Torin em Porto Valenmar.'
              });
            }
          } else if (socket) {
            socket.emit('errorMsg', 'Mochila cheia! Libere espaço para coletar a Pedra Oval Azul-Safira.');
          }
        }
      }

      if (questTouched && isQuestReady(player, quest) && socket) {
        socket.emit('chat', {
          system: true,
          text: `[Missão Concluída] "${quest.nome}" está pronta para entrega!`
        });
      }
    }

    return updated;
  }

  function turnInQuest(player, questId, { grantXp, now = Date.now() }) {
    const quest = questsById[questId];
    if (!quest) {
      return { ok: false, error: 'Missão não encontrada.' };
    }
    const q = ensureQuestStruct(player);
    if (!q.active[quest.id]) {
      return { ok: false, error: 'Esta missão não está ativa.' };
    }
    if (!isQuestReady(player, quest)) {
      return { ok: false, error: 'Você ainda não completou todos os objetivos desta missão.' };
    }

    // Consume required quest items
    for (const obj of quest.objetivos || []) {
      if (obj.tipo === 'item') {
        let toRemove = obj.required;
        for (let i = player.inventory.length - 1; i >= 0 && toRemove > 0; i -= 1) {
          if (player.inventory[i] === obj.itemId) {
            player.inventory.splice(i, 1);
            toRemove -= 1;
          }
        }
      }
    }

    delete q.active[quest.id];
    if (!q.completed.includes(quest.id)) {
      q.completed.push(quest.id);
    }

    const rew = quest.recompensas || {};
    const grantedSummary = [];

    if (rew.xp) {
      grantXp(player, rew.xp, now);
      grantedSummary.push(`+${rew.xp} XP`);
    }

    if (rew.gold) {
      player.gold = (player.gold || 0) + rew.gold;
      grantedSummary.push(`+${rew.gold} Ouro`);
    }

    if (rew.reputation && typeof rew.reputation === 'object') {
      if (!player.reputation) player.reputation = {};
      for (const [faction, amount] of Object.entries(rew.reputation)) {
        player.reputation[faction] = (player.reputation[faction] || 0) + amount;
        grantedSummary.push(`+${amount} Reputação (${faction})`);
      }
    }

    let rewardItem = null;
    if (rew.classLevel3Gear) {
      const rewardItemId = LEVEL3_REWARD_BY_CLASS[player.classId] || 'anel_mare';
      rewardItem = itemsById[rewardItemId] || null;
      if (rewardItem) {
        inventorySystem.addItemToInventory(player, rewardItem.id);
        grantedSummary.push(rewardItem.nome);
      }
    }

    return {
      ok: true,
      quest,
      rewardItem,
      summary: grantedSummary.join(', ')
    };
  }

  return {
    LEVEL3_REWARD_BY_CLASS,
    ensureQuestStruct,
    getObjectiveCount,
    isQuestReady,
    canAcceptQuest,
    getNpcQuestContext,
    acceptQuest,
    onEnemyKilled,
    turnInQuest
  };
}

module.exports = {
  createQuestSystem
};
