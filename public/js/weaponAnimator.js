// ================= REAL-TIME ARTICULATED WEAPON ANIMATOR =================
// Renders & animates equipped weapons (bow, crossbow, sword, axe, dagger, mace, spear, staff, wand)
// anchored in the hero's hand with aimAngle tracking, bowstring draw & release vibration,
// melee anticipation (-50deg) -> rapid +135deg slash with luminous motion blur,
// dagger/spear forward thrust, and glowing runic staff casting.

const weaponIconCache = new Map();

function normalizeWeaponKind(weaponType, classId) {
  const raw = String(weaponType || '').toLowerCase();
  if (raw === 'arco' || raw === 'bow') return 'bow';
  if (raw === 'besta' || raw === 'crossbow') return 'crossbow';
  if (raw === 'machado' || raw === 'axe') return 'axe';
  if (raw === 'adaga' || raw === 'dagger') return 'dagger';
  if (raw === 'maca' || raw === 'maça' || raw === 'mace') return 'mace';
  if (raw === 'lanca' || raw === 'lança' || raw === 'spear') return 'spear';
  if (raw === 'cajado' || raw === 'staff') return 'staff';
  if (raw === 'varinha' || raw === 'wand') return 'wand';
  if (raw === 'espada' || raw === 'sword') return 'sword';
  if (raw === 'manopla' || raw === 'fist') return 'fist';

  const cls = String(classId || '').toLowerCase();
  if (cls === 'patrulheiro') return 'bow';
  if (cls === 'artifice') return 'crossbow';
  if (cls === 'barbaro') return 'axe';
  if (cls === 'ladino') return 'dagger';
  if (cls === 'clerigo') return 'mace';
  if (cls === 'mago' || cls === 'bruxo' || cls === 'druida' || cls === 'feiticeiro') return 'staff';
  if (cls === 'monge') return 'fist';
  return 'sword';
}

function getWeaponIcon(weaponId) {
  if (!weaponId || typeof weaponId !== 'string') return null;
  let entry = weaponIconCache.get(weaponId);
  if (!entry) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    entry = { img, loaded: false, failed: false };
    img.onload = () => { entry.loaded = true; };
    img.onerror = () => { entry.failed = true; };
    img.src = `/assets/icons/items/${weaponId}.png`;
    weaponIconCache.set(weaponId, entry);
  }
  return entry.loaded && !entry.failed ? entry.img : null;
}

