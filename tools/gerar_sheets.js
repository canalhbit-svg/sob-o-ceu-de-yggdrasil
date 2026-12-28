'use strict';

require('dotenv').config();

const fs = require('fs');
const path = require('path');

const database = require('../server/database');
const { generateCharacterSpritesheet } = require('../server/spritesheetFactory');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CLASSES_OUT_DIR = path.join(ROOT_DIR, 'public', 'assets', 'sprites', 'classes');
const REQUEST_DELAY_MS = 1800;

const CLASS_DEFAULT_PROFILE = {
  barbaro: { raceId: 'golias', bodyId: 'robusto', faceId: 'selvagem', hairStyle: 'arrepiado', hairColor: '#18181b', skinTone: '#64748b' },
  bardo: { raceId: 'elfo', bodyId: 'esguio', faceId: 'jovem', hairStyle: 'longo', hairColor: '#c2410c', skinTone: '#f1c29b' },
  bruxo: { raceId: 'tiefling', bodyId: 'esguio', faceId: 'misterioso', hairStyle: 'capuz', hairColor: '#cbd5e1', skinTone: '#6d28d9' },
  clerigo: { raceId: 'anao', bodyId: 'robusto', faceId: 'sereno', hairStyle: 'trancado', hairColor: '#eab308', skinTone: '#d99b6c' },
  druida: { raceId: 'firbolg', bodyId: 'masculino', faceId: 'sereno', hairStyle: 'longo', hairColor: '#15803d', skinTone: '#94a3b8' },
  feiticeiro: { raceId: 'genasi', bodyId: 'feminino', faceId: 'nobre', hairStyle: 'arrepiado', hairColor: '#c2410c', skinTone: '#ea580c' },
  guerreiro: { raceId: 'humano', bodyId: 'masculino', faceId: 'veterano', hairStyle: 'curto', hairColor: '#5c341d', skinTone: '#d99b6c' },
  ladino: { raceId: 'tabaxi', bodyId: 'esguio', faceId: 'misterioso', hairStyle: 'capuz', hairColor: '#18181b', skinTone: '#d97706' },
  mago: { raceId: 'elfo', bodyId: 'feminino', faceId: 'nobre', hairStyle: 'longo', hairColor: '#f8fafc', skinTone: '#f8e2ce' },
  monge: { raceId: 'humano', bodyId: 'masculino', faceId: 'sereno', hairStyle: 'careca', hairColor: '#18181b', skinTone: '#b47448' },
  paladino: { raceId: 'aasimar', bodyId: 'feminino', faceId: 'nobre', hairStyle: 'trancado', hairColor: '#eab308', skinTone: '#f1c29b' },
  patrulheiro: { raceId: 'elfo', bodyId: 'masculino', faceId: 'veterano', hairStyle: 'capuz', hairColor: '#5c341d', skinTone: '#d99b6c' },
  artifice: { raceId: 'gnomo', bodyId: 'masculino', faceId: 'jovem', hairStyle: 'arrepiado', hairColor: '#c2410c', skinTone: '#f1c29b' }
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function loadClasses() {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'classes.json'), 'utf8'));
}

function printUsage() {
  console.log(`
Fábrica em Lote de Spritesheets 4x4 — Sob o Céu de Yggdrasil
Uso:
  node tools/gerar_sheets.js [--force] [--dry-run]
      Gera <classId>_sheet.png em public/assets/sprites/classes/ para as 13 classes.

  node tools/gerar_sheets.js --sync-db [--limit N] [--force] [--dry-run]
      Busca no Supabase todos os personagens sem appearance.spritesheetUrl,
      gera a spritesheet 4x4 individual, envia ao bucket character-assets e atualiza o banco.
`);
}

