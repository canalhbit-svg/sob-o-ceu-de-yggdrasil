// ================= 2.5D HAND-PAINTED SPRITE ENGINE (4x4 SPRITESHEETS + ARTICULATED WEAPONS) =================
import { drawArticulatedWeapon } from './weaponAnimator.js';

export const HUE_PRESETS = {
  original: { id: 'original', label: 'Original', swatch: '#cbd5e1', filter: 'none', glaze: null, glazeAlpha: 0 },
  safira: { id: 'safira', label: 'Safira', swatch: '#38bdf8', filter: 'saturate(1.12)', glaze: '#2563eb', glazeAlpha: 0.28 },
  carmesim: { id: 'carmesim', label: 'Carmesim', swatch: '#ef4444', filter: 'saturate(1.14)', glaze: '#dc2626', glazeAlpha: 0.28 },
  esmeralda: { id: 'esmeralda', label: 'Esmeralda', swatch: '#22c55e', filter: 'saturate(1.12)', glaze: '#16a34a', glazeAlpha: 0.28 },
  ouro: { id: 'ouro', label: 'Ouro', swatch: '#eab308', filter: 'saturate(1.15) brightness(1.04)', glaze: '#d97706', glazeAlpha: 0.28 },
  crepusculo: { id: 'crepusculo', label: 'Crepúsculo', swatch: '#a855f7', filter: 'saturate(1.12) contrast(1.04)', glaze: '#7c3aed', glazeAlpha: 0.30 }
};

export const AURA_PRESETS = [
  { id: 'none', label: 'Nenhuma' },
  { id: '#38bdf8', label: 'Safira' },
  { id: '#facc15', label: 'Ouro' },
  { id: '#f43f5e', label: 'Carmesim' },
  { id: '#4ade80', label: 'Esmeralda' },
  { id: '#a855f7', label: 'Crepúsculo' },
  { id: '#f97316', label: 'Âmbar' },
  { id: '#e2e8f0', label: 'Alabastro' }
];

export const BODY_SCALES = {
  masculino: { scaleX: 1.0, scaleY: 1.0, baseGender: 'm' },
  feminino: { scaleX: 0.96, scaleY: 0.98, baseGender: 'f' },
  robusto: { scaleX: 1.12, scaleY: 1.05, baseGender: 'm' },
  esguio: { scaleX: 0.90, scaleY: 1.02, baseGender: 'f' }
};

const SHORT_RACES = new Set(['anao', 'halfling', 'gnomo']);
const ROBUST_RACES = new Set(['golias', 'orc', 'minotauro', 'draconico', 'firbolg', 'forjado_belico']);
const SHELL_RACES = new Set(['tortle']);

export function getRaceSilhouette(raceId) {
  if (SHORT_RACES.has(raceId)) return 'baixo';
  if (ROBUST_RACES.has(raceId)) return 'robusto';
  if (SHELL_RACES.has(raceId)) return 'carapaca';
  return 'padrao';
}

export function getRaceScale(raceId) {
  if (SHORT_RACES.has(raceId)) return 0.85;
  if (ROBUST_RACES.has(raceId)) return 1.15;
  return 1.0;
}

export function getRaceScaleInfo(raceId) {
  const scale = getRaceScale(raceId);
  if (scale < 1) return { scale, pct: 85, label: 'Compacta (85%)' };
  if (scale > 1) return { scale, pct: 115, label: 'Robusta (115%)' };
  return { scale, pct: 100, label: 'Padrão (100%)' };
}

export function normalizeClassKey(classId) {
  return String(classId || 'guerreiro')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

// ================= GENERIC IMAGE LOADER, SPRITESHEET SLICER & HIGH-QUALITY MIP/TRIM CACHE =================
const urlSpriteCache = new Map(); // url -> { url, img, loaded, failed, trimmed, frames, variants: Map, flashFrames: Map }
const sheetOverrides = new Map(); // baseUrl -> { sheetUrl, frames }
const loadListeners = new Set();

export function onSpriteLoaded(listener) {
  loadListeners.add(listener);
  return () => loadListeners.delete(listener);
}

// Optional registry for future *_sheet.png horizontal spritesheets
export function registerSpritesheet(baseUrl, sheetUrl, frameCount = 0) {
  sheetOverrides.set(baseUrl, { sheetUrl, frames: frameCount });
}

function hashPhase(seed) {
  const s = String(seed || '0');
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 6283) / 1000; // [0 .. 2π]
}

function notifySpriteLoaded(key) {
  for (const fn of loadListeners) {
    try { fn(key); } catch { /* ignore */ }
  }
}

export function getUrlSpriteEntry(url) {
  const sheetCfg = sheetOverrides.get(url);
  if (sheetCfg) {
    const sheetEntry = getUrlSpriteEntryRaw(sheetCfg.sheetUrl, sheetCfg.frames);
    if (sheetEntry.loaded && !sheetEntry.failed && sheetEntry.trimmed) {
      return sheetEntry;
    }
  }
  return getUrlSpriteEntryRaw(url, 0);
}

function getUrlSpriteEntryRaw(url, explicitFrames = 0) {
  let entry = urlSpriteCache.get(url);
  if (!entry) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    entry = {
      url,
      img,
      loaded: false,
      failed: false,
      trimmed: null,
      frames: [],
      variants: new Map(),
      flashFrames: new Map()
    };
    img.onload = () => {
      entry.loaded = true;
      const built = buildSpriteFrames(img, explicitFrames);
      entry.frames = built.frames;
      entry.isGrid4x4 = built.isGrid4x4;
      entry.trimmed = entry.frames[0] || null;
      notifySpriteLoaded(url);
    };
    img.onerror = () => {
      entry.failed = true;
    };
    img.src = url;
    urlSpriteCache.set(url, entry);
  }
  return entry;
}

