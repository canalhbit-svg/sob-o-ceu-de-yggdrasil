'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..');
const CUSTOM_SPRITES_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'custom');
const CUSTOM_PORTRAITS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'portraits', 'custom');
const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/i;

const SPRITE_STYLE =
  'hand-painted 2.5D chibi-heroic fantasy RPG character sprite, 3/4 top-down front view, inspired by Tree of Savior and Albion Online, warm painterly brush strokes, crisp dark ink outline, full body centered, isolated on a solid pure white background, no ground shadow, no text';

const PORTRAIT_STYLE =
  'hand-painted high-fantasy RPG character face portrait close-up bust, Baldur\'s Gate style, expressive detailed eyes, warm tavern rim lighting, rich painterly brushwork, centered head and shoulders, no text, no frame, no watermark';

const RACE_PROMPTS = {
  humano: 'Human adventurer',
  anao: 'sturdy stocky Dwarf adventurer with noble features',
  elfo: 'graceful Elf adventurer with long pointed ears',
  draconico: 'proud scaled-kin humanoid adventurer with shimmering reptilian scales, noble snout and crystalline crest',
  golias: 'towering muscular Goliath giant-kin adventurer with subtle tribal stone markings',
  halfling: 'nimble cheerful Halfling adventurer with lively expressive eyes',
  gnomo: 'inventive petite Gnome adventurer with bright curious eyes and slightly pointed ears',
  orc: 'bold fierce Orc adventurer with small lower tusks and strong brow',
  tiefling: 'charismatic Tiefling adventurer with sleek curved horns and glowing eyes',
  aasimar: 'radiant celestial Aasimar adventurer with luminous irises and faint golden aura',
  tabaxi: 'agile Tabaxi feline humanoid adventurer with cat ears and patterned fur',
  genasi: 'elemental Genasi adventurer with glowing crystalline veins and windswept energy',
  tritao: 'aquatic Triton sea-kin adventurer with subtle gill fins and pearlescent sheen',
  firbolg: 'gentle tall Firbolg forest-kin adventurer with mossy accents and serene expression',
  tortle: 'stalwart Tortle turtle-kin humanoid adventurer with armored shell on back',
  kenku: 'clever Kenku raven-feathered avian humanoid adventurer with dark plumage and sleek beak',
  aarakocra: 'noble Aarakocra hawk-feathered winged humanoid adventurer with folded feathered wings',
  minotauro: 'mighty Minotaur bull-headed humanoid adventurer with impressive curved horns',
  metamorfo: 'enigmatic Changeling shapeshifter adventurer with pale ethereal features and luminous eyes',
  forjado_belico: 'heroic Warforged runic construct adventurer with sculpted brass-and-steel plated face and glowing sapphire eyes'
};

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

const BODY_PROMPTS = {
  masculino: 'male athletic build',
  feminino: 'female graceful heroic build',
  robusto: 'broad-shouldered heavy muscular build',
  esguio: 'lithe slender agile build'
};

const FACE_PROMPTS = {
  jovem: 'youthful determined face',
  veterano: 'battle-hardened veteran face with faint scar and seasoned expression',
  nobre: 'refined aristocratic noble face with composed proud gaze',
  selvagem: 'wild untamed fierce face with intense piercing eyes'
};

const HAIR_STYLE_PROMPTS = {
  curto: 'short tousled hair',
  longo: 'long flowing hair',
  tranca: 'intricately braided hair',
  coque: 'tied-up warrior topknot hair',
  moicano: 'bold mohawk hairstyle',
  capuz: 'wearing a stylish hood with hair peeking out',
  careca: 'clean-shaven bald head'
};

const COLOR_NAMES = {
  '#f7dec8': 'fair ivory',
  '#f1c29b': 'warm peach',
  '#d99b6c': 'golden tan',
  '#9c6239': 'warm chestnut brown',
  '#5c3821': 'rich deep ebony brown',
  '#4d7c4f': 'olive emerald green',
  '#b91c1c': 'crimson burgundy',
  '#38bdf8': 'celestial sapphire blue',
  '#94a3b8': 'slate stone gray',
  '#b45309': 'metallic bronze gold',
  '#4d7c0f': 'mossy forest green',
  '#334155': 'obsidian charcoal',
  '#18181b': 'jet black',
  '#3b2416': 'dark chestnut brown',
  '#92400e': 'warm auburn copper',
  '#eab308': 'bright golden blonde',
  '#dc2626': 'fiery crimson red',
  '#e2e8f0': 'silver-white',
  '#7c3aed': 'mystic violet'
};

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

