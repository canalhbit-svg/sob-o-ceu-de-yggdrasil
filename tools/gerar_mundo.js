'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const MAPS_DATA_DIR = path.join(DATA_DIR, 'maps');
const PUBLIC_MAPS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'maps');
const PUBLIC_NPCS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'npcs');
const PUBLIC_ENEMIES_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'enemies');
const STATE_FILE = path.join(DATA_DIR, 'world_gen_state.json');

const FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const LLAMA_MODEL = '@cf/meta/llama-3.1-8b-instruct';
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const MAX_PERSPECTIVE_ATTEMPTS = 3;
const REQUEST_DELAY_MS = 1600;

const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/gi;

const MAP_STYLE =
  'strictly overhead top-down bird\'s-eye 2.5D fantasy RPG map looking straight down from high above, painterly style like Tree of Savior and Albion Online, wide walkable dirt or cobblestone paths, no horizon line, no sky, no first-person view, no characters, no grid, no text';

const PERSPECTIVE_JUDGE_PROMPT =
  "Is this image strictly a top-down bird's-eye RPG map looking down at the ground/floor, with NO first-person eye-level wall perspective and NO horizon/sky? Reply ONLY with YES or NO.";

const WATER_BIOMES = new Set([
  'porto_costeiro',
  'praia_rochosa',
  'vila_pescadores',
  'mangue_nevoeiro',
  'penhasco_maritimo',
  'ruinas_costeiras',
  'mar_arquipelago',
  'cidade_ilha',
  'vila_sobre_agua',
  'atol_tropical',
  'porto_corsario',
  'cemiterio_navios',
  'ilha_farol',
  'fortaleza_marinha',
  'cidade_oasis',
  'clareira_magica',
  'pantano_antigo'
]);

const CITY_INTERIOR_DEFS = [
  { key: 'taberna', prefix: 'taberna', title: 'Taberna de', sourceJson: 'taberna_ancora_dourada.json', door: { x: 250, y: 270, w: 66, h: 42 }, role: 'tavern' },
  { key: 'forja', prefix: 'forja', title: 'Forja de', sourceJson: 'forja_valenmar.json', door: { x: 480, y: 270, w: 66, h: 42 }, role: 'blacksmith', cityOnly: true },
  { key: 'emporio', prefix: 'emporio', title: 'Empório de', sourceJson: 'emporio_lyra.json', door: { x: 1050, y: 270, w: 66, h: 42 }, role: 'merchant' },
  { key: 'guilda', prefix: 'guilda', title: 'Guilda de', sourceJson: 'guilda_valenmar.json', door: { x: 1270, y: 270, w: 66, h: 42 }, role: 'guild', cityOnly: true }
];

const REALM_REPUTATION_KEY = {
  costa_valenmar: 'valenmar',
  terras_altas_khar_yggdras: 'khar_yggdras',
  bosques_aethel_sylva: 'aethel_sylva',
  planaltos_sol_drakkar: 'sol_drakkar',
  arquipelago_das_mares: 'valenmar',
  picos_vael_korr: 'vael_korr'
};

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

// ================= FILTRO ABSOLUTO DE LORE =================
function sanitizeLore(input, mode = 'pt') {
  const replacement = mode === 'en' ? 'ancient winged serpent' : 'serpente ancestral';
  if (typeof input === 'string') {
    return input.replace(FORBIDDEN_LORE_RE, replacement);
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeLore(item, mode));
  }
  if (input && typeof input === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      out[k] = sanitizeLore(v, mode);
    }
    return out;
  }
  return input;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const safeData = sanitizeLore(data, 'pt');
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(safeData, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function loadLockedMapsConfig() {
  return (
    loadJson(path.join(DATA_DIR, 'locked_maps.json')) || {
      lockedMaps: [],
      approvedInteriorTemplates: {},
      realmAmbientTints: {}
    }
  );
}

function slugId(raw, fallback) {
  const s = String(raw || fallback || 'item')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return s || fallback;
}

function isQuotaError(err) {
  const msg = String((err && err.message) || err || '');
  return (
    (err && (err.status === 429 || err.code === 'QUOTA_EXCEEDED')) ||
    /\b429\b|quota|rate.?limit|daily.?limit|neurons/i.test(msg)
  );
}

function mapArtExistsOnDisk(mapId) {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp']) {
    if (fs.existsSync(path.join(PUBLIC_MAPS_DIR, `${mapId}${ext}`))) {
      return true;
    }
  }
  return false;
}

function loadGenState(atlas, lockedMapIds) {
  const raw = loadJson(STATE_FILE, { updatedAt: null, locations: {} });
  const state = {
    updatedAt: raw.updatedAt || null,
    locations: raw.locations && typeof raw.locations === 'object' ? { ...raw.locations } : {}
  };

  const allNpcs = loadJson(path.join(DATA_DIR, 'npcs.json'), []);
  const allEnemies = loadJson(path.join(DATA_DIR, 'enemies.json'), []);

  for (const loc of atlas.locais || []) {
    const prev = state.locations[loc.id] || { dataDone: false, mapArtDone: false, spritesDone: false };
    const mapJsonExists = fs.existsSync(path.join(MAPS_DATA_DIR, `${loc.id}.json`));
    const artExists = mapArtExistsOnDisk(loc.id);

    // Check if NPCs/enemies belonging to this location already have sprites on disk
    const mapNpcs = allNpcs.filter((n) => n.mapId === loc.id && !n.isPropOnly);
    const mapJson = mapJsonExists ? loadJson(path.join(MAPS_DATA_DIR, `${loc.id}.json`), null) : null;
    const mapEnemyIds = mapJson && Array.isArray(mapJson.spawns) ? [...new Set(mapJson.spawns.map((s) => s.enemyId))] : [];
    const hasEntities = mapNpcs.length > 0 || mapEnemyIds.length > 0;
    const allNpcSpritesOk = mapNpcs.every((n) => fs.existsSync(path.join(PUBLIC_NPCS_DIR, `${n.id}.png`)));
    const allEnemySpritesOk = mapEnemyIds.every(
      (eid) => !allEnemies.some((e) => e.id === eid) || fs.existsSync(path.join(PUBLIC_ENEMIES_DIR, `${eid}.png`))
    );

    state.locations[loc.id] = {
      dataDone: Boolean(prev.dataDone || mapJsonExists || lockedMapIds.has(loc.id)),
      mapArtDone: Boolean(prev.mapArtDone || artExists || lockedMapIds.has(loc.id)),
      spritesDone: Boolean(prev.spritesDone || (hasEntities && allNpcSpritesOk && allEnemySpritesOk) || lockedMapIds.has(loc.id)),
      lastError: prev.lastError || null
    };
  }

  return state;
}

function saveGenState(state) {
  state.updatedAt = new Date().toISOString();
  saveJson(STATE_FILE, state);
}

// ================= JUIZ DE PERSPECTIVA + FLUX =================
async function judgeTopDownPerspective(imageBuffer, accountId, apiToken) {
  let checkBuf = imageBuffer;
  if (sharpLib) {
    try {
      checkBuf = await sharpLib(imageBuffer)
        .resize(768, 432, { fit: 'cover' })
        .jpeg({ quality: 80 })
        .toBuffer();
    } catch {
      checkBuf = imageBuffer;
    }
  }

  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${VISION_MODEL}`;
  const dataUri = `data:image/jpeg;base64,${checkBuf.toString('base64')}`;

  const tryCall = async (payload) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      const err = new Error(`Vision (${res.status}): ${txt.slice(0, 180)}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  };

  let json;
  try {
    json = await tryCall({
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: PERSPECTIVE_JUDGE_PROMPT },
            { type: 'image_url', image_url: { url: dataUri } }
          ]
        }
      ],
      max_tokens: 16
    });
  } catch (err) {
    if (err.status === 400) {
      json = await tryCall({
        prompt: PERSPECTIVE_JUDGE_PROMPT,
        image: Array.from(checkBuf),
        max_tokens: 16
      });
    } else {
      throw err;
    }
  }

  const rawAnswer = String(
    (json && json.result && (json.result.response || json.result.text)) ||
    (json && json.result && json.result.choices && json.result.choices[0] && json.result.choices[0].message && json.result.choices[0].message.content) ||
    ''
  ).trim();
  const normalized = rawAnswer.replace(/^[^A-Za-z]+/, '').toUpperCase();
  return { approved: normalized.startsWith('YES'), rawAnswer };
}