function buildTrimmedRegion(img, srcX, srcY, srcW, srcH) {
  const stageH = 512;
  const stageW = Math.max(1, Math.round((srcW / Math.max(1, srcH)) * stageH));
  const stage = document.createElement('canvas');
  stage.width = stageW;
  stage.height = stageH;
  const sctx = stage.getContext('2d');
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, stageW, stageH);

  let minX = stageW;
  let minY = stageH;
  let maxX = 0;
  let maxY = 0;

  try {
    const data = sctx.getImageData(0, 0, stageW, stageH).data;
    for (let y = 0; y < stageH; y += 2) {
      for (let x = 0; x < stageW; x += 2) {
        const a = data[(y * stageW + x) * 4 + 3];
        if (a > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  } catch {
    minX = 0;
    minY = 0;
    maxX = stageW - 1;
    maxY = stageH - 1;
  }

  if (maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = stageW - 1;
    maxY = stageH - 1;
  }

  const padX = 4;
  const padTop = 4;
  const padBottom = 1;
  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padTop);
  const sw = Math.min(stageW - sx, (maxX - minX) + 2 + padX * 2);
  const sh = Math.min(stageH - sy, (maxY - minY) + 2 + padTop + padBottom);

  const targetH = Math.min(360, sh);
  const targetW = Math.max(1, Math.round((sw / sh) * targetH));

  const trimmed = document.createElement('canvas');
  trimmed.width = targetW;
  trimmed.height = targetH;
  const tctx = trimmed.getContext('2d');
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(stage, sx, sy, sw, sh, 0, 0, targetW, targetH);

  return trimmed;
}

function buildSpriteFrames(img, explicitFrames = 0) {
  const isSheetName = /_sheet\.png$/i.test(img.src || '');

  // Support 4x4 grid spritesheets (Row 0: idle, Row 1: walk, Row 2: attack, Row 3: cast/hit)
  if (isSheetName && Math.abs(img.width - img.height) <= 16 && img.width >= 256) {
    const cellW = Math.floor(img.width / 4);
    const cellH = Math.floor(img.height / 4);
    const frames = [];
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const cell = document.createElement('canvas');
        cell.width = cellW;
        cell.height = cellH;
        const cctx = cell.getContext('2d');
        cctx.imageSmoothingEnabled = true;
        cctx.imageSmoothingQuality = 'high';
        cctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, cellW, cellH);
        frames.push(cell);
      }
    }
    return { frames, isGrid4x4: true };
  }

  const detectedFrames =
    explicitFrames > 1
      ? explicitFrames
      : (isSheetName || img.width >= img.height * 1.85)
        ? Math.max(2, Math.round(img.width / Math.max(1, img.height)))
        : 1;

  if (detectedFrames <= 1) {
    return { frames: [buildTrimmedRegion(img, 0, 0, img.width, img.height)], isGrid4x4: false };
  }

  const frameW = Math.floor(img.width / detectedFrames);
  const frames = [];
  for (let i = 0; i < detectedFrames; i += 1) {
    frames.push(buildTrimmedRegion(img, i * frameW, 0, frameW, img.height));
  }
  return { frames, isGrid4x4: false };
}

function selectActiveFrameIndex(entry, state, now, walkPhase, attackProgress = 0, hitFlash = 0) {
  if (entry.isGrid4x4 && entry.frames && entry.frames.length >= 16) {
    // Row 0: idle (~6 FPS), Row 1: walk (~10 FPS scaled by walkPhase), Row 2: attack (14 FPS play-once), Row 3: cast/hit
    if (state === 'cast' || hitFlash > 0.25) {
      const col = state === 'cast'
        ? Math.min(3, Math.floor(Math.max(0, Math.min(0.999, attackProgress)) * 4))
        : Math.min(3, Math.floor((1 - hitFlash) * 4));
      return 12 + col;
    }
    if (state === 'attack') {
      const col = Math.min(3, Math.floor(Math.max(0, Math.min(0.999, attackProgress)) * 4));
      return 8 + col;
    }
    if (state === 'walk') {
      const col = Math.floor(Math.abs(walkPhase) * 0.8) % 4;
      return 4 + col;
    }
    const col = Math.floor(now / 166) % 4;
    return col;
  }

  const count = entry.frames ? entry.frames.length : 1;
  if (count <= 1) return 0;
  if (state === 'walk') return Math.floor(Math.abs(walkPhase) * 0.9) % count;
  if (state === 'attack' || state === 'cast') return Math.min(count - 1, Math.floor(Math.max(0, attackProgress) * count));
  return Math.floor(now / 260) % count;
}

function getVariantCanvas(entry, hueShift, frameIdx = 0) {
  const src = (entry.frames && entry.frames[frameIdx]) || entry.trimmed;
  const key = HUE_PRESETS[hueShift] ? hueShift : 'original';
  if (key === 'original' || !src) return src;
  const cacheKey = `${key}:${frameIdx}`;
  if (entry.variants.has(cacheKey)) return entry.variants.get(cacheKey);

  const preset = HUE_PRESETS[key];
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  if (preset.filter && preset.filter !== 'none') {
    ctx.filter = preset.filter;
  }
  ctx.drawImage(src, 0, 0);
  ctx.restore();

  if (preset.glaze && preset.glazeAlpha > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = preset.glaze;
    ctx.globalAlpha = preset.glazeAlpha;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.restore();
  }

  entry.variants.set(cacheKey, out);
  return out;
}

function getFlashCanvas(entry, frameIdx = 0) {
  const src = (entry.frames && entry.frames[frameIdx]) || entry.trimmed;
  if (!src) return null;
  if (entry.flashFrames.has(frameIdx)) return entry.flashFrames.get(frameIdx);
  const out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#ff6b6b';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  entry.flashFrames.set(frameIdx, out);
  return out;
}

