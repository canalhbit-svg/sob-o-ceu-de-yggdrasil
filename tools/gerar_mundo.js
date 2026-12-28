'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const MAPS_DATA_DIR = path.join(DATA_DIR, 'maps');
const PUBLIC_MAPS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'maps');

const FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const LLAMA_MODEL = '@cf/meta/llama-3.1-8b-instruct';
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const MAX_PERSPECTIVE_ATTEMPTS = 3;
const REQUEST_DELAY_MS = 1800;
const FORBIDDEN_LORE_RE = /\b(drag[aã]o|drag[oõ]es|dragons?)\b/gi;

const PERSPECTIVE_JUDGE_PROMPT =
  "Is this image strictly a top-down bird's-eye RPG map looking down at the ground/floor, with NO first-person eye-level wall perspective and NO horizon/sky? Reply ONLY with YES or NO.";

const INTERIOR_TEMPLATE_DEFS = [
  { key: 'taberna', suffix: 'taberna', titlePrefix: 'Taberna de', sourceJson: 'taberna_ancora_dourada.json', door: { x: 250, y: 260, w: 66, h: 42 } },
  { key: 'forja', suffix: 'forja', titlePrefix: 'Forja de', sourceJson: 'forja_valenmar.json', door: { x: 460, y: 260, w: 66, h: 42 } },
  { key: 'emporio', suffix: 'emporio', titlePrefix: 'Empório de', sourceJson: 'emporio_lyra.json', door: { x: 1040, y: 260, w: 66, h: 42 } },
  { key: 'guilda', suffix: 'guilda', titlePrefix: 'Guilda de', sourceJson: 'guilda_valenmar.json', door: { x: 1240, y: 260, w: 66, h: 42 }, cityOnly: true },
  { key: 'capitania', suffix: 'capitania', titlePrefix: 'Salão de', sourceJson: 'capitania_valenmar.json', door: { x: 760, y: 215, w: 72, h: 42 }, cityOnly: true }
];

const MAP_STYLE =
  'strictly overhead top-down bird\'s-eye 2.5D fantasy RPG map looking straight down from high above, painterly style like Tree of Savior and Albion Online, wide walkable dirt or cobblestone paths, no horizon line, no sky, no first-person view, no characters, no grid, no text';

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch {
  sharpLib = null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function saveJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function loadLockedMapsConfig() {
  const lockedPath = path.join(DATA_DIR, 'locked_maps.json');
  if (!fs.existsSync(lockedPath)) {
    return { lockedMaps: [], approvedInteriorTemplates: {}, realmAmbientTints: {} };
  }
  return loadJson(lockedPath);
}

function sanitizeLoreText(val) {
  if (typeof val === 'string') {
    return val.replace(FORBIDDEN_LORE_RE, 'serpente ancestral');
  }
  if (Array.isArray(val)) return val.map(sanitizeLoreText);
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = sanitizeLoreText(v);
    }
    return out;
  }
  return val;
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
      // Fallback to Cloudflare legacy byte-array vision input schema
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
  return {
    approved: normalized.startsWith('YES'),
    rawAnswer
  };
}

