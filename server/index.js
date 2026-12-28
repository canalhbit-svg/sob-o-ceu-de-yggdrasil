'use strict';

require('dotenv').config();

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const { Server } = require('socket.io');

const database = require('./database');
const MapsManager = require('./mapsManager');
const { createInventorySystem } = require('./inventory');
const { createCombatSystem } = require('./combat');
const { createQuestSystem } = require('./quests');
const { createShopSystem } = require('./shop');
const { PartyManager, MAX_PARTY_SIZE } = require('./partyManager');
const { WorldEngine, xpForNextLevel } = require('./world');
const visualGenerator = require('./visualGenerator');
const { generateCharacterSpritesheet } = require('./spritesheetFactory');

const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'yggdrasil_dev_secret_troque_no_env';
const MAX_CHARACTERS_PER_ACCOUNT = 3;
const AUTO_SAVE_MS = 30000;
const PLAYER_RADIUS = 15;

const SKY_STATES = {
  1: { id: 1, nome: 'Céu Claro dos Deuses' },
  2: { id: 2, nome: 'Primeiros Sinais Sombrios' },
  3: { id: 3, nome: 'Tempestade no Cume' }
};

function loadDataJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', filename), 'utf8'));
}

const CLASSES = loadDataJson('classes.json');
const RACES = loadDataJson('races.json');
const BACKGROUNDS = loadDataJson('backgrounds.json');
const ITEMS = loadDataJson('items.json');
const SKILLS = loadDataJson('skills.json');
const ENEMIES = loadDataJson('enemies.json');
const NPCS = loadDataJson('npcs.json');
const QUESTS = loadDataJson('quests.json');
const WORLD_ATLAS = loadDataJson('world_atlas.json');
const APPEARANCE_OPTIONS = loadDataJson('appearance_options.json');

const CLASSES_BY_ID = Object.fromEntries(CLASSES.map((c) => [c.id, c]));
const RACES_BY_ID = Object.fromEntries(RACES.map((r) => [r.id, r]));
const BACKGROUNDS_BY_ID = Object.fromEntries(BACKGROUNDS.map((b) => [b.id, b]));
const ITEMS_BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
const SKILLS_BY_ID = Object.fromEntries(SKILLS.map((s) => [s.id, s]));
const ENEMIES_BY_ID = Object.fromEntries(ENEMIES.map((e) => [e.id, e]));
const NPCS_BY_ID = Object.fromEntries(NPCS.map((n) => [n.id, n]));
const QUESTS_BY_ID = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

const mapsManager = new MapsManager();

const inventorySystem = createInventorySystem({
  itemsById: ITEMS_BY_ID,
  classesById: CLASSES_BY_ID,
  racesById: RACES_BY_ID
});

const combatSystem = createCombatSystem({
  itemsById: ITEMS_BY_ID,
  skillsById: SKILLS_BY_ID,
  skillsList: SKILLS,
  classesById: CLASSES_BY_ID
});

const questSystem = createQuestSystem({
  questsList: QUESTS,
  questsById: QUESTS_BY_ID,
  itemsById: ITEMS_BY_ID,
  inventorySystem
});

const shopSystem = createShopSystem({
  npcsById: NPCS_BY_ID,
  itemsById: ITEMS_BY_ID,
  inventorySystem
});

function getNpcsInMap(mapId) {
  return NPCS.filter((n) => n.mapId === mapId);
}

let skyStateId = 1;
const activePlayers = new Map(); // socket.id -> runtime player
const accountSocketMap = new Map(); // account.id -> socket.id

function currentSky() {
  return SKY_STATES[skyStateId];
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function cleanText(raw, maxLen) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function emptyInput() {
  return { up: false, down: false, left: false, right: false };
}

function computeAttributes(background) {
  const attrs = { FOR: 10, DES: 10, CON: 10, INT: 10, SAB: 10, CAR: 10 };
  if (background && background.bonus) {
    for (const [k, v] of Object.entries(background.bonus)) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) {
        attrs[k] += v;
      }
    }
  }
  return attrs;
}