// Unified procedural animation curve (Idle desync, elastic Walk + skew, 3-phase Attack, Hit tremor, Death fall)
function computeProceduralPose({ state, now, walkPhase, attackProgress, hitFlash, deathProgress, flipX, finalHeight, phaseOffset }) {
  const dirSign = flipX ? -1 : 1;
  let hopY = 0;
  let tiltRad = 0;
  let skewX = 0;
  let scaleX = 1;
  let scaleY = 1;
  let offsetX = 0;
  let offsetY = 0;
  let alpha = 1;
  let attackArcAlpha = 0;

  if (deathProgress > 0) {
    // 450ms dramatic fall + squash + fade dissipation
    const t = Math.max(0, Math.min(1, deathProgress));
    const easeIn = t * t;
    const easeOut = 1 - Math.pow(1 - t, 3);
    tiltRad = -dirSign * easeOut * 1.32;
    offsetX = -dirSign * easeOut * (finalHeight * 0.24);
    offsetY = easeIn * (finalHeight * 0.14);
    scaleX = 1 + easeOut * 0.12;
    scaleY = Math.max(0.45, 1 - easeOut * 0.45);
    alpha = Math.max(0, 1 - Math.pow(t, 1.35));
  } else if (state === 'attack') {
    // 3-phase ~260ms attack: Anticipation (0..0.28) -> Lunge (0.28..0.62) -> Recovery (0.62..1.0)
    const p = attackProgress != null
      ? Math.max(0, Math.min(1, attackProgress))
      : ((now % 460) / 460);

    if (p < 0.28) {
      const k = Math.sin((p / 0.28) * (Math.PI / 2));
      offsetX = -dirSign * k * (finalHeight * 0.09);
      tiltRad = -dirSign * k * 0.11;
      skewX = -dirSign * k * 0.06;
      scaleX = 1 - k * 0.05;
      scaleY = 1 + k * 0.04;
    } else if (p < 0.62) {
      const k = Math.sin(((p - 0.28) / 0.34) * Math.PI);
      const thrust = (p - 0.28) / 0.34;
      const easeSnap = 1 - Math.pow(1 - thrust, 2);
      offsetX = dirSign * (-0.09 + easeSnap * 0.31) * finalHeight;
      offsetY = -k * (finalHeight * 0.05);
      tiltRad = dirSign * k * 0.20;
      skewX = dirSign * k * 0.10;
      scaleX = 1 + k * 0.09;
      scaleY = 1 - k * 0.06;
      attackArcAlpha = k;
    } else {
      const k = 1 - ((p - 0.62) / 0.38);
      const easeBack = k * k;
      offsetX = dirSign * easeBack * (finalHeight * 0.20);
      tiltRad = dirSign * easeBack * 0.09;
      skewX = dirSign * easeBack * 0.04;
      scaleX = 1 + easeBack * 0.03;
      scaleY = 1 - easeBack * 0.02;
    }
  } else if (state === 'walk') {
    const stride = Math.sin(walkPhase);
    const hop = Math.pow(Math.abs(stride), 0.82);
    hopY = hop * (finalHeight * 0.105);
    tiltRad = stride * 0.075;
    skewX = dirSign * 0.045 + stride * 0.03;
    scaleY = 1 + (hop - 0.45) * 0.07;
    scaleX = 1 - (hop - 0.45) * 0.05;
  } else {
    const breath = Math.sin(now / 420 + phaseOffset);
    const sway = Math.sin(now / 900 + phaseOffset * 1.7);
    scaleY = 1 + breath * 0.026;
    scaleX = 1 - breath * 0.015;
    tiltRad = sway * 0.016;
  }

  // Elastic recoil tremor when taking damage
  if (hitFlash > 0.02 && deathProgress <= 0) {
    offsetX += Math.sin(hitFlash * 32) * 4.2 * hitFlash;
    scaleX *= 1 + hitFlash * 0.06;
    scaleY *= 1 - hitFlash * 0.05;
  }

  return { hopY, tiltRad, skewX, scaleX, scaleY, offsetX, offsetY, alpha, attackArcAlpha };
}

export function isCustomSpriteUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return (
    url.startsWith('/assets/sprites/custom/') ||
    /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/character-assets\/sprites\/[a-zA-Z0-9_-]{4,64}\.png$/i.test(url)
  );
}

export function isSpritesheetUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return (
    url.startsWith('/assets/sprites/custom/') ||
    url.startsWith('/assets/sprites/classes/') ||
    /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/character-assets\/sheets\/[a-zA-Z0-9_-]{4,64}\.png$/i.test(url)
  );
}

// 3-tier priority loader:
// 1. player.appearance.spritesheetUrl (unique character 4x4 sheet in Supabase Storage / custom)
// 2. /assets/sprites/classes/<classId>_sheet.png (standard class 4x4 sheet)
// 3. Single-PNG fallback (customSpriteUrl -> <classId>_<gender>.png -> <classId>.png)
export function getClassSpriteEntry(classId, gender = null, customSpriteUrl = null, spritesheetUrl = null) {
  if (isSpritesheetUrl(spritesheetUrl)) {
    const uniqueSheet = getUrlSpriteEntry(spritesheetUrl);
    if (uniqueSheet.loaded && !uniqueSheet.failed && uniqueSheet.trimmed) {
      return uniqueSheet;
    }
  }

  const key = normalizeClassKey(classId);

  const classSheetUrl = `/assets/sprites/classes/${key}_sheet.png`;
  const classSheetEntry = getUrlSpriteEntry(classSheetUrl);
  if (classSheetEntry.loaded && !classSheetEntry.failed && classSheetEntry.trimmed) {
    return classSheetEntry;
  }

  if (isCustomSpriteUrl(customSpriteUrl)) {
    const customEntry = getUrlSpriteEntry(customSpriteUrl);
    if (customEntry.loaded && !customEntry.failed && customEntry.trimmed) {
      return customEntry;
    }
  }

  const baseUrl = `/assets/sprites/classes/${key}.png`;
  const baseEntry = getUrlSpriteEntry(baseUrl);

  if (gender === 'm' || gender === 'f') {
    const genderedUrl = `/assets/sprites/classes/${key}_${gender}.png`;
    const genderedEntry = getUrlSpriteEntry(genderedUrl);
    if (genderedEntry.loaded && !genderedEntry.failed && genderedEntry.trimmed) {
      return genderedEntry;
    }
    return baseEntry;
  }

  return baseEntry;
}

export function preloadClassSprites(classIds) {
  for (const id of classIds || []) {
    getClassSpriteEntry(id);
  }
}