async function generateMapImage(loc, accountId, apiToken) {
  const biomeEn = String(loc.bioma || loc.tipo || 'coastal_road').replace(/_/g, ' ');
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${FLUX_MODEL}`;
  let finalRawBuf = null;

  for (let attempt = 1; attempt <= MAX_PERSPECTIVE_ATTEMPTS; attempt += 1) {
    const extraEnforcement =
      attempt > 1
        ? ', strictly 90-degree vertical aerial camera looking straight down at ground floor, zero horizon, zero sky, tabletop battlemap view'
        : '';
    const prompt = sanitizeLore(
      `fantasy RPG ${loc.tipo} region "${loc.nome}" in ${loc.reino}, ${biomeEn} landscape, scenic landmarks and clear open paths crossing north south west and east, ${MAP_STYLE}${extraEnforcement}`,
      'en'
    );

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ prompt, steps: 5 })
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error(`Flux (${res.status}): ${body.slice(0, 220)}`);
      err.status = res.status;
      throw err;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    let rawBuf;
    if (contentType.includes('application/json')) {
      const json = await res.json();
      if (!json.result || !json.result.image) throw new Error('Resposta Flux sem imagem.');
      rawBuf = Buffer.from(json.result.image, 'base64');
    } else {
      rawBuf = Buffer.from(await res.arrayBuffer());
    }

    try {
      const verdict = await judgeTopDownPerspective(rawBuf, accountId, apiToken);
      if (verdict.approved) {
        console.log(`  ✓ [Juiz de Perspectiva] Tentativa ${attempt}/${MAX_PERSPECTIVE_ATTEMPTS} APROVADA ("${verdict.rawAnswer}")`);
        finalRawBuf = rawBuf;
        break;
      }
      console.warn(
        `  ! [Juiz de Perspectiva] Tentativa ${attempt}/${MAX_PERSPECTIVE_ATTEMPTS} REJEITADA ("${verdict.rawAnswer || 'vazio'}") — descartando.`
      );
    } catch (visionErr) {
      if (isQuotaError(visionErr)) throw visionErr;
      console.warn(
        `  ! [AVISO Juiz de Perspectiva] API de visão (${VISION_MODEL}) indisponível (${visionErr.message}). Salvando imagem gerada para revisão.`
      );
      finalRawBuf = rawBuf;
      break;
    }

    if (attempt < MAX_PERSPECTIVE_ATTEMPTS) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  if (!finalRawBuf) {
    console.warn(
      `  ! [AVISO Juiz de Perspectiva] Todas as ${MAX_PERSPECTIVE_ATTEMPTS} tentativas para "${loc.id}" foram rejeitadas. Nenhuma imagem foi salva.`
    );
    return null;
  }

  fs.mkdirSync(PUBLIC_MAPS_DIR, { recursive: true });
  const outFile = path.join(PUBLIC_MAPS_DIR, `${loc.id}.jpg`);

  if (sharpLib) {
    const jpgBuf = await sharpLib(finalRawBuf)
      .resize(1600, 900, { fit: 'cover' })
      .jpeg({ quality: 90 })
      .toBuffer();
    fs.writeFileSync(outFile, jpgBuf);
  } else {
    fs.writeFileSync(outFile, finalRawBuf);
  }
  return outFile;
}

// ================= GERAÇÃO DE CONTEÚDO (LLAMA + FALLBACK DETERMINÍSTICO) =================
async function generateRegionContentWithLlama(loc, safeZone, isBossZone, accountId, apiToken) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${LLAMA_MODEL}`;
  const systemPrompt =
    'Você é o roteirista e game designer do RPG "Sob o Céu de Yggdrasil". ' +
    'Responda EXCLUSIVAMENTE com um objeto JSON válido (sem markdown, sem crases, sem comentários). ' +
    'REGRA ABSOLUTA DE LORE: jamais use termos proibidos referentes a répteis alados lendários em português ou inglês.';

  const lv = Math.max(1, Number(loc.nivelRecomendado) || 1);
  const userPrompt = JSON.stringify({
    tarefa: 'Gerar conteúdo em português coerente com o reino e nível recomendado',
    local: {
      id: loc.id,
      nome: loc.nome,
      reino: loc.reino,
      bioma: loc.bioma,
      tipo: loc.tipo,
      nivelRecomendado: lv,
      safeZone,
      possuiChefe: isBossZone
    },
    formatoEsperado: {
      subtitulo: 'Frase curta atmosférica',
      npcs: [
        {
          papel: safeZone ? 'taverneiro | ferreiro | mercador | guilda | guarda' : 'batedor',
          nome: 'Nome memorável',
          titulo: 'Título curto',
          dialogosPorCeu: {
            '1': 'Fala sob Céu Claro dos Deuses',
            '2': 'Fala sob Primeiros Sinais Sombrios',
            '3': 'Fala sob Tempestade no Cume'
          },
          rumor: 'Rumor interessante sobre este reino ou vizinhos'
        }
      ],
      itensLoja: safeZone
        ? [
            { nome: 'Arma regional', slot: 'arma', weaponType: 'espada' },
            { nome: 'Armadura regional', slot: 'armadura' },
            { nome: 'Suprimento regional', tipo: 'consumivel' }
          ]
        : [],
      missoes: safeZone
        ? [
            {
              nome: 'Título da missão local',
              descricao: 'Descrição clara do objetivo',
              dialogoOferta: 'Fala ao oferecer',
              dialogoProgresso: 'Fala em andamento',
              dialogoEntrega: 'Fala ao concluir'
            }
          ]
        : [],
      inimigos: safeZone
        ? []
        : [
            { nome: 'Inimigo comum 1 do bioma', isBoss: false },
            { nome: 'Inimigo comum 2 do bioma', isBoss: false }
          ]
    },
    regras: [
      safeZone
        ? (loc.tipo === 'cidade' ? 'Gere 5 NPCs (taverneiro, ferreiro, mercador, guilda, guarda) e 2 missões.' : 'Gere 3 NPCs (taverneiro, mercador, guarda) e 1 missão.')
        : (isBossZone ? 'Gere 1 NPC batedor, 2 inimigos comuns e 1 Chefe (isBoss: true).' : 'Gere 1 NPC batedor e 2 ou 3 inimigos comuns do bioma.')
    ]
  });

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      max_tokens: 1500
    })
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`Llama (${res.status}): ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }

  const json = await res.json();
  const rawText = String((json.result && (json.result.response || json.result.text)) || '').trim();
  const start = rawText.indexOf('{');
  const end = rawText.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('JSON ausente na resposta do Llama.');
  }
  const parsed = JSON.parse(rawText.slice(start, end + 1));
  return sanitizeLore(parsed, 'pt');
}

function buildDeterministicContent(loc, safeZone, isBossZone) {
  const lv = Math.max(1, Number(loc.nivelRecomendado) || 1);
  const realm = loc.reino;
  const biomeWords = {
    costa_valenmar: { mob1: 'Corsário da Maré', mob2: 'Caranguejo Blindado', mob3: 'Vigia das Falésias', boss: 'Lorde da Maré Sombria', weapon: 'Sabre de Valenmar', armor: 'Casaco de Marinheiro Reforçado', potion: 'Elixir de Brisa Salgada' },
    terras_altas_khar_yggdras: { mob1: 'Golem de Granito', mob2: 'Saqueador da Serra', mob3: 'Escavador de Ferro', boss: 'Colosso das Forjas Profundas', weapon: 'Martelo de Khar-Yggdras', armor: 'Peitoral de Granito Forjado', potion: 'Tônico de Brasa Anã' },
    bosques_aethel_sylva: { mob1: 'Espreitador das Copas', mob2: 'Enxame de Vinhas', mob3: 'Lobo Lunar', boss: 'Guardião Ancestral da Seiva', weapon: 'Arco de Madeira-Lua', armor: 'Túnica de Folha-Prata', potion: 'Néctar de Aethel-Sylva' },
    planaltos_sol_drakkar: { mob1: 'Escorpião de Basalto', mob2: 'Salteador das Estepes', mob3: 'Sentinela de Arenito', boss: 'Campeão Solar Soterrado', weapon: 'Lâmina Solar de Sol-Drakkar', armor: 'Malha Dourada dos Planaltos', potion: 'Infusão do Oásis Dourado' },
    arquipelago_das_mares: { mob1: 'Bucaneiro das Velas Negras', mob2: 'Sereio das Correntes', mob3: 'Sentinela de Coral', boss: 'Almirante do Recife Tempestuoso', weapon: 'Alabarda das Marés', armor: 'Couraça de Coral Polido', potion: 'Destilado da Pérola Azul' },
    picos_vael_korr: { mob1: 'Espectro da Nevasca', mob2: 'Fera do Glaciar', mob3: 'Sentinela das Nuvens', boss: 'Arconte dos Picos de Vael-Korr', weapon: 'Lança Gélida de Vael-Korr', armor: 'Manto Placas da Aurora', potion: 'Frasco de Fogo-Branco' }
  };
  const theme = biomeWords[loc.reinoId] || biomeWords.costa_valenmar;

  const mkDialog = (who) => ({
    '1': `${who} em ${loc.nome}: sob o Céu Claro dos Deuses as rotas de ${realm} estão movimentadas e prósperas.`,
    '2': `${who} em ${loc.nome}: os Primeiros Sinais Sombrios deixaram as trilhas de ${realm} mais perigosas. Prepare seus equipamentos.`,
    '3': `${who} em ${loc.nome}: a Tempestade no Cume ruge sobre ${realm}! Apenas aventureiros de coragem seguem adiante.`
  });

  const npcs = safeZone
    ? [
        { papel: 'taverneiro', nome: `Taverneiro de ${loc.nome}`, titulo: 'Anfitrião da Taberna', dialogosPorCeu: mkDialog('Boas-vindas'), rumor: `Viajantes comentam segredos escondidos nas rotas vizinhas de ${realm}.` },
        ...(loc.tipo === 'cidade'
          ? [{ papel: 'ferreiro', nome: `Mestre Ferreiro de ${loc.nome}`, titulo: 'Armeiro Regional', dialogosPorCeu: mkDialog('Forja acesa'), rumor: `Minérios raros de ${realm} rendem armas superiores ao aço da costa.` }]
          : []),
        { papel: 'mercador', nome: `Mercadora de ${loc.nome}`, titulo: 'Suprimentos & Poções', dialogosPorCeu: mkDialog('Bons negócios'), rumor: `As caravanas entre ${loc.nome} e o resto de ${realm} precisam de escolta.` },
        ...(loc.tipo === 'cidade'
          ? [{ papel: 'guilda', nome: `Comandante de ${loc.nome}`, titulo: 'Guilda dos Aventureiros', dialogosPorCeu: mkDialog('Contratos abertos'), rumor: `A Guilda recompensa bem quem limpa masmorras e fortalezas em ${realm}.` }]
          : []),
        { papel: 'guarda', nome: `Sentinela de ${loc.nome}`, titulo: `Guarda de ${realm}`, dialogosPorCeu: mkDialog('Estrada vigiada'), rumor: `Consulte o Atlas (M) para traçar seu caminho pelos 6 Reinos sob Yggdrasil.` }
      ]
    : [
        { papel: 'batedor', nome: `Batedor de ${loc.nome}`, titulo: `Explorador de ${realm}`, dialogosPorCeu: mkDialog('Atenção na trilha'), rumor: loc.descricao || `As criaturas de ${loc.nome} exigem preparo de nível ${lv}.` }
      ];

  const itensLoja = safeZone
    ? [
        { nome: `${theme.weapon} (Nv.${lv})`, slot: 'arma', weaponType: lv % 3 === 0 ? 'cajado' : lv % 2 === 0 ? 'arco' : 'espada' },
        { nome: `${theme.armor} (Nv.${lv})`, slot: 'armadura' },
        { nome: theme.potion, tipo: 'consumivel' }
      ]
    : [];

  const missoes = safeZone
    ? [
        {
          nome: `Segurança nas Rotas de ${loc.nome}`,
          descricao: `Patrulhe os arredores de ${loc.nome} e derrote ameaças locais de ${realm}.`,
          dialogoOferta: `Os caminhos perto de ${loc.nome} ficaram perigosos. Pode limpar a rota para nossas caravanas?`,
          dialogoProgresso: `Continue a caçada nas áreas vizinhas de ${loc.nome} e volte quando concluir.`,
          dialogoEntrega: `Excelente serviço! ${loc.nome} e ${realm} agradecem sua bravura.`
        },
        ...(loc.tipo === 'cidade'
          ? [
              {
                nome: `Contrato de Elite: ${realm}`,
                descricao: `Enfrente inimigos poderosos nas fronteiras de ${realm} em nome da Guilda de ${loc.nome}.`,
                dialogoOferta: `A Guilda de ${loc.nome} abriu um contrato avançado para aventureiros de nível ${lv}+. Aceita o desafio?`,
                dialogoProgresso: `O contrato da Guilda de ${loc.nome} ainda aguarda conclusão.`,
                dialogoEntrega: `Impressionante! Sua fama cresce em todo o reino de ${realm}.`
              }
            ]
          : [])
      ]
    : [];

  const inimigos = safeZone
    ? []
    : [
        { nome: `${theme.mob1}`, isBoss: false },
        { nome: `${theme.mob2}`, isBoss: false },
        ...(isBossZone ? [{ nome: `${theme.boss}`, isBoss: true }] : [{ nome: `${theme.mob3}`, isBoss: false }])
      ];

  return sanitizeLore({ subtitulo: `${realm} · Nível ${lv}`, npcs, itensLoja, missoes, inimigos }, 'pt');
}

// ================= POSICIONAMENTO DIRECIONAL DE PORTAIS (N/S/L/O) =================
function computeDirectionEdge(fromLoc, toLoc) {
  const dx = (toLoc.x ?? 50) - (fromLoc.x ?? 50);
  const dy = (toLoc.y ?? 50) - (fromLoc.y ?? 50);
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'east' : 'west';
  }
  return dy >= 0 ? 'south' : 'north';
}

function getEdgePortalRect(edge, indexOnEdge) {
  const offset = (indexOnEdge % 3) * 140 - (indexOnEdge > 0 ? 70 : 0);
  if (edge === 'west') {
    const y = Math.max(150, Math.min(680, 405 + offset));
    return { x: 22, y, w: 56, h: 92, arriveX: 130, arriveY: y + 46 };
  }
  if (edge === 'east') {
    const y = Math.max(150, Math.min(680, 405 + offset));
    return { x: 1520, y, w: 56, h: 92, arriveX: 1455, arriveY: y + 46 };
  }
  if (edge === 'north') {
    const x = Math.max(260, Math.min(1260, 755 + offset));
    return { x, y: 24, w: 92, h: 52, arriveX: x + 46, arriveY: 132 };
  }
  const x = Math.max(260, Math.min(1260, 755 + offset));
  return { x, y: 822, w: 92, h: 52, arriveX: x + 46, arriveY: 750 };
}

function getOppositeEdge(edge) {
  if (edge === 'east') return 'west';
  if (edge === 'west') return 'east';
  if (edge === 'north') return 'south';
  return 'north';
}

function buildDirectionalPortals(loc, atlasById) {
  const edgeCounters = { north: 0, south: 0, east: 0, west: 0 };
  const portals = [];

  for (const neighborId of loc.conexoes || []) {
    const neighbor = atlasById[neighborId];
    if (!neighbor) continue;
    const edge = computeDirectionEdge(loc, neighbor);
    const idx = edgeCounters[edge];
    edgeCounters[edge] += 1;
    const rect = getEdgePortalRect(edge, idx);

    // Target arrival coordinate inside neighbor: opposite edge or neighbor spawn if locked
    const oppEdge = getOppositeEdge(edge);
    const oppRect = getEdgePortalRect(oppEdge, 0);
    const neighborMapFile = path.join(MAPS_DATA_DIR, `${neighborId}.json`);
    const existingNeighbor = loadJson(neighborMapFile, null);

    let targetX = oppRect.arriveX;
    let targetY = oppRect.arriveY;
    if (existingNeighbor && existingNeighbor.spawn) {
      // If neighbor already exists, arrive at its matching portal or safe spawn
      const matchingBack = (existingNeighbor.portals || []).find((p) => p.targetMapId === loc.id);
      if (matchingBack) {
        const cx = matchingBack.x + matchingBack.w / 2;
        const cy = matchingBack.y + matchingBack.h / 2;
        targetX = cx < 200 ? cx + 95 : cx > 1400 ? cx - 95 : cx;
        targetY = cy < 150 ? cy + 85 : cy > 760 ? cy - 85 : cy;
      } else {
        targetX = existingNeighbor.spawn.x;
        targetY = existingNeighbor.spawn.y;
      }
    }

    const arrow = edge === 'east' ? '→' : edge === 'west' ? '←' : edge === 'north' ? '↑' : '↓';
    const routeType = (loc.routeTypes && loc.routeTypes[neighborId]) || 'safe';
    const targetDifficulty = neighbor.dificuldade || 'facil';
    portals.push({
      id: `portal_${loc.id}_para_${neighborId}`,
      label: `${arrow} ${neighbor.nome}`,
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      targetMapId: neighborId,
      targetX: Math.round(targetX),
      targetY: Math.round(targetY),
      targetDifficulty,
      recommendedLevel: neighbor.nivelRecomendado || 1,
      routeType,
      targetType: neighbor.tipo || 'estrada',
      color:
        routeType === 'secret'
          ? '#c084fc'
          : routeType === 'shortcut'
            ? '#f97316'
            : neighbor.tipo === 'cidade' || neighbor.tipo === 'vila'
              ? '#facc15'
              : '#38bdf8'
    });
  }

  return portals;
}

function buildWaterZonesForBiome(loc) {
  if (!WATER_BIOMES.has(loc.bioma)) return [];
  if (loc.bioma === 'cidade_oasis' || loc.bioma === 'clareira_magica') {
    return [{ x: 690, y: 400, w: 220, h: 140, type: 'fountain' }];
  }
  return [{ x: 0, y: 740, w: 1600, h: 160, type: 'sea' }];
}

function buildCollidersForMap(loc, portals) {
  // Corner border blocks only — leaving N/S/E/W portal passages 100% open & unstuck!
  const colliders = [
    { x: 0, y: 0, w: 220, h: 64, label: 'Canto Noroeste' },
    { x: 1380, y: 0, w: 220, h: 64, label: 'Canto Nordeste' }
  ];
  const hasSouthPortal = portals.some((p) => p.y > 760);
  if (!hasSouthPortal && WATER_BIOMES.has(loc.bioma) && loc.bioma !== 'cidade_oasis' && loc.bioma !== 'clareira_magica') {
    colliders.push({ x: 0, y: 815, w: 1600, h: 85, label: 'Água Costeira Sul' });
  }
  return colliders;
}

// ================= INTERIORES AUTOMÁTICOS (TEMPLATES TRAVADOS + AMBIENTTINT) =================
function buildSettlementInteriors(cityMapJson, loc, lockedConfig, lockedMapIds, unlockLocked) {
  if (loc.tipo !== 'cidade' && loc.tipo !== 'vila') return [];
  const templates = lockedConfig.approvedInteriorTemplates || {};
  const tints = lockedConfig.realmAmbientTints || {};
  const tint = loc.ambientTint || tints[loc.reinoId] || { color: '#f59e0b', alpha: 0.06 };
  const created = [];

  for (const def of CITY_INTERIOR_DEFS) {
    if (def.cityOnly && loc.tipo !== 'cidade') continue;
    const interiorId = `${def.prefix}_${loc.id}`;
    if (lockedMapIds.has(interiorId) && !unlockLocked) continue;

    const templateBg = templates[def.key] || `/assets/maps/${def.sourceJson.replace(/\.json$/, '.jpeg')}`;
    const baseTemplate = loadJson(path.join(MAPS_DATA_DIR, def.sourceJson), null);

    const interiorJson = {
      id: interiorId,
      nome: `${def.title} ${loc.nome}`,
      subtitulo: `${loc.nome} · ${loc.reino}`,
      reino: loc.reino,
      reinoId: loc.reinoId,
      theme: def.key,
      safeZone: true,
      isInterior: true,
      width: 1600,
      height: 900,
      backgroundImage: templateBg,
      ambientTint: { color: tint.color, alpha: tint.alpha },
      spawn: baseTemplate && baseTemplate.spawn ? { ...baseTemplate.spawn } : { x: 800, y: 650 },
      colliders: baseTemplate && Array.isArray(baseTemplate.colliders) ? baseTemplate.colliders : [],
      spawns: [],
      portals: [
        {
          id: `porta_saida_${interiorId}`,
          type: 'door',
          label: `Sair para ${loc.nome}`,
          x: 740,
          y: 830,
          w: 120,
          h: 60,
          targetMapId: loc.id,
          targetX: def.door.x + Math.round(def.door.w / 2),
          targetY: def.door.y + def.door.h + 44,
          color: '#facc15'
        }
      ],
      decoracoes: baseTemplate && baseTemplate.decoracoes ? baseTemplate.decoracoes : {},
      waterZones: [],
      animatedProps: []
    };

    saveJson(path.join(MAPS_DATA_DIR, `${interiorId}.json`), interiorJson);
    created.push({ id: interiorId, role: def.role, name: interiorJson.nome });

    cityMapJson.portals = cityMapJson.portals || [];
    if (!cityMapJson.portals.some((p) => p.targetMapId === interiorId)) {
      cityMapJson.portals.push({
        id: `porta_${interiorId}`,
        type: 'door',
        label: interiorJson.nome,
        x: def.door.x,
        y: def.door.y,
        w: def.door.w,
        h: def.door.h,
        targetMapId: interiorId,
        targetX: interiorJson.spawn.x,
        targetY: interiorJson.spawn.y,
        color: '#facc15'
      });
    }
  }

  return created;
}

// ================= MERGE IDEMPOTENTE DE DADOS POR LOCAL =================
function ensureScaledRealmItems(loc, rawShopItems, allItems) {
  const lv = Math.max(1, Number(loc.nivelRecomendado) || 1);
  const createdIds = [];
  const list = Array.isArray(rawShopItems) && rawShopItems.length > 0 ? rawShopItems : [];

  for (const raw of list.slice(0, 3)) {
    const itemId = slugId(`${loc.id}_${raw.nome || raw.slot || 'item'}`, `${loc.id}_item_${createdIds.length + 1}`);
    createdIds.push(itemId);
    if (allItems.some((i) => i.id === itemId)) continue;

    if (raw.tipo === 'consumivel' || raw.slot === 'consumivel') {
      const heal = 35 + lv * 10;
      allItems.push({
        id: itemId,
        nome: String(raw.nome || `Elixir de ${loc.nome}`).slice(0, 42),
        tipo: 'consumivel',
        slot: null,
        weaponType: null,
        twoHanded: false,
        statsBonus: { healHp: heal, healMp: Math.round(heal * 0.65) },
        valorOuro: 15 + lv * 5,
        requirements: { minLevel: Math.max(1, lv - 1), allowedClasses: [], minStats: {}, minReputation: null },
        descricao: `Suprimento tradicional de ${loc.nome} (${loc.reino}). Restaura ${heal} HP e ${Math.round(heal * 0.65)} MP.`
      });
    } else if (raw.slot === 'armadura') {
      allItems.push({
        id: itemId,
        nome: String(raw.nome || `Armadura de ${loc.nome}`).slice(0, 42),
        tipo: 'equipamento',
        slot: 'armadura',
        weaponType: null,
        twoHanded: false,
        statsBonus: { def: 3 + Math.round(lv * 1.4), hp: 10 + lv * 6 },
        valorOuro: 40 + lv * 18,
        requirements: { minLevel: Math.max(1, lv - 1), allowedClasses: [], minStats: { CON: Math.min(18, 10 + Math.floor(lv / 4)) }, minReputation: null },
        descricao: `Proteção forjada em ${loc.nome}, adaptada aos perigos de ${loc.reino}.`
      });
    } else {
      const wType = ['espada', 'machado', 'adaga', 'arco', 'cajado', 'maca', 'besta'].includes(raw.weaponType)
        ? raw.weaponType
        : 'espada';
      allItems.push({
        id: itemId,
        nome: String(raw.nome || `Arma de ${loc.nome}`).slice(0, 42),
        tipo: 'equipamento',
        slot: 'arma',
        weaponType: wType,
        twoHanded: wType === 'machado' || wType === 'arco' || wType === 'besta',
        statsBonus: { atk: 7 + Math.round(lv * 2.2), crit: Number((0.02 + Math.min(0.12, lv * 0.005)).toFixed(3)) },
        valorOuro: 45 + lv * 22,
        requirements: { minLevel: Math.max(1, lv - 1), allowedClasses: [], minStats: {}, minReputation: null },
        descricao: `Arma artesanal de ${loc.nome}, cobiçada por aventureiros de ${loc.reino}.`
      });
    }
  }

  return createdIds;
}

async function generateLocationData(loc, atlas, atlasById, options) {
  const { accountId, apiToken, force, unlockLocked, dryRun, noAi, lockedConfig, lockedMapIds } = options;
  const mapJsonPath = path.join(MAPS_DATA_DIR, `${loc.id}.json`);
  const safeZone = loc.tipo === 'cidade' || loc.tipo === 'vila';
  const isBossZone = loc.tipo === 'masmorra' || loc.tipo === 'fortaleza';

  if (lockedMapIds.has(loc.id) && !unlockLocked) {
    console.log(`[BLOQUEADO] ${loc.nome} (${loc.id}) protegido em data/locked_maps.json — pulando geração de dados.`);
    return { blocked: true, dataDone: true };
  }

  if (fs.existsSync(mapJsonPath) && !force) {
    console.log(`[DADOS OK] ${loc.nome} (${loc.id}) já existe em data/maps/${loc.id}.json.`);
    return { skipped: true, dataDone: true };
  }

  if (dryRun) {
    console.log(`  [DRY-RUN DADOS] ${loc.nome} (${loc.id}) | Reino: ${loc.reino} | Nv.${loc.nivelRecomendado} | safeZone=${safeZone} | chefe=${isBossZone}`);
    return { dryRun: true, dataDone: false };
  }

  let content;
  if (!noAi && accountId && apiToken) {
    try {
      content = await generateRegionContentWithLlama(loc, safeZone, isBossZone, accountId, apiToken);
    } catch (err) {
      if (isQuotaError(err)) throw err;
      console.warn(`  ! Fallback determinístico para ${loc.id} (Llama: ${err.message})`);
      content = buildDeterministicContent(loc, safeZone, isBossZone);
    }
  } else {
    content = buildDeterministicContent(loc, safeZone, isBossZone);
  }

  // Merge fallback fields if Llama returned incomplete arrays
  const fallback = buildDeterministicContent(loc, safeZone, isBossZone);
  if (!Array.isArray(content.npcs) || content.npcs.length === 0) content.npcs = fallback.npcs;
  if (safeZone && (!Array.isArray(content.itensLoja) || content.itensLoja.length === 0)) content.itensLoja = fallback.itensLoja;
  if (safeZone && (!Array.isArray(content.missoes) || content.missoes.length === 0)) content.missoes = fallback.missoes;
  if (!safeZone && (!Array.isArray(content.inimigos) || content.inimigos.length === 0)) content.inimigos = fallback.inimigos;

  const npcsPath = path.join(DATA_DIR, 'npcs.json');
  const questsPath = path.join(DATA_DIR, 'quests.json');
  const enemiesPath = path.join(DATA_DIR, 'enemies.json');
  const itemsPath = path.join(DATA_DIR, 'items.json');

  const allNpcs = loadJson(npcsPath, []);
  const allQuests = loadJson(questsPath, []);
  const allEnemies = loadJson(enemiesPath, []);
  const allItems = loadJson(itemsPath, []);

  const lv = Math.max(1, Number(loc.nivelRecomendado) || 1);
  const createdItemIds = safeZone ? ensureScaledRealmItems(loc, content.itensLoja, allItems) : [];
  if (createdItemIds.length > 0) saveJson(itemsPath, allItems);

  // Enemies & Bosses
  const createdEnemyIds = [];
  if (!safeZone) {
    const rawEnemies = content.inimigos.slice(0, 3);
    if (isBossZone && !rawEnemies.some((e) => e.isBoss)) {
      rawEnemies.push(fallback.inimigos.find((e) => e.isBoss) || { nome: `Guardião Chefe de ${loc.nome}`, isBoss: true });
    }
    rawEnemies.forEach((rawEnemy, idx) => {
      const isBoss = Boolean(rawEnemy.isBoss);
      const eid = slugId(`${loc.id}_${rawEnemy.nome || (isBoss ? 'chefe' : `inimigo_${idx + 1}`)}`, `${loc.id}_mob_${idx + 1}`);
      createdEnemyIds.push(eid);
      if (!allEnemies.some((e) => e.id === eid)) {
        const bossMult = isBoss ? 2.6 : 1;
        const diff = loc.dificuldade || 'facil';
        const diffMult =
          diff === 'quase_impossivel'
            ? 2.1
            : diff === 'muito_dificil'
              ? 1.55
              : diff === 'dificil'
                ? 1.25
                : diff === 'moderado'
                  ? 1.1
                  : 1.0;
        const rarePool = allItems.filter((it) => it.tipo === 'equipamento' && (it.requirements?.minLevel || 1) >= Math.max(1, lv - 2));
        const rareDrop = rarePool.length > 0 ? rarePool[lv % rarePool.length].id : 'amuleto_safira';
        allEnemies.push({
          id: eid,
          nome: String(rawEnemy.nome || `Guardião de ${loc.nome}`).slice(0, 40),
          isBoss,
          difficulty: diff,
          def: diff === 'quase_impossivel' ? 18 : diff === 'muito_dificil' ? 11 : diff === 'dificil' ? 5 : 0,
          hp: Math.round((75 + lv * 28) * bossMult * diffMult),
          dano: Math.round((7 + lv * 3.2) * (isBoss ? 1.45 : 1) * Math.min(1.85, diffMult)),
          velocidade: isBoss ? 98 : Math.min(142, 95 + lv * 2),
          alcance: isBoss ? 58 : 44,
          agro: isBoss ? 280 : 220,
          recargaMs: isBoss ? 1100 : 980,
          respawnMs: isBoss ? 14000 : 6500,
          xp: Math.round((32 + lv * 18) * (isBoss ? 3.4 : 1) * diffMult),
          goldMin: Math.round((7 + lv * 3) * (isBoss ? 2.6 : 1) * diffMult),
          goldMax: Math.round((14 + lv * 5) * (isBoss ? 3.4 : 1) * diffMult),
          titleReward: isBoss && (diff === 'muito_dificil' || diff === 'quase_impossivel') ? `Algoz de ${loc.nome}` : null,
          cor: isBoss ? '#991b1b' : '#dc2626',
          corDetalhe: isBoss ? '#facc15' : '#fde047',
          lootTable: isBoss
            ? [
                { itemId: rareDrop, chance: 0.72 },
                { itemId: 'pocao_vida_menor', chance: 0.85 },
                { itemId: 'pocao_mana_menor', chance: 0.7 }
              ]
            : [
                { itemId: 'pocao_vida_menor', chance: 0.4 },
                { itemId: 'pocao_mana_menor', chance: 0.3 }
              ]
        });
      }
    });
    saveJson(enemiesPath, allEnemies);
  }

  // External map JSON + Directional Portals + Interiors
  const portals = buildDirectionalPortals(loc, atlasById);
  const spawnPoints = [
    { x: 540, y: 390 },
    { x: 860, y: 490 },
    { x: 1120, y: 420 },
    { x: 960, y: 310 }
  ];

  const mapJson = {
    id: loc.id,
    nome: loc.nome,
    subtitulo: content.subtitulo || `${loc.reino} · Nível ${lv}`,
    reino: loc.reino,
    reinoId: loc.reinoId,
    bioma: loc.bioma,
    theme: loc.bioma || 'padrao',
    dificuldade: loc.dificuldade || 'facil',
    nivelRecomendado: lv,
    isCrossroads: Boolean(loc.isCrossroads || (loc.conexoes || []).length >= 3),
    safeZone,
    isInterior: false,
    width: 1600,
    height: 900,
    backgroundImage: `/assets/maps/${loc.id}.jpg`,
    ambientTint: loc.ambientTint || (lockedConfig.realmAmbientTints && lockedConfig.realmAmbientTints[loc.reinoId]) || null,
    spawn: { x: 800, y: 460 },
    colliders: buildCollidersForMap(loc, portals),
    spawns: createdEnemyIds.map((eid, idx) => ({
      enemyId: eid,
      x: spawnPoints[idx % spawnPoints.length].x,
      y: spawnPoints[idx % spawnPoints.length].y
    })),
    portals,
    decoracoes: {
      postes: safeZone
        ? [
            { x: 350, y: 350 },
            { x: 800, y: 340 },
            { x: 1220, y: 350 }
          ]
        : [{ x: 780, y: 440 }]
    },
    waterZones: buildWaterZonesForBiome(loc),
    animatedProps: []
  };

  const createdInteriors = buildSettlementInteriors(mapJson, loc, lockedConfig, lockedMapIds, unlockLocked);
  saveJson(mapJsonPath, mapJson);

  // NPCs (placed inside city/village interiors + exterior guide/scout)
  const interiorByRole = Object.fromEntries(createdInteriors.map((i) => [i.role, i.id]));
  const shopBase = ['pocao_vida_menor', 'pocao_mana_menor', ...createdItemIds];
  let questGiverNpcId = null;

  (content.npcs || []).slice(0, 5).forEach((rawNpc, idx) => {
    const papel = String(rawNpc.papel || (safeZone ? 'guarda' : 'batedor')).toLowerCase();
    const nid = slugId(`${loc.id}_${papel}_${idx + 1}`, `${loc.id}_npc_${idx + 1}`);
    if (allNpcs.some((n) => n.id === nid)) {
      if (!questGiverNpcId) questGiverNpcId = nid;
      return;
    }

    let targetMapId = loc.id;
    let nx = 760 + idx * 65;
    let ny = 420;
    let role = 'lore';
    let shopItems;

    if (papel.includes('tavern') && interiorByRole.tavern) {
      targetMapId = interiorByRole.tavern;
      nx = 800;
      ny = 290;
      role = 'shop';
      shopItems = ['hidromel_dourado', 'ensopado_porto', 'pocao_vida_menor'];
    } else if (papel.includes('ferr') && interiorByRole.blacksmith) {
      targetMapId = interiorByRole.blacksmith;
      nx = 760;
      ny = 310;
      role = 'shop';
      shopItems = shopBase;
    } else if (papel.includes('merc') && interiorByRole.merchant) {
      targetMapId = interiorByRole.merchant;
      nx = 800;
      ny = 300;
      role = 'shop';
      shopItems = shopBase;
    } else if (papel.includes('guild') && interiorByRole.guild) {
      targetMapId = interiorByRole.guild;
      nx = 1080;
      ny = 340;
      role = 'quest';
      questGiverNpcId = nid;
    } else {
      role = safeZone ? 'quest' : 'lore';
      if (!questGiverNpcId) questGiverNpcId = nid;
      nx = 660 + (idx % 3) * 140;
      ny = 410 + Math.floor(idx / 3) * 90;
    }

    const dlg = rawNpc.dialogosPorCeu || {};
    allNpcs.push({
      id: nid,
      nome: String(rawNpc.nome || `Habitante de ${loc.nome}`).slice(0, 38),
      titulo: String(rawNpc.titulo || `Cidadão de ${loc.reino}`).slice(0, 44),
      mapId: targetMapId,
      x: nx,
      y: ny,
      role,
      cor: role === 'shop' ? '#db2777' : role === 'quest' ? '#d97706' : '#38bdf8',
      corDetalhe: '#fde047',
      ...(shopItems ? { shopItems } : {}),
      dialogosPorCeu: {
        '1': String(dlg['1'] || `Boas-vindas a ${loc.nome}! O céu claro abençoa ${loc.reino}.`),
        '2': String(dlg['2'] || `O céu escureceu em ${loc.nome}... redobre o cuidado pelas estradas.`),
        '3': String(dlg['3'] || `A Tempestade no Cume sacode ${loc.nome}!`)
      },
      opcoesDialogo: [
        {
          label: `Rumores de ${loc.reino}`,
          resposta: String(rawNpc.rumor || loc.descricao || `${loc.nome} guarda caminhos para regiões vizinhas.`)
        }
      ]
    });
  });
  // Interactive Crossroads Signpost Prop if map has 3+ routes or isCrossroads
  if (mapJson.isCrossroads && portals.length >= 2) {
    const signId = `placa_${loc.id}`;
    if (!allNpcs.some((n) => n.id === signId)) {
      const routeLines = portals
        .filter((p) => p.type !== 'door')
        .map((p) => {
          const rLabel = p.routeType === 'secret' ? 'Rota Secreta' : p.routeType === 'shortcut' ? 'Atalho Perigoso' : 'Estrada';
          return `${p.label} — ${rLabel} (Nv.${p.recommendedLevel || 1} · ${(p.targetDifficulty || 'facil').replace('_', ' ')})`;
        });
      allNpcs.push({
        id: signId,
        nome: `Placa de Encruzilhada`,
        titulo: `${loc.nome} · Escolha seu Caminho`,
        mapId: loc.id,
        x: 800,
        y: 410,
        role: 'lore',
        isPropOnly: true,
        isObject: true,
        cor: '#facc15',
        corDetalhe: '#38bdf8',
        dialogosPorCeu: {
          '1': `Encruzilhada de ${loc.nome}. Destinos a partir daqui:\n• ${routeLines.join('\n• ')}`,
          '2': `Encruzilhada sob nuvens sombrias:\n• ${routeLines.join('\n• ')}`,
          '3': `Aviso de tempestade na encruzilhada:\n• ${routeLines.join('\n• ')}`
        },
        opcoesDialogo: portals
          .filter((p) => p.type !== 'door')
          .slice(0, 4)
          .map((p) => ({
            label: p.label,
            resposta: `Destino: ${p.label} | Tipo: ${p.routeType === 'secret' ? 'Rota Secreta' : p.routeType === 'shortcut' ? 'Atalho Perigoso' : 'Estrada Principal'} | Nível Recomendado: ${p.recommendedLevel || 1} | Dificuldade: ${(p.targetDifficulty || 'facil').replace('_', ' ').toUpperCase()}.`
          }))
      });
    }
  }
  saveJson(npcsPath, allNpcs);

  // Side Quests for Cities, Villages, Crossroads, Dungeons & Fortresses (1-2 per location)
  const shouldGenerateSideQuests = safeZone || mapJson.isCrossroads || isBossZone;
  if (shouldGenerateSideQuests && questGiverNpcId) {
    const repKey = REALM_REPUTATION_KEY[loc.reinoId] || 'valenmar';
    const neighborEnemyIds = [...createdEnemyIds];
    for (const nbId of loc.conexoes || []) {
      const nbMap = loadJson(path.join(MAPS_DATA_DIR, `${nbId}.json`), null);
      if (nbMap && Array.isArray(nbMap.spawns)) {
        for (const sp of nbMap.spawns) {
          if (sp.enemyId && !neighborEnemyIds.includes(sp.enemyId)) neighborEnemyIds.push(sp.enemyId);
        }
      }
    }

    const fallbackEnemyId = neighborEnemyIds[0] || (allEnemies[allEnemies.length - 1] && allEnemies[allEnemies.length - 1].id) || 'pirata_cabo';
    const rawQuests =
      Array.isArray(content.missoes) && content.missoes.length > 0
        ? content.missoes
        : [
            {
              nome: isBossZone ? `Desafio Secreto: ${loc.nome}` : `Exploração em ${loc.nome}`,
              descricao: `Investigue ${loc.nome} e derrote as ameaças da região de ${loc.reino}.`,
              dialogoOferta: `Aventureiro, precisamos de ajuda nas trilhas de ${loc.nome}.`,
              dialogoProgresso: `Continue a expedição em ${loc.nome}.`,
              dialogoEntrega: `Excelente trabalho em ${loc.nome}!`
            }
          ];
    const questCount = loc.tipo === 'cidade' || isBossZone ? 2 : 1;
    const diff = loc.dificuldade || 'facil';

    rawQuests.slice(0, questCount).forEach((rawQ, idx) => {
      const qid = slugId(`side_${loc.id}_${idx + 1}`, `side_${loc.id}_${idx + 1}`);
      if (allQuests.some((q) => q.id === qid)) return;
      const targetEnemyId = neighborEnemyIds[idx % Math.max(1, neighborEnemyIds.length)] || fallbackEnemyId;
      const targetEnemy = allEnemies.find((e) => e.id === targetEnemyId);
      const qDiff = idx === 1 && isBossZone ? 'quase_impossivel' : diff;
      allQuests.push({
        id: qid,
        category: 'side',
        difficulty: qDiff,
        recommendedLevel: lv + (idx === 1 ? 1 : 0),
        recommendedParty: qDiff === 'quase_impossivel' ? '2-4' : qDiff === 'muito_dificil' ? '2-3' : '1',
        targetMapId: loc.id,
        nome: String(rawQ.nome || `Missão Secundária: ${loc.nome}`).slice(0, 52),
        npcId: questGiverNpcId,
        prerequisiteQuestId: null,
        prereqQuestId: null,
        repeatable: idx > 0 && !isBossZone,
        descricao: String(rawQ.descricao || `Ajude a proteger as rotas ao redor de ${loc.nome}.`),
        objetivos: [
          {
            id: `kill_${targetEnemyId}`,
            tipo: 'kill',
            enemyId: targetEnemyId,
            label: targetEnemy ? targetEnemy.nome : 'Ameaça regional',
            required: targetEnemy && targetEnemy.isBoss ? 1 : 3 + (idx % 2)
          }
        ],
        recompensas: {
          xp: 75 + lv * 35 + idx * 55,
          gold: 40 + lv * 20 + idx * 35,
          reputation: { [repKey]: 10 + idx * 6 },
          ...(qDiff === 'quase_impossivel' ? { title: `Conquistador de ${loc.nome}` } : {}),
          classLevel3Gear: false
        },
        dialogoOferta: String(rawQ.dialogoOferta || `Precisamos de sua ajuda em ${loc.nome}.`),
        dialogoProgresso: String(rawQ.dialogoProgresso || `Continue sua missão nas terras de ${loc.reino}.`),
        dialogoEntrega: String(rawQ.dialogoEntrega || `Excelente trabalho em nome de ${loc.nome}!`)
      });
    });
    saveJson(questsPath, allQuests);
  }

  // Mark active in world_atlas.json
  loc.status = 'ativo';
  saveJson(path.join(DATA_DIR, 'world_atlas.json'), atlas);

  console.log(
    `  ✓ [DADOS] ${loc.nome} (${loc.id}) | Interiores: ${createdInteriors.length} | Portais: ${mapJson.portals.length} | Inimigos: ${createdEnemyIds.length} | Itens: ${createdItemIds.length}`
  );
  return { generated: true, dataDone: true };
}

// ================= STATUS DO MUNDO (54 LOCAIS) =================
function printWorldStatus(atlas, state, lockedMapIds) {
  const locais = atlas.locais || [];
  let totalData = 0;
  let totalArt = 0;
  let totalSprites = 0;

  console.log('\n=====================================================================');
  console.log('  STATUS DA FÁBRICA DE MUNDO — SOB O CÉU DE YGGDRASIL (6 REINOS)');
  console.log('=====================================================================');

  for (const reino of atlas.reinos || []) {
    const rLocs = locais.filter((l) => l.reinoId === reino.id);
    let rData = 0;
    let rArt = 0;
    let rSpr = 0;
    for (const l of rLocs) {
      const st = state.locations[l.id] || {};
      if (st.dataDone) rData += 1;
      if (st.mapArtDone) rArt += 1;
      if (st.spritesDone) rSpr += 1;
    }
    totalData += rData;
    totalArt += rArt;
    totalSprites += rSpr;
    const padName = `${reino.nome} (${reino.id})`.padEnd(44, ' ');
    console.log(`  ${padName} | Dados: ${rData}/${rLocs.length} | Mapas: ${rArt}/${rLocs.length} | Sprites: ${rSpr}/${rLocs.length}`);
  }

  console.log('---------------------------------------------------------------------');
  console.log(`  TOTAL (${locais.length} locais) | Dados: ${totalData}/${locais.length} | Mapas 2.5D: ${totalArt}/${locais.length} | Sprites: ${totalSprites}/${locais.length}`);
  console.log(`  Mapas Protegidos (locked_maps.json): ${lockedMapIds.size}`);
  console.log(`  Estado salvo em: data/world_gen_state.json`);
  console.log('---------------------------------------------------------------------');

  if (totalData < locais.length) {
    console.log('  Próximo passo rápido (libera os 54 locais jogáveis com fallback de bioma):');
    console.log('    node tools/gerar_mundo.js --only-data');
  } else if (totalArt < locais.length || totalSprites < locais.length) {
    console.log('  Próximo passo (pintura 2.5D + validação top-down + sprites, retomável):');
    console.log('    node tools/gerar_mundo.js --only-art');
  } else {
    console.log('  ✓ Todos os 54 locais possuem dados, mapas 2.5D e sprites concluídos!');
  }
  console.log('=====================================================================\n');
}

function printUsage() {
  console.log(`
