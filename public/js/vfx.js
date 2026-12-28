// ================= LIGHTWEIGHT VFX, PARTICLES, SCREEN-SHAKE & FLOATING NUMBERS =================
// Budgeted for smooth 60 FPS on both PC and Android.

const SHAKE_PREF_KEY = 'yggdrasil_screen_shake';

const PROJECTILE_PALETTES = {
  arrow: { trail: 'rgba(241, 245, 249, 0.72)', core: '#fef3c7', spark: '#e2e8f0', width: 5.5, pngW: 36, pngH: 14 },
  runic_bolt: { trail: 'rgba(56, 189, 248, 0.82)', core: '#38bdf8', spark: '#7dd3fc', width: 6.5, pngW: 34, pngH: 15 },
  fireball: { trail: 'rgba(249, 115, 22, 0.85)', core: '#fde047', spark: '#fb923c', width: 12, pngW: 40, pngH: 26 },
  arcane_bolt: { trail: 'rgba(99, 102, 241, 0.78)', core: '#38bdf8', spark: '#a5b4fc', width: 7.5, pngW: 34, pngH: 18 },
  shadow_orb: { trail: 'rgba(139, 92, 246, 0.8)', core: '#c084fc', spark: '#a855f7', width: 9.5, pngW: 34, pngH: 22 },
  holy_ray: { trail: 'rgba(253, 224, 71, 0.85)', core: '#ffffff', spark: '#fde047', width: 8.5, pngW: 40, pngH: 18 },
  dagger_throw: { trail: 'rgba(203, 213, 225, 0.75)', core: '#f8fafc', spark: '#cbd5e1', width: 5.5, pngW: 30, pngH: 14 }
};

export class VfxSystem {
  constructor() {
    this.activeVfx = [];
    this.particles = [];
    this.floatingTexts = [];
    this.projectileSprites = new Map(); // visualType -> { img, loaded, failed }
    this.projectileTrails = new Map(); // projId -> [{ x, y }, ...]

    this.shakeEnabled = localStorage.getItem(SHAKE_PREF_KEY) !== '0';
    this.shake = { intensity: 0, until: 0, duration: 150 };
  }

  getProjectileSprite(visualType) {
    const key = PROJECTILE_PALETTES[visualType] ? visualType : 'arcane_bolt';
    let entry = this.projectileSprites.get(key);
    if (!entry) {
      const img = new Image();
      entry = { img, loaded: false, failed: false };
      img.onload = () => { entry.loaded = true; };
      img.onerror = () => { entry.failed = true; };
      img.src = `/assets/sprites/projectiles/${key}.png`;
      this.projectileSprites.set(key, entry);
    }
    return entry.loaded && !entry.failed ? entry.img : null;
  }

  getMaxParticles() {
    return window.innerWidth <= 820 ? 110 : 185;
  }

  setShakeEnabled(enabled) {
    this.shakeEnabled = Boolean(enabled);
    try {
      localStorage.setItem(SHAKE_PREF_KEY, this.shakeEnabled ? '1' : '0');
    } catch { /* ignore */ }
  }

  triggerShake(intensity = 4, durationMs = 150) {
    if (!this.shakeEnabled) return;
    const isMobile = window.innerWidth <= 820;
    const clamped = Math.max(2.5, Math.min(6, intensity)) * (isMobile ? 0.55 : 1);
    const now = performance.now();
    if (clamped >= this.shake.intensity || now >= this.shake.until) {
      this.shake.intensity = clamped;
      this.shake.duration = Math.max(90, Math.min(220, durationMs));
      this.shake.until = now + this.shake.duration;
    }
  }

  getShakeOffset(now) {
    if (!this.shakeEnabled || now >= this.shake.until || this.shake.intensity <= 0.05) {
      return { x: 0, y: 0 };
    }
    const rem = Math.max(0, (this.shake.until - now) / Math.max(1, this.shake.duration));
    const amp = this.shake.intensity * rem;
    return {
      x: (Math.random() * 2 - 1) * amp,
      y: (Math.random() * 2 - 1) * amp
    };
  }

