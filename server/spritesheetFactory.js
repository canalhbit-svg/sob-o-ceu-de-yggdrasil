'use strict';

require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CUSTOM_SPRITES_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'custom');
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const STORAGE_BUCKET = 'character-assets';
const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/gi;

const CELL_SIZE = 128;
const FOOT_BASELINE_Y = 120;
const MAX_FRAME_DRAW = 112;
const MIN_CELL_AREA_RATIO = 0.05; // < 5% useful pixels => empty/broken frame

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
for (const pal of Object.values(APPEARANCE_OPTIONS.skinPalettes || {})) {
  for (const c of pal.colors || []) {
    SKIN_COLOR_BY_HEX[String(c.hex).toLowerCase()] = c.promptDesc;
  }
}

const CLASS_ACTION_PROMPTS = {
  barbaro: {
    gear: 'fur-trimmed leather harness and heavy iron greataxe',
    attack: 'swinging massive two-handed greataxe in a powerful horizontal cleave',
    cast: 'roaring battle rage aura with raised greataxe'
  },
  bardo: {
    gear: 'ornate embroidered velvet doublet, feathered cap and wooden lute',
    attack: 'striking swiftly with short blade while strumming musical sparks',
    cast: 'playing glowing golden musical notes on lute'
  },
  bruxo: {
    gear: 'dark high-collared occult cloak and shadowed runic staff',
    attack: 'firing violet shadow bolt from arcane hand',
    cast: 'channeling dark purple occult circle with raised hands'
  },
  clerigo: {
    gear: 'gleaming white-and-gold sunburst armor, blessed iron mace and emblem',
    attack: 'swinging blessed iron mace forward',
    cast: 'lifting glowing golden healing light wave overhead'
  },
  druida: {
    gear: 'leaf-and-bark woodland cloak and living nature wooden staff',
    attack: 'sweeping gnarled wooden staff releasing emerald bolts',
    cast: 'summoning glowing green woodland vines from staff'
  },
  feiticeiro: {
    gear: 'billowing storm-blue and crimson arcane coat crackling with sparks',
    attack: 'hurling blazing orange elemental fire bolt forward',
    cast: 'unleashing radiant elemental storm energy from both palms'
  },
  guerreiro: {
    gear: 'polished steel breastplate, royal blue tabard, longsword and shield',
    attack: 'full steel longsword slash arc forward with shield raised',
    cast: 'heroic battle surge stance glowing with golden steel aura'
  },
  ladino: {
    gear: 'dark hooded studded leather armor and twin curved steel daggers',
    attack: 'rapid twin dagger forward slash and lunge',
    cast: 'shadow step crouch enveloped in dark mist'
  },
  mago: {
    gear: 'starry indigo wizard robes, pointed scholar hat and sapphire crystal staff',
    attack: 'thrusting sapphire crystal staff firing cyan arcane missile',
    cast: 'conjuring bright elemental spell sphere above crystal staff'
  },
  monge: {
    gear: 'flowing saffron-and-navy martial robes and glowing wind-rune hand wraps',
    attack: 'rapid martial arts punch and high kick combo',
    cast: 'channeling swirling turquoise wind energy around fists'
  },
  paladino: {
    gear: 'gilded steel plate armor, royal cape, radiant broadsword and crest shield',
    attack: 'heavy downward radiant broadsword strike',
    cast: 'raising glowing golden divine smite sword toward the sky'
  },
  patrulheiro: {
    gear: 'weathered forest-green hooded frontier cloak, quiver and recurve longbow',
    attack: 'drawing recurve longbow string back and loosing an arrow to the right',
    cast: 'aiming bow upward releasing glowing emerald volley of arrows'
  },
  artifice: {
    gear: 'leather workshop coat, brass goggles, glowing vials and sapphire runic crossbow',
    attack: 'aiming and firing sapphire runic crossbow bolt to the right',
    cast: 'deploying glowing blue mechanical runic device forward'
  }
};

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

let storageClient = null;
let bucketEnsured = false;

