'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');

// ================= CONFIGURAÇÃO & ESTILO FIXO =================
const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const OUT_DIRS = {
  classes: path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'classes'),
  npcs: path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'npcs'),
  enemies: path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'enemies'),
  projectiles: path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'projectiles'),
  props: path.join(ROOT_DIR, 'public', 'assets', 'props'),
  maps: path.join(ROOT_DIR, 'public', 'assets', 'maps'),
  items: path.join(ROOT_DIR, 'public', 'assets', 'icons', 'items'),
  portraitsPresets: path.join(ROOT_DIR, 'public', 'assets', 'portraits', 'presets')
};

const STYLE_BASE =
  'hand-painted 2.5D chibi-heroic fantasy RPG character sprite, 3/4 top-down front view, inspired by Tree of Savior and Albion Online, warm painterly brush strokes, crisp dark ink outline, full body centered, isolated on a solid pure white background, no ground shadow, no text';

const ICON_STYLE =
  'hand-painted 2.5D fantasy RPG inventory item icon, vibrant painterly style with crisp dark ink outline, centered, isolated on a solid pure white background, no text';

const PROJECTILE_STYLE =
  'hand-painted 2.5D fantasy RPG projectile sprite pointing horizontally to the right, crisp dark ink outline, vibrant painterly detail, centered, isolated on a solid pure white background, no ground shadow, no text';

const PROP_STYLE =
  'hand-painted 2.5D top-down 3/4 view fantasy RPG environment prop, inspired by Tree of Savior and Albion Online, warm painterly brush strokes, crisp dark ink outline, centered, isolated on a solid pure white background, no water, no ground shadow, no text';

const INTERIOR_MAP_STYLE =
  'strictly overhead top-down 90-degree bird\'s-eye RPG tabletop battlemap floor plan, cutaway roof showing the entire room from directly above, hand-painted 2.5D fantasy style like Tree of Savior and Albion Online, clear open walkable floor in the center, wooden double entrance door on the bottom south edge, no characters, no first-person perspective, no eye-level camera, no wall close-up, no grid, no text';

const EXTERIOR_MAP_STYLE =
  'strictly overhead top-down bird\'s-eye 2.5D fantasy RPG map looking straight down from high above, painterly style like Tree of Savior and Albion Online, wide walkable dirt or cobblestone paths, no horizon line, no sky, no first-person view, no characters, no grid, no text';

const FACE_PRESET_STYLE =
  'hand-painted high-fantasy RPG character face portrait close-up bust, 1:1 square framing, Baldur\'s Gate and Tree of Savior painterly style, expressive detailed eyes, warm tavern rim lighting, crisp dark ink brushwork, centered head and shoulders, no text, no frame, no watermark';

const INTERIOR_PROMPTS = {
  taberna_ancora_dourada:
    'cozy medieval harbor tavern interior, warm oak floorboards, red woven center rug, long wooden bar counter with bottles and barrels along upper wall, glowing stone fireplace hearth, wooden corner staircase, round wooden tables with stools leaving wide clear center aisles, double exit door at bottom south center, hanging warm candle chandeliers',
  forja_valenmar:
    'medieval fantasy blacksmith forge and armory workshop interior, stone flagstone floor, blazing stone furnace forge with glowing orange embers on north wall, iron anvil and water quench barrel on west side, wooden weapon racks with swords and shields on east side, wide open center floor, double wooden exit door at bottom south center, warm firelight',
  emporio_lyra:
    'magical medieval apothecary and merchant emporium interior, warm timber floorboards, curved wooden alchemy counter at north center, glowing shelves lined with colorful sapphire ruby and emerald potion flasks along west and east walls, herb table and crystal display, wide walkable center floor, double exit door at bottom south center, cozy lantern glow',
  guilda_valenmar:
    'grand medieval adventurers guild hall interior, polished oak planks and heraldic blue-and-gold banners, large wooden bounty notice board covered in parchment contracts on north wall, cozy stone fireplace on west wall, reception counter on northeast side, two tactical planning tables leaving wide center hall, double wooden exit door at bottom south center',
  capitania_valenmar:
    'prestigious maritime harbor master headquarters and cartography hall interior, inlaid dark wood and marble floor, ornate stained-glass windows along north wall casting sunlit beams, admirals oak desk at north center, large carved wooden world map table in center of room surrounded by clear walking aisles, nautical shelves and globes on sides, double exit door at bottom south center'
};

