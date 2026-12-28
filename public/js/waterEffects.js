// ================= LIVING WATER, REAL-TIME REFLECTIONS, FOUNTAIN & ANIMATED PROPS =================
// Budgeted for smooth 60 FPS on PC and Android.

export class WaterEffectsSystem {
  constructor() {
    this.propImages = new Map(); // src -> { img, loaded, failed }

    // Pre-seeded deterministic glint & rain-ring pools (zero per-frame allocations)
    this.glints = Array.from({ length: 34 }, (_, i) => ({
      nx: ((i * 73 + 19) % 100) / 100,
      ny: ((i * 41 + 11) % 100) / 100,
      len: 10 + (i % 5) * 5,
      speed: 0.9 + (i % 4) * 0.35,
      phase: i * 1.17
    }));

    this.rainRipples = Array.from({ length: 18 }, (_, i) => ({
      nx: ((i * 59 + 7) % 100) / 100,
      ny: ((i * 37 + 23) % 100) / 100,
      period: 950 + (i % 5) * 220,
      offset: i * 173
    }));

    this.fountainDrops = Array.from({ length: 10 }, (_, i) => ({
      phase: i * 0.1,
      dirX: Math.cos((i / 10) * Math.PI * 2) * (10 + (i % 3) * 5),
      peak: 18 + (i % 3) * 7
    }));
  }

  getPropImage(src) {
    if (!src) return null;
    let entry = this.propImages.get(src);
    if (!entry) {
      const img = new Image();
      entry = { img, loaded: false, failed: false };
      img.onload = () => { entry.loaded = true; };
      img.onerror = () => { entry.failed = true; };
      img.src = src;
      this.propImages.set(src, entry);
    }
    return entry.loaded && !entry.failed ? entry.img : null;
  }

  drawWaterZones(ctx, map, sky, now, drawReflectionsInZone) {
    const zones = map && map.waterZones;
    if (!Array.isArray(zones) || zones.length === 0) return;

    const skyId = (sky && sky.id) || 1;
    const isMobile = window.innerWidth <= 820;

    for (const zone of zones) {
      if (zone.type === 'fountain') {
        this.drawFountainZone(ctx, zone, skyId, now);
      } else {
        this.drawSeaZone(ctx, zone, skyId, now, isMobile, drawReflectionsInZone);
      }
    }
  }