function signToken(account) {
  return jwt.sign(
    { accountId: account.id, username: account.username },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function requireJwt(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Token de autenticação ausente.' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.account = { id: decoded.accountId, username: decoded.username };
    return next();
  } catch {
    return res.status(401).json({ error: 'Sessão expirada ou token inválido. Faça login novamente.' });
  }
}

function enrichCharacterSummary(char) {
  const cls = CLASSES_BY_ID[char.classId] || CLASSES[0];
  const race = RACES_BY_ID[char.raceId] || RACES[0];
  const map = mapsManager.getMap(char.mapId);
  return {
    ...char,
    className: cls.nome,
    classColor: cls.cor,
    raceName: race.nome,
    mapName: map.nome
  };
}

function createRuntimePlayer(socketId, character) {
  const cls = CLASSES_BY_ID[character.classId] || CLASSES[0];
  const race = RACES_BY_ID[character.raceId] || RACES[0];
  const background = BACKGROUNDS_BY_ID[character.backgroundId] || BACKGROUNDS[0];
  const map = mapsManager.getMap(character.mapId);

  const validPos = mapsManager.isWalkable(map.id, character.x, character.y, PLAYER_RADIUS);
  const x = validPos ? character.x : map.spawn.x;
  const y = validPos ? character.y : map.spawn.y;

  const runtime = {
    socketId,
    characterId: character.id,
    accountId: character.accountId,
    name: character.name,
    raceId: race.id,
    raceName: race.nome,
    classId: cls.id,
    className: cls.nome,
    backgroundId: background.id,
    backgroundName: background.nome,
    subclass: character.subclass || null,
    color: cls.cor,
    level: character.level,
    xp: character.xp,
    gold: character.gold,
    hp: character.hp,
    maxHp: character.maxHp,
    mp: character.mp,
    maxMp: character.maxMp,
    statPoints: character.statPoints || 0,
    mapId: map.id,
    x,
    y,
    facing: Math.PI / 2,
    dead: false,
    downed: false,
    downedUntil: 0,
    revivingTargetId: null,
    reviveStartAt: 0,
    reviveDoneAt: 0,
    respawnAt: 0,
    invulnUntil: 0,
    attributes: character.attributes,
    inventory: Array.isArray(character.inventory) ? [...character.inventory] : [],
    equipment: database.normalizeEquipment(character.equipment),
    reputation: character.reputation,
    learnedSkills: Array.isArray(character.learnedSkills) ? [...character.learnedSkills] : [],
    hotbar: database.normalizeHotbar(character.hotbar),
    quests: database.normalizeQuests(character.quests),
    appearance: database.normalizeAppearance(character.appearance),
    stats: null,
    input: emptyInput(),
    buffs: {},
    skillCooldowns: {},
    nextBasicAttackAt: 0,
    swingUntil: 0,
    portalCooldownUntil: 0,
    lastChatAt: 0
  };

  const starterAdded = inventorySystem.ensureStarterLoadout(runtime);
  inventorySystem.recalculatePlayerStats(runtime);
  const newlyUnlocked = combatSystem.syncUnlockedSkills(runtime);

  let hotbarUpdated = false;
  if (runtime.hotbar.every((s) => !s) && runtime.learnedSkills.length > 0) {
    runtime.hotbar[0] = runtime.learnedSkills[0];
    hotbarUpdated = true;
  }

  if (starterAdded || newlyUnlocked.length > 0 || hotbarUpdated) {
    runtime._needsInitialSave = true;
  }

  return runtime;
}

function serializePlayer(p, now = Date.now()) {
  const cooldowns = {};
  for (const skillId of p.hotbar || []) {
    if (!skillId) continue;
    const readyAt = (p.skillCooldowns && p.skillCooldowns[skillId]) || 0;
    cooldowns[skillId] = Math.max(0, readyAt - now);
  }

  const hasBuff = Object.values(p.buffs || {}).some((b) => b && b.until > now);

  return {
    id: p.socketId,
    characterId: p.characterId,
    name: p.name,
    raceId: p.raceId,
    raceName: p.raceName,
    classId: p.classId,
    className: p.className,
    backgroundId: p.backgroundId,
    backgroundName: p.backgroundName,
    subclass: p.subclass,
    color: p.color,
    level: p.level,
    xp: p.xp,
    xpToNext: xpForNextLevel(p.level),
    gold: p.gold,
    hp: Math.round(p.hp),
    maxHp: Math.round(p.maxHp),
    mp: Math.round(p.mp),
    maxMp: Math.round(p.maxMp),
    statPoints: p.statPoints || 0,
    mapId: p.mapId,
    x: round1(p.x),
    y: round1(p.y),
    facing: round1(p.facing),
    aimAngle: round1(typeof p.aimAngle === 'number' ? p.aimAngle : p.facing),
    actionKind: p.actionKind || 'attack',
    dead: Boolean(p.dead),
    downed: Boolean(p.downed),
    downedMs: p.downed ? Math.max(0, (p.downedUntil || 0) - now) : 0,
    reviveProgress:
      p.revivingTargetId && p.reviveDoneAt > p.reviveStartAt
        ? Math.max(0, Math.min(1, (now - p.reviveStartAt) / (p.reviveDoneAt - p.reviveStartAt)))
        : 0,
    partyId: partyManager ? partyManager.getPartyId(p.socketId) : null,
    respawnMs: p.dead ? Math.max(0, p.respawnAt - now) : 0,
    swingMs: Math.max(0, (p.swingUntil || 0) - now),
    buffed: hasBuff,
    attributes: p.attributes,
    effectiveAttributes: p.stats ? p.stats.effectiveAttributes : p.attributes,
    stats: p.stats
      ? {
          atk: p.stats.atk,
          def: p.stats.def,
          speed: p.stats.speed,
          critChance: p.stats.critChance
        }
      : { atk: 12, def: 0, speed: 168, critChance: 0.1 },
    inventory: p.inventory,
    equipment: p.equipment,
    reputation: p.reputation,
    learnedSkills: p.learnedSkills,
    hotbar: p.hotbar,
    quests: p.quests,
    appearance: p.appearance,
    cooldowns
  };
}

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ================= REST API =================
app.get('/api/game-data', (_req, res) => {
  res.json({
    classes: CLASSES,
    races: RACES,
    backgrounds: BACKGROUNDS,
    items: ITEMS,
    skills: SKILLS,
    npcs: NPCS,
    quests: QUESTS,
    worldAtlas: WORLD_ATLAS,
    appearanceOptions: APPEARANCE_OPTIONS,
    skyStates: SKY_STATES,
    currentSky: currentSky()
  });
});

app.post('/api/register', async (req, res) => {
  try {
    const username = cleanText(req.body && req.body.username, 20);
    const password = String((req.body && req.body.password) || '');

    if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(username)) {
      return res.status(400).json({
        error: 'Usuário deve ter 3 a 20 caracteres (letras, números, _, . ou -).'
      });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'A senha deve ter pelo menos 4 caracteres.' });
    }

    const existing = await database.findAccountByUsername(username);
    if (existing) {
      return res.status(409).json({ error: 'Esse nome de usuário já está cadastrado.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const account = await database.createAccount(username, passwordHash);
    const token = signToken(account);

    return res.status(201).json({
      token,
      account: { id: account.id, username: account.username }
    });
  } catch (err) {
    console.error('Erro em POST /api/register:', err.message);
    return res.status(500).json({ error: 'Falha ao criar conta no banco de dados.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const username = cleanText(req.body && req.body.username, 20);
    const password = String((req.body && req.body.password) || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }

    const account = await database.findAccountByUsername(username);
    if (!account) {
      return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    }

    const ok = await bcrypt.compare(password, account.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    }

    const token = signToken(account);
    return res.json({
      token,
      account: { id: account.id, username: account.username }
    });
  } catch (err) {
    console.error('Erro em POST /api/login:', err.message);
    return res.status(500).json({ error: 'Falha ao autenticar no banco de dados.' });
  }
});

app.get('/api/characters', requireJwt, async (req, res) => {
  try {
    const list = await database.listCharactersByAccountId(req.account.id);
    return res.json({
      account: req.account,
      maxSlots: MAX_CHARACTERS_PER_ACCOUNT,
      characters: list.map(enrichCharacterSummary)
    });
  } catch (err) {
    console.error('Erro em GET /api/characters:', err.message);
    return res.status(500).json({ error: 'Falha ao carregar personagens.' });
  }
});

app.post('/api/characters', requireJwt, async (req, res) => {
  try {
    const existingList = await database.listCharactersByAccountId(req.account.id);
    if (existingList.length >= MAX_CHARACTERS_PER_ACCOUNT) {
      return res.status(400).json({
        error: `Limite máximo de ${MAX_CHARACTERS_PER_ACCOUNT} personagens por conta atingido.`
      });
    }

    const name = cleanText(req.body && req.body.name, 18);
    if (name.length < 2) {
      return res.status(400).json({ error: 'O nome do personagem precisa ter ao menos 2 letras.' });
    }

    const nameTaken = await database.findCharacterByName(name);
    if (nameTaken) {
      return res.status(409).json({ error: 'Já existe um aventureiro com esse nome.' });
    }

    const race = RACES_BY_ID[req.body && req.body.raceId] || RACES[0];
    const cls = CLASSES_BY_ID[req.body && req.body.classId] || CLASSES[0];
    const background = BACKGROUNDS_BY_ID[req.body && req.body.backgroundId] || BACKGROUNDS[0];

    const attributes = computeAttributes(background);
    const starter = inventorySystem.getStarterLoadout(cls.id);
    const startMap = mapsManager.getMap(mapsManager.getStarterMapId());

    const starterSkills = SKILLS.filter(
      (s) => s.allowedClasses.includes(cls.id) && s.minLevel <= 1 && !s.requiresTome
    ).map((s) => s.id);
    const hotbar = [starterSkills[0] || null, null, null, null];

    const tempPlayer = {
      classId: cls.id,
      raceId: race.id,
      level: 1,
      attributes,
      equipment: starter.equipment,
      hp: null,
      mp: null
    };
    const stats = inventorySystem.recalculatePlayerStats(tempPlayer);

    const appearance = database.normalizeAppearance(req.body && req.body.appearance);
    if (!req.body?.appearance?.outfitColor) {
      appearance.outfitColor = cls.cor;
    }

    const created = await database.createCharacter({
      accountId: req.account.id,
      name,
      raceId: race.id,
      classId: cls.id,
      backgroundId: background.id,
      maxHp: stats.maxHp,
      maxMp: stats.maxMp,
      mapId: startMap.id,
      x: startMap.spawn.x,
      y: startMap.spawn.y,
      attributes,
      inventory: starter.inventory,
      equipment: starter.equipment,
      learnedSkills: starterSkills,
      hotbar,
      appearance
    });

    // If character was created without pre-generating an AI spritesheet, generate asynchronously
    // in the background and hot-swap live via Socket.io (`player:appearanceUpdated`)!
    if (!created.appearance || !created.appearance.spritesheetUrl) {
      setImmediate(async () => {
        try {
          const sheetRes = await generateCharacterSpritesheet({
            characterId: created.id,
            raceId: created.raceId,
            classId: created.classId,
            bodyId: created.appearance?.bodyId,
            faceId: created.appearance?.faceId,
            hairStyle: created.appearance?.hairStyle,
            hairColor: created.appearance?.hairColor,
            skinTone: created.appearance?.skinTone
          });
          if (!sheetRes || !sheetRes.ok || !sheetRes.spritesheetUrl) return;

          const updatedApp = database.normalizeAppearance({
            ...created.appearance,
            spritesheetUrl: sheetRes.spritesheetUrl
          });
          await database.updateCharacterAppearance(created.id, updatedApp);

          for (const onlinePlayer of activePlayers.values()) {
            if (onlinePlayer.characterId === created.id) {
              onlinePlayer.appearance = updatedApp;
              io.to(mapsManager.getRoomName(onlinePlayer.mapId)).emit('player:appearanceUpdated', {
                playerId: onlinePlayer.socketId,
                characterId: onlinePlayer.characterId,
                appearance: updatedApp
              });
              const sock = io.sockets.sockets.get(onlinePlayer.socketId);
              if (sock) {
                sock.emit('chat', {
                  system: true,
                  text: '✨ Sua spritesheet 4×4 animada ficou pronta e foi aplicada automaticamente!'
                });
              }
            }
          }
        } catch (bgErr) {
          console.warn('[SpritesheetAsync] Falha ao gerar spritesheet em segundo plano:', bgErr.message);
        }
      });
    }

    return res.status(201).json({
      character: enrichCharacterSummary(created)
    });
  } catch (err) {
    console.error('Erro em POST /api/characters:', err.message);
    return res.status(500).json({ error: 'Falha ao criar personagem no Supabase.' });
  }
});

app.post('/api/characters/generate-visual', requireJwt, async (req, res) => {
  try {
    const result = await visualGenerator.generateCharacterVisuals(req.body || {});
    if (!result.ok) {
      return res.json(result);
    }
    return res.json(result);
  } catch (err) {
    console.error('Erro em POST /api/characters/generate-visual:', err.message);
    return res.json({
      ok: false,
      fallback: true,
      error: 'Falha ao gerar visual sob demanda. Usando visual padrão da classe.'
    });
  }
});

// ================= WORLD & SOCKET.IO =================
const partyManager = new PartyManager({
  io,
  activePlayers,
  mapsManager
});

const world = new WorldEngine({
  io,
  database,
  mapsManager,
  inventorySystem,
  combatSystem,
  questSystem,
  partyManager,
  getNpcsInMap,
  enemiesById: ENEMIES_BY_ID,
  itemsById: ITEMS_BY_ID,
  activePlayers,
  getCurrentSky: currentSky,
  serializePlayer
});

function syncPlayerToSocket(socket, player) {
  socket.emit('playerSync', serializePlayer(player, Date.now()));
}

function savePlayerSafe(player) {
  Promise.resolve(database.saveCharacterState(player)).catch((err) => {
    console.error('Erro ao salvar personagem:', err.message);
  });
}

// JWT + Character Ownership middleware on Socket.io connection
io.use(async (socket, next) => {
  try {
    const auth = socket.handshake.auth || {};
    const token = String(auth.token || '').trim();
    const characterId = auth.characterId;

    if (!token || !characterId) {
      return next(new Error('Token JWT e characterId são obrigatórios para entrar no mundo.'));
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const character = await database.getCharacterByIdForAccount(characterId, decoded.accountId);
    if (!character) {
      return next(new Error('Personagem não encontrado ou não pertence a esta conta.'));
    }

    socket.data.accountId = decoded.accountId;
    socket.data.username = decoded.username;
    socket.data.character = character;
    return next();
  } catch {
    return next(new Error('Sessão inválida ou expirada. Faça login novamente.'));
  }
});

io.on('connection', (socket) => {
  const character = socket.data.character;

  // Disconnect any older session for the same account cleanly
  const existingSocketId = accountSocketMap.get(character.accountId);
  if (existingSocketId && existingSocketId !== socket.id) {
    const oldPlayer = activePlayers.get(existingSocketId);
    if (oldPlayer) {
      savePlayerSafe(oldPlayer);
      world.removePlayerEntities(existingSocketId);
      activePlayers.delete(existingSocketId);
    }
    const oldSocket = io.sockets.sockets.get(existingSocketId);
    if (oldSocket) {
      oldSocket.emit('forceLogout', 'Sua conta foi conectada em outro dispositivo.');
      oldSocket.disconnect(true);
    }
  }

  const runtimePlayer = createRuntimePlayer(socket.id, character);
  if (runtimePlayer._needsInitialSave) {
    delete runtimePlayer._needsInitialSave;
    savePlayerSafe(runtimePlayer);
  }
  activePlayers.set(socket.id, runtimePlayer);
  accountSocketMap.set(character.accountId, socket.id);

  const map = mapsManager.getMap(runtimePlayer.mapId);
  mapsManager.joinMapRoom(socket, map.id);

  socket.emit('enterWorld', {
    map,
    player: serializePlayer(runtimePlayer),
    players: world.getPlayersInMap(map.id),
    npcs: getNpcsInMap(map.id),
    sky: currentSky()
  });

  io.emit('chat', {
    system: true,
    text: `${runtimePlayer.name} (${runtimePlayer.raceName} ${runtimePlayer.className}) entrou em ${map.nome}.`
  });

  socket.on('input', (input) => {
    const player = activePlayers.get(socket.id);
    if (!player || player.dead) return;
    player.input = {
      up: Boolean(input && input.up),
      down: Boolean(input && input.down),
      left: Boolean(input && input.left),
      right: Boolean(input && input.right)
    };
  });

  socket.on('attack', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const aimAngle = payload && typeof payload.aimAngle === 'number' && Number.isFinite(payload.aimAngle)
      ? payload.aimAngle
      : null;
    combatSystem.performBasicAttack(world, socket, player, Date.now(), aimAngle);
  });

  socket.on('useSkill', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const slot = typeof payload === 'number' ? payload : payload && payload.slot;
    const aimAngle = payload && typeof payload === 'object' && typeof payload.aimAngle === 'number' && Number.isFinite(payload.aimAngle)
      ? payload.aimAngle
      : null;
    combatSystem.useHotbarSkill(world, socket, player, slot, Date.now(), aimAngle);
  });

  socket.on('assignHotbar', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const res = combatSystem.assignHotbarSkill(player, payload && payload.slot, payload && payload.skillId);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
  });

  socket.on('equipItem', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const idx = typeof payload === 'number' ? payload : payload && payload.itemIndex;
    const res = inventorySystem.equipItem(player, idx);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
    if (res.unequippedSecondary) {
      socket.emit('chat', {
        system: true,
        text: `${res.item.nome} (duas mãos) equipado; ${res.unequippedSecondary.nome} voltou para a mochila.`
      });
    }
  });

  socket.on('unequipItem', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const slot = typeof payload === 'string' ? payload : payload && payload.slot;
    const res = inventorySystem.unequipItem(player, slot);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
  });

  socket.on('useConsumable', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const idx = typeof payload === 'number' ? payload : payload && payload.itemIndex;
    const res = inventorySystem.useConsumable(player, idx);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    if (res.healedHp > 0) {
      world.emitFloatingText(player.mapId, player.x, player.y - 24, `+${res.healedHp} HP`, '#4ade80', 'heal');
    }
    if (res.healedMp > 0) {
      world.emitFloatingText(player.mapId, player.x, player.y - 36, `+${res.healedMp} MP`, '#38bdf8', 'buff');
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
  });

  socket.on('allocateStat', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const stat = typeof payload === 'string' ? payload : payload && payload.stat;
    const res = inventorySystem.allocateStatPoint(player, stat);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    const unlocked = combatSystem.syncUnlockedSkills(player);
    if (unlocked.length > 0) {
      socket.emit('chat', {
        system: true,
        text: `Novas habilidades desbloqueadas no Grimório (K): ${unlocked.map((s) => s.nome).join(', ')}!`
      });
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
  });

  function sendNpcDialogue(player, npcId) {
    const npc = NPCS_BY_ID[npcId];
    if (!npc || npc.mapId !== player.mapId) {
      socket.emit('errorMsg', 'NPC não encontrado neste mapa.');
      return;
    }
    if (Math.hypot(player.x - npc.x, player.y - npc.y) > 140) {
      socket.emit('errorMsg', `Aproxime-se de ${npc.nome} para conversar.`);
      return;
    }

    const skyGreeting =
      (npc.dialogosPorCeu && npc.dialogosPorCeu[String(skyStateId)]) ||
      (npc.dialogosPorCeu && npc.dialogosPorCeu['1']) ||
      'Saudações, aventureiro.';

    const qCtx = questSystem.getNpcQuestContext(player, npc.id);
    let questPayload = null;
    if (qCtx.quest) {
      questPayload = {
        status: qCtx.status,
        id: qCtx.quest.id,
        category: qCtx.quest.category || 'side',
        act: qCtx.quest.act || null,
        difficulty: qCtx.quest.difficulty || 'facil',
        recommendedLevel: qCtx.quest.recommendedLevel || 1,
        recommendedParty: qCtx.quest.recommendedParty || '1',
        targetMapId: qCtx.quest.targetMapId || null,
        choices: Array.isArray(qCtx.quest.choices) ? qCtx.quest.choices : [],
        nome: qCtx.quest.nome,
        descricao: qCtx.quest.descricao,
        dialogo:
          qCtx.status === 'turnin'
            ? qCtx.quest.dialogoEntrega
            : qCtx.status === 'available'
              ? qCtx.quest.dialogoOferta
              : qCtx.quest.dialogoProgresso,
        recompensas: qCtx.quest.recompensas,
        objetivos: qCtx.quest.objetivos.map((obj) => ({
          ...obj,
          current: questSystem.getObjectiveCount(player, qCtx.quest, obj)
        }))
      };
    }

    socket.emit('npc:dialogue', {
      npc: {
        id: npc.id,
        nome: npc.nome,
        titulo: npc.titulo,
        role: npc.role,
        isObject: Boolean(npc.isObject),
        opensAtlas: Boolean(npc.opensAtlas),
        opcoesDialogo: Array.isArray(npc.opcoesDialogo) ? npc.opcoesDialogo : [],
        shopItems: npc.shopItems || []
      },
      sky: currentSky(),
      greeting: skyGreeting,
      quest: questPayload
    });
  }

  socket.on('npc:interact', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const npcId = typeof payload === 'string' ? payload : payload && payload.npcId;
    sendNpcDialogue(player, npcId);
  });

  socket.on('portal:interact', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player || player.dead) return;
    const now = Date.now();
    if (now < (player.portalCooldownUntil || 0)) return;
    const door = mapsManager.findNearbyDoor(player, 98);
    if (!door) return;
    if (payload && payload.portalId && door.id !== payload.portalId) return;
    mapsManager.teleportPlayer({
      io,
      socket,
      player,
      portal: door,
      database,
      getPlayersInMap: (mid) => world.getPlayersInMap(mid, now),
      getNpcsInMap,
      serializePlayer: (p) => serializePlayer(p, now),
      currentSky: currentSky()
    });
  });

  function findNearbyQuestGiver(player, quest) {
    const candidateIds = [quest.npcId, quest.boardNpcId].filter(Boolean);
    for (const id of candidateIds) {
      const n = NPCS_BY_ID[id];
      if (n && n.mapId === player.mapId && Math.hypot(player.x - n.x, player.y - n.y) <= 155) {
        return n;
      }
    }
    return null;
  }

  socket.on('quest:accept', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const questId = typeof payload === 'string' ? payload : payload && payload.questId;
    const quest = QUESTS_BY_ID[questId];
    const npc = quest && findNearbyQuestGiver(player, quest);
    if (!npc) {
      socket.emit('errorMsg', 'Aproxime-se do NPC ou mural para aceitar a missão.');
      return;
    }

    const res = questSystem.acceptQuest(player, questId);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }

    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
    socket.emit('chat', {
      system: true,
      text: `[Nova Missão] "${res.quest.nome}" aceita! ${res.quest.descricao}`
    });
    sendNpcDialogue(player, npc.id);
  });

  socket.on('quest:turnin', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const questId = typeof payload === 'string' ? payload : payload && payload.questId;
    const choiceId = payload && typeof payload === 'object' ? payload.choiceId || null : null;
    const quest = QUESTS_BY_ID[questId];
    const npc = quest && findNearbyQuestGiver(player, quest);
    if (!npc) {
      socket.emit('errorMsg', 'Aproxime-se do NPC ou mural para entregar a missão.');
      return;
    }

    const res = questSystem.turnInQuest(player, questId, {
      grantXp: (p, amount, now) => world.grantXp(p, amount, now, { applyMultiplier: false }),
      choiceId,
      now: Date.now()
    });
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }

    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
    const choiceTxt = res.choice ? ` [Escolha: ${res.choice.label.split(' (')[0]}]` : '';
    socket.emit('chat', {
      system: true,
      text: `[Missão Entregue] "${res.quest.nome}" concluída!${choiceTxt} Recompensas: ${res.summary}.`
    });
    sendNpcDialogue(player, npc.id);
  });

  socket.on('quest:pin', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const questId = typeof payload === 'string' ? payload : payload && payload.questId;
    const res = questSystem.pinQuest(player, questId || null);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
  });

  socket.on('shop:buy', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const res = shopSystem.buyItem(player, payload && payload.npcId, payload && payload.itemId);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
    socket.emit('chat', {
      system: true,
      text: `Você comprou ${res.item.nome} por ${res.price} Ouro.`
    });
  });

  socket.on('shop:sell', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const res = shopSystem.sellItem(player, payload && payload.npcId, payload && payload.itemIndex);
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    savePlayerSafe(player);
    syncPlayerToSocket(socket, player);
    socket.emit('chat', {
      system: true,
      text: `Você vendeu ${res.item.nome} por ${res.sellPrice} Ouro.`
    });
  });

  socket.on('party:invite', (payload) => {
    const res = partyManager.invitePlayer(socket.id, payload || {});
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
      return;
    }
    socket.emit('chat', { system: true, text: `Convite de grupo enviado para ${res.targetName} (expira em 30s).` });
  });

  socket.on('party:respond', (payload) => {
    const res = partyManager.respondInvite(
      socket.id,
      payload && payload.inviteId,
      Boolean(payload && payload.accept)
    );
    if (!res.ok) {
      socket.emit('errorMsg', res.error);
    }
  });

  socket.on('party:leave', () => {
    const res = partyManager.leaveParty(socket.id);
    if (!res.ok) socket.emit('errorMsg', res.error);
  });

  socket.on('party:kick', (payload) => {
    const res = partyManager.kickMember(socket.id, payload && payload.targetSocketId);
    if (!res.ok) socket.emit('errorMsg', res.error);
  });

  socket.on('party:promote', (payload) => {
    const res = partyManager.promoteMember(socket.id, payload && payload.targetSocketId);
    if (!res.ok) socket.emit('errorMsg', res.error);
  });

  socket.on('party:reviveStart', (payload) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const res = world.startRevive(player, payload && payload.targetSocketId, Date.now());
    if (!res.ok) socket.emit('errorMsg', res.error);
  });

  socket.on('party:reviveCancel', () => {
    const player = activePlayers.get(socket.id);
    if (player) world.cancelRevive(player);
  });

  socket.on('chat', (rawText) => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    const text = cleanText(rawText, 180);
    if (!text) return;

    const now = Date.now();
    if (now - player.lastChatAt < 300) return;
    player.lastChatAt = now;

    if (text.startsWith('/')) {
      if (/^\/dev$/i.test(text)) {
        socket.emit('devMode:toggle');
        return;
      }
      const partyChatMatch = text.match(/^\/p\s+(.+)$/i);
      if (partyChatMatch) {
        const res = partyManager.sendPartyChat(socket.id, partyChatMatch[1].trim());
        if (!res.ok) socket.emit('errorMsg', res.error);
        return;
      }
      const groupInvMatch = text.match(/^\/(?:grupo|party)\s+(.+)$/i);
      if (groupInvMatch) {
        const res = partyManager.invitePlayer(socket.id, { targetName: groupInvMatch[1].trim() });
        if (!res.ok) socket.emit('errorMsg', res.error);
        else socket.emit('chat', { system: true, text: `Convite de grupo enviado para ${res.targetName} (expira em 30s).` });
        return;
      }
      const match = text.match(/^\/ceu\s+([123])$/i);
      if (!match) {
        socket.emit('chat', {
          system: true,
          text: 'Comando inválido. Use /ceu 1|2|3, /grupo <Nome>, /p <mensagem> ou /dev.'
        });
        return;
      }
      skyStateId = Number(match[1]);
      Promise.resolve(database.setWorldState('skyState', String(skyStateId))).catch((err) => {
        console.error('Erro ao salvar skyState:', err.message);
      });
      const sky = currentSky();
      io.emit('skyChange', sky);
      io.emit('chat', {
        system: true,
        text: `${player.name} alterou o Céu Dinâmico para: ${sky.nome} (/ceu ${sky.id}).`
      });
      return;
    }

    io.emit('chat', {
      name: player.name,
      color: player.color,
      text
    });
  });

  socket.on('disconnect', () => {
    const player = activePlayers.get(socket.id);
    if (!player) return;
    partyManager.handleDisconnect(socket.id);
    savePlayerSafe(player);
    world.removePlayerEntities(socket.id);
    activePlayers.delete(socket.id);
    if (accountSocketMap.get(player.accountId) === socket.id) {
      accountSocketMap.delete(player.accountId);
    }
    io.emit('chat', {
      system: true,
      text: `${player.name} deixou o mundo de Yggdrasil.`
    });
  });
});