const CF_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const REQUEST_DELAY_MS = 1500;
const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/i;

// ================= DESCRIÇÕES RICAS (100% COERENTES COM O LORE) =================
const NPC_DESCRIPTIONS = {
  mestre_cais:
    'seasoned sturdy Dwarf harbor master man, weathered friendly face, thick braided salt-and-pepper beard, weathered captain tricorn hat, warm amber sailor coat with brass buttons, coiled rope and iron lantern at belt',
  mercadora_valenmar:
    'cheerful Elf merchant woman, warm smile, long braided auburn hair with golden tiara clip, crimson and gold embroidered market tunic, leather merchant satchel overflowing with colorful potions and scrolls',
  guarda_portao:
    'vigilant Human caravan sentinel guard man, determined expression, short dark hair beneath open steel helm, royal blue and silver tabard over plate armor, spear and crest shield',
  taverneiro_bram:
    'jovial broad-shouldered Human tavern innkeeper man, rosy smiling face, neat chestnut mustache and short beard, rolled-up cream linen sleeves, brown leather apron over forest vest, holding a foaming wooden mug of golden mead',
  bardo_elias:
    'charismatic wandering Human bard man, warm smile, windswept auburn hair with feathered velvet cap, plum and gold embroidered traveler cloak, holding an ornate wooden lute',
  ferreiro_dorn:
    'muscular veteran Dwarf master blacksmith man, thick braided copper-gray beard, soot-dusted brow, heavy brown leather smithing apron over steel gauntlets, holding a glowing forged iron hammer',
  lyra_mercadora:
    'elegant Elf alchemist merchant woman, warm emerald eyes, braided chestnut hair with golden clasp, sapphire-and-crimson velvet apothecary robes, holding a glowing cyan potion flask',
  comandante_serena:
    'commanding Human guild leader woman, sharp resolute eyes, silver-streaked dark ponytail, gleaming gold-trimmed steel breastplate with royal crimson cape, resting hand on sword pommel',
  almirante_voss:
    'distinguished older Human naval admiral man, neatly trimmed silver beard, ornate navy-blue maritime coat with gold epaulets and admiral bicorn hat, holding rolled brass spyglass',
  cartografo_tomas:
    'scholarly Gnome cartographer man, round brass spectacles, tousled brown hair, ink-stained parchment vest and leather satchel, holding a rolled golden compass and nautical map'
};

const ENEMY_DESCRIPTIONS = {
  pirata_cabo:
    'rowdy coastal pirate bandit, scowling face with red bandana and eyepatch, tattered crimson vest, leather belt, holding a curved steel cutlass sword',
  contrabandista:
    'sly harbor smuggler rogue, dark violet hood shadowing half of face, sharp glowing eyes, dark leather cloak with hidden pockets, dual wicked daggers',
  caranguejo_recife:
    'giant armored reef crab fantasy monster, vivid orange-red jagged carapace with barnacles and seaweed accents, two oversized snapping claws, expressive glowing yellow stalk eyes',
  capitao_naufragio:
    'imposing giant Orc shipwreck pirate captain mini-boss, scarred gruff face, dark braided beard, grand tattered black-and-crimson captain coat with gold epaulets, oversized captain hat, heavy rusted naval boarding axe'
};