function ensureDirs() {
  fs.mkdirSync(CUSTOM_SPRITES_DIR, { recursive: true });
  fs.mkdirSync(CUSTOM_PORTRAITS_DIR, { recursive: true });
}

function describeColor(hex, fallback) {
  const key = String(hex || '').trim().toLowerCase();
  return COLOR_NAMES[key] || fallback;
}

function sanitizeInput(raw = {}) {
  const raceId = RACE_PROMPTS[raw.raceId] ? raw.raceId : 'humano';
  const classId = CLASS_PROMPTS[raw.classId] ? raw.classId : 'guerreiro';
  const bodyType = BODY_PROMPTS[raw.bodyType] ? raw.bodyType : 'masculino';
  const faceStyle = FACE_PROMPTS[raw.faceStyle] ? raw.faceStyle : 'jovem';
  const hairStyle = HAIR_STYLE_PROMPTS[raw.hairStyle] ? raw.hairStyle : 'curto';
  const hairColor = /^#[0-9a-fA-F]{6}$/.test(String(raw.hairColor || '')) ? String(raw.hairColor).toLowerCase() : '#3b2416';
  const skinTone = /^#[0-9a-fA-F]{6}$/.test(String(raw.skinTone || '')) ? String(raw.skinTone).toLowerCase() : '#f1c29b';
  return { raceId, classId, bodyType, faceStyle, hairStyle, hairColor, skinTone };
}

function buildPrompts(spec) {
  const raceDesc = RACE_PROMPTS[spec.raceId];
  const clsDesc = CLASS_PROMPTS[spec.classId];
  const bodyDesc = BODY_PROMPTS[spec.bodyType];
  const faceDesc = FACE_PROMPTS[spec.faceStyle];
  const hairDesc = spec.hairStyle === 'careca'
    ? HAIR_STYLE_PROMPTS.careca
    : `${describeColor(spec.hairColor, 'dark brown')} ${HAIR_STYLE_PROMPTS[spec.hairStyle]}`;
  const skinDesc = `${describeColor(spec.skinTone, 'warm')} skin or scales tone`;

  const coreIdentity = `${bodyDesc} ${raceDesc}, ${faceDesc}, ${skinDesc}, ${hairDesc}, ${clsDesc}`;
  const spritePrompt = `${coreIdentity}, ${SPRITE_STYLE}`;
  const portraitPrompt = `${bodyDesc} ${raceDesc}, ${faceDesc}, ${skinDesc}, ${hairDesc}, ${clsDesc}, ${PORTRAIT_STYLE}`;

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
  ensureDirs();
  const spec = sanitizeInput(rawInput);
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(spec))
    .digest('hex')
    .slice(0, 16);

  const spriteFile = path.join(CUSTOM_SPRITES_DIR, `${hash}.png`);
  const portraitFile = path.join(CUSTOM_PORTRAITS_DIR, `${hash}.png`);
  const customSpriteUrl = `/assets/sprites/custom/${hash}.png`;
  const portraitUrl = `/assets/portraits/custom/${hash}.png`;

  if (fs.existsSync(spriteFile) && fs.existsSync(portraitFile)) {
    return { ok: true, cached: true, hash, customSpriteUrl, portraitUrl };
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
    const [rawSprite, rawPortrait] = await Promise.all([
      callCloudflareFlux(spritePrompt, accountId, apiToken),
      callCloudflareFlux(portraitPrompt, accountId, apiToken)
    ]);

    const [transparentSprite, cleanPortrait] = await Promise.all([
      removeWhiteBgWithSharp(rawSprite),
      formatPortraitPng(rawPortrait)
    ]);

    fs.writeFileSync(spriteFile, transparentSprite);
    fs.writeFileSync(portraitFile, cleanPortrait);

    return { ok: true, cached: false, hash, customSpriteUrl, portraitUrl };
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
  sanitizeInput
};
