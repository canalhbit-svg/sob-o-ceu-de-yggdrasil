'use strict';

const SHOP_INTERACT_RADIUS = 140;

function createShopSystem({ npcsById, itemsById, inventorySystem }) {
  function validateShopAccess(player, npcId) {
    const npc = npcsById[npcId];
    if (!npc || npc.role !== 'shop') {
      return { ok: false, error: 'Este NPC não possui loja.' };
    }
    if (player.mapId !== npc.mapId) {
      return { ok: false, error: 'Você precisa estar no mesmo mapa da mercadora.' };
    }
    const dist = Math.hypot(player.x - npc.x, player.y - npc.y);
    if (dist > SHOP_INTERACT_RADIUS) {
      return { ok: false, error: `Aproxime-se de ${npc.nome} para negociar.` };
    }
    return { ok: true, npc };
  }

  function buyItem(player, npcId, itemId) {
    const access = validateShopAccess(player, npcId);
    if (!access.ok) return access;

    const { npc } = access;
    if (!Array.isArray(npc.shopItems) || !npc.shopItems.includes(itemId)) {
      return { ok: false, error: 'Item indisponível nesta loja.' };
    }

    const item = itemsById[itemId];
    if (!item) {
      return { ok: false, error: 'Item não encontrado.' };
    }

    const price = Math.max(1, Number(item.valorOuro) || 10);
    if ((player.gold || 0) < price) {
      return { ok: false, error: `Ouro insuficiente! ${item.nome} custa ${price} Ouro (você tem ${player.gold || 0}).` };
    }

    const added = inventorySystem.addItemToInventory(player, item.id);
    if (!added) {
      return { ok: false, error: 'Sua mochila está cheia! Venda ou use itens antes de comprar.' };
    }

    player.gold -= price;
    return { ok: true, item, price };
  }

  function sellItem(player, npcId, itemIndex) {
    const access = validateShopAccess(player, npcId);
    if (!access.ok) return access;

    const idx = Number(itemIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx >= (player.inventory || []).length) {
      return { ok: false, error: 'Item inválido na mochila.' };
    }

    const itemId = player.inventory[idx];
    const item = itemsById[itemId];
    if (!item) {
      return { ok: false, error: 'Item não encontrado.' };
    }

    if (item.tipo === 'quest') {
      return { ok: false, error: `${item.nome} é um item de missão e não pode ser vendido.` };
    }

    const sellPrice = Math.max(1, Math.floor((Number(item.valorOuro) || 0) * 0.5));
    player.inventory.splice(idx, 1);
    player.gold = (player.gold || 0) + sellPrice;

    return { ok: true, item, sellPrice };
  }

  return {
    buyItem,
    sellItem
  };
}

module.exports = {
  createShopSystem
};
