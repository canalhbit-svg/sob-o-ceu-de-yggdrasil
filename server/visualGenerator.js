'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { generateCharacterSpritesheet } = require('./spritesheetFactory');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CUSTOM_SPRITES_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'custom');
const CUSTOM_PORTRAITS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'portraits', 'custom');
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const STORAGE_BUCKET = 'character-assets';
const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/i;

const SPRITE_STYLE =
  'hand-painted 2.5D chibi-heroic fantasy RPG character sprite, 3/4 top-down front view, inspired by Tree of Savior and Albion Online, warm painterly brush strokes, crisp dark ink outline, full body centered, isolated on a solid pure white background, no ground shadow, no text';

const PORTRAIT_STYLE =
  'hand-painted high-fantasy RPG character face portrait close-up bust, 1:1 square framing, Baldur\'s Gate and Tree of Savior painterly style, expressive detailed eyes, warm tavern rim lighting, crisp painterly brushwork, centered head and shoulders, no text, no border frame, no watermark';

function loadJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), 'utf8'));
}

const APPEARANCE_OPTIONS = loadJson('appearance_options.json');
const RACES = loadJson('races.json');

const RACES_BY_ID = Object.fromEntries(RACES.map((r) => [r.id, r]));
const BODIES_BY_ID = Object.fromEntries((APPEARANCE_OPTIONS.bodies || []).map((b) => [b.id, b]));
const FACES_BY_ID = Object.fromEntries((APPEARANCE_OPTIONS.faces || []).map((f) => [f.id, f]));
const HAIR_STYLES_BY_ID = Object.fromEntries((APPEARANCE_OPTIONS.hairStyles || []).map((h) => [h.id, h]));

const HAIR_COLOR_BY_HEX = {};
for (const hc of APPEARANCE_OPTIONS.hairColors || []) {
  HAIR_COLOR_BY_HEX[String(hc.hex).toLowerCase()] = hc.promptDesc;
}

const SKIN_COLOR_BY_HEX = {};
for (const palette of Object.values(APPEARANCE_OPTIONS.skinPalettes || {})) {
  for (const c of palette.colors || []) {
    SKIN_COLOR_BY_HEX[String(c.hex).toLowerCase()] = c.promptDesc;
  }
}

const CLASS_PROMPTS = {
  barbaro: 'wearing fur-trimmed leather harness, wielding a massive iron greataxe',
  bardo: 'wearing ornate embroidered velvet doublet and feathered cap, holding a carved wooden lute',
  bruxo: 'wearing dark high-collared occult cloak, channeling glowing violet arcane runes',
  clerigo: 'wearing gleaming white-and-gold sunburst armor, holding a blessed mace and sacred emblem',
  druida: 'wearing leaf-and-bark woodland cloak, holding a gnarled living wooden nature staff',
  feiticeiro: 'wearing billowing storm-blue and crimson arcane coat, hands crackling with elemental magic sparks',
  guerreiro: 'wearing polished steel breastplate and royal blue tabard, armed with longsword and shield',
  ladino: 'wearing dark hooded studded leather armor and utility belt, gripping twin curved daggers',
  mago: 'wearing starry indigo wizard robes and pointed scholar hat, holding a sapphire crystal staff',
  monge: 'wearing flowing saffron-and-navy martial robes with glowing wind-rune hand wraps',
  paladino: 'wearing gilded steel plate armor and royal cape, holding a radiant broadsword and crest shield',
  patrulheiro: 'wearing weathered forest-green hooded frontier cloak with quiver, holding a recurve longbow',
  artifice: 'wearing leather workshop coat with brass goggles and glowing vials, carrying a sapphire runic crossbow'
};

const LEGACY_HAIR_MAP = {
  tranca: 'trancado',
  moicano: 'arrepiado',
  coque: 'curto'
};

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

let storageClient = null;
let bucketEnsured = false;

function getStorageClient() {
  if (storageClient) return storageClient;
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key || !/^https?:\/\//i.test(url)) return null;
  storageClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return storageClient;
}

async function ensureStorageBucket(client) {
  if (bucketEnsured || !client) return;
  try {
    const { error } = await client.storage.createBucket(STORAGE_BUCKET, {
      public: true,
      fileSizeLimit: 5 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/webp', 'image/jpeg']
    });
    if (!error || /already exists|duplicate/i.test(String(error.message || ''))) {
      bucketEnsured = true;
    }
  } catch {
    // Non-fatal: bucket may already exist or require manual creation with anon key
  }
}

async function uploadToSupabaseStorage(storagePath, buffer) {
  const client = getStorageClient();
  if (!client) return null;
  await ensureStorageBucket(client);

  const { error } = await client.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, buffer, {
      contentType: 'image/png',
      cacheControl: '31536000',
      upsert: true
    });

  if (error) {
    throw new Error(`Supabase Storage (${storagePath}): ${error.message}`);
  }

  const { data } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
  return data && data.publicUrl ? data.publicUrl : null;
}

