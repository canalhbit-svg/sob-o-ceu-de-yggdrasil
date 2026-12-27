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
  enemies: [],
  projectiles: [],
  turrets: [],
  zones: [],
  sky: { id: 1, nome: 'Céu Claro dos Deuses' }
};

const renderer = new GameRenderer(document.getElementById('game-canvas'));

const ui = new UIController({
  onLogin: (creds) => handleAuth('/api/login', creds),
  onRegister: (creds) => handleAuth('/api/register', creds),
  onSelectCharacter: (char) => connectToWorld(char.id),
  onCreateCharacter: (data) => handleCreateCharacter(data),
  onSwitchCharacter: () => switchCharacter(),
  onLogout: () => logout(),
  onSendChat: (text) => socket?.emit('chat', text),
  onEquipItem: (itemIndex) => socket?.emit('equipItem', { itemIndex }),
  onUnequipItem: (slot) => socket?.emit('unequipItem', { slot }),
  onUseConsumable: (itemIndex) => socket?.emit('useConsumable', { itemIndex }),
  onAssignHotbar: (slot, skillId) => socket?.emit('assignHotbar', { slot, skillId }),
  onAllocateStat: (stat) => socket?.emit('allocateStat', { stat })
});

const input = new InputController({
  onInputChange: (dirs) => socket?.emit('input', dirs),
  onAttack: () => socket?.emit('attack'),
  onUseSkill: (slot) => socket?.emit('useSkill', { slot }),
  onTogglePanel: (name) => ui.togglePanel(name),
  onClosePanels: () => ui.closePanels()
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

  socket.on('enterWorld', ({ map, player, players, sky }) => {
    state.myId = player.id;
    state.map = map;
    state.players = players || [player];
    state.enemies = [];
    state.projectiles = [];
    state.turrets = [];
    state.zones = [];
    if (sky) state.sky = sky;

    ui.setScreen('game');
    input.setEnabled(true);
    renderer.resize();
    syncHud();
    ui.showMapToast(`${map.nome} · ${map.safeZone ? 'Zona Segura' : 'Zona de Aventura'}`);
  });

  socket.on('mapChanged', ({ map, player, players, sky }) => {
    state.myId = player.id;
    state.map = map;
    state.players = players || [player];
    state.enemies = [];
    state.projectiles = [];
    state.turrets = [];
    state.zones = [];
    if (sky) state.sky = sky;

    syncHud();
    ui.showMapToast(`${map.nome} · ${map.safeZone ? 'Zona Segura' : 'Zona de Aventura'}`);
  });

  socket.on('mapState', ({ mapId, sky, players, enemies, projectiles, turrets, zones }) => {
    if (!state.map || state.map.id !== mapId) return;
    state.players = players || [];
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

  socket.on('vfx', (effect) => renderer.addVfx(effect));
  socket.on('floatingText', (ft) => renderer.addFloatingText(ft));

  socket.on('skyChange', (sky) => {
    state.sky = sky;
    if (sky.id === 3) renderer.triggerLightningFlash();
    syncHud();
  });

  socket.on('errorMsg', (msg) => ui.showErrorToast(msg));
  socket.on('chat', (msg) => ui.appendChat(msg));

  socket.on('forceLogout', (reason) => {
    logout(reason || 'Sessão encerrada.');
  });
}

async function switchCharacter() {
  disconnectSocket();
  await openCharacterSelect();
}

function logout(message = '') {
  disconnectSocket();
  authToken = '';
  currentAccount = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  ui.setScreen('auth');
  ui.setAuthError(message);
}

let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  renderer.render({
    map: state.map,
    players: state.players,
    enemies: state.enemies,
    projectiles: state.projectiles,
    turrets: state.turrets,
    zones: state.zones,
    myId: state.myId,
    sky: state.sky,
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
