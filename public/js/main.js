import { UIController } from './ui.js';
import { InputController } from './input.js';
import { GameRenderer } from './renderer.js';

const TOKEN_STORAGE_KEY = 'yggdrasil_jwt';

let socket = null;
let authToken = localStorage.getItem(TOKEN_STORAGE_KEY) || '';
let currentAccount = null;

const state = {
  myId: null,
  map: null,
  players: [],
  npcs: [],
  questsList: [],
  itemsById: {},
  worldAtlas: null,
  party: null,
  nearNpc: null,
  nearDoor: null,
  nearDownedAlly: null,
  enemies: [],
  projectiles: [],
  turrets: [],
  zones: [],
  sky: { id: 1, nome: 'Céu Claro dos Deuses' },
  devMode: {
    enabled: false,
    cursorX: 0,
    cursorY: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    dragRect: null,
    lastCopied: false
  },
  localInput: { up: false, down: false, left: false, right: false },
  localPred: { x: 0, y: 0, vx: 0, vy: 0, facing: Math.PI / 2, mapId: null, initialized: false },
  cursorWorld: { x: 0, y: 0, lastMovedAt: 0 },
  smoothEntities: new Map()
};

const renderer = new GameRenderer(document.getElementById('game-canvas'));

const ui = new UIController({
  onLogin: (creds) => handleAuth('/api/login', creds),
  onRegister: (creds) => handleAuth('/api/register', creds),
  onSelectCharacter: (char) => connectToWorld(char.id),
  onCreateCharacter: (data) => handleCreateCharacter(data),
  onGenerateVisual: (payload) =>
    apiRequest('/api/characters/generate-visual', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  onSwitchCharacter: () => switchCharacter(),
  onLogout: () => logout(),
  onSendChat: (text) => socket?.emit('chat', text),
  onEquipItem: (itemIndex) => socket?.emit('equipItem', { itemIndex }),
  onUnequipItem: (slot) => socket?.emit('unequipItem', { slot }),
  onUseConsumable: (itemIndex) => socket?.emit('useConsumable', { itemIndex }),
  onAssignHotbar: (slot, skillId) => socket?.emit('assignHotbar', { slot, skillId }),
  onAllocateStat: (stat) => socket?.emit('allocateStat', { stat }),
  onAcceptQuest: (questId) => socket?.emit('quest:accept', { questId }),
  onTurnInQuest: (questId, choiceId = null) => socket?.emit('quest:turnin', { questId, choiceId }),
  onPinQuest: (questId) => socket?.emit('quest:pin', { questId }),
  onPartyInvite: (payload) => socket?.emit('party:invite', payload),
  onPartyRespond: (inviteId, accept) => socket?.emit('party:respond', { inviteId, accept }),
  onPartyLeave: () => socket?.emit('party:leave'),
  onPartyKick: (targetSocketId) => socket?.emit('party:kick', { targetSocketId }),
  onPartyPromote: (targetSocketId) => socket?.emit('party:promote', { targetSocketId }),
  onShopBuy: (npcId, itemId) => socket?.emit('shop:buy', { npcId, itemId }),
  onShopSell: (npcId, itemIndex) => socket?.emit('shop:sell', { npcId, itemIndex }),
  onToggleShake: () => {
    const next = !renderer.isShakeEnabled();
    renderer.setShakeEnabled(next);
    return next;
  },
  isShakeEnabled: () => renderer.isShakeEnabled()
});

function computeCurrentAimAngle() {
  const me = getLocalPlayer();
  if (!me) return 0;
  const now = performance.now();
  // On PC, aim toward mouse cursor if moved within the last 6s; on mobile/keyboard-only, aim along facing
  if (state.cursorWorld.lastMovedAt > 0 && now - state.cursorWorld.lastMovedAt < 6000) {
    const px = state.localPred.initialized ? state.localPred.x : me.x;
    const py = state.localPred.initialized ? state.localPred.y : me.y;
    const dx = state.cursorWorld.x - px;
    const dy = state.cursorWorld.y - (py - 20);
    if (Math.hypot(dx, dy) > 12) {
      return Math.atan2(dy, dx);
    }
  }
  return state.localPred.initialized ? state.localPred.facing : (me.facing || 0);
}

const input = new InputController({
  onInputChange: (dirs) => {
    state.localInput = { ...dirs };
    socket?.emit('input', dirs);
  },
  onAttack: () => {
    const aimAngle = computeCurrentAimAngle();
    if (state.localPred.initialized) state.localPred.facing = aimAngle;
    socket?.emit('attack', { aimAngle });
  },
  onUseSkill: (slot) => {
    const aimAngle = computeCurrentAimAngle();
    if (state.localPred.initialized) state.localPred.facing = aimAngle;
    socket?.emit('useSkill', { slot, aimAngle });
  },
  onInteract: () => {
    if (state.nearDownedAlly) {
      socket?.emit('party:reviveStart', { targetSocketId: state.nearDownedAlly.id });
    } else if (state.nearNpc) {
      socket?.emit('npc:interact', { npcId: state.nearNpc.id });
    } else if (state.nearDoor) {
      socket?.emit('portal:interact', { portalId: state.nearDoor.id });
    }
  },
  onTogglePanel: (name) => ui.togglePanel(name),
  onEscape: () => {
    if (ui.activePanel) ui.closePanels();
    else ui.togglePanel('menu');
  },
  onToggleDevMode: () => toggleDevMode()
});

function toggleDevMode() {
  state.devMode.enabled = !state.devMode.enabled;
  state.devMode.dragging = false;
  state.devMode.dragRect = null;
  ui.showMapToast(state.devMode.enabled ? 'Modo Construtor de Mapas ATIVADO (F9)' : 'Modo Construtor DESATIVADO');
}

const gameCanvas = document.getElementById('game-canvas');
gameCanvas.addEventListener('pointermove', (e) => {
  if (!state.map) return;
  const pt = renderer.screenToWorld(e.clientX, e.clientY);
  if (e.pointerType !== 'touch') {
    state.cursorWorld.x = pt.x;
    state.cursorWorld.y = pt.y;
    state.cursorWorld.lastMovedAt = performance.now();
  }
  if (!state.devMode.enabled) return;
  state.devMode.cursorX = Math.max(0, Math.min(state.map.width, pt.x));
  state.devMode.cursorY = Math.max(0, Math.min(state.map.height, pt.y));
  if (state.devMode.dragging) {
    const x = Math.min(state.devMode.startX, state.devMode.cursorX);
    const y = Math.min(state.devMode.startY, state.devMode.cursorY);
    const w = Math.abs(state.devMode.cursorX - state.devMode.startX);
    const h = Math.abs(state.devMode.cursorY - state.devMode.startY);
    state.devMode.dragRect = { x, y, w, h };
  }
});

gameCanvas.addEventListener('pointerdown', (e) => {
  if (!state.map || e.button !== 0) return;
  const pt = renderer.screenToWorld(e.clientX, e.clientY);

  // Clicking another player on canvas invites them to party (when not in Dev Mode)
  if (!state.devMode.enabled) {
    if (!ui.activePanel) {
      for (const p of state.players || []) {
        if (p.id === state.myId) continue;
        if (Math.hypot(pt.x - p.x, pt.y - (p.y - 26)) <= 32) {
          socket?.emit('party:invite', { targetSocketId: p.id });
          return;
        }
      }
    }
    return;
  }

  state.devMode.dragging = true;
  state.devMode.startX = Math.max(0, Math.min(state.map.width, pt.x));
  state.devMode.startY = Math.max(0, Math.min(state.map.height, pt.y));
  state.devMode.dragRect = { x: state.devMode.startX, y: state.devMode.startY, w: 0, h: 0 };
});

window.addEventListener('pointerup', () => {
  if (!state.devMode.enabled || !state.devMode.dragging) return;
  state.devMode.dragging = false;
  const r = state.devMode.dragRect;
  if (r && r.w >= 6 && r.h >= 6) {
    const snippet = JSON.stringify({ x: r.x, y: r.y, w: r.w, h: r.h });
    navigator.clipboard?.writeText(snippet).catch(() => {});
    state.devMode.lastCopied = true;
    ui.showMapToast(`Collider copiado: ${snippet}`);
    setTimeout(() => { state.devMode.lastCopied = false; }, 2200);
  }
});

function getLocalPlayer() {
  return state.players.find((p) => p.id === state.myId) || null;
}

function syncHud() {
  ui.updateHud({
    player: getLocalPlayer(),
    map: state.map,
    sky: state.sky
  });
}

async function apiRequest(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const resp = await fetch(url, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error || 'Erro na requisição.');
    err.status = resp.status;
    throw err;
  }
  return data;
}