function drawBowOrCrossbow(ctx, kind, scale, attackProgress, isAttacking, accentColor, now) {
  const isCrossbow = kind === 'crossbow';
  // Draw phase (0..0.46) pulls string back; Release phase (0.46..1.0) vibrates & recoils
  let drawPull = 0;
  let recoilX = 0;
  let stringVib = 0;
  let showArrow = false;

  if (isAttacking) {
    const p = Math.max(0, Math.min(1, attackProgress));
    if (p < 0.46) {
      drawPull = Math.sin((p / 0.46) * (Math.PI / 2));
      showArrow = true;
    } else {
      const rel = (p - 0.46) / 0.54;
      recoilX = -Math.sin((1 - rel) * Math.PI) * 5.5 * scale;
      stringVib = Math.sin(rel * Math.PI * 5) * (1 - rel) * 4.5 * scale;
    }
  } else {
    drawPull = 0.08 + 0.05 * Math.sin(now / 520);
  }

  ctx.save();
  ctx.translate(recoilX, 0);

  if (isCrossbow) {
    // Runic Crossbow stock + prod + glowing bolt
    const pullPx = drawPull * 8 * scale;
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3.2 * scale;
    ctx.fillStyle = '#78350f';
    ctx.beginPath();
    ctx.roundRect(-10 * scale, -3.2 * scale, 22 * scale, 6.4 * scale, 2.5 * scale);
    ctx.fill();
    ctx.stroke();

    // Steel limbs
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(8 * scale, -14 * scale);
    ctx.quadraticCurveTo(14 * scale, 0, 8 * scale, 14 * scale);
    ctx.stroke();

    // Taut string
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.moveTo(8 * scale, -13 * scale);
    ctx.lineTo((5 - pullPx + stringVib * 0.4) * scale, 0);
    ctx.lineTo(8 * scale, 13 * scale);
    ctx.stroke();

    // Glowing sapphire bolt loaded
    if (showArrow || !isAttacking) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.4 * scale;
      ctx.beginPath();
      ctx.moveTo((4 - pullPx) * scale, 0);
      ctx.lineTo(20 * scale, 0);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(23 * scale, 0);
      ctx.lineTo(17 * scale, -3.2 * scale);
      ctx.lineTo(17 * scale, 3.2 * scale);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Hand-painted recurve bow
    const limbH = 19 * scale;
    const bowBend = drawPull * 2.5 * scale;
    const stringPull = drawPull * 11 * scale;

    // Bowstring
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.moveTo((4 - bowBend) * scale, -limbH);
    ctx.lineTo((3 - stringPull + stringVib) * scale, 0);
    ctx.lineTo((4 - bowBend) * scale, limbH);
    ctx.stroke();

    // Wooden bow limbs with dark ink outline
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1e1b18';
    ctx.lineWidth = 5.4 * scale;
    ctx.beginPath();
    ctx.moveTo((4 - bowBend) * scale, -limbH);
    ctx.quadraticCurveTo(15 * scale, 0, (4 - bowBend) * scale, limbH);
    ctx.stroke();

    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.moveTo((4 - bowBend) * scale, -limbH);
    ctx.quadraticCurveTo(15 * scale, 0, (4 - bowBend) * scale, limbH);
    ctx.stroke();

    // Leather grip
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 3.6 * scale;
    ctx.beginPath();
    ctx.moveTo(9.5 * scale, -4 * scale);
    ctx.lineTo(9.5 * scale, 4 * scale);
    ctx.stroke();

    // Nocked arrow during draw phase
    if (showArrow) {
      const nockX = (3 - stringPull) * scale;
      const tipX = nockX + 24 * scale;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.moveTo(nockX, 0);
      ctx.lineTo(tipX, 0);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(tipX + 5 * scale, 0);
      ctx.lineTo(tipX - 1 * scale, -3.2 * scale);
      ctx.lineTo(tipX - 1 * scale, 3.2 * scale);
      ctx.closePath();
      ctx.fill();

      // Subtle charge gleam on arrow tip
      ctx.fillStyle = accentColor || '#fde047';
      ctx.globalAlpha = 0.4 + drawPull * 0.55;
      ctx.beginPath();
      ctx.arc(tipX + 4 * scale, 0, (2.2 + drawPull * 2.5) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawMeleeWeapon(ctx, kind, weaponId, scale, attackProgress, isAttacking, accentColor) {
  const isThrust = kind === 'dagger' || kind === 'spear';
  let rotOffset = -0.35; // relaxed ready angle
  let thrustPx = 0;
  let slashTrailAlpha = 0;

  if (isAttacking) {
    const p = Math.max(0, Math.min(1, attackProgress));
    if (isThrust) {
      // Fast forward thrust for dagger / spear
      if (p < 0.25) {
        const k = p / 0.25;
        thrustPx = -k * 7 * scale;
        rotOffset = -0.15;
      } else if (p < 0.62) {
        const k = Math.sin(((p - 0.25) / 0.37) * Math.PI);
        thrustPx = (-7 + k * 25) * scale;
        rotOffset = 0;
        slashTrailAlpha = k;
      } else {
        const k = 1 - (p - 0.62) / 0.38;
        thrustPx = k * 8 * scale;
        rotOffset = -0.25 * (1 - k);
      }
    } else {
      // Sword / Axe / Mace: Anticipation (-50deg = -0.87 rad) -> Rapid +135deg (+2.36 rad) sweep -> Recovery
      if (p < 0.26) {
        const k = Math.sin((p / 0.26) * (Math.PI / 2));
        rotOffset = -0.35 - k * 0.87;
      } else if (p < 0.66) {
        const k = (p - 0.26) / 0.40;
        const easeSnap = 1 - Math.pow(1 - k, 2.5);
        rotOffset = -1.22 + easeSnap * 2.36;
        slashTrailAlpha = Math.sin(k * Math.PI);
      } else {
        const k = (p - 0.66) / 0.34;
        rotOffset = 1.14 + (-0.35 - 1.14) * (1 - Math.pow(1 - k, 2));
      }
    }
  }

  // Luminous motion-blur arc accompanying blade cleave
  if (slashTrailAlpha > 0.06 && !isThrust) {
    ctx.save();
    ctx.globalAlpha = slashTrailAlpha * 0.72;
    const r = (kind === 'axe' ? 30 : 27) * scale;
    ctx.strokeStyle = accentColor || '#38bdf8';
    ctx.lineWidth = 7.5 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r, rotOffset - 1.05, rotOffset);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, r - 2 * scale, rotOffset - 0.85, rotOffset);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.rotate(rotOffset);
  ctx.translate(thrustPx, 0);

  if (slashTrailAlpha > 0.08 && isThrust) {
    ctx.save();
    ctx.globalAlpha = slashTrailAlpha * 0.85;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, 0);
    ctx.lineTo((kind === 'spear' ? 38 : 26) * scale, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Try icon PNG first (rotated so handle sits in hand), else crisp 2.5D vector weapon
  const icon = getWeaponIcon(weaponId);
  if (icon && kind !== 'spear') {
    const sz = (kind === 'axe' ? 30 : kind === 'dagger' ? 21 : 27) * scale;
    ctx.save();
    ctx.translate(sz * 0.42, 0);
    ctx.rotate(Math.PI / 4);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(icon, -sz / 2, -sz / 2, sz, sz);
    ctx.restore();
    ctx.restore();
    return;
  }

  // Crisp 2.5D hand-painted vector fallback
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'axe') {
    ctx.strokeStyle = '#1e1b18';
    ctx.lineWidth = 5 * scale;
    ctx.beginPath();
    ctx.moveTo(-4 * scale, 0);
    ctx.lineTo(24 * scale, 0);
    ctx.stroke();
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 2.8 * scale;
    ctx.stroke();
    ctx.fillStyle = '#cbd5e1';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(15 * scale, -11 * scale);
    ctx.quadraticCurveTo(28 * scale, 0, 15 * scale, 11 * scale);
    ctx.lineTo(13 * scale, 4 * scale);
    ctx.lineTo(13 * scale, -4 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'mace') {
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-3 * scale, 0);
    ctx.lineTo(18 * scale, 0);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.arc(21 * scale, 0, 6.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'dagger') {
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, -2.5 * scale);
    ctx.lineTo(19 * scale, 0);
    ctx.lineTo(4 * scale, 2.5 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#c8a253';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, -4.5 * scale);
    ctx.lineTo(4 * scale, 4.5 * scale);
    ctx.stroke();
  } else if (kind === 'spear') {
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(-8 * scale, 0);
    ctx.lineTo(26 * scale, 0);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.moveTo(24 * scale, -4 * scale);
    ctx.lineTo(36 * scale, 0);
    ctx.lineTo(24 * scale, 4 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Sword
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, -3.2 * scale);
    ctx.lineTo(25 * scale, -1.6 * scale);
    ctx.lineTo(30 * scale, 0);
    ctx.lineTo(25 * scale, 1.6 * scale);
    ctx.lineTo(4 * scale, 3.2 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.8 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, -6.5 * scale);
    ctx.lineTo(4 * scale, 6.5 * scale);
    ctx.stroke();
  }

  ctx.restore();
}

function drawStaffOrWand(ctx, kind, scale, attackProgress, isAttacking, accentColor, now) {
  const isWand = kind === 'wand';
  const len = (isWand ? 18 : 28) * scale;
  let liftAngle = -0.35;
  let glowStrength = 0.35 + 0.2 * Math.sin(now / 360);

  if (isAttacking) {
    const p = Math.max(0, Math.min(1, attackProgress));
    const thrust = Math.sin(p * Math.PI);
    liftAngle = -0.55 + thrust * 0.7;
    glowStrength = 0.55 + thrust * 0.45;
  }

  ctx.save();
  ctx.rotate(liftAngle);

  // Carved wooden shaft
  ctx.strokeStyle = '#1e1b18';
  ctx.lineWidth = (isWand ? 4.2 : 5.2) * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-6 * scale, 0);
  ctx.lineTo(len, 0);
  ctx.stroke();

  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = (isWand ? 2.4 : 3.1) * scale;
  ctx.stroke();

  // Glowing crystal tip + runic ring when attacking/casting
  const tipCol = accentColor || '#38bdf8';
  const g = ctx.createRadialGradient(len, 0, 1, len, 0, (10 + glowStrength * 8) * scale);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, tipCol);
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(len, 0, (10 + glowStrength * 8) * scale, 0, Math.PI * 2);
  ctx.fill();

  if (isAttacking) {
    ctx.save();
    ctx.translate(len, 0);
    ctx.rotate(now / 120);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 1.6 * scale;
    ctx.setLineDash([4 * scale, 3 * scale]);
    ctx.beginPath();
    ctx.arc(0, 0, (8 + glowStrength * 5) * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

export function drawArticulatedWeapon(ctx, {
  weaponId,
  weaponType,
  classId,
  aimAngle = 0,
  state = 'idle',
  attackProgress = 0,
  finalHeight = 72,
  accentColor = '#38bdf8',
  now = performance.now()
}) {
  const kind = normalizeWeaponKind(weaponType, classId);
  if (kind === 'fist') return;

  const isAttacking = state === 'attack' || state === 'cast';
  const scale = finalHeight / 72;
  const handOffsetX = Math.cos(aimAngle) * (finalHeight * 0.22);
  const handOffsetY = -finalHeight * 0.42 + Math.sin(aimAngle) * (finalHeight * 0.08);

  ctx.save();
  ctx.translate(handOffsetX, handOffsetY);
  ctx.rotate(aimAngle);
  // Keep vertical weapon orientation upright when aiming left
  if (Math.cos(aimAngle) < 0) {
    ctx.scale(1, -1);
  }

  if (kind === 'bow' || kind === 'crossbow') {
    drawBowOrCrossbow(ctx, kind, scale, attackProgress, isAttacking, accentColor, now);
  } else if (kind === 'staff' || kind === 'wand') {
    drawStaffOrWand(ctx, kind, scale, attackProgress, isAttacking, accentColor, now);
  } else {
    drawMeleeWeapon(ctx, kind, weaponId, scale, attackProgress, isAttacking, accentColor);
  }

  ctx.restore();
}
