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
      player.quests = { active: {}, completed: [], choices: {}, titles: [], pinnedQuestId: null };
    }
    if (!player.quests.active || typeof player.quests.active !== 'object') {
      player.quests.active = {};
    }
    if (!Array.isArray(player.quests.completed)) {
      player.quests.completed = [];
    }
    if (!player.quests.choices || typeof player.quests.choices !== 'object') {
      player.quests.choices = {};
    }
    if (!Array.isArray(player.quests.titles)) {
      player.quests.titles = [];
    }
    return player.quests;
  }

  function grantTitle(player, title) {
    if (!title || typeof title !== 'string') return false;
    const q = ensureQuestStruct(player);
    if (!q.titles.includes(title)) {
      q.titles.push(title);
      q.activeTitle = title;
      return true;
    }
    return false;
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

  function getPrereqId(quest) {
    return quest.prerequisiteQuestId || quest.prereqQuestId || null;
  }

  function canAcceptQuest(player, quest) {
    const q = ensureQuestStruct(player);
    if (!quest.repeatable && q.completed.includes(quest.id)) return false;
    if (q.active[quest.id]) return false;
    const prereq = getPrereqId(quest);
    if (prereq && !q.completed.includes(prereq)) return false;
    return true;
  }

  function sortMainFirst(list) {
    return [...list].sort((a, b) => {
      const aMain = a.category === 'main' ? 0 : 1;
      const bMain = b.category === 'main' ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return (a.recommendedLevel || 1) - (b.recommendedLevel || 1);
    });
  }

  function getNpcQuestContext(player, npcId) {
    const q = ensureQuestStruct(player);
    const npcQuests = sortMainFirst(
      questsList.filter((quest) => quest.npcId === npcId || quest.boardNpcId === npcId)
    );

    for (const quest of npcQuests) {
      if (q.active[quest.id] && isQuestReady(player, quest)) {
        return { status: 'turnin', quest };
      }
    }
    for (const quest of npcQuests) {
      if (canAcceptQuest(player, quest)) {
        return { status: 'available', quest };
      }
    }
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
    if (!q.pinnedQuestId || quest.category === 'main') {
      q.pinnedQuestId = quest.id;
    }

    return { ok: true, quest };
  }

  function pinQuest(player, questId) {
    const q = ensureQuestStruct(player);
    if (!questId) {
      q.pinnedQuestId = null;
      return { ok: true };
    }
    if (!q.active[questId]) {
      return { ok: false, error: 'Aceite a missão antes de fixá-la no HUD.' };
    }
    q.pinnedQuestId = questId;
    return { ok: true, pinnedQuestId: questId };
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

  function turnInQuest(player, questId, { grantXp, choiceId = null, now = Date.now() }) {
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

    let chosenOption = null;
    if (Array.isArray(quest.choices) && quest.choices.length > 0) {
      chosenOption = quest.choices.find((c) => c.id === choiceId) || null;
      if (!chosenOption) {
        return { ok: false, error: 'Escolha uma das decisões disponíveis para concluir esta missão.' };
      }
      q.choices[quest.id] = chosenOption.id;
    }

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
    if (q.pinnedQuestId === quest.id) {
      const remaining = Object.keys(q.active);
      q.pinnedQuestId = remaining[0] || null;
    }
    if (!q.completed.includes(quest.id)) {
      q.completed.push(quest.id);
    }

    const rew = quest.recompensas || {};
    const grantedSummary = [];

    const totalXp = (rew.xp || 0) + (chosenOption && chosenOption.bonusXp ? chosenOption.bonusXp : 0);
    if (totalXp > 0) {
      grantXp(player, totalXp, now);
      grantedSummary.push(`+${totalXp} XP`);
    }

    const totalGold = (rew.gold || 0) + (chosenOption && chosenOption.bonusGold ? chosenOption.bonusGold : 0);
    if (totalGold > 0) {
      player.gold = (player.gold || 0) + totalGold;
      grantedSummary.push(`+${totalGold} Ouro`);
    }

    const repMerged = { ...(rew.reputation || {}) };
    if (chosenOption && chosenOption.bonusReputation) {
      for (const [fac, val] of Object.entries(chosenOption.bonusReputation)) {
        repMerged[fac] = (repMerged[fac] || 0) + val;
      }
    }
    if (Object.keys(repMerged).length > 0) {
      if (!player.reputation) player.reputation = {};
      for (const [faction, amount] of Object.entries(repMerged)) {
        player.reputation[faction] = (player.reputation[faction] || 0) + amount;
        grantedSummary.push(`+${amount} Rep. (${faction})`);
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

    const earnedTitle = (chosenOption && chosenOption.title) || rew.title || null;
    if (earnedTitle && grantTitle(player, earnedTitle)) {
      grantedSummary.push(`Título: "${earnedTitle}"`);
    }

    return {
      ok: true,
      quest,
      choice: chosenOption,
      rewardItem,
      summary: grantedSummary.join(', ')
    };
  }

  return {
    LEVEL3_REWARD_BY_CLASS,
    ensureQuestStruct,
    grantTitle,
    getObjectiveCount,
    isQuestReady,
    canAcceptQuest,
    getNpcQuestContext,
    acceptQuest,
    pinQuest,
    onEnemyKilled,
    turnInQuest
  };
}

module.exports = {
  createQuestSystem
};