const CLASS_VARIANT_DESCRIPTIONS = {
  barbaro: {
    m: 'muscular Goliath barbarian warrior man, slate-gray skin with blue war paint, black braided mohawk, fierce battle expression, fur-trimmed leather harness, massive two-handed greataxe',
    f: 'fierce Orc barbarian warrior woman, olive-green skin, small tusks, wild braided crimson hair, bold glare, wolf-fur shoulder guards and leather armor, heavy iron battleaxe'
  },
  bardo: {
    m: 'charming Half-Elf bard man, warm tan skin, wavy chestnut hair under feathered velvet cap, playful grin, emerald and gold embroidered doublet, ornate wooden lute',
    f: 'vivacious Tiefling bard woman, warm burgundy skin, small curved horns, flowing raven hair, joyful smile, sapphire capelet and theatrical vest, gilded fantasy violin'
  },
  bruxo: {
    m: 'enigmatic Twilight Elf warlock man, dusky indigo skin, swept-back silver hair, glowing violet eyes, dark high-collared occult cloak, shadowy rune-carved staff',
    f: 'mysterious Human warlock woman, pale porcelain skin, long midnight-black hair with silver streaks, intense gaze, plum hooded coat, glowing purple grimoire and eldritch orb'
  },
  clerigo: {
    m: 'noble Dwarf cleric man, ruddy warm skin, neatly braided golden beard, kind resolute eyes, gleaming white-and-gold sunburst plate armor, blessed iron mace and holy emblem',
    f: 'serene Aasimar cleric woman, warm golden-brown skin, luminous wavy white-gold hair, radiant expression, cobalt and white gilded vestments, glowing celestial staff'
  },
  druida: {
    m: 'wise Firbolg druid man, soft blue-gray skin, mossy auburn beard, gentle eyes, woodland cloak woven with leaves and vines, gnarled living wooden staff with glowing sprouts',
    f: 'spirited Wood Elf druid woman, warm bronze skin, long braided brown hair decorated with wildflowers, lively emerald eyes, bark-and-leaf tunic, flowering nature staff'
  },
  feiticeiro: {
    m: 'charismatic Fire Genasi sorcerer man, glowing amber-bronze skin, windswept flame-copper hair, confident smirk, billowing storm-blue arcane coat, crackling sparks of elemental energy in hands',
    f: 'striking golden-scaled mystical sorceress woman, shimmering bronze-gold scales along cheeks and crystalline brow crest, bright sapphire eyes, regal crimson silk robes, floating radiant azure spell orb'
  },
  guerreiro: {
    m: 'stalwart Human fighter knight man, weathered tanned face with cheek scar, short dark beard, steel plate pauldrons over royal blue tabard, steel longsword and crested shield',
    f: 'resolute Human fighter warrior woman, rich dark brown skin, high braided ponytail, fierce heroic gaze, polished silver breastplate with crimson cloak, broadsword and round steel shield'
  },
  ladino: {
    m: 'nimble Tabaxi feline humanoid rogue man, spotted golden-tan fur, alert emerald cat eyes, hooded dark leather vest and utility belt, twin curved steel daggers',
    f: 'sly Halfling rogue woman, fair freckled face, tousled copper pixie hair, mischievous smirk, charcoal scarf and studded leather armor, gleaming twin daggers'
  },
  mago: {
    m: 'scholarly High Elf wizard man, fair refined features, shoulder-length white hair, round brass spectacles, pointed starry indigo wizard hat and robes, sapphire-crystal staff',
    f: 'brilliant Gnome wizard woman, rosy cheeks, voluminous curly violet hair, bright curious eyes, bronze-trimmed royal blue robes, floating rune tome and crystal wand'
  },
  monge: {
    m: 'disciplined Human martial monk man, warm tanned features, clean-shaven head, calm focused expression, saffron and navy martial arts robes, glowing wind-rune hand wraps',
    f: 'agile Triton aquatic monk woman, luminous aquamarine skin, braided deep-teal hair, poised martial stance, flowing white and sea-foam sash, glowing energy fist wraps'
  },
  paladino: {
    m: 'heroic Warforged runic construct paladin knight, sculpted burnished brass and silver armored visage with glowing sapphire eyes, ornate white-and-gold plate armor, radiant broadsword and tower shield',
    f: 'valiant Human paladin woman, warm olive skin, braided blonde crown hairstyle, noble expression, gilded steel plate armor, royal blue cape, luminous warhammer and kite shield'
  },
  patrulheiro: {
    m: 'rugged Wood Elf ranger man, sun-tanned face, braided dark brown hair, weathered forest-green hooded cloak, leather arrow quiver, carved recurve longbow',
    f: 'sharp-eyed Human ranger woman, warm amber skin, long black ponytail with feather ornament, leather frontier coat, sturdy wooden longbow and quiver'
  },
  artifice: {
    m: 'inventive Gnome artificer man, warm tan skin, tousled brown hair, brass goggles resting on forehead, leather workshop apron with glowing sapphire vials, intricate runic crossbow',
    f: 'clever Dwarf artificer woman, fair freckled face, thick braided fiery-red hair, brass magnifying monocle, reinforced clockwork rune coat, glowing blue runic crossbow'
  }
};