// ================= MAIN 2.5D CHARACTER DRAWER =================
export function drawSprite25DCharacter(destCtx, charData, worldX, worldY, facing = 0, anim = {}, options = {}) {
  const now = anim.time ?? performance.now();
  const state = anim.state || 'idle';
  const walkPhase = anim.walkPhase ?? (now / 85);
  const hitFlash = Math.max(0, Math.min(1, anim.hitFlash || 0));
  const flipX = typeof options.flipX === 'boolean'
    ? options.flipX
    : (typeof facing === 'string' ? facing === 'left' : Math.cos(facing) < -0.15);

  const raceId = charData?.raceId || charData?.race_id || 'humano';
  const classId = charData?.classId || charData?.class_id || 'guerreiro';
  const appearance = charData?.appearance || {};
  const bodyKey = appearance.bodyId || appearance.bodyType || (appearance.gender === 'f' ? 'feminino' : 'masculino');
  const bodyCfg = BODY_SCALES[bodyKey] || BODY_SCALES.masculino;
  const gender = appearance.gender === 'f' || appearance.gender === 'm'
    ? appearance.gender
    : bodyCfg.baseGender;
  const customSpriteUrl = appearance.customSpriteUrl || null;
  const spritesheetUrl = appearance.spritesheetUrl || null;
  const hueShift = appearance.hueShift || 'original';
  const auraColor = appearance.auraColor || 'none';

  const baseHeight = options.baseHeight || 72;
  const raceScale = options.ignoreRaceScale ? 1 : getRaceScale(raceId);
  const bodyHeightMult = bodyCfg.scaleY;
  const bodyWidthMult = bodyCfg.scaleX;
  const finalHeight = baseHeight * raceScale * bodyHeightMult;

  const entry = getClassSpriteEntry(classId, gender, customSpriteUrl, spritesheetUrl);
  const isSheet4x4 = Boolean(entry.isGrid4x4);
  const frameIdx = selectActiveFrameIndex(entry, state, now, walkPhase, anim.attackProgress || 0, hitFlash);
  const spriteCanvas = entry.loaded && !entry.failed && entry.trimmed ? getVariantCanvas(entry, hueShift, frameIdx) : null;
  const phaseOffset = hashPhase(charData?.id || charData?.characterId || charData?.name || classId);
  const deathProgress = Math.max(0, Math.min(1, anim.deathProgress || 0));

  // If 4x4 spritesheet is active, keep body rock-solid (real frames animate legs/arms);
  // for single-PNG sprites, apply lively dual-stride procedural bounce & recoil.
  const pose = isSheet4x4
    ? { hopY: 0, tiltRad: 0, skewX: 0, scaleX: 1, scaleY: 1, offsetX: hitFlash > 0.02 ? Math.sin(hitFlash * 32) * 3 : 0, offsetY: 0, alpha: deathProgress > 0 ? Math.max(0, 1 - deathProgress) : 1, attackArcAlpha: 0 }
    : computeProceduralPose({
        state: state === 'cast' ? 'attack' : state,
        now,
        walkPhase,
        attackProgress: anim.attackProgress,
        hitFlash,
        deathProgress,
        flipX,
        finalHeight,
        phaseOffset
      });

  const shadowScale = Math.max(0.68, 1 - (pose.hopY / Math.max(1, finalHeight)) * 1.45) * pose.alpha;
  const strideShiftX = !isSheet4x4 && state === 'walk' ? Math.sin(walkPhase) * (finalHeight * 0.055) : 0;
  const shadowRx = finalHeight * 0.30 * shadowScale;
  const shadowRy = finalHeight * 0.105 * shadowScale;

  destCtx.save();
  destCtx.translate(worldX, worldY);
  destCtx.globalAlpha = pose.alpha;

  // 1. Soft oval ground shadow (subtle dual-stride shift when walking on single PNG)
  const shGrad = destCtx.createRadialGradient(strideShiftX, 0, 2, strideShiftX, 0, Math.max(2, shadowRx));
  shGrad.addColorStop(0, 'rgba(2, 6, 23, 0.54)');
  shGrad.addColorStop(0.65, 'rgba(2, 6, 23, 0.28)');
  shGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  destCtx.fillStyle = shGrad;
  destCtx.beginPath();
  destCtx.ellipse(strideShiftX, 0, Math.max(1, shadowRx), Math.max(1, shadowRy), 0, 0, Math.PI * 2);
  destCtx.fill();

  // 2. Ground Aura / Foot Ring (custom player auraColor or subtle self/buff highlight)
  const effectiveAura = auraColor && auraColor !== 'none' ? auraColor : null;
  if (effectiveAura && deathProgress <= 0) {
    const pulse = 0.55 + 0.35 * Math.sin(now / 360 + phaseOffset);
    destCtx.save();
    destCtx.strokeStyle = effectiveAura;
    destCtx.globalAlpha = pulse;
    destCtx.lineWidth = Math.max(2, finalHeight * 0.032);
    destCtx.beginPath();
    destCtx.ellipse(0, 0, finalHeight * 0.34, finalHeight * 0.125, 0, 0, Math.PI * 2);
    destCtx.stroke();

    destCtx.fillStyle = effectiveAura;
    destCtx.globalAlpha = 0.14 * pulse;
    destCtx.beginPath();
    destCtx.ellipse(0, 0, finalHeight * 0.33, finalHeight * 0.12, 0, 0, Math.PI * 2);
    destCtx.fill();
    destCtx.restore();
  } else if (options.isSelf && deathProgress <= 0) {
    destCtx.save();
    destCtx.strokeStyle = 'rgba(243, 213, 141, 0.48)';
    destCtx.lineWidth = 1.6;
    destCtx.beginPath();
    destCtx.ellipse(0, 0, finalHeight * 0.32, finalHeight * 0.115, 0, 0, Math.PI * 2);
    destCtx.stroke();
    destCtx.restore();
  }

  // Buff golden shimmer ring
  if (options.buffed && deathProgress <= 0) {
    const bPulse = 0.5 + 0.5 * Math.sin(now / 180);
    destCtx.save();
    destCtx.strokeStyle = `rgba(250, 204, 21, ${0.55 + bPulse * 0.35})`;
    destCtx.lineWidth = 2.2;
    destCtx.setLineDash([6, 4]);
    destCtx.beginPath();
    destCtx.ellipse(0, 0, finalHeight * 0.39, finalHeight * 0.145, 0, 0, Math.PI * 2);
    destCtx.stroke();
    destCtx.restore();
  }

  // 3. Draw the 2.5D hand-painted PNG sprite anchored at bottom-center (0, 0)
  if (spriteCanvas) {
    const drawH = finalHeight;
    const drawW = (spriteCanvas.width / spriteCanvas.height) * drawH;

    destCtx.save();
    destCtx.translate(pose.offsetX, -pose.hopY + pose.offsetY);
    destCtx.rotate(pose.tiltRad);
    if (pose.skewX) destCtx.transform(1, 0, pose.skewX, 1, 0, 0);
    destCtx.scale((flipX ? -pose.scaleX : pose.scaleX) * bodyWidthMult, pose.scaleY);

    destCtx.imageSmoothingEnabled = true;
    destCtx.imageSmoothingQuality = 'high';
    destCtx.drawImage(spriteCanvas, -drawW / 2, -drawH, drawW, drawH);

    // Brief reddish/white damage flash conforming to the exact sprite silhouette
    if (hitFlash > 0.02) {
      const flashImg = getFlashCanvas(entry, frameIdx);
      if (flashImg) {
        destCtx.globalAlpha = hitFlash * 0.8 * pose.alpha;
        destCtx.drawImage(flashImg, -drawW / 2, -drawH, drawW, drawH);
      }
    }
    destCtx.restore();

    // Real-time Articulated Weapon Layer:
    // - Always active on single-PNG heroes
    // - Also active during attack/cast on 4x4 sheets to provide exact aimAngle bowstring draw, slash trail & staff ring
    const showArticulatedWeapon = deathProgress <= 0 && !options.hideWeaponLayer && (!isSheet4x4 || state === 'attack' || state === 'cast');
    if (showArticulatedWeapon) {
      const aimAngle = typeof options.aimAngle === 'number'
        ? options.aimAngle
        : (typeof facing === 'number' ? facing : (flipX ? Math.PI : 0));
      destCtx.save();
      destCtx.translate(pose.offsetX, -pose.hopY + pose.offsetY);
      drawArticulatedWeapon(destCtx, {
        weaponId: options.weaponId || charData?.equipment?.arma || null,
        weaponType: options.weaponType || null,
        classId,
        aimAngle,
        state,
        attackProgress: anim.attackProgress || 0,
        finalHeight,
        accentColor: charData?.color || '#38bdf8',
        now
      });
      destCtx.restore();
    }

    // Luminous directional strike crescent during attack lunge phase (only if weapon layer hidden)
    if (options.hideWeaponLayer && pose.attackArcAlpha > 0.08) {
      const dirSign = flipX ? -1 : 1;
      const slashColor = charData?.color || '#38bdf8';
      destCtx.save();
      destCtx.translate(pose.offsetX + dirSign * (finalHeight * 0.28), -finalHeight * 0.48 - pose.hopY);
      destCtx.globalAlpha = pose.attackArcAlpha * 0.88;
      destCtx.strokeStyle = slashColor;
      destCtx.lineWidth = Math.max(3, finalHeight * 0.075);
      destCtx.lineCap = 'round';
      destCtx.beginPath();
      if (dirSign > 0) {
        destCtx.arc(-finalHeight * 0.12, 0, finalHeight * 0.34, -0.95, 0.95);
      } else {
        destCtx.arc(finalHeight * 0.12, 0, finalHeight * 0.34, Math.PI - 0.95, Math.PI + 0.95);
      }
      destCtx.stroke();

      destCtx.strokeStyle = '#ffffff';
      destCtx.lineWidth = Math.max(1.5, finalHeight * 0.028);
      destCtx.beginPath();
      if (dirSign > 0) {
        destCtx.arc(-finalHeight * 0.12, 0, finalHeight * 0.31, -0.78, 0.78);
      } else {
        destCtx.arc(finalHeight * 0.12, 0, finalHeight * 0.31, Math.PI - 0.78, Math.PI + 0.78);
      }
      destCtx.stroke();
      destCtx.restore();
    }
  } else {
    destCtx.restore();
    drawFallbackCharacter(destCtx, charData, worldX, worldY, facing, anim, {
      ...options,
      scale: (finalHeight / 38)
    });
    return { height: finalHeight };
  }

  destCtx.restore();
  return { height: finalHeight };
}