async function generateMapImage(loc, accountId, apiToken) {
  const biomeEn = String(loc.bioma || loc.tipo || 'coastal_road').replace(/_/g, ' ');
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${FLUX_MODEL}`;
  let finalRawBuf = null;
  let visionUnavailable = false;

  for (let attempt = 1; attempt <= MAX_PERSPECTIVE_ATTEMPTS; attempt += 1) {
    const extraEnforcement = attempt > 1
      ? ', strictly 90-degree vertical aerial camera straight down at the floor, zero horizon, zero sky, tabletop battlemap view'
      : '';
    const prompt = sanitizeLoreText(
      `fantasy RPG ${loc.tipo} region "${loc.nome}" in ${loc.reino}, ${biomeEn} landscape, scenic landmarks and clear open paths crossing west and east, ${MAP_STYLE}${extraEnforcement}`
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
      throw new Error(`Flux (${res.status}): ${body.slice(0, 220)}`);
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

    // Automatic top-down perspective validation with Llama 3.2 11B Vision
    try {
      const verdict = await judgeTopDownPerspective(rawBuf, accountId, apiToken);
      if (verdict.approved) {
        console.log(`  ✓ [Juiz de Perspectiva] Tentativa ${attempt}/${MAX_PERSPECTIVE_ATTEMPTS} APROVADA ("${verdict.rawAnswer}")`);
        finalRawBuf = rawBuf;
        break;
      }
      console.warn(
        `  ! [Juiz de Perspectiva] Tentativa ${attempt}/${MAX_PERSPECTIVE_ATTEMPTS} REJEITADA ("${verdict.rawAnswer || 'vazio'}") — descartando imagem.`
      );
    } catch (visionErr) {
      visionUnavailable = true;
      console.warn(
        `  ! [AVISO Juiz de Perspectiva] API de visão (${VISION_MODEL}) não respondeu (${visionErr.message}). Salvando imagem gerada para revisão manual.`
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
      `  ! [AVISO Juiz de Perspectiva] Todas as ${MAX_PERSPECTIVE_ATTEMPTS} tentativas para "${loc.id}" foram rejeitadas como fora da perspectiva top-down. Nenhuma imagem foi salva.`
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
  return { outFile, visionUnavailable };
}

function attachTemplateInteriorsForSettlement(cityMapJson, loc, lockedConfig, lockedMapIds, unlockLocked) {
  if (loc.tipo !== 'cidade' && loc.tipo !== 'vila') return [];
  const templates = lockedConfig.approvedInteriorTemplates || {};
  const tints = lockedConfig.realmAmbientTints || {};
  const realmTint = tints[loc.reinoId] || { color: '#f59e0b', alpha: 0.06, label: 'Luz Interna' };
  const createdInteriors = [];

  for (const def of INTERIOR_TEMPLATE_DEFS) {
    if (def.cityOnly && loc.tipo !== 'cidade') continue;
    const interiorId = `${loc.id}_${def.suffix}`;
    if (lockedMapIds.has(interiorId) && !unlockLocked) continue;

    const templateBg = templates[def.key] || `/assets/maps/${def.sourceJson.replace(/\.json$/, '.jpg')}`;
    const sourcePath = path.join(MAPS_DATA_DIR, def.sourceJson);
    const baseTemplate = fs.existsSync(sourcePath) ? loadJson(sourcePath) : null;

    const interiorJson = {
      id: interiorId,
      nome: `${def.titlePrefix} ${loc.nome}`,
      subtitulo: `${loc.nome} · ${loc.reino}`,
      reino: loc.reino,
      theme: def.key,
      safeZone: true,
      isInterior: true,
      width: 1600,
      height: 900,
      backgroundImage: templateBg,
      ambientTint: { color: realmTint.color, alpha: realmTint.alpha },
      spawn: baseTemplate && baseTemplate.spawn ? { ...baseTemplate.spawn } : { x: 800, y: 620 },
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
          targetY: def.door.y + def.door.h + 38,
          color: '#facc15'
        }
      ],
      decoracoes: baseTemplate && baseTemplate.decoracoes ? baseTemplate.decoracoes : {},
      waterZones: [],
      animatedProps: []
    };

    saveJson(path.join(MAPS_DATA_DIR, `${interiorId}.json`), interiorJson);
    createdInteriors.push(interiorId);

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

  return createdInteriors;
}

async function generateRegionContentWithLlama(loc, safeZone, accountId, apiToken) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${LLAMA_MODEL}`;
  const systemPrompt =
    'Você é um designer de RPG de alta fantasia para o jogo "Sob o Céu de Yggdrasil". ' +
    'Responda EXCLUSIVAMENTE com um objeto JSON válido (sem markdown, sem crases, sem texto extra). ' +
    'REGRA ABSOLUTA: NUNCA use termos proibidos de répteis alados lendários em português ou inglês.';

  const userPrompt = JSON.stringify({
    tarefa: 'Gerar conteúdo em português para um novo local do jogo',
    local: {
      id: loc.id,
      nome: loc.nome,
      reino: loc.reino,
      bioma: loc.bioma,
      tipo: loc.tipo,
      nivelRecomendado: loc.nivelRecomendado,
      safeZone
    },
    formatoEsperado: {
      subtitulo: 'Frase curta atmosférica',
      descricao: 'Descrição em 1-2 frases',
      npcs: [
        {
          id: `${loc.id}_npc_1`,
          nome: 'Nome memorável',
          titulo: 'Papel no local',
          role: 'quest | shop | lore',
          dialogosPorCeu: {
            '1': 'Fala sob o Céu Claro dos Deuses',
            '2': 'Fala sob os Primeiros Sinais Sombrios',
            '3': 'Fala sob a Tempestade no Cume'
          },
          opcoesDialogo: [
            { label: 'Sobre este local', resposta: 'Explicação rica sobre a região' }
          ]
        }
      ],
      missao: {
        id: `quest_${loc.id}`,
        nome: 'Título da missão local',
        descricao: 'Objetivo claro da missão',
        dialogoOferta: 'Fala ao oferecer a missão',
        dialogoProgresso: 'Fala enquanto em andamento',
        dialogoEntrega: 'Fala ao entregar a missão'
      },
      inimigos: safeZone
        ? []
        : [
            {
              id: `${loc.id}_inimigo_1`,
              nome: 'Nome do inimigo coerente com o bioma',
              hp: 90 + loc.nivelRecomendado * 26,
              dano: 9 + loc.nivelRecomendado * 3,
              velocidade: 105,
              xp: 40 + loc.nivelRecomendado * 18
            }
          ]
    },
    regras: [
      'Crie 2 NPCs únicos em npcs.',
      safeZone ? 'Deixe inimigos vazio ([]).' : 'Crie 2 ou 3 inimigos distintos coerentes com o bioma e nivelRecomendado.'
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
      max_tokens: 1400
    })
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Llama (${res.status}): ${body.slice(0, 220)}`);
  }

  const json = await res.json();
  const rawText = String((json.result && (json.result.response || json.result.text)) || '').trim();
  const start = rawText.indexOf('{');
  const end = rawText.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Modelo de texto não retornou JSON parseável.');
  }

  const parsed = JSON.parse(rawText.slice(start, end + 1));
  return sanitizeLoreText(parsed);
}

function buildFallbackRegionContent(loc, safeZone) {
  const baseLv = Math.max(1, Number(loc.nivelRecomendado) || 3);
  return {
    subtitulo: `${loc.reino} — Nível ${baseLv}`,
    descricao: loc.descricao || `Região inexplorada de ${loc.reino}.`,
    npcs: [
      {
        id: `${loc.id}_guia`,
        nome: `Guardião de ${loc.nome}`,
        titulo: `Batedor de ${loc.reino}`,
        role: 'quest',
        dialogosPorCeu: {
          '1': `Bons ventos em ${loc.nome}! Sob o Céu Claro dos Deuses as trilhas de ${loc.reino} ficam mais visíveis.`,
          '2': `Os Primeiros Sinais Sombrios deixaram as redondezas de ${loc.nome} mais tensas. Fique atento!`,
          '3': `A Tempestade no Cume sacode ${loc.nome}! Só aventureiros preparados avançam neste tempo.`
        },
        opcoesDialogo: [
          { label: `Sobre ${loc.nome}`, resposta: loc.descricao || `${loc.nome} é um ponto estratégico de ${loc.reino}.` }
        ]
      }
    ],
    missao: {
      id: `quest_${loc.id}`,
      nome: `Reconhecimento em ${loc.nome}`,
      descricao: `Explore ${loc.nome} e elimine ameaças locais para proteger as rotas de ${loc.reino}.`,
      dialogoOferta: `Precisamos garantir a segurança das rotas em ${loc.nome}. Pode ajudar?`,
      dialogoProgresso: `Continue patrulhando ${loc.nome} até concluir o objetivo.`,
      dialogoEntrega: `Excelente trabalho! ${loc.nome} está mais segura graças a você.`
    },
    inimigos: safeZone
      ? []
      : [
          {
            id: `${loc.id}_saqueador`,
            nome: `Saqueador de ${loc.nome}`,
            hp: 95 + baseLv * 24,
            dano: 9 + baseLv * 3,
            velocidade: 108,
            xp: 45 + baseLv * 16
          },
          {
            id: `${loc.id}_sentinela`,
            nome: `Fera de ${loc.reino}`,
            hp: 120 + baseLv * 28,
            dano: 11 + baseLv * 3,
            velocidade: 100,
            xp: 55 + baseLv * 20
          }
        ]
  };
}

function wireBidirectionalPortals(newMapData, loc, atlasById) {
  const slotPositions = [
    { x: 24, y: 390, w: 56, h: 92, spawnBackX: 135, spawnBackY: 435 },
    { x: 1515, y: 390, w: 56, h: 92, spawnBackX: 1455, spawnBackY: 435 },
    { x: 760, y: 32, w: 80, h: 52, spawnBackX: 800, spawnBackY: 135 },
    { x: 760, y: 815, w: 80, h: 52, spawnBackX: 800, spawnBackY: 750 }
  ];

  let slotIdx = 0;
  for (const neighborId of loc.conexoes || []) {
    const neighborFile = path.join(MAPS_DATA_DIR, `${neighborId}.json`);
    if (!fs.existsSync(neighborFile)) continue;

    const neighborMap = loadJson(neighborFile);
    const neighborLoc = atlasById[neighborId];
    const slot = slotPositions[slotIdx % slotPositions.length];
    slotIdx += 1;

    // Add portal from new map -> existing neighbor
    const alreadyHas = (newMapData.portals || []).some((p) => p.targetMapId === neighborId);
    if (!alreadyHas) {
      newMapData.portals.push({
        id: `portal_${loc.id}_para_${neighborId}`,
        label: `← ${neighborMap.nome || (neighborLoc && neighborLoc.nome) || neighborId}`,
        x: slot.x,
        y: slot.y,
        w: slot.w,
        h: slot.h,
        targetMapId: neighborId,
        targetX: (neighborMap.spawn && neighborMap.spawn.x) || 800,
        targetY: (neighborMap.spawn && neighborMap.spawn.y) || 450,
        color: '#38bdf8'
      });
    }

    // Add return portal from existing neighbor -> new map
    neighborMap.portals = neighborMap.portals || [];
    const neighborHasReturn = neighborMap.portals.some((p) => p.targetMapId === loc.id);
    if (!neighborHasReturn) {
      const returnSlot =
        neighborMap.id === 'porto_valenmar'
          ? { x: 760, y: 215, w: 72, h: 40 }
          : { x: 1515, y: 220 + (neighborMap.portals.length * 120) % 420, w: 56, h: 92 };
      neighborMap.portals.push({
        id: `portal_${neighborId}_para_${loc.id}`,
        label: `${loc.nome} →`,
        x: returnSlot.x,
        y: returnSlot.y,
        w: returnSlot.w,
        h: returnSlot.h,
        targetMapId: loc.id,
        targetX: slot.spawnBackX,
        targetY: slot.spawnBackY,
        color: '#facc15'
      });
      saveJson(neighborFile, neighborMap);
      console.log(`  ⇄ Portal bidirecional conectado em data/maps/${neighborId}.json`);
    }
  }
}

async function processLocation(loc, atlas, atlasById, options) {
  const { accountId, apiToken, force, unlockLocked, dryRun, withSprites, lockedConfig, lockedMapIds } = options;
  const mapJsonPath = path.join(MAPS_DATA_DIR, `${loc.id}.json`);
  const mapImgPath = path.join(PUBLIC_MAPS_DIR, `${loc.id}.jpg`);
  const safeZone = loc.tipo === 'cidade' || loc.tipo === 'vila';

  if (lockedMapIds.has(loc.id) && !unlockLocked) {
    console.log(`[BLOQUEADO] ${loc.nome} (${loc.id}) está protegido em data/locked_maps.json — mesmo com --force não será sobrescrito (use --unlock-locked para liberar).`);
    return { blocked: true };
  }

  if (fs.existsSync(mapJsonPath) && !force) {
    console.log(`[PULADO] ${loc.nome} (${loc.id}) já possui mapa em data/maps/${loc.id}.json (use --force para regerar).`);
    return { skipped: true };
  }

  console.log(`\n=== Gerando Local: ${loc.nome} (${loc.id}) | Reino: ${loc.reino} | Nv. ${loc.nivelRecomendado} ===`);

  if (dryRun) {
    console.log(`  [DRY-RUN] Geraria imagem 16:9 -> public/assets/maps/${loc.id}.jpg (validada pelo Juiz ${VISION_MODEL}, máx ${MAX_PERSPECTIVE_ATTEMPTS} tentativas)`);
    console.log(`  [DRY-RUN] Geraria textos/NPCs/missão/inimigos via ${LLAMA_MODEL}`);
    if (safeZone) {
      const tint = (lockedConfig.realmAmbientTints && lockedConfig.realmAmbientTints[loc.reinoId]) || { color: '#f59e0b', alpha: 0.06 };
      console.log(`  [DRY-RUN] Reutilizaria templates de interiores aprovados de data/locked_maps.json com ambientTint ${tint.color} (alpha ${tint.alpha})`);
    }
    console.log(`  [DRY-RUN] Salvaria data/maps/${loc.id}.json (safeZone=${safeZone}) e conectaria conexões: ${(loc.conexoes || []).join(', ')}`);
    return { dryRun: true };
  }

  // 1. Generate 2.5D hand-painted map JPG (if missing or --force) with automatic Vision perspective judge
  if (!fs.existsSync(mapImgPath) || force) {
    console.log(`  [1/3] Pintando mapa 2.5D via ${FLUX_MODEL} + validando perspectiva via ${VISION_MODEL}...`);
    const imgRes = await generateMapImage(loc, accountId, apiToken);
    if (imgRes) {
      console.log(`  ✓ Mapa salvo em public/assets/maps/${loc.id}.jpg`);
    }
    await sleep(REQUEST_DELAY_MS);
  } else {
    console.log(`  [1/3] Imagem public/assets/maps/${loc.id}.jpg já existe, reutilizando.`);
  }

  // 2. Generate lore, NPCs, quest & enemies via Llama
  console.log(`  [2/3] Gerando NPCs, diálogos dinâmicos e missão via ${LLAMA_MODEL}...`);
  let content;
  try {
    content = await generateRegionContentWithLlama(loc, safeZone, accountId, apiToken);
  } catch (err) {
    console.warn(`  ! Aviso Llama (${err.message}); aplicando template seguro local.`);
    content = buildFallbackRegionContent(loc, safeZone);
  }

  // 3. Persist enemies, NPCs, quest, map JSON and bidirectional portals
  const npcsPath = path.join(DATA_DIR, 'npcs.json');
  const questsPath = path.join(DATA_DIR, 'quests.json');
  const enemiesPath = path.join(DATA_DIR, 'enemies.json');
  const allNpcs = loadJson(npcsPath);
  const allQuests = loadJson(questsPath);
  const allEnemies = loadJson(enemiesPath);

  const createdEnemyIds = [];
  if (!safeZone && Array.isArray(content.inimigos)) {
    content.inimigos.slice(0, 3).forEach((rawEnemy, idx) => {
      const eid = slugId(rawEnemy.id, `${loc.id}_inimigo_${idx + 1}`);
      createdEnemyIds.push(eid);
      if (!allEnemies.some((e) => e.id === eid)) {
        const lv = Math.max(1, Number(loc.nivelRecomendado) || 2);
        allEnemies.push({
          id: eid,
          nome: String(rawEnemy.nome || `Guardião de ${loc.nome}`).slice(0, 36),
          hp: Math.max(80, Number(rawEnemy.hp) || 95 + lv * 24),
          dano: Math.max(8, Number(rawEnemy.dano) || 9 + lv * 3),
          velocidade: Math.max(80, Math.min(145, Number(rawEnemy.velocidade) || 105)),
          alcance: 44,
          agro: 215,
          recargaMs: 1000,
          respawnMs: 6500,
          xp: Math.max(35, Number(rawEnemy.xp) || 40 + lv * 18),
          goldMin: 8 + lv * 3,
          goldMax: 16 + lv * 5,
          cor: '#dc2626',
          corDetalhe: '#fde047',
          lootTable: [
            { itemId: 'pocao_vida_menor', chance: 0.42 },
            { itemId: 'pocao_mana_menor', chance: 0.35 }
          ]
        });
      }
    });
    saveJson(enemiesPath, allEnemies);
  }

  const npcCoords = [
    { x: 640, y: 360 },
    { x: 960, y: 390 },
    { x: 800, y: 520 }
  ];
  let primaryQuestNpcId = null;

  (content.npcs || []).slice(0, 3).forEach((rawNpc, idx) => {
    const nid = slugId(rawNpc.id, `${loc.id}_npc_${idx + 1}`);
    if (!primaryQuestNpcId) primaryQuestNpcId = nid;
    if (!allNpcs.some((n) => n.id === nid)) {
      const pt = npcCoords[idx % npcCoords.length];
      const role = ['quest', 'shop', 'lore', 'guard'].includes(rawNpc.role) ? rawNpc.role : (idx === 0 ? 'quest' : 'lore');
      allNpcs.push({
        id: nid,
        nome: String(rawNpc.nome || `Morador de ${loc.nome}`).slice(0, 36),
        titulo: String(rawNpc.titulo || `Habitante de ${loc.reino}`).slice(0, 44),
        mapId: loc.id,
        x: pt.x,
        y: pt.y,
        role,
        cor: role === 'shop' ? '#db2777' : '#d97706',
        corDetalhe: '#fde047',
        shopItems: role === 'shop' ? ['pocao_vida_menor', 'pocao_mana_menor', 'hidromel_dourado'] : undefined,
        dialogosPorCeu: {
          '1': (rawNpc.dialogosPorCeu && rawNpc.dialogosPorCeu['1']) || `Bem-vindo a ${loc.nome}!`,
          '2': (rawNpc.dialogosPorCeu && rawNpc.dialogosPorCeu['2']) || `O céu escureceu sobre ${loc.nome}...`,
          '3': (rawNpc.dialogosPorCeu && rawNpc.dialogosPorCeu['3']) || `A tempestade castiga ${loc.nome}!`
        },
        opcoesDialogo: Array.isArray(rawNpc.opcoesDialogo) ? rawNpc.opcoesDialogo.slice(0, 3) : []
      });
    }
  });
  saveJson(npcsPath, allNpcs);

  if (content.missao && primaryQuestNpcId && createdEnemyIds.length > 0) {
    const qid = slugId(content.missao.id, `quest_${loc.id}`);
    if (!allQuests.some((q) => q.id === qid)) {
      const lv = Math.max(1, Number(loc.nivelRecomendado) || 2);
      const targetEnemy = allEnemies.find((e) => e.id === createdEnemyIds[0]);
      allQuests.push({
        id: qid,
        nome: String(content.missao.nome || `Patrulha em ${loc.nome}`).slice(0, 48),
        npcId: primaryQuestNpcId,
        prereqQuestId: null,
        repeatable: false,
        descricao: String(content.missao.descricao || `Derrote ameaças em ${loc.nome}.`),
        objetivos: [
          {
            id: `kill_${createdEnemyIds[0]}`,
            tipo: 'kill',
            enemyId: createdEnemyIds[0],
            label: targetEnemy ? targetEnemy.nome : 'Inimigo local',
            required: 3
          }
        ],
        recompensas: {
          xp: 75 + lv * 30,
          gold: 40 + lv * 16,
          reputation: { valenmar: 8 },
          classLevel3Gear: false
        },
        dialogoOferta: content.missao.dialogoOferta || `Ajude-nos em ${loc.nome}!`,
        dialogoProgresso: content.missao.dialogoProgresso || `Continue sua missão em ${loc.nome}.`,
        dialogoEntrega: content.missao.dialogoEntrega || `Obrigado por proteger ${loc.nome}!`
      });
      saveJson(questsPath, allQuests);
    }
  }

  const spawnPoints = [
    { x: 560, y: 420 },
    { x: 860, y: 480 },
    { x: 1120, y: 410 }
  ];
  const mapJson = {
    id: loc.id,
    nome: loc.nome,
    subtitulo: content.subtitulo || `${loc.reino} — Nível ${loc.nivelRecomendado}`,
    reino: loc.reino,
    bioma: loc.bioma,
    theme: loc.bioma || 'padrao',
    safeZone,
    isInterior: false,
    width: 1600,
    height: 900,
    backgroundImage: `/assets/maps/${loc.id}.jpg`,
    spawn: { x: 800, y: 450 },
    colliders: [
      { x: 0, y: 0, w: 1600, h: 64, label: 'Borda Norte' },
      { x: 0, y: 840, w: 1600, h: 60, label: 'Borda Sul' }
    ],
    spawns: createdEnemyIds.map((eid, idx) => ({
      enemyId: eid,
      x: spawnPoints[idx % spawnPoints.length].x,
      y: spawnPoints[idx % spawnPoints.length].y
    })),
    portals: [],
    decoracoes: { postes: [] },
    waterZones: [],
    animatedProps: []
  };

  const createdInteriors = attachTemplateInteriorsForSettlement(mapJson, loc, lockedConfig, lockedMapIds, unlockLocked);
  if (createdInteriors.length > 0) {
    console.log(`  ✓ Interiores criados a partir dos templates aprovados (com ambientTint): ${createdInteriors.join(', ')}`);
  }

  wireBidirectionalPortals(mapJson, loc, atlasById);
  saveJson(mapJsonPath, mapJson);

  // Mark active in world_atlas.json
  loc.status = 'ativo';
  saveJson(path.join(DATA_DIR, 'world_atlas.json'), atlas);
  console.log(`  [3/3] ✓ Salvo data/maps/${loc.id}.json e marcado como ATIVO em data/world_atlas.json!`);

  if (withSprites) {
    console.log('  [Sprites] Disparando tools/gerar_assets.js para novos NPCs e inimigos...');
    spawnSync(process.execPath, [path.join(__dirname, 'gerar_assets.js'), 'npcs'], { stdio: 'inherit' });
    if (!safeZone) {
      spawnSync(process.execPath, [path.join(__dirname, 'gerar_assets.js'), 'enemies'], { stdio: 'inherit' });
    }
  }

  return { generated: true };
}

function printUsage() {
  console.log(`
Fábrica Automática de Cidades e Reinos — Sob o Céu de Yggdrasil
Uso:
  node tools/gerar_mundo.js <mapId> [--force] [--unlock-locked] [--dry-run] [--with-sprites]
  node tools/gerar_mundo.js --reino "<Nome ou ID do Reino>" [--limit 3] [--force] [--unlock-locked] [--dry-run] [--with-sprites]

Exemplos:
  node tools/gerar_mundo.js estrada_da_falesia
  node tools/gerar_mundo.js --reino "Costa de Valenmar" --limit 3
`);
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const unlockLocked = args.includes('--unlock-locked');
  const dryRun = args.includes('--dry-run');
  const withSprites = args.includes('--with-sprites');
  const lockedConfig = loadLockedMapsConfig();
  const lockedMapIds = new Set(lockedConfig.lockedMaps || []);

  const reinoIdx = args.indexOf('--reino');
  const reinoQuery = reinoIdx >= 0 ? String(args[reinoIdx + 1] || '').trim() : '';
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? Math.max(1, Number(args[limitIdx + 1]) || 3) : 3;

  const mapId = args.find((a, idx) => {
    if (a.startsWith('--')) return false;
    if (reinoIdx >= 0 && idx === reinoIdx + 1) return false;
    if (limitIdx >= 0 && idx === limitIdx + 1) return false;
    return true;
  }) || '';

  if (!mapId && !reinoQuery) {
    printUsage();
    process.exit(0);
  }

  const atlas = loadJson(path.join(DATA_DIR, 'world_atlas.json'));
  const locais = atlas.locais || [];
  const atlasById = Object.fromEntries(locais.map((l) => [l.id, l]));

  let targets = [];
  if (mapId) {
    const found = atlasById[mapId];
    if (!found) {
      console.error(`[ERRO] Local "${mapId}" não encontrado em data/world_atlas.json.`);
      process.exit(1);
    }
    targets = [found];
  } else {
    const q = reinoQuery.toLowerCase();
    targets = locais
      .filter((l) => (l.reino.toLowerCase().includes(q) || (l.reinoId && l.reinoId.toLowerCase().includes(q))) && (force || l.status !== 'ativo'))
      .slice(0, limit);
    if (targets.length === 0) {
      console.log(`Nenhum local pendente encontrado para o reino "${reinoQuery}".`);
      process.exit(0);
    }
  }

  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const apiToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  if (!dryRun && (!accountId || !apiToken)) {
    console.error('[ERRO] Configure CLOUDFLARE_ACCOUNT_ID e CLOUDFLARE_API_TOKEN no arquivo .env.');
    process.exit(1);
  }

  for (let i = 0; i < targets.length; i += 1) {
    await processLocation(targets[i], atlas, atlasById, {
      accountId,
      apiToken,
      force,
      unlockLocked,
      dryRun,
      withSprites,
      lockedConfig,
      lockedMapIds
    });
    if (!dryRun && i < targets.length - 1) {
      await sleep(REQUEST_DELAY_MS);
    }
  }

  console.log('\n=== Fábrica de Mundo concluída! Reinicie o servidor para carregar os novos mapas. ===\n');
}

main().catch((err) => {
  console.error('[ERRO FATAL]', err.message);
  process.exit(1);
});
