'use strict';

require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const DEFAULT_EQUIPMENT_OBJ = {
  arma: null,
  secundaria: null,
  armadura: null,
  elmo: null,
  botas: null,
  acessorio: null
};

const DEFAULT_REPUTATION_OBJ = {
  valenmar: 0,
  khar_yggdras: 0,
  aethel_sylva: 0,
  sol_drakkar: 0,
  vael_korr: 0
};

const DEFAULT_QUESTS_OBJ = {
  active: {},
  completed: [],
  choices: {},
  titles: [],
  activeTitle: null,
  pinnedQuestId: null
};

const DEFAULT_APPEARANCE_OBJ = {
  gender: 'm',
  bodyId: 'masculino',
  bodyType: 'masculino',
  faceId: 'jovem',
  faceStyle: 'jovem',
  hueShift: 'original',
  auraColor: 'none',
  skinTone: '#f1c29b',
  skinColor: '#f1c29b',
  hairStyle: 'curto',
  hairColor: '#5c341d',
  eyeColor: '#2563eb',
  outfitColor: '#2563eb',
  capeColor: '#7f1d1d',
  extra: 'nenhum',
  customSpriteUrl: null,
  portraitUrl: null,
  spritesheetUrl: null
};

const VALID_GENDERS = new Set(['m', 'f']);
const VALID_BODY_TYPES = new Set(['masculino', 'feminino', 'robusto', 'esguio']);
const VALID_FACE_STYLES = new Set(['jovem', 'veterano', 'nobre', 'selvagem', 'sereno', 'misterioso']);
const VALID_HUE_SHIFTS = new Set(['original', 'safira', 'carmesim', 'esmeralda', 'ouro', 'crepusculo']);
const VALID_HAIR_STYLES = new Set(['careca', 'curto', 'longo', 'trancado', 'arrepiado', 'capuz', 'tranca', 'moicano', 'coque']);
const VALID_EXTRAS = new Set(['nenhum', 'cicatriz', 'barba', 'bandana', 'tiara']);