  drawSeaZone(ctx, zone, skyId, now, isMobile, drawReflectionsInZone) {
    const { x, y, w, h } = zone;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // 1. Real-time inverted reflections of nearby characters, NPCs, and enemies
    if (typeof drawReflectionsInZone === 'function') {
      drawReflectionsInZone(zone);
    }

    // 2. Soft moving wave & shoreline foam bands
    const waveAlpha = skyId === 3 ? 0.24 : 0.20;
    const foamColor = skyId === 3 ? 'rgba(186, 230, 253,' : 'rgba(240, 249, 255,';
    const bandCount = Math.max(2, Math.min(isMobile ? 4 : 7, Math.floor(w / 140)));

    ctx.lineCap = 'round';
    for (let i = 0; i < bandCount; i += 1) {
      const bx = x + ((i + 0.5) / bandCount) * w;
      const bw = Math.min(w * 0.42, 62 + (i % 3) * 26);
      const driftX = Math.sin(now / 1200 + i * 1.4 + x * 0.01) * 14;
      const tideY = Math.sin(now / 850 + i * 1.1) * 4.5;
      const by = y + 10 + (i % 2) * 14 + tideY;
      const a = waveAlpha * (0.55 + 0.45 * Math.sin(now / 700 + i * 1.9));

      ctx.strokeStyle = `${foamColor} ${a.toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx + driftX - bw / 2, by);
      ctx.quadraticCurveTo(bx + driftX, by - 4.5, bx + driftX + bw / 2, by);
      ctx.stroke();

      // Secondary deeper water ripple line
      if (h > 95) {
        const deepY = y + h * 0.48 + Math.sin(now / 1050 + i * 2.1) * 5;
        ctx.strokeStyle = `${foamColor} ${(a * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(bx - driftX - bw * 0.35, deepY);
        ctx.quadraticCurveTo(bx - driftX, deepY - 3, bx - driftX + bw * 0.35, deepY);
        ctx.stroke();
      }
    }

    // 3. Specular light glints (color adapts to Dynamic Sky /ceu 1, 2, 3)
    const glintRgb =
      skyId === 1
        ? '254, 249, 195' // warm golden-white sunlight
        : skyId === 2
          ? '203, 213, 225' // cool silver overcast
          : '125, 211, 252'; // stormy sapphire glint

    const glintStep = isMobile ? 2 : 1;
    const areaDensity = Math.min(1, (w * h) / 140000);
    const maxGlints = Math.max(4, Math.round(this.glints.length * areaDensity));

    for (let i = 0; i < maxGlints; i += glintStep) {
      const g = this.glints[i];
      const shimmer = Math.sin((now / 650) * g.speed + g.phase + x * 0.013);
      if (shimmer <= 0.15) continue;

      const intensity = Math.pow((shimmer - 0.15) / 0.85, 1.4);
      const gx = x + g.nx * w + Math.sin(now / 1400 + g.phase) * 6;
      const gy = y + 6 + g.ny * Math.max(10, h - 12);
      const halfLen = g.len * (0.65 + intensity * 0.55);

      ctx.strokeStyle = `rgba(${glintRgb}, ${(intensity * (skyId === 1 ? 0.68 : 0.48)).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(gx - halfLen, gy);
      ctx.lineTo(gx + halfLen, gy);
      ctx.stroke();

      if (intensity > 0.72) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(intensity * 0.78).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Raindrop splash rings on the water surface during /ceu 3 storm
    if (skyId === 3) {
      const step = isMobile ? 2 : 1;
      for (let i = 0; i < this.rainRipples.length; i += step) {
        const rp = this.rainRipples[i];
        const t = ((now + rp.offset) % rp.period) / rp.period;
        const rx = x + rp.nx * w;
        const ry = y + rp.ny * h;
        const rad = 2 + t * 14;
        const alpha = (1 - t) * 0.48;

        ctx.strokeStyle = `rgba(186, 230, 253, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(rx, ry, rad, rad * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawFountainZone(ctx, zone, skyId, now) {
    const cx = zone.x + zone.w / 2;
    const cy = zone.y + zone.h / 2;
    const rx = zone.w / 2;
    const ry = zone.h / 2;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();

    // Soft shimmering water glow inside the fountain basin
    const tint = skyId === 3 ? 'rgba(56, 189, 248, 0.20)' : 'rgba(125, 211, 252, 0.22)';
    ctx.fillStyle = tint;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);

    // 3 concentric expanding water ripples
    for (let i = 0; i < 3; i += 1) {
      const t = ((now / 1500) + i / 3) % 1;
      const rX = rx * (0.18 + t * 0.82);
      const rY = ry * (0.18 + t * 0.82);
      const alpha = (1 - t) * 0.62;
      ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rX, rY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Rising water droplets arcing from the fountain crest (not clipped so they arch gracefully above rim)
    ctx.save();
    const spoutY = cy - ry * 0.35;
    for (const d of this.fountainDrops) {
      const t = ((now / 1100) + d.phase) % 1;
      const dx = cx + d.dirX * t;
      const dy = spoutY - Math.sin(t * Math.PI) * d.peak + t * 10;
      const alpha = Math.sin(t * Math.PI) * 0.82;
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(dx, dy, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawAnimatedProps(ctx, map, sky, now) {
    const props = map && map.animatedProps;
    if (!Array.isArray(props) || props.length === 0) return;

    const skyId = (sky && sky.id) || 1;
    const stormWindMult = skyId === 3 ? 2.1 : skyId === 2 ? 1.35 : 1.0;

    for (const prop of props) {
      const speed = prop.speed || 1;
      const amp = prop.amplitude != null ? prop.amplitude : (prop.anim === 'bob' ? 3 : 0.055);
      const phase = (prop.x || 0) * 0.017 + (prop.y || 0) * 0.011;
      const img = prop.src ? this.getPropImage(prop.src) : null;
      const w = prop.w || (img ? img.width : 80);
      const h = prop.h || (img ? img.height : 50);

      const hasRipples = Boolean(prop.waterRipples || (!prop.src && prop.anim === 'bob'));
      const bobY = prop.anim === 'bob'
        ? Math.sin((now / 800) * speed + phase) * amp
        : 0;
      const bobTilt = prop.anim === 'bob'
        ? Math.sin((now / 1050) * speed + phase) * 0.026 // ~1.5 deg gentle rocking
        : 0;

      // 1. Subtle inverted water reflection + expanding hull foam rings when waterRipples: true
      if (hasRipples) {
        const cx = prop.x + w / 2;
        const baseY = prop.y + h * 0.84;
        const rx = w * 0.48;
        const ry = h * 0.17;

        if (img) {
          const rippleShift = Math.sin(now / 340 + phase) * 2.5;
          ctx.save();
          ctx.globalAlpha = skyId === 3 ? 0.16 : 0.21;
          ctx.translate(cx + rippleShift, baseY + bobY * 0.5 + 4);
          ctx.scale(1, -0.62);
          ctx.rotate(-bobTilt);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, -w / 2, -h * 0.84, w, h);
          ctx.restore();
        }

        ctx.save();
        for (let r = 0; r < 2; r += 1) {
          const t = ((now / (2200 / Math.max(0.4, speed))) + r * 0.5 + phase) % 1;
          const alpha = (1 - t) * 0.36;
          ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cx, baseY, rx * (0.85 + t * 0.38), ry * (0.85 + t * 0.42), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (!img) continue;

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (prop.anim === 'bob') {
        ctx.translate(prop.x + w / 2, prop.y + h / 2 + bobY);
        ctx.rotate(bobTilt);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else if (prop.anim === 'sway') {
        const sway = Math.sin((now / 700) * speed * stormWindMult + phase) * (amp * stormWindMult);
        // Anchor at bottom-center (flagpole / trunk base)
        ctx.translate(prop.x + w / 2, prop.y + h);
        ctx.rotate(sway);
        ctx.transform(1, 0, sway * 0.55, 1, 0, 0);
        ctx.drawImage(img, -w / 2, -h, w, h);
      } else if (prop.anim === 'spin') {
        const angle = (now / 1200) * speed * stormWindMult + phase;
        ctx.translate(prop.x + w / 2, prop.y + h / 2);
        ctx.rotate(angle);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(img, prop.x, prop.y, w, h);
      }

      ctx.restore();
    }
  }
}