const ITEM_DESCRIPTIONS = {
  espada_curta: 'gleaming steel short sword with leather-wrapped hilt and brass crossguard',
  machado_grande: 'massive two-handed barbarian greataxe with notched steel double blade and fur grip',
  adaga_costeira: 'curved coastal steel dagger with brass guard and teal cord handle',
  arco_curto: 'compact curved wooden shortbow with taut bowstring and leather grip',
  arco_longo: 'elegant tall ranger longbow carved from pale yew wood with silver tips',
  cajado_arcano: 'ornate gnarled wizard staff topped with a glowing cyan arcane crystal',
  maca_ferro: 'flanged iron cleric mace with golden bands and sturdy oak handle',
  besta_runica: 'intricate dwarven mechanical crossbow etched with glowing sapphire runes',
  manoplas_vento: 'wrapped martial arts leather gauntlets with engraved teal wind plates',
  lamina_valenmar: 'masterwork Valenmar longsword with sapphire pommel gem and polished steel blade',
  adaga_sombras: 'dark obsidian-steel assassin dagger wreathed in subtle violet shadow wisps',
  machado_tempestade: 'colossal naval storm battleaxe with sea-blue runic engravings along the heavy blade',
  cajado_raizes: 'ancient Yggdrasil rootwood staff entwined with glowing emerald leaves and golden sap',
  besta_precisao: 'precision brass-and-steel repeating runic crossbow with glowing blue coil lens',
  escudo_madeira: 'sturdy round oak wooden shield reinforced with iron rim and center boss',
  orbe_celeste: 'luminous translucent celestial crystal sphere floating inside delicate gold rings',
  vestes_tecido: 'folded royal-blue mage cloth robes trimmed with golden arcane embroidery',
  couro_batido: 'fitted brown studded leather jerkin armor with brass buckles and straps',
  cota_malha: 'gleaming interlocking silver steel chainmail hauberk with leather belt',
  armadura_placas: 'heroic polished steel knight breastplate with gilded trim and blue crest',
  elmo_couro: 'rugged adventurer stitched leather hood and cowl with brass clasp',
  elmo_ferro: 'forged iron warrior helmet with reinforced nasal guard and brow rim',
  botas_viajante: 'sturdy brown leather traveler boots with cuffed tops and brass buckles',
  botas_vendaval: 'winged sapphire-and-silver enchanted wind boots glowing with light breeze magic',
  amuleto_safira: 'ornate silver pendant necklace holding a glowing faceted sapphire-blue gemstone',
  anel_mare: 'delicate silver ring shaped like an ocean wave holding a bright turquoise pearl',
  pocao_vida_menor: 'round glass fantasy potion bottle filled with glowing ruby-red healing liquid and cork stopper',
  pocao_mana_menor: 'faceted glass elixir flask filled with shimmering sapphire-blue mana liquid and cork stopper',
  hidromel_dourado: 'carved oak tavern tankard mug overflowing with golden honey mead and creamy foam',
  ensopado_porto: 'rustic wooden bowl of steaming savory harbor stew with herbs and golden broth',
  pedra_oval_safira: 'mysterious smooth oval sapphire-blue ancient stone radiating warm golden-blue inner shimmer and subtle runes'
};

const PROJECTILE_DESCRIPTIONS = {
  arrow: 'sleek wooden ranger arrow with sharp gleaming steel broadhead arrowhead and emerald-and-white feathered fletching',
  runic_bolt: 'compact forged metallic crossbow bolt inlaid with glowing sapphire-blue arcane runes and cyan energy tip',
  fireball: 'blazing hand-painted elemental fire comet projectile with bright golden-white core and swirling orange flame tail',
  arcane_bolt: 'crystalline cyan-and-indigo arcane magic missile dart surrounded by shimmering starlight energy',
  shadow_orb: 'menacing dark violet-and-obsidian shadow energy sphere trailing wisps of twilight mist',
  holy_ray: 'radiant golden-white celestial lance beam of sacred sunlight with ornate halo rings',
  dagger_throw: 'sleek balanced silver-and-obsidian throwing dagger with wrapped leather hilt and bright metallic edge'
};

const PROP_DESCRIPTIONS = {
  barco_mercante:
    'small wooden merchant sailing boat with furled cream sails, coiled ropes, wooden cargo crates and supply barrels inside',
  bandeira_valenmar:
    'ornate wooden flagpole with a sapphire-blue and gold heraldic coastal banner fluttering gently in the wind',
  barco_pirata:
    'weathered dark wooden pirate skiff boat with oars, tattered crimson-and-black flag on a short mast, and rugged planks'
};