function sanitizeCustomAssetUrl(val, localPrefix, storageFolder) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  const localRe = new RegExp(`^${localPrefix.replace(/\//g, '\\/')}[a-zA-Z0-9_-]{4,64}\\.png$`);
  if (localRe.test(trimmed)) return trimmed;

  // Allow public Supabase Storage URLs from the `character-assets` bucket
  try {
    const parsed = new URL(trimmed);
    const storageRe = new RegExp(`\\/storage\\/v1\\/object\\/public\\/character-assets\\/${storageFolder}\\/[a-zA-Z0-9_-]{4,64}\\.png$`);
    if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && storageRe.test(parsed.pathname)) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeHexColor(val, fallback) {
  if (val === 'none') return 'none';
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizeAppearance(raw) {
  const parsed = parseJsonSafe(raw, {});
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  const rawBody = src.bodyId || src.bodyType;
  const bodyId = VALID_BODY_TYPES.has(rawBody)
    ? rawBody
    : src.gender === 'f'
      ? 'feminino'
      : DEFAULT_APPEARANCE_OBJ.bodyId;
  const gender = VALID_GENDERS.has(src.gender)
    ? src.gender
    : (bodyId === 'feminino' || bodyId === 'esguio')
      ? 'f'
      : 'm';
  const rawFace = src.faceId || src.faceStyle;
  const faceId = VALID_FACE_STYLES.has(rawFace) ? rawFace : DEFAULT_APPEARANCE_OBJ.faceId;
  const rawHair = src.hairStyle === 'tranca'
    ? 'trancado'
    : src.hairStyle === 'moicano'
      ? 'arrepiado'
      : src.hairStyle;
  const hairStyle = VALID_HAIR_STYLES.has(rawHair) ? rawHair : DEFAULT_APPEARANCE_OBJ.hairStyle;
  const skinTone = sanitizeHexColor(src.skinTone || src.skinColor, DEFAULT_APPEARANCE_OBJ.skinTone);

  return {
    gender,
    bodyId,
    bodyType: bodyId,
    faceId,
    faceStyle: faceId,
    hueShift: VALID_HUE_SHIFTS.has(src.hueShift) ? src.hueShift : DEFAULT_APPEARANCE_OBJ.hueShift,
    auraColor: sanitizeHexColor(src.auraColor, DEFAULT_APPEARANCE_OBJ.auraColor),
    skinTone,
    skinColor: skinTone,
    hairStyle,
    hairColor: sanitizeHexColor(src.hairColor, DEFAULT_APPEARANCE_OBJ.hairColor),
    eyeColor: sanitizeHexColor(src.eyeColor, DEFAULT_APPEARANCE_OBJ.eyeColor),
    outfitColor: sanitizeHexColor(src.outfitColor, DEFAULT_APPEARANCE_OBJ.outfitColor),
    capeColor: sanitizeHexColor(src.capeColor, DEFAULT_APPEARANCE_OBJ.capeColor),
    extra: VALID_EXTRAS.has(src.extra) ? src.extra : DEFAULT_APPEARANCE_OBJ.extra,
    customSpriteUrl: sanitizeCustomAssetUrl(src.customSpriteUrl, '/assets/sprites/custom/', 'sprites'),
    portraitUrl: sanitizeCustomAssetUrl(src.portraitUrl, '/assets/portraits/custom/', 'portraits'),
    spritesheetUrl:
      sanitizeCustomAssetUrl(src.spritesheetUrl, '/assets/sprites/custom/', 'sheets') ||
      sanitizeCustomAssetUrl(src.spritesheetUrl, '/assets/sprites/classes/', 'sheets')
  };
}

let supabase = null;
const unsupportedColumns = new Set();

function parseJsonSafe(raw, fallback) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizeEquipment(raw) {
  const parsed = parseJsonSafe(raw, {});
  return {
    arma: parsed.arma ?? null,
    secundaria: parsed.secundaria ?? null,
    armadura: parsed.armadura ?? null,
    elmo: parsed.elmo ?? null,
    botas: parsed.botas ?? null,
    acessorio: parsed.acessorio ?? null
  };
}

function normalizeHotbar(raw) {
  const parsed = parseJsonSafe(raw, []);
  const arr = Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  while (arr.length < 4) arr.push(null);
  return arr.map((v) => (typeof v === 'string' && v.trim() ? v : null));
}

function normalizeQuests(raw) {
  const parsed = parseJsonSafe(raw, {});
  const src = parsed && typeof parsed === 'object' ? parsed : {};
  return {
    active: src.active && typeof src.active === 'object' && !Array.isArray(src.active) ? src.active : {},
    completed: Array.isArray(src.completed) ? src.completed : [],
    choices: src.choices && typeof src.choices === 'object' && !Array.isArray(src.choices) ? src.choices : {},
    titles: Array.isArray(src.titles) ? src.titles : [],
    activeTitle: typeof src.activeTitle === 'string' ? src.activeTitle : null,
    pinnedQuestId: typeof src.pinnedQuestId === 'string' ? src.pinnedQuestId : null
  };
}

function hydrateCharacter(row) {
  if (!row) return null;
  const maxHp = typeof row.max_hp === 'number' && row.max_hp > 0 ? row.max_hp : 100;
  const hp = typeof row.hp === 'number' ? Math.min(row.hp, maxHp) : maxHp;
  const maxMp = typeof row.max_mp === 'number' && row.max_mp > 0 ? row.max_mp : 50;
  const mp = typeof row.mp === 'number' ? Math.min(row.mp, maxMp) : maxMp;

  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    raceId: row.race_id,
    classId: row.class_id,
    backgroundId: row.background_id,
    subclass: row.subclass || null,
    level: row.level || 1,
    xp: row.xp || 0,
    gold: typeof row.gold === 'number' ? row.gold : 20,
    hp,
    maxHp,
    mp,
    maxMp,
    statPoints: typeof row.stat_points === 'number' ? row.stat_points : 0,
    mapId: row.map_id || 'porto_valenmar',
    x: typeof row.x === 'number' ? row.x : 400,
    y: typeof row.y === 'number' ? row.y : 190,
    attributes: parseJsonSafe(row.attributes ?? row.attributes_json, {
      FOR: 10,
      DES: 10,
      CON: 10,
      INT: 10,
      SAB: 10,
      CAR: 10
    }),
    inventory: parseJsonSafe(row.inventory ?? row.inventory_json, []),
    equipment: normalizeEquipment(row.equipment ?? row.equipment_json),
    reputation: {
      ...DEFAULT_REPUTATION_OBJ,
      ...parseJsonSafe(row.reputation ?? row.reputation_json, {})
    },
    learnedSkills: parseJsonSafe(row.learned_skills ?? row.learned_skills_json, []),
    hotbar: normalizeHotbar(row.hotbar ?? row.hotbar_json),
    quests: normalizeQuests(row.quests ?? row.quests_json),
    appearance: normalizeAppearance(row.appearance ?? row.appearance_json)
  };
}

function isValidHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getClient() {
  if (!supabase) {
    throw new Error('Supabase não está inicializado. Verifique SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.');
  }
  return supabase;
}

function stripUnsupportedColumns(payload) {
  const clean = {};
  for (const [key, val] of Object.entries(payload)) {
    if (!unsupportedColumns.has(key)) {
      clean[key] = val;
    }
  }
  return clean;
}

function extractMissingColumn(error) {
  if (!error || !error.message) return null;
  const match = error.message.match(/Could not find the '([^']+)' column/i)
    || error.message.match(/column "([^"]+)" of relation "characters" does not exist/i);
  return match ? match[1] : null;
}

async function initDatabase() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !key || !isValidHttpUrl(url) || url.includes('SEU-PROJETO')) {
    return {
      connected: false,
      message:
        'SUPABASE_URL inválida ou não configurada no .env (use a URL https://<seu-projeto>.supabase.co).'
    };
  }

  supabase = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });

  try {
    const { data, error } = await supabase
      .from('world_state')
      .select('key, value')
      .eq('key', 'skyState')
      .maybeSingle();

    if (error) {
      return {
        connected: false,
        message: `Erro ao consultar Supabase (world_state): ${error.message}`
      };
    }

    if (!data) {
      await setWorldState('skyState', '1');
    }

    return {
      connected: true,
      message: `Conectado ao Supabase (${url})`
    };
  } catch (err) {
    return {
      connected: false,
      message: `Falha de rede ao conectar no Supabase: ${err.message}`
    };
  }
}

async function findAccountByUsername(username) {
  const clean = String(username || '').trim();
  const { data, error } = await getClient()
    .from('accounts')
    .select('id, username, password_hash, created_at')
    .ilike('username', clean)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data || null;
}

async function createAccount(username, passwordHash) {
  const clean = String(username || '').trim();
  const { data, error } = await getClient()
    .from('accounts')
    .insert({ username: clean, password_hash: passwordHash })
    .select('id, username, password_hash, created_at')
    .single();

  if (error) throw new Error(error.message);
  return data;
}

async function listCharactersByAccountId(accountId) {
  const { data, error } = await getClient()
    .from('characters')
    .select('*')
    .eq('account_id', accountId)
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []).map(hydrateCharacter);
}

async function getCharacterByIdForAccount(characterId, accountId) {
  const { data, error } = await getClient()
    .from('characters')
    .select('*')
    .eq('id', characterId)
    .eq('account_id', accountId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return hydrateCharacter(data);
}

async function findCharacterByName(name) {
  const clean = String(name || '').trim();
  const { data, error } = await getClient()
    .from('characters')
    .select('id, name')
    .ilike('name', clean)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data || null;
}

async function createCharacter(charInput) {
  const maxHp = Math.round(charInput.maxHp || 100);
  const maxMp = Math.round(charInput.maxMp || 50);

  let payload = stripUnsupportedColumns({
    account_id: charInput.accountId,
    name: charInput.name,
    race_id: charInput.raceId,
    class_id: charInput.classId,
    background_id: charInput.backgroundId,
    subclass: null,
    level: 1,
    xp: 0,
    gold: 20,
    stat_points: 0,
    hp: maxHp,
    max_hp: maxHp,
    mp: maxMp,
    max_mp: maxMp,
    map_id: charInput.mapId || 'porto_valenmar',
    x: charInput.x,
    y: charInput.y,
    attributes: charInput.attributes,
    inventory: Array.isArray(charInput.inventory) ? charInput.inventory : [],
    equipment: normalizeEquipment(charInput.equipment),
    reputation: DEFAULT_REPUTATION_OBJ,
    learned_skills: Array.isArray(charInput.learnedSkills) ? charInput.learnedSkills : [],
    hotbar: normalizeHotbar(charInput.hotbar),
    quests: normalizeQuests(charInput.quests || DEFAULT_QUESTS_OBJ),
    appearance: normalizeAppearance(charInput.appearance)
  });

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data, error } = await getClient()
      .from('characters')
      .insert(payload)
      .select('*')
      .single();

    if (!error) return hydrateCharacter(data);

    const missingCol = extractMissingColumn(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      unsupportedColumns.add(missingCol);
      delete payload[missingCol];
      continue;
    }
    throw new Error(error.message);
  }

  throw new Error('Falha ao inserir personagem no Supabase.');
}