Fábrica Completa de Mundo — Sob o Céu de Yggdrasil (54 Locais · 6 Reinos)
Uso:
  node tools/gerar_mundo.js --status
  node tools/gerar_mundo.js --only-data [--reino <id_ou_nome>] [--force] [--no-ai] [--dry-run]
  node tools/gerar_mundo.js --only-art  [--reino <id_ou_nome>] [--force] [--dry-run]
  node tools/gerar_mundo.js --all       [--reino <id_ou_nome>] [--force] [--dry-run]
  node tools/gerar_mundo.js <mapId>     [--only-data|--only-art|--all] [--force] [--unlock-locked] [--dry-run]

Opções:
  --status         Mostra progresso de dados, mapas e sprites nos 54 locais
  --only-data      Gera mapas JSON, portais N/S/L/O, interiores, NPCs, lojas, missões, inimigos e itens
  --only-art       Gera mapas 2.5D (FLUX + juiz de visão) e sprites PNG dos locais pendentes
  --all            Executa dados + artes + sprites local por local
  --reino <valor>  Filtra apenas os 9 locais do reino informado (ID ou nome)
  --no-ai          No modo --only-data, usa geração determinística instantânea sem consumir cota IA
  --force          Regera locais já existentes (exceto mapas travados em data/locked_maps.json)
  --unlock-locked  Libera sobrescrita explícita de mapas travados
  --dry-run        Simula sem escrever arquivos ou chamar APIs