async function loadGameData() {
  try {
    const data = await apiRequest('/api/game-data', { headers: {} });
    state.questsList = data.quests || [];
    state.itemsById = Object.fromEntries((data.items || []).map((i) => [i.id, i]));
    state.worldAtlas = data.worldAtlas || null;
    ui.setGameData(data);
    if (data.currentSky) state.sky = data.currentSky;
  } catch (err) {
    console.error('Erro ao carregar dados do jogo:', err);
  }
}

async function handleAuth(endpoint, credentials) {
  try {
    const data = await apiRequest(endpoint, {
      method: 'POST',
      body: JSON.stringify(credentials)
    });
    authToken = data.token;
    currentAccount = data.account;
    localStorage.setItem(TOKEN_STORAGE_KEY, authToken);
    ui.setAuthError('');
    await openCharacterSelect();
  } catch (err) {
    ui.setAuthError(err.message);
  }
}

async function openCharacterSelect() {
  try {
    ui.setSelectError('');
    const data = await apiRequest('/api/characters');
    currentAccount = data.account;
    ui.setAccountName(currentAccount.username);
    ui.renderCharacterSlots(data.characters, data.maxSlots || 3);
    ui.setScreen('select');
  } catch (err) {
    if (err.status === 401) {
      logout('Sessão expirada. Faça login novamente.');
      return;
    }
    ui.setSelectError(err.message);
  }
}