// ================= UTILITÁRIOS =================
function ensureDirectories() {
  for (const dir of Object.values(OUT_DIRS)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), 'utf8'));
}

function loadLockedMapsConfig() {
  const lockedPath = path.join(DATA_DIR, 'locked_maps.json');
  if (!fs.existsSync(lockedPath)) {
    return { lockedMaps: [], approvedInteriorTemplates: {}, realmAmbientTints: {} };
  }
  return JSON.parse(fs.readFileSync(lockedPath, 'utf8'));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertLoreSafe(prompt, label) {
  if (FORBIDDEN_LORE_RE.test(prompt)) {
    throw new Error(`Violação da regra de lore detectada no prompt de "${label}"!`);
  }
}

// ================= REMOÇÃO DE FUNDO TRANSPARENTE =================
let imglyRemoveBackground = null;
let sharpLib = null;

async function initBackgroundRemover(useImgly = false) {
  if (useImgly) {
    // Load @imgly in isolation (never mix libvips DLLs with root sharp in the same process on Windows)
    try {
      const mod = await import('@imgly/background-removal-node');
      imglyRemoveBackground = mod.removeBackground || (mod.default && mod.default.removeBackground) || null;
      if (imglyRemoveBackground) {
        console.log('[BG] Motor ativo: @imgly/background-removal-node');
        return;
      }
    } catch (err) {
      console.warn(`[BG] @imgly indisponível (${err.message}); alternando para sharp.`);
    }
  }

  try {
    sharpLib = require('sharp');
    console.log('[BG] Motor ativo: sharp (remoção de fundo branco por flood-fill de bordas + suavização de contorno)');
  } catch (err) {
    sharpLib = null;
    console.warn(`[BG] AVISO: sharp indisponível (${err.message}). As imagens serão salvas sem remoção de fundo.`);
  }
}

async function removeWhiteBgWithSharp(imageBuffer) {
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

  // Detect near-white background pixel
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
    if (visited[idx]) return;
    if (!isBgLike(idx)) return;
    visited[idx] = 1;
    queue[tail++] = idx;
  };

  // Seed flood-fill from all 4 outer edges so internal white details stay untouched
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
    pixels[idx * 4 + 3] = 0; // fully transparent

    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  // Soft 1px fringe de-halo on border pixels touching transparent background
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const o = idx * 4;
      const r = pixels[o];
      const g = pixels[o + 1];
      const b = pixels[o + 2];
      const luma = (r + g + b) / 3;
      if (luma < 205) continue;

      const touchesTransparent =
        visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w];
      if (touchesTransparent) {
        const factor = Math.max(0, Math.min(1, (245 - luma) / 45));
        pixels[o + 3] = Math.round(pixels[o + 3] * factor);
      }
    }
  }

  return sharpLib(Buffer.from(pixels), { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function convertToTransparentPng(rawBuffer) {
  if (imglyRemoveBackground) {
    try {
      const blob = new Blob([rawBuffer], { type: 'image/png' });
      const outBlob = await imglyRemoveBackground(blob, { output: { format: 'image/png' } });
      return Buffer.from(await outBlob.arrayBuffer());
    } catch (err) {
      console.warn(`  [BG] @imgly falhou (${err.message}); usando fallback sharp...`);
    }
  }

  if (sharpLib) {
    return removeWhiteBgWithSharp(rawBuffer);
  }

  return rawBuffer;
}

// ================= CLOUDFLARE WORKERS AI =================
async function generateImageBuffer(prompt, accountId, apiToken) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${CF_MODEL}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      prompt,
      steps: 4
    })
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error(`AUTENTICAÇÃO (${res.status}): Verifique CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN (permissão Workers AI Read/Edit). Detalhe: ${bodyText.slice(0, 240)}`);
    }
    if (res.status === 429) {
      throw new Error(`COTA_EXCEDIDA (429): Limite diário ou rate limit do Cloudflare Workers AI atingido. Tente novamente mais tarde. Detalhe: ${bodyText.slice(0, 240)}`);
    }
    throw new Error(`Erro Cloudflare API (${res.status}): ${bodyText.slice(0, 260)}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = await res.json();
    if (json.success === false) {
      const msg = (json.errors || []).map((e) => e.message).join('; ') || 'Erro desconhecido';
      throw new Error(`Cloudflare retornou erro: ${msg}`);
    }
    const b64 = json.result && json.result.image;
    if (!b64) {
      throw new Error('Resposta JSON da Cloudflare não contém result.image.');
    }
    return Buffer.from(b64, 'base64');
  }

  return Buffer.from(await res.arrayBuffer());
}

// ================= MONTAGEM DOS LOTES =================
function buildNpcJobs() {
  const npcs = loadJson('npcs.json');
  return npcs
    .filter((npc) => !npc.isObject && !npc.isPropOnly)
    .map((npc) => {
      const desc =
        NPC_DESCRIPTIONS[npc.id] ||
        `friendly fantasy RPG town NPC named ${npc.nome}, ${npc.titulo || 'villager'}, distinctive medieval coastal clothing`;
      return {
        category: 'npcs',
        label: `NPC: ${npc.nome} (${npc.id})`,
        outPath: path.join(OUT_DIRS.npcs, `${npc.id}.png`),
        prompt: `${desc}, ${STYLE_BASE}`,
        keepBackground: false
      };
    });
}

function buildEnemyJobs() {
  const enemies = loadJson('enemies.json');
  return enemies.map((enemy) => {
    const desc =
      ENEMY_DESCRIPTIONS[enemy.id] ||
      `hostile fantasy RPG enemy creature ${enemy.nome}, fierce battle pose`;
    return {
      category: 'enemies',
      label: `Inimigo: ${enemy.nome} (${enemy.id})`,
      outPath: path.join(OUT_DIRS.enemies, `${enemy.id}.png`),
      prompt: `${desc}, ${STYLE_BASE}`
    };
  });
}

function buildItemJobs() {
  const items = loadJson('items.json');
  return items.map((item) => {
    const desc =
      ITEM_DESCRIPTIONS[item.id] ||
      `fantasy RPG item ${item.nome} (${item.slot || item.tipo || 'artifact'})`;
    return {
      category: 'items',
      label: `Item: ${item.nome} (${item.id})`,
      outPath: path.join(OUT_DIRS.items, `${item.id}.png`),
      prompt: `${desc}, ${ICON_STYLE}`
    };
  });
}

function buildClassJobs() {
  const classes = loadJson('classes.json');
  const jobs = [];
  for (const cls of classes) {
    const pair = CLASS_VARIANT_DESCRIPTIONS[cls.id] || {
      m: `heroic male fantasy ${cls.nome} adventurer with distinctive face and class weapon`,
      f: `heroic female fantasy ${cls.nome} adventurer with distinctive face and class weapon`
    };
    jobs.push({
      category: 'classes',
      label: `Classe: ${cls.nome} (Masculino — ${cls.id}_m)`,
      outPath: path.join(OUT_DIRS.classes, `${cls.id}_m.png`),
      prompt: `${pair.m}, ${STYLE_BASE}`
    });
    jobs.push({
      category: 'classes',
      label: `Classe: ${cls.nome} (Feminino — ${cls.id}_f)`,
      outPath: path.join(OUT_DIRS.classes, `${cls.id}_f.png`),
      prompt: `${pair.f}, ${STYLE_BASE}`
    });
  }
  return jobs;
}

function buildProjectileJobs() {
  return Object.entries(PROJECTILE_DESCRIPTIONS).map(([id, desc]) => ({
    category: 'projectiles',
    label: `Projétil: ${id}`,
    outPath: path.join(OUT_DIRS.projectiles, `${id}.png`),
    prompt: `${desc}, ${PROJECTILE_STYLE}`
  }));
}

function buildPropJobs() {
  return Object.entries(PROP_DESCRIPTIONS).map(([id, desc]) => ({
    category: 'props',
    label: `Prop: ${id}`,
    outPath: path.join(OUT_DIRS.props, `${id}.png`),
    prompt: `${desc}, ${PROP_STYLE}`,
    keepBackground: false
  }));
}

function buildInteriorJobs() {
  return Object.entries(INTERIOR_PROMPTS).map(([id, desc]) => ({
    category: 'interiors',
    mapId: id,
    label: `Interior: ${id}`,
    outPath: path.join(OUT_DIRS.maps, `${id}.jpg`),
    prompt: `${desc}, ${INTERIOR_MAP_STYLE}`,
    keepBackground: true,
    outputJpg16x9: true
  }));
}

function buildFaceJobs() {
  const opts = loadJson('appearance_options.json');
  const faces = opts.faces || [];
  const jobs = [];
  for (const face of faces) {
    for (const gender of ['m', 'f']) {
      const genderDesc = gender === 'f' ? 'female fantasy adventurer hero' : 'male fantasy adventurer hero';
      jobs.push({
        category: 'faces',
        label: `Rosto Preset: ${face.nome} (${gender.toUpperCase()})`,
        outPath: path.join(OUT_DIRS.portraitsPresets, `${face.id}_${gender}.png`),
        prompt: `${genderDesc}, ${face.promptDesc}, ${FACE_PRESET_STYLE}`,
        keepBackground: true,
        outputPortrait320: true
      });
    }
  }
  return jobs;
}

function buildAtlasMapJob(mapId) {
  const atlas = loadJson('world_atlas.json');
  const loc = (atlas.locais || []).find((l) => l.id === mapId);
  if (!loc) {
    throw new Error(`Local "${mapId}" não encontrado em data/world_atlas.json.`);
  }
  const desc = `fantasy RPG ${loc.tipo} environment in ${loc.reino}, biome ${String(loc.bioma || '').replace(/_/g, ' ')}, inspired by "${loc.nome}", scenic terrain paths and landmarks, clear central navigable trails`;
  return [
    {
      category: 'map',
      mapId: loc.id,
      label: `Mapa Atlas: ${loc.nome} (${loc.id})`,
      outPath: path.join(OUT_DIRS.maps, `${loc.id}.jpg`),
      prompt: `${desc}, ${EXTERIOR_MAP_STYLE}`,
      keepBackground: true,
      outputJpg16x9: true
    }
  ];
}

// ================= EXECUÇÃO PRINCIPAL =================
function printUsage() {
  console.log(`
Fábrica Automática de Assets — Sob o Céu de Yggdrasil
Uso:
  node tools/gerar_assets.js <lote> [mapId] [--force] [--dry-run]

Lotes disponíveis:
  npcs         Gera sprites transparentes para data/npcs.json
  enemies      Gera sprites transparentes para data/enemies.json
  items        Gera ícones transparentes para data/items.json
  classes      Gera variações _m.png e _f.png para as 13 classes
  projectiles  Gera os 7 sprites 2.5D de projéteis em sprites/projectiles/
  props        Gera objetos animados de cenário em public/assets/props/
  interiors    Gera os 5 mapas internos 16:9 de Porto Valenmar em public/assets/maps/
  faces        Gera os 12 retratos de rosto preset (6 rostos x m/f) em public/assets/portraits/presets/
  map <mapId>  Gera o mapa 2.5D de um local de data/world_atlas.json
  all          Executa todos os lotes acima em sequência

Opções:
  --force          Sobrescreve arquivos que já existem (exceto mapas travados em data/locked_maps.json)
  --unlock-locked  Permite explicitamente sobrescrever um mapa listado em data/locked_maps.json
  --dry-run        Valida prompts e arquivos sem chamar a API
`);
}

async function main() {
  const args = process.argv.slice(2);
  const positional = args.filter((a) => !a.startsWith('--'));
  const mode = (positional[0] || '').toLowerCase();
  const targetArg = positional[1] || '';
  const force = args.includes('--force');
  const unlockLocked = args.includes('--unlock-locked');
  const dryRun = args.includes('--dry-run');
  const useImgly = args.includes('--bg=imgly');
  const lockedConfig = loadLockedMapsConfig();
  const lockedMapIds = new Set(lockedConfig.lockedMaps || []);

  if (!['npcs', 'enemies', 'items', 'classes', 'projectiles', 'props', 'interiors', 'faces', 'map', 'all'].includes(mode)) {
    printUsage();
    process.exit(mode ? 1 : 0);
  }

  ensureDirectories();

  let jobs = [];
  if (mode === 'npcs' || mode === 'all') jobs = jobs.concat(buildNpcJobs());
  if (mode === 'enemies' || mode === 'all') jobs = jobs.concat(buildEnemyJobs());
  if (mode === 'items' || mode === 'all') jobs = jobs.concat(buildItemJobs());
  if (mode === 'classes' || mode === 'all') jobs = jobs.concat(buildClassJobs());
  if (mode === 'projectiles' || mode === 'all') jobs = jobs.concat(buildProjectileJobs());
  if (mode === 'props' || mode === 'all') jobs = jobs.concat(buildPropJobs());
  if (mode === 'interiors' || mode === 'all') jobs = jobs.concat(buildInteriorJobs());
  if (mode === 'faces' || mode === 'all') jobs = jobs.concat(buildFaceJobs());
  if (mode === 'map') {
    if (!targetArg) {
      console.error('[ERRO] Informe o mapId do atlas. Exemplo: node tools/gerar_assets.js map estrada_da_falesia');
      process.exit(1);
    }
    jobs = jobs.concat(buildAtlasMapJob(targetArg));
  }

  // Lore validation before any network request
  for (const job of jobs) {
    assertLoreSafe(job.prompt, job.label);
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();

  if (!dryRun && (!accountId || !apiToken)) {
    console.error('\n[ERRO] Credenciais da Cloudflare ausentes no arquivo .env!');
    console.error('Adicione as duas variáveis abaixo no seu .env:');
    console.error('  CLOUDFLARE_ACCOUNT_ID=seu_account_id');
    console.error('  CLOUDFLARE_API_TOKEN=seu_api_token_workers_ai\n');
    process.exit(1);
  }

  await initBackgroundRemover(useImgly);

  console.log(`\n=== Fábrica de Assets Yggdrasil | Lote: ${mode.toUpperCase()} (${jobs.length} itens)${force ? ' [--force]' : ''}${dryRun ? ' [--dry-run]' : ''} ===\n`);

  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < jobs.length; i += 1) {
    const job = jobs[i];
    const relOut = path.relative(ROOT_DIR, job.outPath);
    const exists = fs.existsSync(job.outPath);

    if (job.mapId && lockedMapIds.has(job.mapId) && !unlockLocked) {
      skipped += 1;
      console.log(`[${i + 1}/${jobs.length}] BLOQUEADO (mapa protegido em data/locked_maps.json): ${relOut} — use --unlock-locked para liberar.`);
      continue;
    }

    if (exists && !force) {
      skipped += 1;
      console.log(`[${i + 1}/${jobs.length}] PULADO (já existe): ${relOut}`);
      continue;
    }

    if (dryRun) {
      console.log(`[${i + 1}/${jobs.length}] DRY-RUN -> ${relOut}`);
      console.log(`    Prompt: ${job.prompt.slice(0, 125)}...`);
      continue;
    }

    console.log(`[${i + 1}/${jobs.length}] Gerando ${job.label} -> ${relOut}...`);
    try {
      const rawBuf = await generateImageBuffer(job.prompt, accountId, apiToken);
      let finalBuf;
      if (job.outputJpg16x9 && sharpLib) {
        finalBuf = await sharpLib(rawBuf)
          .resize(1600, 900, { fit: 'cover' })
          .jpeg({ quality: 92 })
          .toBuffer();
      } else if (job.outputPortrait320 && sharpLib) {
        finalBuf = await sharpLib(rawBuf)
          .resize(320, 320, { fit: 'cover', position: 'attention' })
          .png({ compressionLevel: 9 })
          .toBuffer();
      } else if (job.keepBackground) {
        finalBuf = rawBuf;
      } else {
        finalBuf = await convertToTransparentPng(rawBuf);
      }
      fs.writeFileSync(job.outPath, finalBuf);
      generated += 1;
      console.log(`  ✓ Salvo com sucesso (${Math.round(finalBuf.length / 1024)} KB)`);
    } catch (err) {
      failed += 1;
      console.error(`  ✗ Falha em ${job.label}: ${err.message}`);
      if (String(err.message).startsWith('AUTENTICAÇÃO') || String(err.message).startsWith('COTA_EXCEDIDA')) {
        console.error('\n[INTERROMPIDO] Corrija o token ou aguarde a renovação da cota diária e rode novamente (arquivos já gerados serão pulados automaticamente).');
        break;
      }
    }

    if (i < jobs.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  console.log(`\n=== Resumo: ${generated} gerado(s), ${skipped} pulado(s), ${failed} erro(s) ===\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[ERRO FATAL]', err.message);
  process.exit(1);
});