function ensureLocalDirs() {
  fs.mkdirSync(CUSTOM_SPRITES_DIR, { recursive: true });
  fs.mkdirSync(CUSTOM_PORTRAITS_DIR, { recursive: true });
}

function sanitizeInput(raw = {}) {
  const raceId = RACES_BY_ID[raw.raceId] ? raw.raceId : 'humano';
  const classId = CLASS_PROMPTS[raw.classId] ? raw.classId : 'guerreiro';

  const rawBody = raw.bodyId || raw.bodyType || 'masculino';
  const bodyId = BODIES_BY_ID[rawBody] ? rawBody : 'masculino';

  const rawFace = raw.faceId || raw.faceStyle || 'jovem';
  const faceId = FACES_BY_ID[rawFace] ? rawFace : 'jovem';

  const rawHair = LEGACY_HAIR_MAP[raw.hairStyle] || raw.hairStyle || 'curto';
  const hairStyle = HAIR_STYLES_BY_ID[rawHair] ? rawHair : 'curto';

  const hairColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.hairColor || ''))
    ? String(raw.hairColor).toLowerCase()
    : '#5c341d';

  const rawSkin = raw.skinTone || raw.skinColor || '';
  const skinTone = /^#[0-9a-fA-F]{6}$/.test(String(rawSkin))
    ? String(rawSkin).toLowerCase()
    : '#f1c29b';

  const regenerate = Boolean(raw.regenerate);

  return {
    raceId,
    classId,
    bodyId,
    faceId,
    hairStyle,
    hairColor,
    skinTone,
    regenerate
  };
}

function buildPrompts(spec) {
  const race = RACES_BY_ID[spec.raceId] || RACES[0];
  const body = BODIES_BY_ID[spec.bodyId] || APPEARANCE_OPTIONS.bodies[0];
  const face = FACES_BY_ID[spec.faceId] || APPEARANCE_OPTIONS.faces[0];
  const hairStyleObj = HAIR_STYLES_BY_ID[spec.hairStyle] || APPEARANCE_OPTIONS.hairStyles[0];
  const clsDesc = CLASS_PROMPTS[spec.classId] || CLASS_PROMPTS.guerreiro;

  const raceTraits = race.visualTraits || 'fantasy adventurer';
  const hairColorDesc = HAIR_COLOR_BY_HEX[spec.hairColor] || 'rich natural colored';
  const hairDesc = spec.hairStyle === 'careca'
    ? hairStyleObj.promptDesc
    : `${hairColorDesc} ${hairStyleObj.promptDesc}`;
  const skinDesc = SKIN_COLOR_BY_HEX[spec.skinTone] || 'warm natural fantasy skin or scales tone';

  const coreIdentity = `${body.promptDesc}, ${raceTraits}, ${face.promptDesc}, ${skinDesc}, ${hairDesc}, ${clsDesc}`;
  const spritePrompt = `${coreIdentity}, ${SPRITE_STYLE}`;
  const portraitPrompt = `${coreIdentity}, ${PORTRAIT_STYLE}`;

  if (FORBIDDEN_LORE_RE.test(spritePrompt) || FORBIDDEN_LORE_RE.test(portraitPrompt)) {
    throw new Error('Prompt bloqueado pela regra de lore.');
  }

  return { spritePrompt, portraitPrompt };
}