async function saveCharacter(player) {
  if (!supabase || !player || !player.characterId) return;

  let payload = stripUnsupportedColumns({
    subclass: player.subclass || null,
    level: player.level,
    xp: player.xp,
    gold: player.gold,
    stat_points: player.statPoints || 0,
    hp: Math.round(player.hp),
    max_hp: Math.round(player.maxHp),
    mp: Math.round(player.mp),
    max_mp: Math.round(player.maxMp),
    map_id: player.mapId,
    x: Math.round(player.x * 10) / 10,
    y: Math.round(player.y * 10) / 10,
    attributes: player.attributes,
    inventory: player.inventory || [],
    equipment: normalizeEquipment(player.equipment),
    reputation: player.reputation || DEFAULT_REPUTATION_OBJ,
    learned_skills: player.learnedSkills || [],
    hotbar: normalizeHotbar(player.hotbar),
    quests: normalizeQuests(player.quests),
    appearance: normalizeAppearance(player.appearance)
  });

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { error } = await supabase
      .from('characters')
      .update(payload)
      .eq('id', player.characterId);

    if (!error) return;

    const missingCol = extractMissingColumn(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      unsupportedColumns.add(missingCol);
      delete payload[missingCol];
      continue;
    }
    console.error(`[Supabase] Erro ao salvar personagem ${player.name}:`, error.message);
    return;
  }
}

async function listAllCharacters() {
  const { data, error } = await getClient()
    .from('characters')
    .select('*')
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []).map(hydrateCharacter);
}

async function updateCharacterAppearance(characterId, appearance) {
  if (!supabase || !characterId) return;
  const cleanApp = normalizeAppearance(appearance);
  const { error } = await supabase
    .from('characters')
    .update({ appearance: cleanApp })
    .eq('id', characterId);
  if (error) {
    console.error(`[Supabase] Erro ao atualizar appearance do personagem ${characterId}:`, error.message);
  }
}

async function getWorldState(key, fallback = null) {
  if (!supabase) return fallback;
  const { data, error } = await supabase
    .from('world_state')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (error) {
    console.error(`[Supabase] Erro ao ler world_state(${key}):`, error.message);
    return fallback;
  }
  return data ? data.value : fallback;
}

async function setWorldState(key, value) {
  if (!supabase) return;
  const { error } = await supabase
    .from('world_state')
    .upsert({ key, value: String(value) }, { onConflict: 'key' });

  if (error) {
    console.error(`[Supabase] Erro ao salvar world_state(${key}):`, error.message);
  }
}

function closeDatabase() {
  // Supabase client uses stateless HTTP.
}

module.exports = {
  DEFAULT_EQUIPMENT_OBJ,
  DEFAULT_APPEARANCE_OBJ,
  normalizeEquipment,
  normalizeHotbar,
  normalizeQuests,
  normalizeAppearance,
  initDatabase,
  findAccountByUsername,
  createAccount,
  listCharactersByAccountId,
  listAllCharacters,
  updateCharacterAppearance,
  getCharacterByIdForAccount,
  findCharacterByName,
  createCharacter,
  saveCharacter,
  saveCharacterState: saveCharacter,
  getWorldState,
  setWorldState,
  closeDatabase
};
