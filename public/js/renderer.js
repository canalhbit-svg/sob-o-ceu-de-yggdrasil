import { drawSprite25DCharacter, drawPixelNpc, drawPixelEnemy, getRaceScale } from './spriteRenderer.js';
import { VfxSystem } from './vfx.js';
import { WaterEffectsSystem } from './waterEffects.js';

// ================= GAME RENDERER (2.5D MAPS, SPRITES, WATER & REFLECTIONS, VFX, LIGHTING, Y-SORTING) =================
export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.vfx = new VfxSystem();
    this.water = new WaterEffectsSystem();
    this.mapImages = new Map();
    this.terrainCache = new Map();
    this.entityAnim = new Map();
    this.enemyAliveState = new Map();
    this.deathAnims = new Map();

    this.cam = { x: 0, y: 0, zoom: 1, initialized: false, mapId: null };
    this.lastView = { offsetX: 0, offsetY: 0, zoom: 1, scale: 1, camX: 0, camY: 0 };
    this.assetVersion = Date.now();

    this.lightningAlpha = 0;
    this.lightningBolt = null;
    this.nextLightningAt = performance.now() + 2800;

    this.rainDrops = Array.from({ length: 160 }, () => ({
      x: Math.random() * 1700,
      y: Math.random() * 900,
      len: 13 + Math.random() * 16,
      speed: 440 + Math.random() * 200
    }));

    this.ashParticles = Array.from({ length: 58 }, () => ({
      x: Math.random() * 1600,
      y: Math.random() * 900,
      r: 1.2 + Math.random() * 2.2,
      vx: -34 - Math.random() * 38,
      vy: 12 + Math.random() * 20,
      alpha: 0.25 + Math.random() * 0.42
    }));

    this.embers = Array.from({ length: 18 }, () => ({
      phase: Math.random() * 1200,
      drift: (Math.random() - 0.5) * 26
    }));

    this.campfireSmoke = Array.from({ length: 12 }, (_, idx) => ({
      phase: idx * 240 + Math.random() * 180,
      drift: (Math.random() - 0.5) * 32,
      size: 7 + Math.random() * 6
    }));

    this.seagulls = [
      { x: 180, y: 120, speed: 34, flapSpeed: 4.6, phase: 0.4, scale: 1.0 },
      { x: 245, y: 152, speed: 31, flapSpeed: 5.1, phase: 1.9, scale: 0.86 },
      { x: 960, y: 92, speed: 38, flapSpeed: 4.3, phase: 3.5, scale: 1.08 },
      { x: 1310, y: 185, speed: 29, flapSpeed: 4.9, phase: 5.1, scale: 0.92 }
    ];

    this.seaWaves = Array.from({ length: 20 }, (_, i) => ({
      x: 70 + i * 76 + (i % 3) * 14,
      y: 655 + (i % 4) * 26,
      w: 36 + (i % 5) * 14,
      phase: i * 0.85
    }));

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  isShakeEnabled() {
    return this.vfx.shakeEnabled;
  }

  setShakeEnabled(enabled) {
    this.vfx.setShakeEnabled(enabled);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { offsetX, offsetY, scale, zoom, camX, camY } = this.lastView;
    const activeScale = scale || zoom || 1;
    return {
      x: Math.round((sx - offsetX) / activeScale + camX),
      y: Math.round((sy - offsetY) / activeScale + camY)
    };
  }

  triggerLightningFlash() {
    this.lightningAlpha = 0.78;
    this.lightningBolt = this.generateLightningBolt(260 + Math.random() * 1080);
  }

  generateLightningBolt(startX) {
    const pts = [{ x: startX, y: 0 }];
    let cx = startX;
    let cy = 0;
    while (cy < 540) {
      cx += (Math.random() - 0.5) * 65;
      cy += 38 + Math.random() * 44;
      pts.push({ x: cx, y: cy });
    }
    return pts;
  }

  getMapImage(map) {
    if (!map || !map.backgroundImage) return null;
    const rawUrl = String(map.backgroundImage);
    const url = rawUrl.includes('?')
      ? rawUrl
      : `${rawUrl}?v=${map.bgVersion || this.assetVersion}`;
    let entry = this.mapImages.get(url);
    if (!entry) {
      const img = new Image();
      entry = { img, loaded: false, failed: false };
      img.onload = () => { entry.loaded = true; };
      img.onerror = () => { entry.failed = true; };
      img.src = url;
      this.mapImages.set(url, entry);
    }
    return entry.loaded && !entry.failed ? entry.img : null;
  }

  getBiomePalette(map) {
    const key = `${map.reinoId || ''} ${map.bioma || ''} ${map.theme || ''}`.toLowerCase();
    if (/neve|gel|glaciar|aurora|vael_korr|nuvens|observatorio/.test(key)) {
      return { base: '#cbd5e1', alt: '#94a3b8', road: '#64748b', accent: '#38bdf8', rock: '#475569', water: '#1d4ed8' };
    }
    if (/deserto|dunas|oasis|sol_drakkar|arenito|vulcan|sol/.test(key)) {
      return { base: '#c29b59', alt: '#a67c3d', road: '#8c6230', accent: '#f59e0b', rock: '#78350f', water: '#0e7490' };
    }
    if (/floresta|bosque|aethel_sylva|clareira|pantano|arborea|musgo/.test(key)) {
      return { base: '#2e5e36', alt: '#1f4526', road: '#6d583c', accent: '#4ade80', rock: '#3f5243', water: '#0f766e' };
    }
    if (/montanha|khar_yggdras|pedra|mina|forja|granito|rochoso|subterranea/.test(key)) {
      return { base: '#57534e', alt: '#44403c', road: '#78716c', accent: '#f97316', rock: '#292524', water: '#1e3a5f' };
    }
    if (/arquipelago|ilha|coral|mare|corsario|palafitas|naufragios|praia/.test(key)) {
      return { base: '#b59e6b', alt: '#9c8554', road: '#7c6642', accent: '#22d3ee', rock: '#57534e', water: '#0c4a6e' };
    }
    return { base: '#3d703b', alt: '#2e592d', road: '#8c7453', accent: '#38bdf8', rock: '#475569', water: '#12567c' };
  }

  getFallbackTerrainCanvas(map) {
    if (this.terrainCache.has(map.id)) {
      return this.terrainCache.get(map.id);
    }
    const off = document.createElement('canvas');
    off.width = map.width;
    off.height = map.height;
    const c = off.getContext('2d');
    const pal = this.getBiomePalette(map);

    // Base painterly gradient
    const bgGrad = c.createRadialGradient(map.width * 0.5, map.height * 0.45, 90, map.width * 0.5, map.height * 0.5, map.width * 0.72);
    bgGrad.addColorStop(0, pal.base);
    bgGrad.addColorStop(1, pal.alt);
    c.fillStyle = bgGrad;
    c.fillRect(0, 0, map.width, map.height);

    // Deterministic seeded organic terrain patches
    let seed = 1337;
    for (let i = 0; i < map.id.length; i += 1) seed = (seed * 31 + map.id.charCodeAt(i)) >>> 0;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 42; i += 1) {
      c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      c.beginPath();
      c.ellipse(rand() * map.width, rand() * map.height, 45 + rand() * 95, 24 + rand() * 55, rand() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }

    // Water zones backdrop
    for (const wz of map.waterZones || []) {
      c.fillStyle = pal.water;
      if (wz.type === 'fountain') {
        c.beginPath();
        c.ellipse(wz.x + wz.w / 2, wz.y + wz.h / 2, wz.w / 2, wz.h / 2, 0, 0, Math.PI * 2);
        c.fill();
      } else {
        c.fillRect(wz.x, wz.y, wz.w, wz.h);
      }
    }

    // Painterly roads from central plaza to every portal
    const cx = map.width / 2;
    const cy = map.height / 2;
    c.strokeStyle = pal.road;
    c.lineCap = 'round';
    c.lineWidth = 76;
    for (const p of map.portals || []) {
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(p.x + p.w / 2, p.y + p.h / 2);
      c.stroke();
    }
    c.fillStyle = pal.road;
    c.beginPath();
    c.ellipse(cx, cy, 130, 86, 0, 0, Math.PI * 2);
    c.fill();

    // Decorative rocks/trees around corners (keeping center and paths clear)
    for (let i = 0; i < 24; i += 1) {
      const rx = rand() * map.width;
      const ry = rand() * map.height;
      if (Math.hypot(rx - cx, ry - cy) < 230) continue;
      c.fillStyle = 'rgba(0,0,0,0.22)';
      c.beginPath();
      c.ellipse(rx + 4, ry + 8, 22, 12, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = i % 3 === 0 ? pal.rock : pal.alt;
      c.beginPath();
      c.arc(rx, ry, 14 + rand() * 12, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      c.lineWidth = 2;
      c.stroke();
    }

    for (const pier of map.piers || []) {
      c.fillStyle = '#8b5e34';
      c.fillRect(pier.x, pier.y, pier.w, pier.h);
      c.strokeStyle = '#4a2c12';
      c.lineWidth = 3;
      c.strokeRect(pier.x, pier.y, pier.w, pier.h);
    }

    this.terrainCache.set(map.id, off);
    return off;
  }

  addVfx(effect) {
    this.vfx.addVfx(effect);
  }

  addFloatingText(ft) {
    this.vfx.addFloatingText(ft);
  }

  updateCamera(vw, vh, map, localPlayer, dt) {
    // Interiores: escala contain (proporcional a 1600x900) exatamente centralizada no canvas
    if (map.isInterior) {
      const scale = Math.min(vw / map.width, vh / map.height);
      const offsetX = Math.floor((vw - map.width * scale) / 2);
      const offsetY = Math.floor((vh - map.height * scale) / 2);
      this.cam.x = 0;
      this.cam.y = 0;
      this.cam.zoom = scale;
      this.cam.mapId = map.id;
      this.cam.initialized = true;
      this.lastView = { offsetX, offsetY, zoom: scale, scale, camX: 0, camY: 0 };
      return this.lastView;
    }

    const fitZoom = Math.min(vw / map.width, vh / map.height);
    const minPlayZoom = vw <= 820 ? 0.72 : 1.05;
    const zoom = Math.max(fitZoom, minPlayZoom);
    const viewWorldW = vw / zoom;
    const viewWorldH = vh / zoom;

    const targetX = localPlayer ? localPlayer.x : map.width / 2;
    const targetY = localPlayer ? localPlayer.y : map.height / 2;

    const maxCamX = Math.max(0, map.width - viewWorldW);
    const maxCamY = Math.max(0, map.height - viewWorldH);

    const desiredX = maxCamX > 0 ? Math.max(0, Math.min(maxCamX, targetX - viewWorldW / 2)) : 0;
    const desiredY = maxCamY > 0 ? Math.max(0, Math.min(maxCamY, targetY - viewWorldH / 2)) : 0;

    if (!this.cam.initialized || this.cam.mapId !== map.id) {
      this.cam.x = desiredX;
      this.cam.y = desiredY;
      this.cam.mapId = map.id;
      this.cam.initialized = true;
    } else {
      const smooth = Math.min(1, dt * 8.5);
      this.cam.x += (desiredX - this.cam.x) * smooth;
      this.cam.y += (desiredY - this.cam.y) * smooth;
    }

    const offsetX = maxCamX > 0 ? 0 : Math.floor((vw - map.width * zoom) / 2);
    const offsetY = maxCamY > 0 ? 0 : Math.floor((vh - map.height * zoom) / 2);
    this.lastView = { offsetX, offsetY, zoom, scale: zoom, camX: this.cam.x, camY: this.cam.y };
    return this.lastView;
  }

  render({ map, players, npcs, localPlayer, questsList, itemsById, worldAtlas, party, nearNpcId, enemies, projectiles, turrets, zones, myId, sky, devMode, dt, now }) {
    const ctx = this.ctx;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    ctx.fillStyle = map && map.isInterior ? '#0b0d14' : '#0b1120';
    ctx.fillRect(0, 0, vw, vh);

    if (!map) return;

    const view = this.updateCamera(vw, vh, map, localPlayer, dt);
    const shake = this.vfx.getShakeOffset(now);

    ctx.save();
    ctx.translate(view.offsetX + shake.x, view.offsetY + shake.y);
    ctx.scale(view.scale, view.scale);
    ctx.translate(-view.camX, -view.camY);

    // 1. Hand-painted 2.5D backgroundImage OR procedural fallback
    const bgImg = this.getMapImage(map);
    if (bgImg) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bgImg, 0, 0, map.width, map.height);
    } else {
      ctx.drawImage(this.getFallbackTerrainCanvas(map), 0, 0);
    }

    // 1B. Optional realm ambientTint (differentiates future city interiors reusing approved templates)
    if (map.ambientTint && map.ambientTint.color && map.ambientTint.alpha > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.35, Number(map.ambientTint.alpha) || 0.08);
      ctx.fillStyle = map.ambientTint.color;
      ctx.fillRect(0, 0, map.width, map.height);
      ctx.restore();
    }

    // 1C. Subtle golden border framing centered interiors against dark #0b0d14 letterbox
    if (map.isInterior) {
      ctx.save();
      ctx.strokeStyle = 'rgba(200, 162, 83, 0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, map.width - 3, map.height - 3);
      ctx.restore();
    }

    // 2. Living Water, Real-Time Reflections, Fountain Ripples & Animated Props
    this.water.drawWaterZones(ctx, map, sky, now, (zone) => {
      this.drawReflectionsInZone(zone, players, npcs, enemies, now);
    });
    this.water.drawAnimatedProps(ctx, map, sky, now);

    // 3. Living ambient overlays (coastal waves, sapphire crate motes, pirate campfire embers + smoke)
    this.drawLivingMapOverlays(map, sky, now);

    // 4. Portals, zones, Y-sorted world entities (NPCs, turrets, enemies + death fall, players), projectiles, VFX
    this.drawPortals(map, localPlayer, worldAtlas, now);
    this.drawZones(zones, now);
    this.drawDepthSortedEntities({ map, players, npcs, localPlayer, questsList, itemsById, party, nearNpcId, enemies, turrets, myId, dt, now });
    this.vfx.drawProjectiles(ctx, map.id, projectiles, now);
    this.vfx.drawVfx(ctx, map.id, now);
    this.vfx.drawParticles(ctx, map.id, dt, now);
    this.vfx.drawFloatingTexts(ctx, map.id, now);

    // 5. Overhead ambient birds in Porto Valenmar
    if (map.id === 'porto_valenmar') {
      this.drawSeagulls(map, dt, now);
    }

    // 6. Dynamic Sky Atmosphere (DISABLED inside interiors like Taberna Âncora Dourada!)
    if (!map.isInterior) {
      this.drawDynamicSky(map, sky, dt, now);
    }

    // 7. Dynamic Additive Ambient Lighting (lantern halos, tavern hearth/chandeliers, pirate campfire)
    this.drawDynamicAmbientLighting(map, sky, now);

    // 5. F9 / /dev Map Builder World Overlay
    if (devMode && devMode.enabled) {
      this.drawDevWorldOverlay(map, npcs, devMode);
    }

    ctx.restore();

    // 6. Compact Minimap in top-right viewport corner + Offscreen Party Arrows
    this.drawOffscreenPartyArrows(vw, vh, view, players, localPlayer, myId, now);
    this.drawMinimap(vw, map, bgImg, players, npcs, enemies, myId);

    // 7. F9 / /dev Screen HUD Banner
    if (devMode && devMode.enabled) {
      this.drawDevHudBanner(vw, devMode);
    }
  }

  drawReflectionsInZone(zone, players, npcs, enemies, now) {
    const ctx = this.ctx;
    const minX = zone.x - 42;
    const maxX = zone.x + zone.w + 42;
    const minY = zone.y - 95;
    const maxY = zone.y + 42;

    const drawReflected = (ex, ey, renderFn) => {
      if (ex < minX || ex > maxX || ey < minY || ey > maxY) return;
      const distFromEdge = Math.max(0, zone.y - ey);
      const rippleX = Math.sin(now / 320 + ex * 0.05) * 2.6;
      const reflY = zone.y + distFromEdge * 0.35 + 4;

      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.translate(ex + rippleX, reflY);
      ctx.scale(1, -0.75);
      renderFn();
      ctx.restore();
    };

    for (const p of players || []) {
      const anim = this.entityAnim.get(`p:${p.id}`);
      drawReflected(p.x, p.y, () => {
        drawSprite25DCharacter(ctx, p, 0, 0, p.facing, { state: 'idle', time: now }, {
          baseHeight: 72,
          flipX: anim ? anim.flipX : false
        });
      });
    }

    for (const npc of npcs || []) {
      drawReflected(npc.x, npc.y, () => {
        drawPixelNpc(ctx, { ...npc, x: 0, y: 0 }, now, 1.95);
      });
    }

    for (const e of enemies || []) {
      if (!e.alive) continue;
      const anim = this.entityAnim.get(`e:${e.id}`);
      drawReflected(e.x, e.y, () => {
        drawPixelEnemy(ctx, { ...e, x: 0, y: 0 }, 'idle', now, 1.9, 0, {
          flipX: anim ? anim.flipX : false
        });
      });
    }
  }

  drawDynamicAmbientLighting(map, sky, now) {
    const ctx = this.ctx;
    const dec = map.decoracoes || {};
    const skyId = (sky && sky.id) || 1;
    const intensity = map.isInterior ? 1.05 : skyId === 3 ? 1.45 : skyId === 2 ? 1.15 : 0.65;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const lamp of dec.postes || []) {
      const flick = Math.sin(now / 155 + lamp.x * 0.7) * 4;
      const r = (skyId === 3 ? 74 : skyId === 2 ? 58 : 34) + flick;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, r);
      g.addColorStop(0, `rgba(254, 240, 138, ${(0.34 * intensity).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(251, 146, 60, ${(0.18 * intensity).toFixed(3)})`);
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm glowing candle chandeliers & table lanterns inside interiors
    for (const ch of dec.lustres || []) {
      const flick = Math.sin(now / 190 + ch.x * 0.5) * 5;
      const r = 82 + flick;
      const g = ctx.createRadialGradient(ch.x, ch.y, 3, ch.x, ch.y, r);
      g.addColorStop(0, 'rgba(254, 243, 199, 0.34)');
      g.addColorStop(0.5, 'rgba(251, 146, 60, 0.16)');
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ch.x, ch.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Blazing blacksmith forge furnace glow inside Forja & Armaria
    if (dec.fornalha) {
      const fg = dec.fornalha;
      const flick = Math.sin(now / 95) * 12;
      const r = 155 + flick;
      const g = ctx.createRadialGradient(fg.x, fg.y, 8, fg.x, fg.y, r);
      g.addColorStop(0, 'rgba(254, 240, 138, 0.58)');
      g.addColorStop(0.42, 'rgba(249, 115, 22, 0.34)');
      g.addColorStop(1, 'rgba(220, 38, 38, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fg.x, fg.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft glowing apothecary potion bottle halos inside Empório de Lyra
    for (const pg of dec.pocoesGlow || []) {
      const pulse = 0.55 + 0.45 * Math.sin(now / 420 + pg.x);
      const r = 46 + pulse * 14;
      const g = ctx.createRadialGradient(pg.x, pg.y, 2, pg.x, pg.y, r);
      g.addColorStop(0, `${pg.color || '#38bdf8'}55`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pg.x, pg.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Warm sunlit beams through stained-glass windows inside Capitania do Porto
    for (const vt of dec.vitrais || []) {
      const shimmer = 0.85 + 0.15 * Math.sin(now / 700 + vt.x);
      const grad = ctx.createLinearGradient(vt.x, vt.y, vt.x, vt.y + vt.h);
      grad.addColorStop(0, vt.color || 'rgba(254, 243, 199, 0.24)');
      grad.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.save();
      ctx.globalAlpha = shimmer;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(vt.x - vt.w * 0.28, vt.y);
      ctx.lineTo(vt.x + vt.w * 0.28, vt.y);
      ctx.lineTo(vt.x + vt.w * 0.62, vt.y + vt.h);
      ctx.lineTo(vt.x - vt.w * 0.62, vt.y + vt.h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Cozy tavern fireplace hearth glow
    if (dec.lareira) {
      const hr = dec.lareira;
      const flick = Math.sin(now / 110) * 10;
      const r = 135 + flick;
      const g = ctx.createRadialGradient(hr.x, hr.y, 5, hr.x, hr.y, r);
      g.addColorStop(0, 'rgba(254, 240, 138, 0.48)');
      g.addColorStop(0.45, 'rgba(249, 115, 22, 0.28)');
      g.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(hr.x, hr.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (dec.fogueira) {
      const f = dec.fogueira;
      const flick = Math.sin(now / 115) * 6;
      const r = (skyId === 3 ? 120 : skyId === 2 ? 102 : 76) + flick;
      const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, r);
      g.addColorStop(0, `rgba(254, 240, 138, ${(0.36 * intensity).toFixed(3)})`);
      g.addColorStop(0.42, `rgba(249, 115, 22, ${(0.22 * intensity).toFixed(3)})`);
      g.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (map.caixaMisteriosa && skyId >= 2) {
      const box = map.caixaMisteriosa;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const r = 56 + Math.sin(now / 420) * 10;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
      g.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawLivingMapOverlays(map, sky, now) {
    const ctx = this.ctx;
    const dec = map.decoracoes || {};

    // Lantern / torch warm halos
    for (const lamp of dec.postes || []) {
      const flick = Math.sin(now / 150 + lamp.x) * 3;
      const glowR = (sky && sky.id > 1 ? 48 : 26) + flick;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, glowR);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.58)');
      g.addColorStop(0.5, 'rgba(251, 146, 60, 0.22)');
      g.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle floating sapphire-blue particles over the Mysterious Crate on Porto Valenmar's right pier
    if (map.caixaMisteriosa) {
      const box = map.caixaMisteriosa;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const pulse = 0.5 + 0.5 * Math.sin(now / 480);
      const auraR = 38 + pulse * 14;

      const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR);
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
      aura.addColorStop(0.55, 'rgba(29, 78, 216, 0.2)');
      aura.addColorStop(1, 'rgba(29, 78, 216, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 6; i += 1) {
        const t = ((now / 1400 + i * 0.19) % 1);
        const sx = cx + Math.sin(now / 360 + i * 1.9) * 16;
        const sy = cy + 6 - t * 38;
        ctx.fillStyle = `rgba(125, 211, 252, ${(1 - t) * 0.92})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Shimmering coastal waves & sea foam in Cabo dos Naufrágios
    if (map.theme === 'naufragios') {
      ctx.save();
      for (const wv of this.seaWaves) {
        const waveCycle = Math.sin(now / 720 + wv.phase);
        const alpha = 0.16 + 0.24 * Math.max(0, waveCycle);
        const shiftX = Math.cos(now / 1100 + wv.phase) * 10;
        const shiftY = waveCycle * 3.5;

        ctx.strokeStyle = `rgba(224, 242, 254, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(wv.x + shiftX - wv.w / 2, wv.y + shiftY);
        ctx.quadraticCurveTo(wv.x + shiftX, wv.y + shiftY - 4, wv.x + shiftX + wv.w / 2, wv.y + shiftY);
        ctx.stroke();

        // Subtle sunlit foam sparkle dot
        if (waveCycle > 0.65) {
          ctx.fillStyle = `rgba(255, 255, 255, ${((waveCycle - 0.65) * 1.9).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(wv.x + shiftX, wv.y + shiftY - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Forge furnace sparks inside Forja & Armaria
    if (dec.fornalha) {
      const fg = dec.fornalha;
      for (const em of this.embers) {
        const t = ((now + em.phase * 1.1) % 1200) / 1200;
        const ex = fg.x + em.drift * 2.2 * t + Math.sin(now / 140 + em.phase) * 7;
        const ey = fg.y + 10 + t * 52;
        ctx.fillStyle = `rgba(251, 146, 60, ${((1 - t) * 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.4 * (1 - t * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Warm fireplace sparks inside Taberna Âncora Dourada
    if (dec.lareira) {
      const hr = dec.lareira;
      for (const em of this.embers) {
        const t = ((now + em.phase) % 1400) / 1400;
        const ex = hr.x + em.drift * 1.4 * t + Math.sin(now / 170 + em.phase) * 5;
        const ey = hr.y + 8 + t * 34;
        ctx.fillStyle = `rgba(253, 186, 116, ${((1 - t) * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.2 * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Animated pirate campfire glow, rising embers & continuous soft smoke in Cabo dos Naufrágios
    if (dec.fogueira) {
      const f = dec.fogueira;
      const flicker = 0.5 + 0.5 * Math.sin(now / 110);
      const glow = ctx.createRadialGradient(f.x, f.y, 3, f.x, f.y, 76 + flicker * 20);
      glow.addColorStop(0, 'rgba(253, 224, 71, 0.68)');
      glow.addColorStop(0.45, 'rgba(249, 115, 22, 0.34)');
      glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 76 + flicker * 20, 0, Math.PI * 2);
      ctx.fill();

      // Rising soft gray smoke wisps
      for (const sm of this.campfireSmoke) {
        const t = ((now + sm.phase) % 2800) / 2800;
        const sx = f.x + sm.drift * t + Math.sin(now / 380 + sm.phase) * 7;
        const sy = f.y - 14 - t * 82;
        const r = sm.size * (0.65 + t * 1.15);
        const alpha = t < 0.2 ? (t / 0.2) * 0.24 : (1 - t) * 0.3;
        ctx.fillStyle = `rgba(203, 213, 225, ${Math.max(0, alpha).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Bright orange sparks & embers rising
      for (const em of this.embers) {
        const t = ((now + em.phase) % 1300) / 1300;
        const ex = f.x + em.drift * t + Math.sin(now / 180 + em.phase) * 4;
        const ey = f.y - 4 - t * 48;
        ctx.fillStyle = `rgba(253, 186, 116, ${(1 - t).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 2.2 * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawSeagulls(map, dt, now) {
    const ctx = this.ctx;
    ctx.save();
    for (const bird of this.seagulls) {
      bird.x += bird.speed * dt;
      if (bird.x > map.width + 80) {
        bird.x = -80;
        bird.y = 70 + Math.random() * 190;
      }
      const flap = Math.sin(now / 1000 * bird.flapSpeed + bird.phase);
      const wingY = flap * 5.5 * bird.scale;
      const span = 11 * bird.scale;
      const glideY = Math.sin(now / 1300 + bird.phase) * 8;
      const bx = bird.x;
      const by = bird.y + glideY;

      // Faint soft shadow gliding far below
      ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
      ctx.beginPath();
      ctx.ellipse(bx - 16, by + 90, 9 * bird.scale, 3.2 * bird.scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stylized gull V-wing silhouette
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
      ctx.lineWidth = 2.1 * bird.scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - span, by - wingY);
      ctx.quadraticCurveTo(bx - span * 0.42, by - wingY * 0.55 - 3, bx, by);
      ctx.quadraticCurveTo(bx + span * 0.42, by - wingY * 0.55 - 3, bx + span, by - wingY);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPortals(map, localPlayer, worldAtlas, now) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(now / 320);
    const atlasLocs = (worldAtlas && worldAtlas.locais) || [];
    const atlasById = Object.fromEntries(atlasLocs.map((l) => [l.id, l]));
    const DIFF_META = {
      facil: { label: 'Fácil', color: '#4ade80' },
      moderado: { label: 'Moderado', color: '#38bdf8' },
      dificil: { label: 'Difícil', color: '#facc15' },
      muito_dificil: { label: 'Muito Difícil', color: '#f97316' },
      quase_impossivel: { label: 'Quase Impossível', color: '#ef4444' }
    };

    for (const portal of map.portals || []) {
      const cx = portal.x + portal.w / 2;
      const cy = portal.y + portal.h / 2;
      const color = portal.color || '#38bdf8';

      if (portal.type === 'door') {
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 44 + pulse * 10);
        g.addColorStop(0, 'rgba(243, 213, 141, 0.52)');
        g.addColorStop(0.6, 'rgba(243, 213, 141, 0.16)');
        g.addColorStop(1, 'rgba(243, 213, 141, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(26, portal.w * 0.55), Math.max(16, portal.h * 0.55), 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.strokeStyle = `rgba(243, 213, 141, ${(0.55 + pulse * 0.35).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.roundRect(portal.x + 2, portal.y + 2, portal.w - 4, portal.h - 4, 8);
        ctx.stroke();
        ctx.restore();
      } else {
        const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, 58 + pulse * 14);
        aura.addColorStop(0, `${color}cc`);
        aura.addColorStop(0.55, `${color}3a`);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy, 58 + pulse * 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(now / 700);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 22 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(-now / 350);
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const targetLoc = atlasById[portal.targetMapId] || null;
      const diffKey = portal.targetDifficulty || (targetLoc && targetLoc.dificuldade) || null;
      const recLv = portal.recommendedLevel || (targetLoc && targetLoc.nivelRecomendado) || null;
      const routeType = portal.routeType || 'safe';
      const distPlayer = localPlayer ? Math.hypot(localPlayer.x - cx, localPlayer.y - cy) : Infinity;

      // Floating detailed Portal Warning Card when player approaches any non-door exit
      if (portal.type !== 'door' && distPlayer <= 185 && (diffKey || recLv)) {
        const dMeta = DIFF_META[diffKey] || DIFF_META.facil;
        const playerLv = (localPlayer && localPlayer.level) || 1;
        const isDanger = diffKey === 'quase_impossivel' || (recLv && recLv >= playerLv + 3);
        const routeLabel =
          routeType === 'secret'
            ? 'Rota Secreta'
            : routeType === 'shortcut'
              ? 'Atalho Perigoso'
              : (targetLoc && targetLoc.tipo === 'masmorra')
                ? 'Masmorra'
                : 'Estrada';
        const title = (portal.label || (targetLoc && targetLoc.nome) || 'Portal').replace(/^[←→↑↓]\s*/, '');
        const sub = `${routeLabel} · Nv.${recLv || 1} · ${dMeta.label}`;

        ctx.save();
        ctx.font = 'bold 12px "Cinzel", Georgia, serif';
        const w1 = ctx.measureText(title).width;
        ctx.font = 'bold 10.5px "Inter", sans-serif';
        const w2 = ctx.measureText(sub).width;
        const cardW = Math.max(150, Math.max(w1, w2) + 28);
        const cardH = isDanger ? 56 : 42;
        const px = Math.max(10, Math.min(map.width - cardW - 10, cx - cardW / 2));
        const py = portal.y > 70 ? portal.y - cardH - 10 : portal.y + portal.h + 10;

        ctx.fillStyle = 'rgba(11, 15, 26, 0.94)';
        ctx.strokeStyle = isDanger ? '#ef4444' : dMeta.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(px, py, cardW, cardH, 9);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.font = 'bold 12px "Cinzel", Georgia, serif';
        ctx.fillStyle = '#fef3c7';
        ctx.fillText(title, px + cardW / 2, py + 16);

        ctx.font = 'bold 10.5px "Inter", sans-serif';
        ctx.fillStyle = dMeta.color;
        ctx.fillText(sub, px + cardW / 2, py + 32);

        if (isDanger) {
          ctx.font = '800 10px "Inter", sans-serif';
          ctx.fillStyle = '#fca5a5';
          ctx.fillText(`☠ PERIGO ALTO (Recomendado Nv.${recLv || 1}+)`, px + cardW / 2, py + 48);
        }
        ctx.restore();
      } else {
        const text = portal.type === 'door' ? `🚪 ${portal.label || 'Porta'}` : (portal.label || 'Portal');
        ctx.font = 'bold 12px "Cinzel", Georgia, serif';
        const tw = ctx.measureText(text).width + 18;
        const px = Math.max(8, Math.min(map.width - tw - 8, cx - tw / 2));
        const py = portal.y > 40 ? portal.y - 30 : portal.y + portal.h + 8;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.strokeStyle = '#c8a253';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(px, py, tw, 24, 7);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#f3d58d';
        ctx.fillText(text, px + tw / 2, py + 16);
      }
    }
  }

  updateEntityAnim(id, x, y, hp, facing, dt, now, map = null) {
    let rec = this.entityAnim.get(id);
    if (!rec) {
      rec = {
        prevX: x,
        prevY: y,
        walkPhase: 0,
        moving: 0,
        visualHp: hp,
        lastHp: hp,
        hitFlashUntil: 0,
        lastDustAt: 0,
        flipX: false
      };
      this.entityAnim.set(id, rec);
    }

    const dx = x - rec.prevX;
    const dy = y - rec.prevY;
    const dist = Math.hypot(dx, dy);

    if (dist > 0.25) {
      rec.walkPhase += dt * 12.5;
      rec.moving = Math.min(1, rec.moving + dt * 10);
      if (Math.abs(dx) > 0.2) {
        rec.flipX = dx < 0;
      }
      if (map && now - rec.lastDustAt >= 210) {
        rec.lastDustAt = now;
        this.vfx.spawnFootDust(map.id, x, y, map.theme === 'naufragios');
      }
    } else {
      rec.moving = Math.max(0, rec.moving - dt * 8);
      if (typeof facing === 'number' && Math.abs(Math.cos(facing)) > 0.25) {
        rec.flipX = Math.cos(facing) < 0;
      }
    }

    if (hp < rec.lastHp - 0.1) {
      rec.hitFlashUntil = now + 220;
    }
    rec.lastHp = hp;
    rec.prevX = x;
    rec.prevY = y;
    rec.visualHp += (hp - rec.visualHp) * Math.min(1, dt * 10);
    rec.hitFlash = rec.hitFlashUntil > now ? (rec.hitFlashUntil - now) / 220 : 0;
    return rec;
  }

  drawDepthSortedEntities({ map, players, npcs, localPlayer, questsList, itemsById, party, nearNpcId, enemies, turrets, myId, dt, now }) {
    const ctx = this.ctx;
    const sorted = [];

    // Track enemy deaths for 450ms fall + smoke + XP/gold sparkle dissipation
    for (const e of enemies || []) {
      const prevAlive = this.enemyAliveState.get(e.id);
      if (prevAlive === true && !e.alive) {
        const lower = (e.nome || '').toLowerCase();
        const isBoss = lower.includes('capitão') || lower.includes('capitao');
        this.deathAnims.set(e.id, { enemy: { ...e }, startedAt: now, duration: 450, isBoss });
        this.vfx.spawnDeathBurst(map.id, e.x, e.y, isBoss);
      }
      this.enemyAliveState.set(e.id, Boolean(e.alive));

      if (!e.alive) {
        const dying = this.deathAnims.get(e.id);
        if (dying && now - dying.startedAt < dying.duration) {
          sorted.push({
            kind: 'dyingEnemy',
            y: dying.enemy.y,
            data: dying.enemy,
            deathProgress: (now - dying.startedAt) / dying.duration
          });
        } else {
          if (dying) this.deathAnims.delete(e.id);
          ctx.save();
          ctx.globalAlpha = 0.52;
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 11px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${e.nome} (${(e.respawnMs / 1000).toFixed(1)}s)`, e.x, e.y);
          ctx.restore();
        }
      } else {
        if (this.deathAnims.has(e.id)) this.deathAnims.delete(e.id);
        sorted.push({ kind: 'enemy', y: e.y, data: e });
      }
    }

    for (const npc of npcs || []) {
      sorted.push({ kind: 'npc', y: npc.y, data: npc });
    }
    for (const t of turrets || []) {
      sorted.push({ kind: 'turret', y: t.y, data: t });
    }
    for (const p of players || []) {
      sorted.push({ kind: 'player', y: p.y, data: p });
    }

    // Y-sorting: entities with larger Y (lower on screen) render in front
    sorted.sort((a, b) => a.y - b.y);

    for (const item of sorted) {
      if (item.kind === 'player') {
        this.drawSinglePlayer(item.data, itemsById, localPlayer, myId, dt, now, map);
      } else if (item.kind === 'npc') {
        this.drawSingleNpc(item.data, localPlayer, questsList, nearNpcId, now);
      } else if (item.kind === 'enemy') {
        this.drawSingleEnemy(item.data, dt, now, map);
      } else if (item.kind === 'dyingEnemy') {
        const animRec = this.entityAnim.get(`e:${item.data.id}`);
        drawPixelEnemy(ctx, item.data, 'idle', now, 1.9, Math.max(0, 1 - item.deathProgress * 3), {
          flipX: animRec ? animRec.flipX : false,
          deathProgress: item.deathProgress
        });
      } else if (item.kind === 'turret') {
        this.drawSingleTurret(item.data, now);
      }
    }
  }

  drawSinglePlayer(p, itemsById, localPlayer, myId, dt, now, map) {
    const ctx = this.ctx;
    const anim = this.updateEntityAnim(`p:${p.id}`, p.x, p.y, p.hp, p.facing, dt, now, map);
    const mainItem = p.equipment?.arma && itemsById ? itemsById[p.equipment.arma] : null;
    const offItem = p.equipment?.secundaria && itemsById ? itemsById[p.equipment.secundaria] : null;
    const isAttacking = p.swingMs > 0;
    const actionState = p.actionKind === 'cast' ? 'cast' : 'attack';
    const animState = p.downed ? 'idle' : isAttacking ? actionState : anim.moving > 0.08 ? 'walk' : 'idle';
    const attackProgress = isAttacking ? Math.max(0, Math.min(1, 1 - p.swingMs / 280)) : 0;
    const isPartyAlly = Boolean(localPlayer && localPlayer.partyId && p.id !== myId && p.partyId === localPlayer.partyId);
    const activeAimAngle = isAttacking && typeof p.aimAngle === 'number' ? p.aimAngle : p.facing;

    // Soft turquoise ring under party teammates' feet
    if (isPartyAlly && !p.dead) {
      const pulse = 0.6 + 0.3 * Math.sin(now / 300);
      ctx.save();
      ctx.strokeStyle = p.downed ? `rgba(239, 68, 68, ${pulse})` : `rgba(34, 211, 238, ${pulse})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 1, 26, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Flip cleanly toward aimAngle during attack/cast, or movement direction when walking
    let flipX = anim.flipX;
    if (isAttacking && typeof activeAimAngle === 'number' && Math.abs(Math.cos(activeAimAngle)) > 0.12) {
      flipX = Math.cos(activeAimAngle) < 0;
    }

    const baseHeight = 72;
    const spriteH = baseHeight * getRaceScale(p.raceId);

    drawSprite25DCharacter(ctx, p, p.x, p.y, activeAimAngle, {
      state: animState,
      time: now,
      walkPhase: anim.walkPhase,
      attackProgress,
      hitFlash: anim.hitFlash,
      deathProgress: p.downed ? 0.55 : 0
    }, {
      baseHeight,
      flipX,
      aimAngle: activeAimAngle,
      isSelf: p.id === myId,
      buffed: Boolean(p.buffed),
      weaponId: p.equipment?.arma || null,
      weaponType: mainItem?.weaponType || null,
      offhandType: offItem?.weaponType || null
    });

    const labelY = p.y - spriteH - 12;
    ctx.font = 'bold 12px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
    const tag = `${isPartyAlly ? '★ ' : ''}${p.name} [Nv.${p.level}]`;
    ctx.strokeText(tag, p.x, labelY);
    ctx.fillStyle = p.id === myId ? '#f3d58d' : isPartyAlly ? '#67e8f9' : '#f8fafc';
    ctx.fillText(tag, p.x, labelY);

    const hpPct = Math.max(0, Math.min(1, anim.visualHp / Math.max(1, p.maxHp)));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(p.x - 22, labelY + 5, 44, 5.5);
    ctx.fillStyle = p.id === myId ? '#22c55e' : isPartyAlly ? '#22d3ee' : '#38bdf8';
    ctx.fillRect(p.x - 21, labelY + 6, 42 * hpPct, 3.5);

    // Downed SOS countdown bar (15s)
    if (p.downed) {
      const remPct = Math.max(0, Math.min(1, (p.downedMs || 0) / 15000));
      const sec = ((p.downedMs || 0) / 1000).toFixed(1);
      ctx.save();
      ctx.font = '900 11px "Inter", sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.strokeText(`🆘 SOCORRO (${sec}s)`, p.x, labelY - 16);
      ctx.fillText(`🆘 SOCORRO (${sec}s)`, p.x, labelY - 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(p.x - 28, labelY - 11, 56, 6);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(p.x - 27, labelY - 10, 54 * remPct, 4);
      ctx.restore();
    }

    // Active revive channel progress bar (~2s)
    if (p.reviveProgress > 0) {
      ctx.save();
      ctx.font = '800 10.5px "Inter", sans-serif';
      ctx.fillStyle = '#67e8f9';
      ctx.strokeText('REVIVENDO...', p.x, labelY - 16);
      ctx.fillText('REVIVENDO...', p.x, labelY - 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(p.x - 28, labelY - 11, 56, 6);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(p.x - 27, labelY - 10, 54 * Math.min(1, p.reviveProgress), 4);
      ctx.restore();
    }
  }

  drawOffscreenPartyArrows(vw, vh, view, players, localPlayer, myId, now) {
    if (!localPlayer || !localPlayer.partyId || !view) return;
    const ctx = this.ctx;
    const scale = view.scale || view.zoom || 1;
    const pad = 34;

    for (const p of players || []) {
      if (p.id === myId || p.partyId !== localPlayer.partyId) continue;
      const sx = (p.x - view.camX) * scale + view.offsetX;
      const sy = (p.y - view.camY) * scale + view.offsetY;
      if (sx >= 16 && sx <= vw - 16 && sy >= 16 && sy <= vh - 16) continue;

      const cx = vw / 2;
      const cy = vh / 2;
      const ang = Math.atan2(sy - cy, sx - cx);
      const ax = Math.max(pad, Math.min(vw - pad, sx));
      const ay = Math.max(pad + 56, Math.min(vh - pad - 56, sy));
      const col = p.downed ? '#ef4444' : '#22d3ee';
      const pulse = p.downed ? 0.65 + 0.35 * Math.sin(now / 150) : 0.9;

      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.translate(ax, ay);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.strokeStyle = '#0b1120';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = 'bold 10.5px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.downed ? '#fca5a5' : '#cffafe';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.lineWidth = 3;
      const label = p.downed ? `🆘 ${p.name}` : p.name;
      ctx.strokeText(label, ax, ay + 20);
      ctx.fillText(label, ax, ay + 20);
      ctx.restore();
    }
  }

  getNpcMarker(npc, localPlayer, questsList) {
    if (npc.role === 'board') {
      return { symbol: '!', color: '#facc15', kind: 'available' };
    }
    if (npc.opensAtlas || npc.role === 'atlas') {
      return { symbol: '✦', color: '#38bdf8', kind: 'shop' };
    }
    if (npc.role === 'shop' && !(npc.questIds && npc.questIds.length)) {
      return { symbol: '$', color: '#fde047', kind: 'shop' };
    }
    if (!localPlayer || !Array.isArray(questsList)) {
      return npc.role === 'shop' ? { symbol: '$', color: '#fde047', kind: 'shop' } : null;
    }

    const q = localPlayer.quests || { active: {}, completed: [] };
    const npcQuests = questsList
      .filter((item) => item.npcId === npc.id || item.boardNpcId === npc.id)
      .sort((a, b) => (a.category === 'main' ? 0 : 1) - (b.category === 'main' ? 0 : 1));

    const isReady = (quest) => {
      const entry = q.active && q.active[quest.id];
      if (!entry) return false;
      return (quest.objetivos || []).every((obj) => {
        if (obj.tipo === 'item') {
          const count = (localPlayer.inventory || []).filter((id) => id === obj.itemId).length;
          return count >= obj.required;
        }
        return ((entry.progress && entry.progress[obj.id]) || 0) >= obj.required;
      });
    };

    // ? Gold (Main ready) / ? Cyan (Side ready)
    for (const quest of npcQuests) {
      if (q.active && q.active[quest.id] && isReady(quest)) {
        const isMain = quest.category === 'main';
        return { symbol: '?', color: isMain ? '#facc15' : '#38bdf8', kind: 'turnin' };
      }
    }
    // ! Gold (Main available) / ! Cyan (Side available)
    for (const quest of npcQuests) {
      const completed = !quest.repeatable && (q.completed || []).includes(quest.id);
      const active = Boolean(q.active && q.active[quest.id]);
      const prereq = quest.prerequisiteQuestId || quest.prereqQuestId || null;
      const prereqOk = !prereq || (q.completed || []).includes(prereq);
      if (!completed && !active && prereqOk) {
        const isMain = quest.category === 'main';
        return { symbol: '!', color: isMain ? '#facc15' : '#38bdf8', kind: 'available' };
      }
    }
    for (const quest of npcQuests) {
      if (q.active && q.active[quest.id]) {
        return { symbol: '?', color: '#94a3b8', kind: 'active' };
      }
    }
    if (npc.role === 'shop') {
      return { symbol: '$', color: '#fde047', kind: 'shop' };
    }
    return null;
  }

  drawSingleNpc(npc, localPlayer, questsList, nearNpcId, now) {
    const ctx = this.ctx;
    const isNear = nearNpcId === npc.id;
    const bob = Math.sin(now / 320 + npc.x) * 2.5;

    if (isNear) {
      ctx.save();
      ctx.strokeStyle = 'rgba(243, 213, 141, 0.92)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y, 28, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const isProp = Boolean(npc.isPropOnly || npc.isObject);
    if (isProp) {
      // Interactive prop-only object: subtle glowing highlight only (no humanoid sprite)
      const pulse = 0.5 + 0.5 * Math.sin(now / 360);
      const auraR = (isNear ? 42 : 30) + pulse * 8;
      const aura = ctx.createRadialGradient(npc.x, npc.y - 12, 4, npc.x, npc.y - 12, auraR);
      aura.addColorStop(0, `${npc.cor || '#facc15'}${isNear ? '88' : '52'}`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(npc.x, npc.y - 12, auraR, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawPixelNpc(ctx, npc, now, 1.95);
    }

    const labelOffset = isProp ? 34 : 72;
    ctx.font = 'bold 12px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
    ctx.strokeText(npc.nome, npc.x, npc.y - labelOffset);
    ctx.fillStyle = '#f3d58d';
    ctx.fillText(npc.nome, npc.x, npc.y - labelOffset);

    const marker = this.getNpcMarker(npc, localPlayer, questsList);
    if (marker) {
      const my = npc.y - (labelOffset + 20) + (marker.kind === 'active' ? 0 : bob);
      ctx.save();
      ctx.fillStyle = 'rgba(11, 17, 32, 0.92)';
      ctx.strokeStyle = marker.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(npc.x, my, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.font = '900 14px "Cinzel", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = marker.color;
      ctx.fillText(marker.symbol, npc.x, my + 1);
      ctx.restore();
    }
  }

  drawSingleEnemy(e, dt, now, map) {
    const ctx = this.ctx;
    const anim = this.updateEntityAnim(`e:${e.id}`, e.x, e.y, e.hp, e.facing, dt, now, map);
    const lower = (e.nome || '').toLowerCase();
    const isBoss = Boolean(e.isBoss || lower.includes('capitão') || lower.includes('capitao'));
    const animState = anim.moving > 0.08 ? 'walk' : 'idle';

    if (isBoss || e.enraged) {
      const pulse = 0.5 + 0.5 * Math.sin(now / (e.enraged ? 140 : 260));
      const aura = ctx.createRadialGradient(e.x, e.y, 8, e.x, e.y, (e.enraged ? 54 : 44) + pulse * 10);
      aura.addColorStop(0, e.enraged ? 'rgba(239, 68, 68, 0.72)' : 'rgba(225, 29, 72, 0.52)');
      aura.addColorStop(1, 'rgba(225, 29, 72, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(e.x, e.y, 44 + pulse * 8, 0, Math.PI * 2);
      ctx.fill();
    }

    drawPixelEnemy(ctx, e, animState, now, 1.9, anim.hitFlash, {
      walkPhase: anim.walkPhase,
      flipX: anim.flipX
    });

    if (e.rooted) {
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, isBoss ? 28 : 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.stunned) {
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(e.x, e.y - (isBoss ? 78 : 64), 14, 4.5, Math.sin(now / 120) * 0.25, 0, Math.PI * 2);
      ctx.stroke();
    }

    const labelY = e.y - (isBoss ? 86 : 70);
    ctx.font = isBoss ? '800 12px "Cinzel", Georgia, serif' : 'bold 11px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.strokeText(isBoss ? `★ ${e.nome}` : e.nome, e.x, labelY);
    ctx.fillStyle = isBoss ? '#fde047' : '#fecaca';
    ctx.fillText(isBoss ? `★ ${e.nome}` : e.nome, e.x, labelY);

    const barW = isBoss ? 64 : 44;
    const hpPct = Math.max(0, Math.min(1, anim.visualHp / Math.max(1, e.maxHp)));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.8)';
    ctx.fillRect(e.x - barW / 2, labelY + 4, barW, 5.5);
    ctx.fillStyle = isBoss ? '#e11d48' : '#ef4444';
    ctx.fillRect(e.x - barW / 2 + 1, labelY + 5, (barW - 2) * hpPct, 3.5);
  }

  drawSingleTurret(t, now) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(now / 180);
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 24 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c8a253';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.rotate(now / 280);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();

    const pct = Math.max(0, Math.min(1, t.remainingMs / 6000));
    ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
    ctx.fillRect(t.x - 16, t.y - 22, 32, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(t.x - 16, t.y - 22, 32 * pct, 4);
  }

  drawZones(zones, now) {
    const ctx = this.ctx;
    for (const z of zones || []) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      ctx.save();
      ctx.translate(z.x, z.y);
      if (z.kind === 'curse') {
        ctx.fillStyle = 'rgba(109, 40, 217, 0.26)';
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.55 + pulse * 0.35})`;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, now / 600, now / 600 + Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(22, 163, 74, 0.24)';
        ctx.beginPath();
        ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i += 1) {
          const ang = (i * Math.PI) / 3 + Math.sin(now / 300) * 0.1;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * z.radius * 0.9, Math.sin(ang) * z.radius * 0.9);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  drawDynamicSky(map, sky, dt, now) {
    const ctx = this.ctx;
    const skyId = (sky && sky.id) || 1;
    const w = map.width;
    const h = map.height;

    if (skyId === 1) {
      const sun = ctx.createRadialGradient(w * 0.85, 0, 40, w * 0.85, 0, 820);
      sun.addColorStop(0, 'rgba(255, 245, 200, 0.18)');
      sun.addColorStop(1, 'rgba(255, 245, 200, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(11, 23, 42, 0.08)';
      for (let i = 0; i < 4; i += 1) {
        const cx = ((now * 0.018 + i * 440) % (w + 460)) - 230;
        const cy = 120 + i * 185;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 220, 62, 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (skyId === 2) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.36)';
      ctx.fillRect(0, 0, w, h);
      for (const ash of this.ashParticles) {
        ash.x += ash.vx * dt;
        ash.y += ash.vy * dt;
        if (ash.x < -10) ash.x = w + 10;
        if (ash.y > h + 10) ash.y = -10;
        ctx.fillStyle = `rgba(203, 213, 225, ${ash.alpha})`;
        ctx.beginPath();
        ctx.arc(ash.x, ash.y, ash.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    ctx.fillStyle = 'rgba(7, 13, 28, 0.54)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const drop of this.rainDrops) {
      drop.x -= drop.speed * 0.26 * dt;
      drop.y += drop.speed * dt;
      if (drop.y > h) {
        drop.y = -drop.len;
        drop.x = Math.random() * (w + 220);
      }
      if (drop.x < -20) drop.x = w + 40;
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.len * 0.26, drop.y + drop.len);
    }
    ctx.stroke();

    if (now >= this.nextLightningAt) {
      this.lightningAlpha = 0.68 + Math.random() * 0.25;
      this.lightningBolt = this.generateLightningBolt(220 + Math.random() * (w - 440));
      this.nextLightningAt = now + 2600 + Math.random() * 4400;
    }

    if (this.lightningAlpha > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${this.lightningAlpha * 0.68})`;
      ctx.fillRect(0, 0, w, h);

      if (this.lightningBolt && this.lightningAlpha > 0.35) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${this.lightningAlpha})`;
        ctx.lineWidth = 3.2;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        this.lightningBolt.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
      }
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.5);
    }
  }

  // ================= F9 / /dev MAP BUILDER OVERLAY =================
  drawDevWorldOverlay(map, npcs, devMode) {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = 'bold 11px monospace';

    // Water Zones (translucent blue in F9 / /dev mode)
    for (const wz of map.waterZones || []) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      if (wz.type === 'fountain') {
        ctx.beginPath();
        ctx.ellipse(wz.x + wz.w / 2, wz.y + wz.h / 2, wz.w / 2, wz.h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(wz.x, wz.y, wz.w, wz.h);
        ctx.strokeRect(wz.x, wz.y, wz.w, wz.h);
      }
      ctx.setLineDash([]);
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(`WATER: ${wz.label || wz.type || 'sea'} (${wz.x},${wz.y},${wz.w}x${wz.h})`, wz.x + 6, wz.y + 15);
      ctx.restore();
    }

    // Animated Props (purple dashed box in F9 / /dev mode for easy placement)
    for (const pr of map.animatedProps || []) {
      ctx.save();
      ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(pr.x, pr.y, pr.w || 60, pr.h || 60);
      ctx.strokeRect(pr.x, pr.y, pr.w || 60, pr.h || 60);
      ctx.setLineDash([]);
      ctx.fillStyle = '#e9d5ff';
      ctx.fillText(`PROP: ${pr.id} (${pr.x},${pr.y})`, pr.x + 4, pr.y - 5);
      ctx.restore();
    }

    // Colliders (red translucent)
    for (const col of map.colliders || []) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.fillRect(col.x, col.y, col.w, col.h);
      ctx.strokeRect(col.x, col.y, col.w, col.h);
      if (col.label) {
        ctx.fillStyle = '#fee2e2';
        ctx.fillText(col.label, col.x + 6, col.y + 15);
      }
    }

    // Portals (cyan)
    for (const p of map.portals || []) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.3)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeRect(p.x, p.y, p.w, p.h);
    }

    // NPCs (yellow)
    for (const n of npcs || []) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(`${n.id} (${n.x},${n.y})`, n.x - 36, n.y + 30);
    }

    // Enemy spawns (orange)
    for (const sp of map.spawns || []) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fed7aa';
      ctx.fillText(`${sp.enemyId} (${sp.x},${sp.y})`, sp.x - 40, sp.y + 28);
    }

    // Active drag rectangle
    if (devMode.dragRect) {
      const r = devMode.dragRect;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.32)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = '#dcfce7';
      ctx.fillText(`{ x:${r.x}, y:${r.y}, w:${r.w}, h:${r.h} }`, r.x + 6, r.y - 6);
    }

    ctx.restore();
  }

  drawDevHudBanner(vw, devMode) {
    const ctx = this.ctx;
    const text = `DEV [F9] | Cursor: (${devMode.cursorX}, ${devMode.cursorY}) | Arraste no mapa p/ copiar collider JSON${devMode.lastCopied ? ' | Copiado!' : ''}`;
    ctx.save();
    ctx.font = '700 12px monospace';
    const w = Math.min(vw - 24, ctx.measureText(text).width + 24);
    const x = Math.floor((vw - w) / 2);
    const y = window.innerHeight - 36;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#86efac';
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w / 2, y + 17);
    ctx.restore();
  }

  drawMinimap(vw, map, bgImg, players, npcs, enemies, myId) {
    const ctx = this.ctx;
    const isMobile = vw <= 820;
    const mw = isMobile ? 116 : 156;
    const mh = Math.round(mw * (map.height / map.width));
    const mx = vw - mw - 10;
    const my = 10;
    const sx = mw / map.width;
    const sy = mh / map.height;

    ctx.save();
    ctx.translate(mx, my);

    ctx.fillStyle = 'rgba(11, 17, 32, 0.9)';
    ctx.beginPath();
    ctx.roundRect(-2, -2, mw + 4, mh + 17, 10);
    ctx.fill();
    ctx.strokeStyle = '#c8a253';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, mw, mh, 7);
    ctx.clip();

    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, mw, mh);
      ctx.fillStyle = 'rgba(11, 17, 32, 0.25)';
      ctx.fillRect(0, 0, mw, mh);
    } else {
      ctx.fillStyle = map.theme === 'naufragios' ? '#6c634d' : '#325d33';
      ctx.fillRect(0, 0, mw, mh);
    }

    for (const portal of map.portals || []) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc((portal.x + portal.w / 2) * sx, (portal.y + portal.h / 2) * sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const npc of npcs || []) {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(npc.x * sx, npc.y * sy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of enemies || []) {
      if (!e.alive) continue;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(e.x * sx, e.y * sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of players || []) {
      const isMe = p.id === myId;
      ctx.fillStyle = isMe ? '#22c55e' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(p.x * sx, p.y * sy, isMe ? 3.6 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (isMe) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.font = '700 9px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3d58d';
    ctx.fillText(map.nome, mw / 2, mh + 11);

    ctx.restore();
  }
}