async function runClassesBatch({ force, dryRun }) {
  fs.mkdirSync(CLASSES_OUT_DIR, { recursive: true });
  const classes = loadClasses();

  console.log(`\n=== Lote de Spritesheets 4x4 das 13 Classes${force ? ' [--force]' : ''}${dryRun ? ' [--dry-run]' : ''} ===\n`);

  let generated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < classes.length; i += 1) {
    const cls = classes[i];
    const outPath = path.join(CLASSES_OUT_DIR, `${cls.id}_sheet.png`);
    const outUrl = `/assets/sprites/classes/${cls.id}_sheet.png`;

    if (fs.existsSync(outPath) && !force) {
      skipped += 1;
      console.log(`[${i + 1}/${classes.length}] PULADO (já existe): ${path.relative(ROOT_DIR, outPath)}`);
      continue;
    }

    const prof = CLASS_DEFAULT_PROFILE[cls.id] || CLASS_DEFAULT_PROFILE.guerreiro;
    const spec = { classId: cls.id, ...prof };

    if (dryRun) {
      const res = await generateCharacterSpritesheet(spec, {
        localOutputPath: outPath,
        localOutputUrl: outUrl,
        skipSupabaseUpload: true,
        dryRun: true
      });
      console.log(`[${i + 1}/${classes.length}] DRY-RUN -> ${path.relative(ROOT_DIR, outPath)}`);
      console.log(`    Prompt: ${String(res.prompt || '').slice(0, 128)}...`);
      continue;
    }

    console.log(`[${i + 1}/${classes.length}] Gerando ${cls.nome} -> ${path.relative(ROOT_DIR, outPath)}...`);
    const res = await generateCharacterSpritesheet(spec, {
      localOutputPath: outPath,
      localOutputUrl: outUrl,
      skipSupabaseUpload: true,
      force
    });

    if (res.ok) {
      generated += 1;
      console.log(`  ✓ Salvo 512x512 (quadros reparados: ${res.repairedCells || 0})`);
    } else {
      failed += 1;
      console.error(`  ✗ Erro em ${cls.nome}: ${res.error}`);
      if (res.quotaExceeded || res.status === 429) {
        console.error('\n[COTA 429 ATINGIDA] Interrompendo lote com segurança. Rode novamente depois para continuar de onde parou.');
        break;
      }
    }

    if (i < classes.length - 1) await sleep(REQUEST_DELAY_MS);
  }

  console.log(`\n=== Resumo Classes: ${generated} gerada(s), ${skipped} pulada(s), ${failed} erro(s) ===\n`);
}

async function runSyncDbBatch({ force, dryRun, limit }) {
  const dbStatus = await database.initDatabase();
  if (!dbStatus.connected) {
    console.error(`[ERRO] Não foi possível conectar ao Supabase: ${dbStatus.message}`);
    process.exit(1);
  }

  const allChars = await database.listAllCharacters();
  const pending = allChars
    .filter((c) => force || !(c.appearance && c.appearance.spritesheetUrl))
    .slice(0, limit);

  console.log(`\n=== Sync Spritesheets 4x4 (Supabase) | Total personagens: ${allChars.length} | Pendentes: ${pending.length}${dryRun ? ' [--dry-run]' : ''} ===\n`);

  let synced = 0;
  let failed = 0;

  for (let i = 0; i < pending.length; i += 1) {
    const ch = pending[i];
    const app = ch.appearance || {};
    const spec = {
      characterId: ch.id,
      raceId: ch.raceId,
      classId: ch.classId,
      bodyId: app.bodyId || app.bodyType || 'masculino',
      faceId: app.faceId || app.faceStyle || 'jovem',
      hairStyle: app.hairStyle || 'curto',
      hairColor: app.hairColor || '#5c341d',
      skinTone: app.skinTone || app.skinColor || '#f1c29b'
    };

    if (dryRun) {
      const res = await generateCharacterSpritesheet(spec, { dryRun: true });
      console.log(`[${i + 1}/${pending.length}] DRY-RUN DB -> #${ch.id} ${ch.name} (${ch.raceId} / ${ch.classId})`);
      console.log(`    Prompt: ${String(res.prompt || '').slice(0, 125)}...`);
      continue;
    }

    console.log(`[${i + 1}/${pending.length}] Gerando spritesheet para #${ch.id} ${ch.name} (${ch.raceId} / ${ch.classId})...`);
    const res = await generateCharacterSpritesheet(spec, { force, uploadToSupabase: true });

    if (res.ok && res.spritesheetUrl) {
      const updatedApp = database.normalizeAppearance({
        ...app,
        spritesheetUrl: res.spritesheetUrl
      });
      await database.updateCharacterAppearance(ch.id, updatedApp);
      synced += 1;
      console.log(`  ✓ Sincronizado (${res.storage}): ${res.spritesheetUrl}`);
    } else {
      failed += 1;
      console.error(`  ✗ Falha em #${ch.id} ${ch.name}: ${res.error}`);
      if (res.quotaExceeded || res.status === 429) {
        console.error(`\n[COTA 429 ATINGIDA] ${synced} personagem(ns) sincronizado(s). Retome depois com: node tools/gerar_sheets.js --sync-db`);
        break;
      }
    }

    if (i < pending.length - 1) await sleep(REQUEST_DELAY_MS);
  }

  console.log(`\n=== Resumo Sync DB: ${synced} sincronizado(s), ${failed} erro(s) ===\n`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  const syncDb = args.includes('--sync-db');
  const force = args.includes('--force');
  const dryRun = args.includes('--dry-run');
  const limitIdx = args.indexOf('--limit');
  const limit = limitIdx >= 0 ? Math.max(1, Number(args[limitIdx + 1]) || 50) : 50;

  if (syncDb) {
    await runSyncDbBatch({ force, dryRun, limit });
  } else {
    await runClassesBatch({ force, dryRun });
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[ERRO FATAL]', err.message);
    process.exit(1);
  });
}

module.exports = {
  runClassesBatch,
  runSyncDbBatch
};