// Keep alias export so nothing referencing drawPixelCharacter ever breaks
export const drawPixelCharacter = drawSprite25DCharacter;

// ================= PROCEDURAL FALLBACK ENGINE (FOR NPCs, ENEMIES & MISSING PNGs) =================
const SPRITE_W = 32;
const SPRITE_H = 40;
let sharedBuf = null;

function getBuffer() {
  if (!sharedBuf) {
    const canvas = document.createElement('canvas');
    canvas.width = SPRITE_W;
    canvas.height = SPRITE_H;
    sharedBuf = { canvas, ctx: canvas.getContext('2d') };
  }
  sharedBuf.ctx.clearRect(0, 0, SPRITE_W, SPRITE_H);
  return sharedBuf;
}

function hexToRgb(hex) {
  const clean = String(hex || '#94a3b8').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

export function getPixelShades(hexColor) {
  const { r, g, b } = hexToRgb(hexColor);
  return {
    highlight: rgbToHex(r + (255 - r) * 0.36 + 8, g + (255 - g) * 0.34 + 6, b + (255 - b) * 0.22),
    base: rgbToHex(r, g, b),
    shadow: rgbToHex(r * 0.62 - 6, g * 0.64 - 4, Math.min(255, b * 0.76 + 14)),
    outline: rgbToHex(r * 0.28, g * 0.26, Math.min(255, b * 0.38 + 16))
  };
}

export function angleToDirection(dir) {
  if (typeof dir === 'string') {
    if (dir === 'up' || dir === 'down' || dir === 'left' || dir === 'right') return dir;
  }
  const rad = typeof dir === 'number' && !Number.isNaN(dir) ? dir : Math.PI / 2;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  if (Math.abs(c) > Math.abs(s)) return c >= 0 ? 'right' : 'left';
  return s >= 0 ? 'down' : 'up';
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function box3Tone(ctx, x, y, w, h, shades) {
  px(ctx, x - 1, y, w + 2, h, shades.outline);
  px(ctx, x, y - 1, w, h + 2, shades.outline);
  px(ctx, x, y, w, h, shades.base);
  px(ctx, x, y, Math.max(1, w - 1), Math.max(1, Math.floor(h * 0.32)), shades.highlight);
  px(ctx, x + Math.floor(w * 0.58), y + Math.floor(h * 0.45), Math.ceil(w * 0.42), Math.ceil(h * 0.55), shades.shadow);
}

function drawFallbackCharacter(destCtx, charData, worldX, worldY, direction = 'down', anim = {}, options = {}) {
  const { canvas, ctx } = getBuffer();
  const dir = angleToDirection(direction);
  const now = anim.time ?? performance.now();
  const state = anim.state || 'idle';
  const scale = options.scale || 1.85;
  const hitFlash = Math.max(0, Math.min(1, anim.hitFlash || 0));

  const raceId = charData?.raceId || charData?.race_id || 'humano';
  const sil = getRaceSilhouette(raceId);
  const app = {
    skinColor: '#f1c29b',
    hairStyle: 'curto',
    hairColor: '#3b2416',
    eyeColor: '#1d4ed8',
    outfitColor: charData?.color || '#2563eb',
    capeColor: 'none',
    extra: 'nenhum',
    ...(charData?.appearance || {})
  };

  const skin = getPixelShades(app.skinColor);
  const hair = getPixelShades(app.hairColor);
  const outfit = getPixelShades(app.outfitColor);
  const cape = app.capeColor && app.capeColor !== 'none' ? getPixelShades(app.capeColor) : null;
  const boots = getPixelShades('#473021');
  const steel = getPixelShades('#cbd5e1');

  const isWalk = state === 'walk';
  const isAtk = state === 'attack';
  const walkFrame = isWalk ? (Math.floor(now / 115) % 4) : 0;
  const idleBob = !isWalk && !isAtk ? (Math.floor(now / 520) % 2) : 0;
  const strideY = isWalk && (walkFrame === 1 || walkFrame === 3) ? -1 : 0;
  const bodyY = idleBob + strideY;

  const isLow = sil === 'baixo';
  const isWide = sil === 'robusto';
  const isShell = sil === 'carapaca';

  const torsoW = isWide ? 12 : isLow ? 10 : 10;
  const torsoH = isLow ? 8 : isWide ? 11 : 10;
  const torsoX = Math.floor((SPRITE_W - torsoW) / 2);
  const feetY = 36;
  const legH = isLow ? 4 : 5;
  const torsoY = feetY - legH - torsoH + bodyY;
  const headW = isWide ? 12 : 10;
  const headH = 10;
  const headX = Math.floor((SPRITE_W - headW) / 2);
  const headY = torsoY - headH;

  // Cape
  if (cape) {
    const sway = Math.round(Math.sin(now / 260) * 1);
    const capeW = torsoW + 4;
    const capeX = torsoX - 2 + sway;
    if (dir === 'up' || dir === 'down') {
      box3Tone(ctx, capeX, torsoY + 1, capeW, torsoH + 4, cape);
    } else {
      const sideX = dir === 'right' ? torsoX - 4 + sway : torsoX + torsoW - 1 + sway;
      box3Tone(ctx, sideX, torsoY + 1, 5, torsoH + 4, cape);
    }
  }

  // Tortle shell
  if (isShell) {
    const shellShades = getPixelShades('#3f6212');
    box3Tone(ctx, torsoX - 2, torsoY - 1, torsoW + 4, torsoH + 2, shellShades);
  }

  // Boots & legs
  const leftLegOff = isWalk ? (walkFrame === 1 ? -2 : walkFrame === 3 ? 1 : 0) : 0;
  const rightLegOff = isWalk ? (walkFrame === 3 ? -2 : walkFrame === 1 ? 1 : 0) : 0;
  box3Tone(ctx, torsoX + 1, feetY - legH + leftLegOff, 3, legH, boots);
  box3Tone(ctx, torsoX + torsoW - 4, feetY - legH + rightLegOff, 3, legH, boots);

  // Torso
  box3Tone(ctx, torsoX, torsoY, torsoW, torsoH, outfit);
  px(ctx, torsoX, torsoY + torsoH - 3, torsoW, 2, '#5c3419');
  px(ctx, Math.floor(SPRITE_W / 2) - 1, torsoY + torsoH - 3, 2, 2, '#facc15');

  // Arms
  const armSwing = isWalk ? (walkFrame === 1 ? 1 : walkFrame === 3 ? -1 : 0) : 0;
  const atkReach = isAtk ? 3 : 0;
  px(ctx, torsoX - 3, torsoY + 1 + armSwing, 3, 6, outfit.outline);
  px(ctx, torsoX - 2, torsoY + 2 + armSwing, 2, 4, skin.base);
  px(ctx, torsoX + torsoW, torsoY + 1 - armSwing - (isAtk ? 2 : 0), 3, 6, outfit.outline);
  px(ctx, torsoX + torsoW, torsoY + 2 - armSwing - (isAtk ? 2 : 0), 2, 4, skin.base);

  // Head
  box3Tone(ctx, headX, headY, headW, headH, skin);

  // Eyes
  if (dir !== 'up') {
    const eyeY = headY + 5;
    if (dir === 'down') {
      px(ctx, headX + 2, eyeY, 2, 2, app.eyeColor);
      px(ctx, headX + 2, eyeY, 1, 1, '#ffffff');
      px(ctx, headX + headW - 4, eyeY, 2, 2, app.eyeColor);
      px(ctx, headX + headW - 4, eyeY, 1, 1, '#ffffff');
    } else if (dir === 'right') {
      px(ctx, headX + headW - 4, eyeY, 2, 2, app.eyeColor);
      px(ctx, headX + headW - 4, eyeY, 1, 1, '#ffffff');
    } else {
      px(ctx, headX + 2, eyeY, 2, 2, app.eyeColor);
      px(ctx, headX + 2, eyeY, 1, 1, '#ffffff');
    }
  }

  // Hair / hood
  if (app.hairStyle === 'capuz') {
    box3Tone(ctx, headX - 1, headY - 2, headW + 2, 5, hair);
    px(ctx, headX - 2, headY + 2, 2, headH - 1, hair.shadow);
    px(ctx, headX + headW, headY + 2, 2, headH - 1, hair.shadow);
  } else if (app.hairStyle === 'longo') {
    box3Tone(ctx, headX - 1, headY - 2, headW + 2, 4, hair);
    px(ctx, headX - 2, headY + 1, 2, headH + 3, hair.base);
    px(ctx, headX + headW, headY + 1, 2, headH + 3, hair.shadow);
  } else if (app.hairStyle !== 'careca') {
    box3Tone(ctx, headX - 1, headY - 2, headW + 2, 4, hair);
  }

  // Facial extra
  if (app.extra === 'barba' && dir !== 'up') {
    px(ctx, headX + 2, headY + headH - 2, headW - 4, 4, hair.base);
    px(ctx, headX + 3, headY + headH + 1, headW - 6, 2, hair.shadow);
  } else if (app.extra === 'bandana') {
    px(ctx, headX - 1, headY + 1, headW + 2, 2, '#dc2626');
  } else if (app.extra === 'tiara') {
    px(ctx, headX + 1, headY + 1, headW - 2, 1, '#facc15');
    px(ctx, Math.floor(SPRITE_W / 2) - 1, headY, 2, 2, '#38bdf8');
  }

  // Weapon
  const weaponType = options.weaponType;
  if (weaponType) {
    const wx = dir === 'left' ? torsoX - 5 - atkReach : torsoX + torsoW + 2 + atkReach;
    const wy = torsoY + 2 - (isAtk ? 2 : 0);
    if (weaponType === 'espada') {
      px(ctx, wx, wy - 7, 2, 9, steel.highlight);
      px(ctx, wx - 1, wy + 2, 4, 1, '#facc15');
    } else if (weaponType === 'machado') {
      px(ctx, wx, wy - 6, 2, 11, '#78350f');
      box3Tone(ctx, wx + 1, wy - 7, 4, 5, steel);
    } else if (weaponType === 'adaga') {
      px(ctx, wx, wy - 3, 2, 5, steel.highlight);
    } else if (weaponType === 'maca') {
      px(ctx, wx, wy - 3, 2, 7, '#5c3419');
      box3Tone(ctx, wx - 1, wy - 7, 4, 4, steel);
    }
  }

  if (hitFlash > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255, 110, 110, ${hitFlash * 0.8})`;
    ctx.fillRect(0, 0, SPRITE_W, SPRITE_H);
    ctx.restore();
  }

  // Blit onto map anchored at bottom-center (feet at worldY) with procedural death/hit transforms
  const drawW = SPRITE_W * scale;
  const drawH = SPRITE_H * scale;
  const deathProgress = Math.max(0, Math.min(1, anim.deathProgress || 0));
  const phaseOffset = hashPhase(charData?.id || charData?.nome || worldX);
  const pose = computeProceduralPose({
    state,
    now,
    walkPhase: anim.walkPhase ?? (now / 85),
    attackProgress: anim.attackProgress,
    hitFlash,
    deathProgress,
    flipX: dir === 'left',
    finalHeight: drawH,
    phaseOffset
  });

  destCtx.save();
  destCtx.translate(worldX, worldY);
  destCtx.globalAlpha = pose.alpha;

  // Soft ground shadow
  const shScale = Math.max(0.65, 1 - (pose.hopY / Math.max(1, drawH)) * 1.4) * pose.alpha;
  destCtx.fillStyle = 'rgba(2, 6, 23, 0.44)';
  destCtx.beginPath();
  destCtx.ellipse(0, 0, Math.max(1, 11 * scale * 0.72 * shScale), Math.max(1, 4.5 * scale * 0.72 * shScale), 0, 0, Math.PI * 2);
  destCtx.fill();

  destCtx.translate(pose.offsetX, -pose.hopY + pose.offsetY);
  destCtx.rotate(pose.tiltRad);
  destCtx.scale(pose.scaleX, pose.scaleY);
  destCtx.imageSmoothingEnabled = false;
  destCtx.drawImage(canvas, -drawW / 2, -drawH + 3 * scale, drawW, drawH);
  destCtx.restore();
}

// ================= 2.5D PNG NPCs & ENEMIES (WITH AUTOMATIC PROCEDURAL FALLBACK) =================
function drawAnimatedEntityPng(destCtx, entry, worldX, worldY, finalHeight, anim = {}, options = {}) {
  const now = anim.time ?? performance.now();
  const state = anim.state || 'idle';
  const walkPhase = anim.walkPhase ?? (now / 85);
  const frameIdx = selectActiveFrameIndex(entry, state, now, walkPhase);
  const spriteCanvas = (entry.frames && entry.frames[frameIdx]) || entry.trimmed;
  if (!spriteCanvas) return false;

  const hitFlash = Math.max(0, Math.min(1, anim.hitFlash || 0));
  const deathProgress = Math.max(0, Math.min(1, anim.deathProgress || 0));
  const flipX = Boolean(options.flipX);
  const phaseOffset = hashPhase(options.seed || worldX);

  const pose = computeProceduralPose({
    state,
    now,
    walkPhase,
    attackProgress: anim.attackProgress,
    hitFlash,
    deathProgress,
    flipX,
    finalHeight,
    phaseOffset
  });

  const shadowScale = Math.max(0.68, 1 - (pose.hopY / Math.max(1, finalHeight)) * 1.4) * pose.alpha;
  const shadowRx = Math.max(1, finalHeight * 0.30 * shadowScale);
  const shadowRy = Math.max(1, finalHeight * 0.105 * shadowScale);
  const drawH = finalHeight;
  const drawW = (spriteCanvas.width / spriteCanvas.height) * drawH;

  destCtx.save();
  destCtx.translate(worldX, worldY);
  destCtx.globalAlpha = pose.alpha;

  // Soft oval ground shadow
  const shGrad = destCtx.createRadialGradient(0, 0, 2, 0, 0, Math.max(2, shadowRx));
  shGrad.addColorStop(0, 'rgba(2, 6, 23, 0.52)');
  shGrad.addColorStop(0.65, 'rgba(2, 6, 23, 0.25)');
  shGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  destCtx.fillStyle = shGrad;
  destCtx.beginPath();
  destCtx.ellipse(0, 0, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  destCtx.fill();

  destCtx.save();
  destCtx.translate(pose.offsetX, -pose.hopY + pose.offsetY);
  destCtx.rotate(pose.tiltRad);
  if (pose.skewX) destCtx.transform(1, 0, pose.skewX, 1, 0, 0);
  destCtx.scale(flipX ? -pose.scaleX : pose.scaleX, pose.scaleY);
  destCtx.imageSmoothingEnabled = true;
  destCtx.imageSmoothingQuality = 'high';
  destCtx.drawImage(spriteCanvas, -drawW / 2, -drawH, drawW, drawH);

  if (hitFlash > 0.02) {
    const flashImg = getFlashCanvas(entry, frameIdx);
    if (flashImg) {
      destCtx.globalAlpha = hitFlash * 0.8 * pose.alpha;
      destCtx.drawImage(flashImg, -drawW / 2, -drawH, drawW, drawH);
    }
  }
  destCtx.restore();
  destCtx.restore();
  return true;
}

export function drawPixelNpc(destCtx, npc, now, scale = 1.95) {
  // Prop-only scene objects (e.g. Quadro de Contratos, Mesa do Mapa-Múndi) NEVER draw a humanoid sprite
  if (npc && (npc.isPropOnly || npc.isObject)) {
    return;
  }

  const npcKey = normalizeClassKey(npc.id);
  const entry = getUrlSpriteEntry(`/assets/sprites/npcs/${npcKey}.png`);
  if (entry.loaded && !entry.failed && entry.trimmed) {
    drawAnimatedEntityPng(
      destCtx,
      entry,
      npc.x,
      npc.y,
      74,
      { state: 'idle', time: now },
      { flipX: false, seed: npc.id }
    );
    return;
  }

  const npcPreset =
    npc.role === 'shop'
      ? {
          raceId: 'elfo',
          appearance: { skinColor: '#f5d0b5', hairStyle: 'longo', hairColor: '#92400e', eyeColor: '#16a34a', outfitColor: '#be185d', capeColor: '#831843', extra: 'tiara' },
          weaponType: null
        }
      : npc.role === 'guard'
        ? {
            raceId: 'humano',
            appearance: { skinColor: '#e6b894', hairStyle: 'curto', hairColor: '#3b2416', eyeColor: '#1d4ed8', outfitColor: '#1d4ed8', capeColor: '#1e3a8a', extra: 'nenhum' },
            weaponType: 'espada'
          }
        : {
            raceId: 'anao',
            appearance: { skinColor: '#e2b28b', hairStyle: 'curto', hairColor: '#9ca3af', eyeColor: '#1e293b', outfitColor: '#b45309', capeColor: '#78350f', extra: 'barba' },
            weaponType: 'maca'
          };

  drawFallbackCharacter(
    destCtx,
    { id: npc.id, raceId: npcPreset.raceId, appearance: npcPreset.appearance },
    npc.x,
    npc.y,
    'down',
    { state: 'idle', time: now },
    { scale, weaponType: npcPreset.weaponType }
  );
}

export function drawPixelEnemy(destCtx, enemy, animState, now, scale = 1.9, hitFlash = 0, extraAnim = {}) {
  const lower = (enemy.nome || '').toLowerCase();
  const isBoss = lower.includes('capitão') || lower.includes('capitao');
  const enemyKey = normalizeClassKey(enemy.templateId || String(enemy.id || '').replace(/_\d+$/, ''));
  const entry = getUrlSpriteEntry(`/assets/sprites/enemies/${enemyKey}.png`);
  const deathProgress = Math.max(0, Math.min(1, extraAnim.deathProgress || 0));

  if (entry.loaded && !entry.failed && entry.trimmed) {
    const isAttacking = enemy.swingMs > 0 && deathProgress <= 0;
    const flipX = typeof extraAnim.flipX === 'boolean'
      ? extraAnim.flipX
      : (typeof enemy.facing === 'number' && Math.cos(enemy.facing) < -0.15);
    drawAnimatedEntityPng(
      destCtx,
      entry,
      enemy.x,
      enemy.y,
      isBoss ? 92 : 70,
      {
        state: isAttacking ? 'attack' : animState,
        time: now,
        walkPhase: extraAnim.walkPhase ?? (now / 85),
        attackProgress: isAttacking ? Math.max(0, Math.min(1, 1 - enemy.swingMs / 260)) : 0,
        hitFlash,
        deathProgress
      },
      { flipX, seed: enemy.id }
    );
    return;
  }

  const isCrab = lower.includes('caranguejo');
  const isSmuggler = lower.includes('contrabandista');

  if (isCrab) {
    drawFallbackCrab(destCtx, enemy, animState, now, scale, hitFlash, deathProgress);
    return;
  }

  const preset = isBoss
    ? {
        raceId: 'orc',
        appearance: { skinColor: '#d9a17a', hairStyle: 'curto', hairColor: '#18181b', eyeColor: '#ef4444', outfitColor: '#991b1b', capeColor: '#18181b', extra: 'barba' },
        weaponType: 'machado',
        scale: scale * 1.25
      }
    : isSmuggler
      ? {
          raceId: 'humano',
          appearance: { skinColor: '#e4ba96', hairStyle: 'capuz', hairColor: '#4c1d95', eyeColor: '#38bdf8', outfitColor: '#5b21b6', capeColor: '#3b0764', extra: 'nenhum' },
          weaponType: 'adaga',
          scale
        }
      : {
          raceId: 'humano',
          appearance: { skinColor: '#dfad86', hairStyle: 'curto', hairColor: '#3b2416', eyeColor: '#111827', outfitColor: '#b91c1c', capeColor: 'none', extra: 'bandana' },
          weaponType: 'espada',
          scale
        };

  drawFallbackCharacter(
    destCtx,
    { id: enemy.id, raceId: preset.raceId, appearance: preset.appearance },
    enemy.x,
    enemy.y,
    enemy.facing,
    {
      state: enemy.swingMs > 0 && deathProgress <= 0 ? 'attack' : animState,
      time: now,
      walkPhase: extraAnim.walkPhase ?? (now / 85),
      attackProgress: enemy.swingMs > 0 ? Math.max(0, Math.min(1, 1 - enemy.swingMs / 260)) : 0,
      hitFlash,
      deathProgress
    },
    { scale: preset.scale, weaponType: preset.weaponType }
  );
}

function drawFallbackCrab(destCtx, enemy, animState, now, scale, hitFlash = 0, deathProgress = 0) {
  const { canvas, ctx } = getBuffer();
  const shell = getPixelShades('#ea580c');
  const claw = getPixelShades('#f97316');
  const step = animState === 'walk' ? (Math.floor(now / 120) % 2) : 0;
  const snap = enemy.swingMs > 0 ? 2 : (Math.floor(now / 420) % 2);

  for (let i = 0; i < 3; i += 1) {
    const ly = 26 + i * 3;
    const off = (i + step) % 2;
    px(ctx, 4, ly + off, 5, 2, shell.outline);
    px(ctx, 23, ly + (1 - off), 5, 2, shell.outline);
  }

  box3Tone(ctx, 8, 22, 16, 11, shell);
  px(ctx, 11, 24, 10, 2, shell.highlight);

  // Claws
  box3Tone(ctx, 4, 17 - snap, 5, 5, claw);
  box3Tone(ctx, 23, 17 - snap, 5, 5, claw);

  // Eyes on stalks
  px(ctx, 11, 19, 2, 3, '#111827');
  px(ctx, 19, 19, 2, 3, '#111827');
  px(ctx, 11, 19, 1, 1, '#fef08a');
  px(ctx, 19, 19, 1, 1, '#fef08a');

  if (hitFlash > 0.05) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = `rgba(255, 110, 110, ${hitFlash * 0.8})`;
    ctx.fillRect(0, 0, SPRITE_W, SPRITE_H);
    ctx.restore();
  }

  const drawW = SPRITE_W * scale;
  const drawH = SPRITE_H * scale;
  const alpha = deathProgress > 0 ? Math.max(0, 1 - Math.pow(deathProgress, 1.3)) : 1;
  destCtx.save();
  destCtx.translate(enemy.x, enemy.y);
  destCtx.globalAlpha = alpha;
  destCtx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  destCtx.beginPath();
  destCtx.ellipse(0, 0, 12 * scale * 0.72 * alpha, 4.8 * scale * 0.72 * alpha, 0, 0, Math.PI * 2);
  destCtx.fill();
  if (deathProgress > 0) {
    destCtx.rotate(deathProgress * 1.15);
    destCtx.scale(1, Math.max(0.45, 1 - deathProgress * 0.45));
  }
  destCtx.imageSmoothingEnabled = false;
  destCtx.drawImage(canvas, -drawW / 2, -drawH + 4 * scale, drawW, drawH);
  destCtx.restore();
}