function sanitizeLore(text) {
  return String(text || '').replace(FORBIDDEN_LORE_RE, 'ancient winged serpent');
}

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
      fileSizeLimit: 8 * 1024 * 1024,
      allowedMimeTypes: ['image/png', 'image/webp', 'image/jpeg']
    });
    if (!error || /already exists|duplicate/i.test(String(error.message || ''))) {
      bucketEnsured = true;
    }
  } catch {
    // Non-fatal
  }
}

async function uploadSheetToSupabase(storagePath, buffer) {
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

function normalizeSpec(raw = {}) {
  const raceId = RACES_BY_ID[raw.raceId] ? raw.raceId : 'humano';
  const classId = CLASS_ACTION_PROMPTS[raw.classId] ? raw.classId : 'guerreiro';
  const rawBody = raw.bodyId || raw.bodyType || (raw.gender === 'f' ? 'feminino' : 'masculino');
  const bodyId = BODIES_BY_ID[rawBody] ? rawBody : 'masculino';
  const rawFace = raw.faceId || raw.faceStyle || 'jovem';
  const faceId = FACES_BY_ID[rawFace] ? rawFace : 'jovem';
  const rawHair = raw.hairStyle === 'tranca' ? 'trancado' : raw.hairStyle === 'moicano' ? 'arrepiado' : (raw.hairStyle || 'curto');
  const hairStyle = HAIR_STYLES_BY_ID[rawHair] ? rawHair : 'curto';
  const hairColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.hairColor || '')) ? String(raw.hairColor).toLowerCase() : '#5c341d';
  const rawSkin = raw.skinTone || raw.skinColor || '';
  const skinTone = /^#[0-9a-fA-F]{6}$/.test(String(rawSkin)) ? String(rawSkin).toLowerCase() : '#f1c29b';
  const customId = raw.characterId ? String(raw.characterId) : null;
  return { raceId, classId, bodyId, faceId, hairStyle, hairColor, skinTone, customId };
}

function buildSpritesheetPrompt(spec) {
  const race = RACES_BY_ID[spec.raceId] || RACES[0];
  const body = BODIES_BY_ID[spec.bodyId] || APPEARANCE_OPTIONS.bodies[0];
  const face = FACES_BY_ID[spec.faceId] || APPEARANCE_OPTIONS.faces[0];
  const hairObj = HAIR_STYLES_BY_ID[spec.hairStyle] || APPEARANCE_OPTIONS.hairStyles[0];
  const clsInfo = CLASS_ACTION_PROMPTS[spec.classId] || CLASS_ACTION_PROMPTS.guerreiro;

  const hairColorDesc = HAIR_COLOR_BY_HEX[spec.hairColor] || 'natural dark';
  const hairDesc = spec.hairStyle === 'careca' ? hairObj.promptDesc : `${hairColorDesc} ${hairObj.promptDesc}`;
  const skinDesc = SKIN_COLOR_BY_HEX[spec.skinTone] || 'natural fantasy skin tone';

  const heroIdentity = `${body.promptDesc}, ${race.visualTraits || 'fantasy adventurer'}, ${face.promptDesc}, ${skinDesc}, ${hairDesc}, wearing ${clsInfo.gear}`;

  const prompt = sanitizeLore(
    `2D game character animation sprite sheet arranged in an exact uniform 4 columns by 4 rows grid (16 full-body poses facing right, evenly spaced, same character proportions in every frame), ` +
    `character: ${heroIdentity}. ` +
    `Row 1 (4 frames): idle breathing stance. ` +
    `Row 2 (4 frames): full walking and running stride cycle with alternating legs. ` +
    `Row 3 (4 frames): ${clsInfo.attack}. ` +
    `Row 4 (4 frames): ${clsInfo.cast}. ` +
    `Art style: hand-painted 2.5D chibi-heroic fantasy RPG style like Tree of Savior and Albion Online, warm painterly brush strokes, crisp dark ink outline, isolated on a solid pure white #FFFFFF background, no grid lines, no boxes, no ground shadows, no text, no labels`
  );

  if (FORBIDDEN_LORE_RE.test(prompt)) {
    throw new Error('Prompt de spritesheet bloqueado pela regra de lore.');
  }
  return prompt;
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
    const err = new Error(
      res.status === 429
        ? 'Cota diária do Cloudflare Workers AI atingida (HTTP 429).'
        : `Cloudflare Flux (${res.status}): ${txt.slice(0, 180)}`
    );
    err.status = res.status;
    throw err;
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = await res.json();
    const b64 = json && json.result && json.result.image;
    if (!b64) throw new Error('Resposta Cloudflare sem imagem.');
    return Buffer.from(b64, 'base64');
  }
  return Buffer.from(await res.arrayBuffer());
}