async function handleCreateCharacter(payload) {
  try {
    const data = await apiRequest('/api/characters', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    ui.setCreatorError('');
    await openCharacterSelect();
    if (data.character && data.character.id) {
      connectToWorld(data.character.id);
    }
  } catch (err) {
    ui.setCreatorError(err.message);
  }
}

function disconnectSocket() {
  input.setEnabled(false);
  ui.closePanels();
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
  state.myId = null;
  state.map = null;
  state.players = [];
  state.npcs = [];
  state.nearNpc = null;
  state.nearDoor = null;
  ui.updateNearbyInteractable({ npc: null, door: null });
  state.enemies = [];
  state.projectiles = [];
  state.turrets = [];
  state.zones = [];
}

function connectToWorld(characterId) {
  disconnectSocket();
  ui.clearChat();
  ui.setSelectError('');

  socket = window.io({
    auth: {
      token: authToken,
      characterId
    }
  });

  socket.on('connect_error', (err) => {
    const msg = err?.message || 'Falha ao conectar ao mundo.';
    disconnectSocket();
    ui.setScreen('select');
    ui.setSelectError(msg);
  });

  socket.on('enterWorld', ({ map, player, players, npcs, sky }) => {
    state.myId = player.id;
    state.map = map;
    state.players = players || [player];
    state.npcs = npcs || [];
    state.nearNpc = null;
    state.enemies = [];
    state.projectiles = [];
    state.turrets = [];
    state.zones = [];
    state.localPred.initialized = false;
    state.smoothEntities.clear();
    if (sky) state.sky = sky;

    ui.setScreen('game');
    input.setEnabled(true);
    renderer.resize();
    syncHud();
    ui.updatePartyState(state.party, state.players, state.myId, map.id);
    ui.showMapToast(`${map.nome} · ${map.safeZone ? 'Zona Segura' : 'Zona de Aventura'}`);
  });

  socket.on('mapChanged', ({ map, player, players, npcs, sky }) => {
    ui.triggerSceneFade();
    state.myId = player.id;
    state.map = map;
    state.players = players || [player];
    state.npcs = npcs || [];
    state.nearNpc = null;
    state.nearDoor = null;
    state.nearDownedAlly = null;
    ui.updateNearbyInteractable({ npc: null, door: null, downedAlly: null });
    ui.closePanels();
    state.enemies = [];
    state.projectiles = [];
    state.turrets = [];
    state.zones = [];
    state.localPred.initialized = false;
    state.smoothEntities.clear();
    if (sky) state.sky = sky;

    syncHud();
    ui.updatePartyState(state.party, state.players, state.myId, map.id);
    ui.showMapToast(`${map.nome} · ${map.safeZone ? 'Zona Segura' : 'Zona de Aventura'}`);
  });

  socket.on('npc:dialogue', (payload) => {
    ui.openNpcDialogue(payload);
  });

  socket.on('mapState', ({ mapId, sky, players, enemies, projectiles, turrets, zones }) => {
    if (!state.map || state.map.id !== mapId) return;
    state.players = players || [];
    ui.playersInMap = state.players;
    ui.mySocketId = state.myId;
    ui.currentMapId = mapId;
    state.enemies = enemies || [];
    state.projectiles = projectiles || [];
    state.turrets = turrets || [];
    state.zones = zones || [];
    if (sky) state.sky = sky;
    syncHud();
  });

  socket.on('playerSync', (updatedPlayer) => {
    const idx = state.players.findIndex((p) => p.id === updatedPlayer.id);
    if (idx >= 0) state.players[idx] = updatedPlayer;
    else state.players.push(updatedPlayer);
    syncHud();
    ui.renderActivePanel();
  });

  socket.on('player:appearanceUpdated', ({ playerId, characterId, appearance }) => {
    if (!appearance) return;
    for (const p of state.players || []) {
      if (p.id === playerId || (characterId && p.characterId === characterId)) {
        p.appearance = { ...(p.appearance || {}), ...appearance };
      }
    }
    if (playerId === state.myId) {
      syncHud();
    }
  });

  socket.on('vfx', (effect) => renderer.addVfx(effect));
  socket.on('floatingText', (ft) => renderer.addFloatingText(ft));

  socket.on('skyChange', (sky) => {
    state.sky = sky;
    if (sky.id === 3) renderer.triggerLightningFlash();
    syncHud();
  });

  socket.on('errorMsg', (msg) => ui.showErrorToast(msg));
  socket.on('chat', (msg) => ui.appendChat(msg));
  socket.on('devMode:toggle', () => toggleDevMode());

  socket.on('party:update', (partyData) => {
    state.party = partyData || null;
    ui.updatePartyState(state.party, state.players, state.myId, state.map ? state.map.id : null);
  });

  socket.on('party:invited', (invite) => {
    ui.showPartyInvite(invite);
  });

  socket.on('party:inviteExpired', ({ inviteId }) => {
    ui.hidePartyInvite(inviteId);
  });

  socket.on('forceLogout', (reason) => {
    logout(reason || 'Sessão encerrada.');
  });
}

async function switchCharacter() {
  state.party = null;
  ui.updatePartyState(null, [], null, null);
  disconnectSocket();
  await openCharacterSelect();
}

function logout(message = '') {
  state.party = null;
  ui.updatePartyState(null, [], null, null);
  disconnectSocket();
  authToken = '';
  currentAccount = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  ui.setScreen('auth');
  ui.setAuthError(message);
}

let lastFrame = performance.now();
function updateNearbyNpc() {
  const me = getLocalPlayer();
  if (!me) {
    if (state.nearNpc || state.nearDoor || state.nearDownedAlly) {
      state.nearNpc = null;
      state.nearDoor = null;
      state.nearDownedAlly = null;
      ui.updateNearbyInteractable({ npc: null, door: null, downedAlly: null });
    }
    return;
  }

  let closestDowned = null;
  let bestDownedDist = 110;
  if (!me.dead && !me.downed && me.partyId) {
    for (const p of state.players || []) {
      if (p.id === me.id || !p.downed || p.partyId !== me.partyId) continue;
      const dist = Math.hypot(me.x - p.x, me.y - p.y);
      if (dist <= bestDownedDist) {
        bestDownedDist = dist;
        closestDowned = p;
      }
    }
  }

  let closestNpc = null;
  let bestNpcDist = 104;
  for (const npc of state.npcs || []) {
    const dist = Math.hypot(me.x - npc.x, me.y - npc.y);
    if (dist <= bestNpcDist) {
      bestNpcDist = dist;
      closestNpc = npc;
    }
  }

  let closestDoor = null;
  let bestDoorDist = 92;
  for (const portal of (state.map && state.map.portals) || []) {
    if (portal.type !== 'door') continue;
    const cx = portal.x + portal.w / 2;
    const cy = portal.y + portal.h / 2;
    const dist = Math.hypot(me.x - cx, me.y - cy);
    if (dist <= bestDoorDist) {
      bestDoorDist = dist;
      closestDoor = portal;
    }
  }

  const prevNpcId = state.nearNpc ? state.nearNpc.id : null;
  const nextNpcId = closestNpc ? closestNpc.id : null;
  const prevDoorId = state.nearDoor ? state.nearDoor.id : null;
  const nextDoorId = closestDoor ? closestDoor.id : null;
  const prevDownedId = state.nearDownedAlly ? state.nearDownedAlly.id : null;
  const nextDownedId = closestDowned ? closestDowned.id : null;

  if (prevNpcId !== nextNpcId || prevDoorId !== nextDoorId || prevDownedId !== nextDownedId) {
    state.nearDownedAlly = closestDowned;
    state.nearNpc = closestNpc;
    state.nearDoor = closestDoor;
    ui.updateNearbyInteractable({ npc: closestNpc, door: closestDoor, downedAlly: closestDowned });
  }
}

function clientPointWalkable(map, x, y, r = 15) {
  if (!map) return true;
  if (x < r || y < r || x > map.width - r || y > map.height - r) return false;
  for (const col of map.colliders || []) {
    const nx = Math.max(col.x, Math.min(x, col.x + col.w));
    const ny = Math.max(col.y, Math.min(y, col.y + col.h));
    const dx = x - nx;
    const dy = y - ny;
    if (dx * dx + dy * dy < (r * 0.85) * (r * 0.85)) return false;
  }
  return true;
}

function buildSmoothedEntities(dt) {
  const me = getLocalPlayer();
  const map = state.map;

  // 1. Local 60 FPS prediction with ~60ms accel/decel & gentle server reconciliation
  if (me && map) {
    const pred = state.localPred;
    if (!pred.initialized || pred.mapId !== map.id || Math.hypot(me.x - pred.x, me.y - pred.y) > 140) {
      pred.x = me.x;
      pred.y = me.y;
      pred.vx = 0;
      pred.vy = 0;
      pred.facing = me.facing || Math.PI / 2;
      pred.mapId = map.id;
      pred.initialized = true;
    } else if (!me.dead && !me.downed) {
      let ix = 0;
      let iy = 0;
      if (state.localInput.left) ix -= 1;
      if (state.localInput.right) ix += 1;
      if (state.localInput.up) iy -= 1;
      if (state.localInput.down) iy += 1;
      const len = Math.hypot(ix, iy);
      const speed = (me.stats && me.stats.speed) || 168;
      const targetVx = len > 0 ? (ix / len) * speed : 0;
      const targetVy = len > 0 ? (iy / len) * speed : 0;

      // Crisp ~60ms acceleration / deceleration curve
      const accelFactor = 1 - Math.exp(-dt / 0.06);
      pred.vx += (targetVx - pred.vx) * accelFactor;
      pred.vy += (targetVy - pred.vy) * accelFactor;
      if (Math.hypot(pred.vx, pred.vy) < 1.5 && len === 0) {
        pred.vx = 0;
        pred.vy = 0;
      }

      if (pred.vx !== 0 && clientPointWalkable(map, pred.x + pred.vx * dt, pred.y)) {
        pred.x += pred.vx * dt;
      }
      if (pred.vy !== 0 && clientPointWalkable(map, pred.x, pred.y + pred.vy * dt)) {
        pred.y += pred.vy * dt;
      }
      if (len > 0) {
        pred.facing = Math.atan2(iy, ix);
      }

      // Smooth reconciliation toward authoritative server position (zero snap jitter!)
      const reconAlpha = 1 - Math.exp(-dt / 0.095);
      pred.x += (me.x - pred.x) * reconAlpha;
      pred.y += (me.y - pred.y) * reconAlpha;
    } else {
      pred.vx = 0;
      pred.vy = 0;
      pred.x += (me.x - pred.x) * Math.min(1, dt * 12);
      pred.y += (me.y - pred.y) * Math.min(1, dt * 12);
    }
  }

  // 2. Smooth 60 FPS interpolation (~120ms lerp) for remote players & enemies
  const lerpAlpha = 1 - Math.exp(-dt / 0.12);
  const activeKeys = new Set();

  const smoothPlayers = (state.players || []).map((p) => {
    if (p.id === state.myId && state.localPred.initialized) {
      return {
        ...p,
        x: state.localPred.x,
        y: state.localPred.y,
        facing: p.swingMs > 0 ? (p.aimAngle ?? p.facing) : state.localPred.facing
      };
    }
    const key = `p:${p.id}`;
    activeKeys.add(key);
    let rec = state.smoothEntities.get(key);
    if (!rec || Math.hypot(p.x - rec.x, p.y - rec.y) > 180) {
      rec = { x: p.x, y: p.y };
      state.smoothEntities.set(key, rec);
    } else {
      rec.x += (p.x - rec.x) * lerpAlpha;
      rec.y += (p.y - rec.y) * lerpAlpha;
    }
    return { ...p, x: rec.x, y: rec.y };
  });

  const smoothEnemies = (state.enemies || []).map((e) => {
    const key = `e:${e.id}`;
    activeKeys.add(key);
    let rec = state.smoothEntities.get(key);
    if (!rec || !e.alive || Math.hypot(e.x - rec.x, e.y - rec.y) > 180) {
      rec = { x: e.x, y: e.y };
      state.smoothEntities.set(key, rec);
    } else {
      rec.x += (e.x - rec.x) * lerpAlpha;
      rec.y += (e.y - rec.y) * lerpAlpha;
    }
    return { ...e, x: rec.x, y: rec.y };
  });

  for (const key of state.smoothEntities.keys()) {
    if (!activeKeys.has(key)) state.smoothEntities.delete(key);
  }

  const smoothMe = smoothPlayers.find((p) => p.id === state.myId) || me;
  return { smoothPlayers, smoothEnemies, smoothMe };
}

function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  updateNearbyNpc();
  const { smoothPlayers, smoothEnemies, smoothMe } = buildSmoothedEntities(dt);

  renderer.render({
    map: state.map,
    players: smoothPlayers,
    npcs: state.npcs,
    localPlayer: smoothMe,
    questsList: state.questsList,
    itemsById: state.itemsById,
    worldAtlas: state.worldAtlas,
    party: state.party,
    nearNpcId: state.nearNpc ? state.nearNpc.id : null,
    enemies: smoothEnemies,
    projectiles: state.projectiles,
    turrets: state.turrets,
    zones: state.zones,
    myId: state.myId,
    sky: state.sky,
    devMode: state.devMode,
    dt,
    now
  });

  requestAnimationFrame(loop);
}

async function init() {
  await loadGameData();
  if (authToken) {
    await openCharacterSelect();
  } else {
    ui.setScreen('auth');
  }
  requestAnimationFrame(loop);
}

init();