`);
}

function runSpritesBatch() {
  for (const batch of ['npcs', 'enemies', 'items']) {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'gerar_assets.js'), batch], { stdio: 'inherit' });
    if (res.status !== 0) {
      const err = new Error(`Lote de sprites "${batch}" interrompido (código ${res.status}).`);
      err.code = 'QUOTA_EXCEEDED';
      throw err;
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const showStatus = args.includes('--status');
  const onlyData = args.includes('--only-data');
  const onlyArt = args.includes('--only-art');
  const runAll = args.includes('--all');
  const force = args.includes('--force');
  const unlockLocked = args.includes('--unlock-locked');
  const dryRun = args.includes('--dry-run');
  const noAi = args.includes('--no-ai');

  const reinoIdx = args.indexOf('--reino');
  const reinoQuery = reinoIdx >= 0 ? String(args[reinoIdx + 1] || '').trim() : '';
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? Math.max(1, Number(args[limitIdx + 1]) || 54) : 54;

  const mapId =
    args.find((a, idx) => {
      if (a.startsWith('--')) return false;
      if (reinoIdx >= 0 && idx === reinoIdx + 1) return false;
      if (limitIdx >= 0 && idx === limitIdx + 1) return false;
      return true;
    }) || '';

  const atlas = loadJson(path.join(DATA_DIR, 'world_atlas.json'));
  const locais = atlas.locais || [];
  const atlasById = Object.fromEntries(locais.map((l) => [l.id, l]));
  const lockedConfig = loadLockedMapsConfig();
  const lockedMapIds = new Set(lockedConfig.lockedMaps || []);
  const genState = loadGenState(atlas, lockedMapIds);

  if (!dryRun) {
    saveGenState(genState);
  }

  if (showStatus) {
    printWorldStatus(atlas, genState, lockedMapIds);
    return;
  }

  if (!onlyData && !onlyArt && !runAll && !reinoQuery && !mapId) {
    printUsage();
    return;
  }

  const doData = onlyData || runAll || (!onlyArt);
  const doArt = onlyArt || runAll || (!onlyData && Boolean(mapId || reinoQuery));

  let targets = [];
  if (mapId) {
    const found = atlasById[mapId];
    if (!found) {
      console.error(`[ERRO] Local "${mapId}" não encontrado em data/world_atlas.json.`);
      process.exit(1);
    }
    targets = [found];
  } else if (reinoQuery) {
    const q = reinoQuery.toLowerCase();
    targets = locais
      .filter((l) => l.reino.toLowerCase().includes(q) || (l.reinoId && l.reinoId.toLowerCase().includes(q)))
      .slice(0, limit);
    if (targets.length === 0) {
      console.error(`[ERRO] Nenhum local encontrado para o reino "${reinoQuery}".`);
      process.exit(1);
    }
  } else {
    targets = locais.slice(0, limit);
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();

  if (doArt && !dryRun && (!accountId || !apiToken)) {
    console.error('[ERRO] Configure CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN no .env para gerar artes.');
    process.exit(1);
  }

  let completedInRun = 0;
  const resumeCmd = onlyArt
    ? `node tools/gerar_mundo.js --only-art${reinoQuery ? ` --reino "${reinoQuery}"` : ''}`
    : onlyData
      ? `node tools/gerar_mundo.js --only-data${reinoQuery ? ` --reino "${reinoQuery}"` : ''}`
      : `node tools/gerar_mundo.js --all${reinoQuery ? ` --reino "${reinoQuery}"` : ''}`;

  console.log(
    `\n=== Fábrica de Mundo Yggdrasil | Alvos: ${targets.length} | Dados=${doData} | Artes=${doArt}${dryRun ? ' [DRY-RUN]' : ''} ===\n`
  );

  try {
    // 2-pass order in --only-data: non-safe maps first so cities/villages can link quests to neighbor enemies!
    const orderedTargets =
      doData && !doArt
        ? [...targets.filter((l) => l.tipo !== 'cidade' && l.tipo !== 'vila'), ...targets.filter((l) => l.tipo === 'cidade' || l.tipo === 'vila')]
        : targets;

    for (let i = 0; i < orderedTargets.length; i += 1) {
      const loc = orderedTargets[i];
      const st = genState.locations[loc.id] || { dataDone: false, mapArtDone: false, spritesDone: false, lastError: null };

      if (doData) {
        const res = await generateLocationData(loc, atlas, atlasById, {
          accountId,
          apiToken,
          force,
          unlockLocked,
          dryRun,
          noAi,
          lockedConfig,
          lockedMapIds
        });
        if (res.dataDone) {
          st.dataDone = true;
          st.lastError = null;
          genState.locations[loc.id] = st;
          if (!dryRun) saveGenState(genState);
        }
      }

      if (doArt) {
        if (lockedMapIds.has(loc.id) && !unlockLocked) {
          console.log(`[BLOQUEADO ARTE] ${loc.nome} (${loc.id}) protegido em data/locked_maps.json.`);
          st.mapArtDone = true;
        } else if (st.mapArtDone && !force && mapArtExistsOnDisk(loc.id)) {
          console.log(`[ARTE OK] ${loc.nome} (${loc.id}) já possui imagem em public/assets/maps/.`);
        } else if (dryRun) {
          console.log(`  [DRY-RUN ARTE] Pintaria public/assets/maps/${loc.id}.jpg + validaria via ${VISION_MODEL}`);
        } else {
          console.log(`[${i + 1}/${orderedTargets.length}] Pintando mapa 2.5D de ${loc.nome} (${loc.id})...`);
          const savedPath = await generateMapImage(loc, accountId, apiToken);
          if (savedPath) {
            st.mapArtDone = true;
            st.lastError = null;
            console.log(`  ✓ Mapa salvo em public/assets/maps/${loc.id}.jpg`);
          } else {
            st.lastError = 'Rejeitado pelo juiz de perspectiva (3 tentativas).';
          }
          genState.locations[loc.id] = st;
          saveGenState(genState);
          await sleep(REQUEST_DELAY_MS);
        }
      }

      completedInRun += 1;
    }

    if (doArt && !dryRun) {
      console.log('\n=== Disparando geração de sprites PNG transparentes (NPCs, inimigos e itens novos)... ===');
      runSpritesBatch();
      const refreshed = loadGenState(atlas, lockedMapIds);
      saveGenState(refreshed);
    }
  } catch (err) {
    if (!dryRun) saveGenState(genState);
    if (isQuotaError(err)) {
      const doneData = Object.values(genState.locations).filter((x) => x.dataDone).length;
      const doneArt = Object.values(genState.locations).filter((x) => x.mapArtDone).length;
      console.error('\n=====================================================================');
      console.error('  [LIMITE DE COTA CLOUDFLARE ATINGIDO — PROGRESSO SALVO COM SEGURANÇA]');
      console.error(`  Motivo: ${err.message}`);
      console.error(`  Concluídos até agora: Dados ${doneData}/${locais.length} | Mapas 2.5D ${doneArt}/${locais.length}`);
      console.error('  Nenhum JSON foi corrompido. Quando a cota renovar, continue com:');
      console.error(`    ${resumeCmd}`);
      console.error('=====================================================================\n');
      process.exit(0);
    }
    throw err;
  }

  console.log(`\n=== Fábrica de Mundo finalizada (${completedInRun} locais processados)! ===`);
  if (!dryRun) {
    const finalState = loadGenState(atlas, lockedMapIds);
    saveGenState(finalState);
    printWorldStatus(atlas, finalState, lockedMapIds);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[ERRO FATAL]', err.message);
    process.exit(1);
  });
}

module.exports = {
  sanitizeLore,
  buildDeterministicContent,
  buildDirectionalPortals,
  loadGenState
};