function removeWhiteBgInPlace(pixels, w, h, { whiteMin = 222, chromaTol = 28 } = {}) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isBg = (idx) => {
    const o = idx * 4;
    if (pixels[o + 3] < 20) return true;
    const r = pixels[o];
    const g = pixels[o + 1];
    const b = pixels[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC >= whiteMin && (maxC - minC) <= chromaTol;
  };

  const enqueue = (x, y) => {
    const idx = y * w + x;
    if (visited[idx] || !isBg(idx)) return;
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

  // 1px anti-halo edge smoothing
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const o = idx * 4;
      const luma = (pixels[o] + pixels[o + 1] + pixels[o + 2]) / 3;
      if (luma < 206) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
        const factor = Math.max(0, Math.min(1, (245 - luma) / 44));
        pixels[o + 3] = Math.round(pixels[o + 3] * factor);
      }
    }
  }
}

function computeVisibleBounds(pixels, w, h) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let visiblePixels = 0;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (pixels[(y * w + x) * 4 + 3] > 24) {
        visiblePixels += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const areaRatio = visiblePixels / Math.max(1, w * h);
  return { left: minX, top: minY, width: bw, height: bh, areaRatio };
}

async function processRawSheetTo512(rawBuffer, { whiteMin = 222, chromaTol = 28 } = {}) {
  if (!sharpLib) {
    throw new Error('Pacote "sharp" é obrigatório para processar spritesheets 4x4.');
  }

  // Standardize input to 1024x1024 RGBA before slicing into 16 cells of 256x256
  const { data: fullData, info: fullInfo } = await sharpLib(rawBuffer)
    .resize(1024, 1024, { fit: 'cover' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const fullPixels = new Uint8Array(fullData);
  removeWhiteBgInPlace(fullPixels, fullInfo.width, fullInfo.height, { whiteMin, chromaTol });

  const cleanFullPng = await sharpLib(Buffer.from(fullPixels), {
    raw: { width: fullInfo.width, height: fullInfo.height, channels: 4 }
  })
    .png()
    .toBuffer();

  const srcCell = 256;
  const extracted = Array.from({ length: 16 }, () => null);

  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const idx = row * 4 + col;
      const { data, info } = await sharpLib(cleanFullPng)
        .extract({ left: col * srcCell, top: row * srcCell, width: srcCell, height: srcCell })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const cellPixels = new Uint8Array(data);
      // Second pass border cleanup inside each cell in case inner frames had isolated white pockets
      removeWhiteBgInPlace(cellPixels, info.width, info.height, { whiteMin, chromaTol });
      const bounds = computeVisibleBounds(cellPixels, info.width, info.height);

      if (!bounds || bounds.areaRatio < MIN_CELL_AREA_RATIO) {
        extracted[idx] = null;
        continue;
      }

      const scale = Math.min(MAX_FRAME_DRAW / bounds.width, MAX_FRAME_DRAW / bounds.height);
      const targetW = Math.max(1, Math.round(bounds.width * scale));
      const targetH = Math.max(1, Math.round(bounds.height * scale));

      const framePng = await sharpLib(Buffer.from(cellPixels), {
        raw: { width: info.width, height: info.height, channels: 4 }
      })
        .extract({ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height })
        .resize(targetW, targetH, { kernel: 'lanczos3' })
        .png()
        .toBuffer();

      extracted[idx] = { framePng, width: targetW, height: targetH };
    }
  }

  // Quality Gate: clone nearest valid frame in same row (or frame 0,0 / first valid) for any empty/broken cell
  const globalFallback = extracted[0] || extracted.find((c) => c !== null);
  if (!globalFallback) {
    throw new Error('Spritesheet gerada não contém quadros válidos após remoção de fundo.');
  }

  const composites = [];
  let repairedCells = 0;

  for (let row = 0; row < 4; row += 1) {
    const rowValid = [];
    for (let c = 0; c < 4; c += 1) {
      if (extracted[row * 4 + c]) rowValid.push(extracted[row * 4 + c]);
    }
    const rowFallback = rowValid[0] || globalFallback;

    for (let col = 0; col < 4; col += 1) {
      const idx = row * 4 + col;
      let cell = extracted[idx];
      if (!cell) {
        // Prefer immediate left or right neighbor in same row
        cell =
          (col > 0 && extracted[idx - 1]) ||
          (col < 3 && extracted[idx + 1]) ||
          rowFallback;
        repairedCells += 1;
      }

      const destLeft = col * CELL_SIZE + Math.round((CELL_SIZE - cell.width) / 2);
      const destTop = row * CELL_SIZE + Math.max(2, FOOT_BASELINE_Y - cell.height);
      composites.push({
        input: cell.framePng,
        left: Math.max(0, destLeft),
        top: Math.max(0, destTop)
      });
    }
  }

  const finalBuf = await sharpLib({
    create: {
      width: CELL_SIZE * 4,
      height: CELL_SIZE * 4,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toBuffer();

  return { buffer: finalBuf, repairedCells };
}

async function generateCharacterSpritesheet(characterSpec, options = {}) {
  const spec = normalizeSpec(characterSpec);
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(spec))
    .digest('hex')
    .slice(0, 16);
  const fileKey = spec.customId ? `${spec.customId}_${hash.slice(0, 8)}` : hash;

  const localOut = options.localOutputPath || path.join(CUSTOM_SPRITES_DIR, `${fileKey}_sheet.png`);
  const localUrl = options.localOutputUrl || `/assets/sprites/custom/${fileKey}_sheet.png`;

  if (!options.force && !options.regenerate && fs.existsSync(localOut) && !options.uploadToSupabase) {
    return { ok: true, cached: true, storage: 'local', hash: fileKey, spritesheetUrl: localUrl };
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!accountId || !apiToken) {
    return {
      ok: false,
      fallback: true,
      error: 'Cloudflare Workers AI não configurado no .env.'
    };
  }

  const prompt = buildSpritesheetPrompt(spec);
  if (options.dryRun) {
    return { ok: true, dryRun: true, hash: fileKey, prompt, spritesheetUrl: localUrl };
  }

  try {
    const rawBuf = await callCloudflareFlux(prompt, accountId, apiToken);
    const { buffer, repairedCells } = await processRawSheetTo512(rawBuf, options);

    // Always write local output when requested or as instant fallback
    try {
      fs.mkdirSync(path.dirname(localOut), { recursive: true });
      fs.writeFileSync(localOut, buffer);
    } catch {
      // Ignore read-only fs errors in ephemeral hosts
    }

    if (options.skipSupabaseUpload) {
      return {
        ok: true,
        cached: false,
        storage: 'local',
        hash: fileKey,
        repairedCells,
        spritesheetUrl: localUrl
      };
    }

    try {
      const publicUrl = await uploadSheetToSupabase(`sheets/${fileKey}_sheet.png`, buffer);
      if (publicUrl) {
        return {
          ok: true,
          cached: false,
          storage: 'supabase',
          hash: fileKey,
          repairedCells,
          spritesheetUrl: publicUrl
        };
      }
    } catch (storageErr) {
      console.warn('[SpritesheetFactory] Falha no Supabase Storage, usando fallback local:', storageErr.message);
    }

    return {
      ok: true,
      cached: false,
      storage: 'local',
      hash: fileKey,
      repairedCells,
      spritesheetUrl: localUrl
    };
  } catch (err) {
    return {
      ok: false,
      fallback: true,
      status: err.status || 500,
      quotaExceeded: err.status === 429,
      error: err.message
    };
  }
}

module.exports = {
  generateCharacterSpritesheet,
  buildSpritesheetPrompt,
  processRawSheetTo512,
  normalizeSpec,
  sanitizeLore,
  CELL_SIZE,
  FOOT_BASELINE_Y,
  MIN_CELL_AREA_RATIO
};