// Auto-save every 30s
setInterval(() => {
  for (const player of activePlayers.values()) {
    savePlayerSafe(player);
  }
}, AUTO_SAVE_MS);

async function saveAllAndExit() {
  world.stop();
  await Promise.allSettled(
    Array.from(activePlayers.values()).map((p) => database.saveCharacterState(p))
  );
  database.closeDatabase();
  process.exit(0);
}

process.on('SIGINT', saveAllAndExit);
process.on('SIGTERM', saveAllAndExit);

function getLanAddresses() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const item of list || []) {
      if ((item.family === 'IPv4' || item.family === 4) && !item.internal) {
        ips.push(item.address);
      }
    }
  }
  return ips;
}

server.on('error', (err) => {
  console.error('Erro ao iniciar o servidor:', err.message);
  process.exit(1);
});

async function bootstrap() {
  const dbStatus = await database.initDatabase();
  if (dbStatus.connected) {
    const savedSky = Number(await database.getWorldState('skyState', '1')) || 1;
    if (SKY_STATES[savedSky]) {
      skyStateId = savedSky;
    }
  }

  world.start();

  server.listen(PORT, '0.0.0.0', () => {
    console.log('=====================================================');
    console.log('  Sob o Céu de Yggdrasil — Servidor Online');
    console.log(`  Supabase: ${dbStatus.connected ? 'CONECTADO — ' : 'AVISO — '}${dbStatus.message}`);
    console.log(`  Céu Atual: ${currentSky().nome} (/ceu ${skyStateId})`);
    console.log(`  Mapas: ${mapsManager.getAllMaps().map((m) => m.id).join(', ')}`);
    console.log(`  Local: http://localhost:${PORT}`);
    for (const ip of getLanAddresses()) {
      console.log(`  Rede:  http://${ip}:${PORT}`);
    }
    console.log('=====================================================');
  });
}

bootstrap();