  pushParticle(p) {
    const cap = this.getMaxParticles();
    if (this.particles.length >= cap) {
      this.particles.shift();
    }
    this.particles.push(p);
  }

  spawnImpactParticles(mapId, x, y, color, count = 8) {
    const now = performance.now();
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
      const spd = 48 + Math.random() * 115;
      this.pushParticle({
        kind: 'spark',
        mapId,
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        drag: 0.92,
        gravity: 40,
        r: 2.2 + Math.random() * 2.4,
        color: color || '#fde047',
        createdAt: now,
        duration: 280 + Math.random() * 220
      });
    }
  }

  spawnFootDust(mapId, x, y, isSand = false) {
    const now = performance.now();
    const count = window.innerWidth <= 820 ? 1 : 2;
    const baseColor = isSand ? '#d6c39c' : '#cbd5e1';
    for (let i = 0; i < count; i += 1) {
      this.pushParticle({
        kind: 'dust',
        mapId,
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 18,
        vy: -12 - Math.random() * 16,
        drag: 0.94,
        gravity: -4,
        r: 3.2 + Math.random() * 2.6,
        color: baseColor,
        alpha: 0.45,
        createdAt: now,
        duration: 360 + Math.random() * 180
      });
    }
  }

  spawnDeathBurst(mapId, x, y, isBoss = false) {
    const now = performance.now();
    const smokeCount = isBoss ? 14 : 9;
    for (let i = 0; i < smokeCount; i += 1) {
      const ang = (Math.PI * 2 * i) / smokeCount + Math.random() * 0.4;
      const spd = 22 + Math.random() * (isBoss ? 58 : 40);
      this.pushParticle({
        kind: 'smoke',
        mapId,
        x: x + (Math.random() - 0.5) * 16,
        y: y - 16 + (Math.random() - 0.5) * 16,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        drag: 0.93,
        gravity: -18,
        r: (isBoss ? 9 : 6.5) + Math.random() * 5,
        color: '#94a3b8',
        alpha: 0.65,
        createdAt: now,
        duration: 480 + Math.random() * 260
      });
    }

    // XP (cyan) & Gold (yellow) sparkles bursting out
    const glintCount = isBoss ? 14 : 8;
    for (let i = 0; i < glintCount; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 36 + Math.random() * 78;
      const isGold = i % 2 === 0;
      this.pushParticle({
        kind: 'spark',
        mapId,
        x,
        y: y - 18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        drag: 0.94,
        gravity: 70,
        r: isBoss ? 3.5 : 2.6,
        color: isGold ? '#facc15' : '#38bdf8',
        alpha: 0.95,
        createdAt: now,
        duration: 520 + Math.random() * 260
      });
    }

    if (isBoss) {
      this.triggerShake(5.5, 190);
    }
  }

  spawnLevelUpBurst(mapId, x, y) {
    const now = performance.now();
    for (let i = 0; i < 20; i += 1) {
      const offsetX = (Math.random() - 0.5) * 52;
      this.pushParticle({
        kind: 'spark',
        mapId,
        x: x + offsetX,
        y: y - Math.random() * 18,
        vx: (Math.random() - 0.5) * 20,
        vy: -75 - Math.random() * 95,
        drag: 0.97,
        gravity: -10,
        r: 2.6 + Math.random() * 2.8,
        color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#fde047' : '#38bdf8',
        alpha: 0.98,
        createdAt: now,
        duration: 750 + Math.random() * 420
      });
    }
    this.triggerShake(4.2, 160);
  }

  spawnProjectileTrail(mapId, pr) {
    const vType = pr.visualType || 'arcane_bolt';
    if (vType === 'arrow' || vType === 'dagger_throw') return;
    if (Math.random() > 0.42) return;
    const now = performance.now();
    const pal = PROJECTILE_PALETTES[vType] || PROJECTILE_PALETTES.arcane_bolt;
    const ang = (typeof pr.vx === 'number' && typeof pr.vy === 'number' && (pr.vx || pr.vy))
      ? Math.atan2(pr.vy, pr.vx)
      : (pr.angle || 0);
    this.pushParticle({
      kind: 'spark',
      mapId,
      x: pr.x + (Math.random() - 0.5) * 5,
      y: pr.y + (Math.random() - 0.5) * 5,
      vx: -Math.cos(ang) * 24 + (Math.random() - 0.5) * 18,
      vy: -Math.sin(ang) * 24 + (Math.random() - 0.5) * 18,
      drag: 0.92,
      gravity: 0,
      r: vType === 'fireball' ? 3.2 : 2.1,
      color: pal.spark || pr.color || '#7dd3fc',
      alpha: 0.82,
      createdAt: now,
      duration: 210 + Math.random() * 120
    });
  }

  spawnDirectionalImpact(mapId, x, y, vx, vy, visualType, fallbackColor) {
    const now = performance.now();
    const pal = PROJECTILE_PALETTES[visualType] || PROJECTILE_PALETTES.arcane_bolt;
    const baseAngle = (vx || vy) ? Math.atan2(vy, vx) : 0;
    const color = pal.spark || fallbackColor || '#fde047';
    const count = visualType === 'fireball' ? 12 : 8;

    for (let i = 0; i < count; i += 1) {
      // Spray both forward-splash and ricochet sparks relative to flight vector
      const spread = (Math.random() - 0.5) * 1.9;
      const dir = i % 3 === 0 ? baseAngle + Math.PI + spread * 0.6 : baseAngle + spread;
      const spd = 65 + Math.random() * 120;
      this.pushParticle({
        kind: 'spark',
        mapId,
        x,
        y,
        vx: Math.cos(dir) * spd,
        vy: Math.sin(dir) * spd - 14,
        drag: 0.91,
        gravity: 48,
        r: (visualType === 'fireball' ? 3.2 : 2.2) + Math.random() * 1.8,
        color: i % 3 === 0 ? '#ffffff' : color,
        alpha: 0.95,
        createdAt: now,
        duration: 240 + Math.random() * 180
      });
    }

    this.activeVfx.push({
      type: 'impact',
      mapId,
      x,
      y,
      radius: visualType === 'runic_bolt' || visualType === 'holy_ray' ? 28 : 22,
      color: pal.core || color,
      createdAt: now,
      duration: 220
    });
  }

  addVfx(effect) {
    const now = performance.now();

    if (effect.type === 'proj_impact') {
      this.spawnDirectionalImpact(
        effect.mapId,
        effect.x,
        effect.y,
        effect.vx || 0,
        effect.vy || 0,
        effect.visualType || 'arcane_bolt',
        effect.color
      );
      return;
    }

    if (effect.type === 'arrow_land') {
      // Small dust cloud on the ground when arrow reaches end of range
      for (let i = 0; i < 4; i += 1) {
        this.pushParticle({
          kind: 'dust',
          mapId: effect.mapId,
          x: effect.x + (Math.random() - 0.5) * 10,
          y: effect.y + 12 + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 32,
          vy: -14 - Math.random() * 18,
          drag: 0.92,
          gravity: 8,
          r: 3.4 + Math.random() * 2.5,
          color: '#d6c39c',
          alpha: 0.58,
          createdAt: now,
          duration: 360 + Math.random() * 180
        });
      }
      return;
    }

    const duration =
      effect.type === 'telegraph'
        ? Math.max(400, Number(effect.delayMs) || 1200)
        : effect.type === 'levelup'
          ? 1150
          : effect.type === 'explosion'
            ? 500
            : effect.type === 'ring'
              ? 560
              : effect.type === 'dash'
                ? 320
                : 320;

    this.activeVfx.push({
      ...effect,
      createdAt: now,
      duration
    });

    if (effect.type === 'levelup') {
      this.spawnLevelUpBurst(effect.mapId, effect.x, effect.y);
      this.addFloatingText({
        mapId: effect.mapId,
        x: effect.x,
        y: effect.y - 68,
        text: '★ LEVEL UP! ★',
        kind: 'levelup',
        color: '#fde047'
      });
    } else if (effect.type === 'explosion') {
      this.spawnImpactParticles(effect.mapId, effect.x, effect.y, effect.color || '#fb923c', 16);
      this.triggerShake(5.2, 165);
    } else if (effect.type === 'ring') {
      this.spawnImpactParticles(effect.mapId, effect.x, effect.y, effect.color || '#4ade80', 10);
      if ((effect.radius || 0) >= 85) {
        this.triggerShake(3.4, 130);
      }
    } else if (effect.type === 'slash') {
      const tipX = effect.x + Math.cos(effect.angle || 0) * ((effect.range || 52) * 0.75);
      const tipY = effect.y + Math.sin(effect.angle || 0) * ((effect.range || 52) * 0.75);
      this.spawnImpactParticles(effect.mapId, tipX, tipY, effect.color || '#e0f2fe', 5);
    }
  }

  addFloatingText(ft) {
    const now = performance.now();
    let kind = ft.kind || 'damage';
    const textStr = String(ft.text || '');

    // Auto-classify XP / Gold / Heal texts cleanly
    if (kind === 'damage' || !ft.kind) {
      if (/level up/i.test(textStr)) kind = 'levelup';
      else if (/\bxp\b/i.test(textStr)) kind = 'xp';
      else if (/ouro|gold/i.test(textStr)) kind = 'gold';
      else if (/^\+/.test(textStr)) kind = 'heal';
    }

    const duration =
      kind === 'levelup'
        ? 1750
        : kind === 'crit'
          ? 1120
          : kind === 'xp' || kind === 'gold'
            ? 1200
            : 900;

    this.floatingTexts.push({
      ...ft,
      kind,
      vx: (Math.random() - 0.5) * 16,
      createdAt: now,
      duration
    });

    if (kind === 'crit') {
      this.spawnImpactParticles(ft.mapId, ft.x, ft.y + 8, '#facc15', 11);
      this.activeVfx.push({
        type: 'impact',
        mapId: ft.mapId,
        x: ft.x,
        y: ft.y + 8,
        radius: 34,
        color: '#fde047',
        createdAt: now,
        duration: 280
      });
      this.triggerShake(4.6, 145);
    } else if (kind === 'damage') {
      this.spawnImpactParticles(ft.mapId, ft.x, ft.y + 8, '#f8fafc', 5);
      this.activeVfx.push({
        type: 'impact',
        mapId: ft.mapId,
        x: ft.x,
        y: ft.y + 8,
        radius: 22,
        color: '#e2e8f0',
        createdAt: now,
        duration: 220
      });
    }
  }

  drawRibbonTrail(ctx, pts, visualType) {
    if (!pts || pts.length < 2) return;
    const pal = PROJECTILE_PALETTES[visualType] || PROJECTILE_PALETTES.arcane_bolt;
    const maxW = pal.width || 6;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i += 1) {
      const ratio = i / (pts.length - 1);
      ctx.strokeStyle = pal.trail;
      ctx.globalAlpha = ratio * ratio * 0.72;
      ctx.lineWidth = Math.max(1, maxW * ratio);
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawProjectileFallback(ctx, vType, pr, now) {
    if (vType === 'arrow') {
      // Sleek wooden shaft + dark outline + glowing steel broadhead + 2 pairs of emerald/white fletching
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#29170b';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-16, 0);
      ctx.lineTo(9, 0);
      ctx.stroke();

      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-15, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();

      // 2 pairs of feathered fletching at tail (emerald & white)
      for (const fx of [-15, -11]) {
        ctx.fillStyle = fx === -15 ? '#f8fafc' : '#34d399';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.9;
        // Top feather
        ctx.beginPath();
        ctx.moveTo(fx + 3, -1);
        ctx.lineTo(fx - 2.5, -5.5);
        ctx.lineTo(fx - 5, -4.5);
        ctx.lineTo(fx, -1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Bottom feather
        ctx.beginPath();
        ctx.moveTo(fx + 3, 1);
        ctx.lineTo(fx - 2.5, 5.5);
        ctx.lineTo(fx - 5, 4.5);
        ctx.lineTo(fx, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Metallic broadhead arrowhead with bright top highlight
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(6, -4.5);
      ctx.lineTo(8.5, 0);
      ctx.lineTo(6, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(8, -2.5);
      ctx.lineTo(14.5, -0.3);
      ctx.stroke();
      return;
    }

    if (vType === 'runic_bolt') {
      // Compact dark-steel quarrel with sapphire glowing rune core
      const glow = ctx.createRadialGradient(2, 0, 1, 2, 0, 14);
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.72)');
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(2, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -4);
      ctx.lineTo(-12, -2);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-12, 2);
      ctx.lineTo(4, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing sapphire core bar
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-8, -1.6, 14, 3.2);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(-4, -0.8, 10, 1.6);
      return;
    }

    if (vType === 'dagger_throw') {
      // Spinning/flying throwing dagger
      ctx.rotate(now / 55);
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-2, -3.5);
      ctx.lineTo(-2, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-9, -1.6, 7, 3.2);
      ctx.fillStyle = '#c8a253';
      ctx.fillRect(-3, -4.5, 2.2, 9);
      return;
    }

    if (vType === 'fireball') {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.28, '#fef08a');
      g.addColorStop(0.6, '#f97316');
      g.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (vType === 'shadow_orb') {
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
      g.addColorStop(0, '#f3e8ff');
      g.addColorStop(0.35, '#9333ea');
      g.addColorStop(0.7, '#3b0764');
      g.addColorStop(1, 'rgba(59, 7, 100, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d8b4fe';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 7 + Math.sin(now / 90) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    if (vType === 'holy_ray') {
      const g = ctx.createRadialGradient(2, 0, 1, 2, 0, 16);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#fde047');
      g.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(2, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(0, -3.5);
      ctx.lineTo(-14, 0);
      ctx.lineTo(0, 3.5);
      ctx.closePath();
      ctx.fill();
      return;
    }

    // Default: arcane_bolt
    const col = pr.color || '#38bdf8';
    const g = ctx.createRadialGradient(2, 0, 1, 2, 0, 15);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.42, col);
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(2, 0, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-2, 4);
    ctx.closePath();
    ctx.fill();
  }

  drawProjectiles(ctx, mapId, projectiles, now = performance.now()) {
    const activeIds = new Set();

    for (const pr of projectiles || []) {
      activeIds.add(pr.id);
      const vType =
        pr.visualType ||
        (pr.kind === 'arrow'
          ? 'arrow'
          : pr.kind === 'rune_bolt'
            ? 'runic_bolt'
            : pr.kind === 'fireball'
              ? 'fireball'
              : 'arcane_bolt');
      const angle = (typeof pr.vx === 'number' && typeof pr.vy === 'number' && (pr.vx !== 0 || pr.vy !== 0))
        ? Math.atan2(pr.vy, pr.vx)
        : (pr.angle || 0);

      // Update ribbon trail history (last 8 positions)
      let trail = this.projectileTrails.get(pr.id);
      if (!trail) {
        trail = [];
        this.projectileTrails.set(pr.id, trail);
      }
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(pr.x - last.x, pr.y - last.y) >= 3) {
        trail.push({ x: pr.x, y: pr.y });
        if (trail.length > 8) trail.shift();
      }

      this.spawnProjectileTrail(mapId, pr);

      // 1. Subtle 2.5D ground shadow ~14px below the airborne projectile
      ctx.save();
      ctx.translate(pr.x, pr.y + 14);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 0, vType === 'fireball' ? 11 : 9, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Tapered velocity ribbon trail
      this.drawRibbonTrail(ctx, trail, vType);

      // 3. 2.5D PNG projectile sprite (or rich vector fallback)
      const img = this.getProjectileSprite(vType);
      const pal = PROJECTILE_PALETTES[vType] || PROJECTILE_PALETTES.arcane_bolt;

      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(angle);

      if (img) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const w = pal.pngW || 34;
        const h = pal.pngH || 16;
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        this.drawProjectileFallback(ctx, vType, pr, now);
      }
      ctx.restore();
    }

    // Prune trails of expired projectiles
    for (const id of this.projectileTrails.keys()) {
      if (!activeIds.has(id)) {
        this.projectileTrails.delete(id);
      }
    }
  }

  drawVfx(ctx, mapId, now) {
    for (let i = this.activeVfx.length - 1; i >= 0; i -= 1) {
      const fx = this.activeVfx[i];
      const elapsed = now - fx.createdAt;
      if (elapsed >= fx.duration) {
        this.activeVfx.splice(i, 1);
        continue;
      }
      if (fx.mapId !== mapId) continue;

      const t = elapsed / fx.duration;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const alpha = Math.max(0, 1 - t);

      ctx.save();
      if (fx.type === 'slash') {
        const half = (fx.arc || 1.55) / 2;
        const r = (fx.range || 56) * (0.68 + easeOut * 0.38);
        ctx.globalAlpha = alpha * 0.95;

        // Outer glowing melee crescent
        ctx.strokeStyle = fx.color || '#38bdf8';
        ctx.lineWidth = 10 * (1 - t * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(fx.x, fx.y - 16, r, fx.angle - half, fx.angle + half);
        ctx.stroke();

        // Crisp hot-white inner edge
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3.2 * (1 - t * 0.4);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y - 16, r - 3, fx.angle - half * 0.84, fx.angle + half * 0.84);
        ctx.stroke();
      } else if (fx.type === 'impact') {
        const r = (fx.radius || 26) * (0.25 + easeOut * 0.85);
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = fx.color || '#fde047';
        ctx.lineWidth = 3 * (1 - t * 0.5);
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'ring') {
        // Ground runic circle for AoE / Heal / Buff
        const r = (fx.radius || 80) * (0.35 + easeOut * 0.68);
        const col = fx.color || '#4ade80';
        ctx.translate(fx.x, fx.y);
        ctx.globalAlpha = alpha * 0.88;

        const g = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.75, `${col}26`);
        g.addColorStop(1, `${col}66`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();

        // Outer rotating dashed rune ring
        ctx.save();
        ctx.scale(1, 0.52);
        ctx.rotate(t * 2.2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([12, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        // Inner counter-rotating ring + rune crossmarks
        ctx.rotate(-t * 4.4);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 9]);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'levelup') {
        // Golden rising light pillar + rotating ground rune ring
        const col = '#fde047';
        const pillarH = 190 * Math.min(1, t * 2.4);
        const pillarW = 46 * (1 - t * 0.35);
        const pillarAlpha = t < 0.25 ? (t / 0.25) * 0.72 : (1 - t) * 0.96;

        ctx.save();
        ctx.globalAlpha = Math.max(0, pillarAlpha);
        const pGrad = ctx.createLinearGradient(fx.x, fx.y, fx.x, fx.y - pillarH);
        pGrad.addColorStop(0, 'rgba(253, 224, 71, 0.78)');
        pGrad.addColorStop(0.45, 'rgba(254, 240, 138, 0.42)');
        pGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(fx.x - pillarW / 2, fx.y - pillarH, pillarW, pillarH);

        // Bright core beam
        ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.fillRect(fx.x - pillarW * 0.18, fx.y - pillarH * 0.9, pillarW * 0.36, pillarH * 0.9);
        ctx.restore();

        // Expanding golden rune circle at feet
        const r = 64 * (0.3 + easeOut * 0.85);
        ctx.save();
        ctx.translate(fx.x, fx.y);
        ctx.scale(1, 0.48);
        ctx.rotate(t * 3.5);
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (fx.type === 'telegraph') {
        // Boss / High-difficulty pulsing red danger zone filling over delayMs (~1.2s)
        const r = fx.radius || 90;
        const pulse = 0.65 + 0.35 * Math.sin(now / 75);
        ctx.translate(fx.x, fx.y);

        // Outer translucent danger zone
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.16 + pulse * 0.14).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();

        // Inner expanding countdown fill (reaches border at t = 1 -> detonation!)
        const fillR = r * Math.min(1, t);
        ctx.fillStyle = `rgba(220, 38, 38, ${(0.24 + t * 0.34).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, fillR, fillR * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();

        // Pulsing warning border
        ctx.strokeStyle = t > 0.78 ? '#fef08a' : '#ef4444';
        ctx.lineWidth = 3.2;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Center danger emblem
        ctx.font = '900 18px "Cinzel", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('⚠', 0, 0);
      } else if (fx.type === 'explosion') {
        const r = (fx.radius || 75) * (0.28 + easeOut * 0.78);
        ctx.globalAlpha = alpha;
        const g = ctx.createRadialGradient(fx.x, fx.y, 4, fx.x, fx.y, r);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(0.45, fx.color || '#fb923c');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6 * alpha;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r * 0.92, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'dash') {
        ctx.globalAlpha = alpha * 0.85;
        ctx.strokeStyle = fx.color || '#cbd5e1';
        ctx.lineWidth = 11 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx.fromX, fx.fromY - 22);
        ctx.lineTo(fx.x, fx.y - 22);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawParticles(ctx, mapId, dt, now) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      const elapsed = now - pt.createdAt;
      if (elapsed >= pt.duration) {
        this.particles.splice(i, 1);
        continue;
      }
      if (pt.mapId !== mapId) continue;

      const drag = pt.drag ?? 0.95;
      const damp = Math.pow(drag, dt * 60);
      pt.vx *= damp;
      pt.vy = pt.vy * damp + (pt.gravity || 0) * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;

      const t = elapsed / pt.duration;
      const baseAlpha = pt.alpha ?? 0.9;
      const alpha = Math.max(0, (1 - t) * baseAlpha);
      const radius = pt.kind === 'smoke' || pt.kind === 'dust'
        ? pt.r * (0.75 + t * 0.9)
        : Math.max(0.8, pt.r * (1 - t * 0.55));

      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawFloatingTexts(ctx, mapId, now) {
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      const elapsed = now - ft.createdAt;
      if (elapsed >= ft.duration) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      if (ft.mapId !== mapId) continue;

      const t = elapsed / ft.duration;
      const rise = ft.kind === 'levelup' ? 54 : ft.kind === 'crit' ? 46 : 36;
      const yOff = -rise * (1 - Math.pow(1 - t, 2));
      const xOff = (ft.vx || 0) * t;

      // Elastic pop curve for crits & level up
      let pop = 1;
      if (ft.kind === 'crit' || ft.kind === 'levelup') {
        if (t < 0.16) {
          pop = 0.75 + (t / 0.16) * 0.85; // springs to 1.6x
        } else if (t < 0.34) {
          pop = 1.6 - ((t - 0.16) / 0.18) * 0.55; // settles to 1.05x
        } else {
          pop = 1.05;
        }
      } else if (t < 0.12) {
        pop = 0.85 + (t / 0.12) * 0.2;
      }

      let color = ft.color || '#ffffff';
      if (ft.kind === 'crit') color = '#fde047';
      else if (ft.kind === 'levelup') color = '#fef08a';
      else if (ft.kind === 'heal') color = '#4ade80';
      else if (ft.kind === 'xp') color = '#38bdf8';
      else if (ft.kind === 'gold') color = '#facc15';

      ctx.save();
      ctx.translate(ft.x + xOff, ft.y + yOff);
      ctx.scale(pop, pop);
      ctx.globalAlpha = Math.max(0, t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
      ctx.font =
        ft.kind === 'levelup'
          ? '900 20px "Cinzel", Georgia, serif'
          : ft.kind === 'crit'
            ? '900 18px "Cinzel", Georgia, serif'
            : ft.kind === 'xp' || ft.kind === 'gold'
              ? '800 13px "Inter", sans-serif'
              : '800 13.5px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = ft.kind === 'crit' || ft.kind === 'levelup' ? 4.2 : 3.4;
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }
}