async function callCloudflareFlux(prompt, accountId, apiToken) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${CF_MODEL}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prompt, steps: 4 })
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    if (res.status === 429) {
      throw new Error('Cota diária do Cloudflare Workers AI atingida no momento.');
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('Credenciais do Cloudflare Workers AI inválidas ou sem permissão.');
    }
    throw new Error(`Cloudflare AI (${res.status}): ${txt.slice(0, 180)}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = await res.json();
    const b64 = json && json.result && json.result.image;
    if (!b64) throw new Error('Resposta da Cloudflare sem imagem.');
    return Buffer.from(b64, 'base64');
  }
  return Buffer.from(await res.arrayBuffer());
}

async function removeWhiteBgWithSharp(imageBuffer) {
  if (!sharpLib) return imageBuffer;
  const { data, info } = await sharpLib(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const pixels = new Uint8Array(data);
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isBgLike = (idx) => {
    const o = idx * 4;
    const r = pixels[o];
    const g = pixels[o + 1];
    const b = pixels[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC >= 224 && (maxC - minC) <= 26;
  };

  const enqueue = (x, y) => {
    const idx = y * w + x;
    if (visited[idx] || !isBgLike(idx)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x += 1) {
    enqueue(x, 0);
    enqueue(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    enqueue(0, y);
    enqueue(w - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % w;
    const y = (idx - x) / w;
    pixels[idx * 4 + 3] = 0;
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const o = idx * 4;
      const luma = (pixels[o] + pixels[o + 1] + pixels[o + 2]) / 3;
      if (luma < 205) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
        const factor = Math.max(0, Math.min(1, (245 - luma) / 45));
        pixels[o + 3] = Math.round(pixels[o + 3] * factor);
      }
    }
  }

  return sharpLib(Buffer.from(pixels), { raw: { width: w, height: h, channels: 4 } })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function formatPortraitPng(imageBuffer) {
  if (!sharpLib) return imageBuffer;
  return sharpLib(imageBuffer)
    .resize(320, 320, { fit: 'cover', position: 'attention' })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function generateCharacterVisuals(rawInput) {
  ensureLocalDirs();
  const spec = sanitizeInput(rawInput);

  const hashSeed = spec.regenerate
    ? `${JSON.stringify(spec)}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`
    : JSON.stringify({
        raceId: spec.raceId,
        classId: spec.classId,
        bodyId: spec.bodyId,
        faceId: spec.faceId,
        hairStyle: spec.hairStyle,
        hairColor: spec.hairColor,
        skinTone: spec.skinTone
      });

  const hash = crypto
    .createHash('sha256')
    .update(hashSeed)
    .digest('hex')
    .slice(0, 16);

  const localSpriteFile = path.join(CUSTOM_SPRITES_DIR, `${hash}.png`);
  const localPortraitFile = path.join(CUSTOM_PORTRAITS_DIR, `${hash}.png`);
  const localSheetFile = path.join(CUSTOM_SPRITES_DIR, `${hash}_sheet.png`);
  const localSpriteUrl = `/assets/sprites/custom/${hash}.png`;
  const localPortraitUrl = `/assets/portraits/custom/${hash}.png`;
  const localSheetUrl = `/assets/sprites/custom/${hash}_sheet.png`;

  if (!spec.regenerate && fs.existsSync(localSpriteFile) && fs.existsSync(localPortraitFile)) {
    return {
      ok: true,
      cached: true,
      storage: 'local',
      hash,
      customSpriteUrl: localSpriteUrl,
      portraitUrl: localPortraitUrl,
      spritesheetUrl: fs.existsSync(localSheetFile) ? localSheetUrl : null
    };
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!accountId || !apiToken) {
    return {
      ok: false,
      fallback: true,
      error: 'Cloudflare Workers AI não configurado no .env. Usando visual padrão da classe.'
    };
  }

  const { spritePrompt, portraitPrompt } = buildPrompts(spec);

  try {
    const [rawSprite, rawPortrait, sheetRes] = await Promise.all([
      callCloudflareFlux(spritePrompt, accountId, apiToken),
      callCloudflareFlux(portraitPrompt, accountId, apiToken),
      generateCharacterSpritesheet(spec, { regenerate: spec.regenerate }).catch(() => ({ ok: false }))
    ]);

    const [transparentSprite, cleanPortrait] = await Promise.all([
      removeWhiteBgWithSharp(rawSprite),
      formatPortraitPng(rawPortrait)
    ]);

    const spritesheetUrl = sheetRes && sheetRes.ok ? sheetRes.spritesheetUrl : null;

    // Always write local cache copy as instant fallback
    try {
      fs.writeFileSync(localSpriteFile, transparentSprite);
      fs.writeFileSync(localPortraitFile, cleanPortrait);
    } catch {
      // Ignore read-only filesystem errors in cloud hosts
    }

    // Prefer Supabase Storage public bucket `character-assets`
    try {
      const [cloudSpriteUrl, cloudPortraitUrl] = await Promise.all([
        uploadToSupabaseStorage(`sprites/${hash}.png`, transparentSprite),
        uploadToSupabaseStorage(`portraits/${hash}.png`, cleanPortrait)
      ]);
      if (cloudSpriteUrl && cloudPortraitUrl) {
        return {
          ok: true,
          cached: false,
          storage: 'supabase',
          hash,
          customSpriteUrl: cloudSpriteUrl,
          portraitUrl: cloudPortraitUrl,
          spritesheetUrl
        };
      }
    } catch (storageErr) {
      console.warn('[VisualGenerator] Falha no Supabase Storage, usando fallback local:', storageErr.message);
    }

    return {
      ok: true,
      cached: false,
      storage: 'local',
      hash,
      customSpriteUrl: localSpriteUrl,
      portraitUrl: localPortraitUrl,
      spritesheetUrl
    };
  } catch (err) {
    return {
      ok: false,
      fallback: true,
      error: `${err.message} Usando visual padrão da classe.`
    };
  }
}

module.exports = {
  generateCharacterVisuals,
  sanitizeInput,
  buildPrompts,
  STORAGE_BUCKET
};
