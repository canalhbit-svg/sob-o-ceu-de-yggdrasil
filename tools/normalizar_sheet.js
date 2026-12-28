'use strict';

/**
 * Normalizador de Spritesheet 4x4 — Sob o Céu de Yggdrasil
 *
 * Recebe uma spritesheet 4x4 gerada por IA, remove o fundo branco (flood-fill de bordas),
 * recorta cada uma das 16 células, centraliza cada quadro exatamente pela base dos pés
 * (eliminando saltos entre frames) e gera um PNG transparente padronizado 512x512 (128x128/frame).
 *
 * Uso:
 *   node tools/normalizar_sheet.js <entrada.png> [saida.png] [--cols 4] [--rows 4] [--keep-bg]
 */

const fs = require('fs');
const path = require('path');

let sharp;
try {
  sharp = require('sharp');
} catch {
  console.error('[ERRO] Pacote "sharp" não encontrado. Rode "npm install sharp".');
  process.exit(1);
}

const CELL_SIZE = 128;
const FOOT_BASELINE_Y = 122; // 6px de respiro na base para sombra/outline
const MAX_DRAW_W = 114;
const MAX_DRAW_H = 114;

function removeWhiteBgRaw(pixels, w, h) {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isWhiteLike = (idx) => {
    const o = idx * 4;
    if (pixels[o + 3] < 20) return true;
    const r = pixels[o];
    const g = pixels[o + 1];
    const b = pixels[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    return minC >= 224 && (maxC - minC) <= 28;
  };

  const enqueue = (x, y) => {
    const idx = y * w + x;
    if (visited[idx] || !isWhiteLike(idx)) return;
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

  // Suavização anti-halo de 1px ao redor do contorno
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      if (visited[idx]) continue;
      const o = idx * 4;
      const luma = (pixels[o] + pixels[o + 1] + pixels[o + 2]) / 3;
      if (luma < 208) continue;
      if (visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w]) {
        const factor = Math.max(0, Math.min(1, (245 - luma) / 42));
        pixels[o + 3] = Math.round(pixels[o + 3] * factor);
      }
    }
  }
}

function findAlphaBounds(pixels, w, h) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const a = pixels[(y * w + x) * 4 + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  return {
    left: minX,
    top: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1
  };
}

async function normalizeSpritesheet(inputPath, outputPath, { cols = 4, rows = 4, keepBg = false } = {}) {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Arquivo de entrada não encontrado: ${inputPath}`);
  }

  const meta = await sharp(inputPath).metadata();
  const srcW = meta.width || 512;
  const srcH = meta.height || 512;
  const rawCellW = Math.floor(srcW / cols);
  const rawCellH = Math.floor(srcH / rows);

  const composites = [];

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const left = col * rawCellW;
      const top = row * rawCellH;

      const { data, info } = await sharp(inputPath)
        .extract({ left, top, width: rawCellW, height: rawCellH })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const pixels = new Uint8Array(data);
      if (!keepBg) {
        removeWhiteBgRaw(pixels, info.width, info.height);
      }

      const bounds = findAlphaBounds(pixels, info.width, info.height);
      if (!bounds) continue;

      const scale = Math.min(MAX_DRAW_W / bounds.width, MAX_DRAW_H / bounds.height);
      const targetW = Math.max(1, Math.round(bounds.width * scale));
      const targetH = Math.max(1, Math.round(bounds.height * scale));

      const framePng = await sharp(Buffer.from(pixels), {
        raw: { width: info.width, height: info.height, channels: 4 }
      })
        .extract(bounds)
        .resize(targetW, targetH, { kernel: 'lanczos3' })
        .png()
        .toBuffer();

      // Ancoragem rigorosa pelo centro horizontal e linha de base dos pés
      const destLeft = col * CELL_SIZE + Math.round((CELL_SIZE - targetW) / 2);
      const destTop = row * CELL_SIZE + Math.max(2, FOOT_BASELINE_Y - targetH);

      composites.push({
        input: framePng,
        left: Math.max(0, destLeft),
        top: Math.max(0, destTop)
      });
    }
  }

  const outW = cols * CELL_SIZE;
  const outH = rows * CELL_SIZE;
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });

  await sharp({
    create: {
      width: outW,
      height: outH,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  return { outputPath, width: outW, height: outH, frames: composites.length };
}

async function main() {
  const args = process.argv.slice(2);
  const keepBg = args.includes('--keep-bg');
  const colsIdx = args.indexOf('--cols');
  const rowsIdx = args.indexOf('--rows');
  const cols = colsIdx >= 0 ? Math.max(1, Number(args[colsIdx + 1]) || 4) : 4;
  const rows = rowsIdx >= 0 ? Math.max(1, Number(args[rowsIdx + 1]) || 4) : 4;

  const positional = args.filter((a, idx) => {
    if (a.startsWith('--')) return false;
    if (colsIdx >= 0 && idx === colsIdx + 1) return false;
    if (rowsIdx >= 0 && idx === rowsIdx + 1) return false;
    return true;
  });

  if (positional.length === 0) {
    console.log(`
Normalizador de Spritesheet 4x4 — Sob o Céu de Yggdrasil
Uso:
  node tools/normalizar_sheet.js <entrada.png> [saida_512x512.png] [--cols 4] [--rows 4] [--keep-bg]

Exemplo:
  node tools/normalizar_sheet.js bruto_arqueiro.png public/assets/sprites/classes/patrulheiro_sheet.png
`);
    process.exit(0);
  }

  const inputPath = path.resolve(positional[0]);
  const parsed = path.parse(inputPath);
  const outputPath = positional[1]
    ? path.resolve(positional[1])
    : path.join(parsed.dir, `${parsed.name.replace(/_sheet$/i, '')}_sheet.png`);

  const res = await normalizeSpritesheet(inputPath, outputPath, { cols, rows, keepBg });
  console.log(`✓ Spritesheet normalizada: ${res.outputPath} (${res.width}x${res.height}, ${res.frames}/${cols * rows} quadros alinhados pela base dos pés)`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[ERRO]', err.message);
    process.exit(1);
  });
}

module.exports = {
  normalizeSpritesheet,
  CELL_SIZE,
  FOOT_BASELINE_Y
};
