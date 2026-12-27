export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.lightningAlpha = 0;
    this.nextLightningAt = performance.now() + 2600;
    this.activeVfx = [];
    this.floatingTexts = [];
    this.rainDrops = Array.from({ length: 115 }, () => ({
      x: Math.random() * 800,
      y: Math.random() * 460,
      len: 10 + Math.random() * 14,
      speed: 360 + Math.random() * 180
    }));

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  triggerLightningFlash() {
    this.lightningAlpha = 0.72;
  }

  addVfx(effect) {
    this.activeVfx.push({
      ...effect,
      createdAt: performance.now(),
      duration: effect.type === 'explosion' ? 420 : effect.type === 'dash' ? 280 : 320
    });
  }

  addFloatingText(ft) {
    this.floatingTexts.push({
      ...ft,
      createdAt: performance.now(),
      duration: ft.kind === 'levelup' ? 1500 : 900
    });
  }

  render({ map, players, enemies, projectiles, turrets, zones, myId, sky, dt, now }) {
    const ctx = this.ctx;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    ctx.fillStyle = '#060e16';
    ctx.fillRect(0, 0, vw, vh);

    if (!map) return;

    const scale = Math.min(vw / map.width, vh / map.height);
    const offsetX = Math.floor((vw - map.width * scale) / 2);
    const offsetY = Math.floor((vh - map.height * scale) / 2);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(0, 0, map.width, map.height);
    ctx.clip();

    if (map.theme === 'naufragios') {
      this.drawCaboDosNaufragios(map, now);
    } else {
      this.drawPortoValenmar(map, sky, now);
    }

    this.drawPortals(map, now);
    this.drawZones(zones, now);
    this.drawTurrets(turrets, now);
    this.drawEnemies(enemies, now);
    this.drawPlayers(players, myId, now);
    this.drawProjectiles(projectiles);
    this.drawVfx(map.id, now);
    this.drawFloatingTexts(map.id, now);
    this.drawDynamicSky(map, sky, dt, now);

    ctx.strokeStyle = 'rgba(234, 185, 103, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, map.width - 2, map.height - 2);

    ctx.restore();
  }

  drawPortoValenmar(map, sky, now) {
    const ctx = this.ctx;
    const w = map.width;
    const h = map.height;

    const grassGrad = ctx.createLinearGradient(0, 0, 0, map.grassEndY);
    grassGrad.addColorStop(0, '#366832');
    grassGrad.addColorStop(0.65, '#4b8440');
    grassGrad.addColorStop(1, '#5e9649');
    ctx.fillStyle = grassGrad;
    ctx.fillRect(0, 0, w, map.grassEndY);

    ctx.fillStyle = 'rgba(182, 150, 104, 0.52)';
    ctx.beginPath();
    ctx.roundRect(354, 105, 92, 210, 22);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(410, 206, 390, 48, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(26, 62, 26, 0.34)';
    ctx.lineWidth = 2;
    for (let gx = 36; gx < w - 24; gx += 62) {
      for (let gy = 36; gy < map.grassEndY - 20; gy += 52) {
        if ((gx > 345 && gx < 455 && gy > 100) || (gx > 410 && gy > 195 && gy < 262)) continue;
        const off = ((gx * 7 + gy * 11) % 17) - 8;
        ctx.beginPath();
        ctx.moveTo(gx + off, gy);
        ctx.lineTo(gx + off - 3, gy - 6);
        ctx.moveTo(gx + off + 3, gy);
        ctx.lineTo(gx + off + 5, gy - 5);
        ctx.stroke();
      }
    }

    const sandGrad = ctx.createLinearGradient(0, map.grassEndY - 6, 0, map.seaStartY + 8);
    sandGrad.addColorStop(0, '#b59a63');
    sandGrad.addColorStop(0.55, '#d9c28a');
    sandGrad.addColorStop(1, '#a79672');
    ctx.fillStyle = sandGrad;
    ctx.fillRect(0, map.grassEndY - 4, w, map.seaStartY - map.grassEndY + 10);

    this.drawSea(w, h, map.seaStartY, now, '#16658a', '#0f4c75', '#082c47');

    const dec = map.decoracoes || {};
    if (dec.barco) {
      const b = dec.barco;
      const bob = Math.sin(now / 700) * 2.5;
      ctx.save();
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2 + bob);
      ctx.fillStyle = '#6b4226';
      ctx.beginPath();
      ctx.ellipse(0, 0, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3f2513';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(-18, -8, 6, 16);
      ctx.fillRect(10, -8, 6, 16);
      ctx.restore();
    }

    for (const pier of map.piers || []) {
      ctx.fillStyle = 'rgba(3, 12, 24, 0.35)';
      ctx.fillRect(pier.x + 5, pier.y + 8, pier.w, pier.h);
      ctx.fillStyle = '#8b5e34';
      ctx.fillRect(pier.x, pier.y, pier.w, pier.h);
      ctx.strokeStyle = 'rgba(52, 31, 14, 0.65)';
      ctx.lineWidth = 1.5;
      for (let py = pier.y + 10; py < pier.y + pier.h; py += 11) {
        ctx.beginPath();
        ctx.moveTo(pier.x, py);
        ctx.lineTo(pier.x + pier.w, py);
        ctx.stroke();
      }
      ctx.strokeStyle = '#4a2c12';
      ctx.lineWidth = 3;
      ctx.strokeRect(pier.x, pier.y, pier.w, pier.h);
      for (const px of [pier.x + 6, pier.x + pier.w - 6]) {
        for (let py = pier.y + 8; py <= pier.y + pier.h - 6; py += 40) {
          ctx.fillStyle = '#4a2c12';
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#a47548';
          ctx.beginPath();
          ctx.arc(px - 1, py - 1, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    for (const bush of dec.arbustos || []) {
      ctx.fillStyle = '#254e28';
      ctx.beginPath();
      ctx.arc(bush.x, bush.y, bush.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#387639';
      ctx.beginPath();
      ctx.arc(bush.x - 4, bush.y - 4, bush.r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const rock of dec.pedras || []) {
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.25, rock.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const barrel of dec.barris || []) {
      ctx.fillStyle = '#7c4a21';
      ctx.beginPath();
      ctx.arc(barrel.x, barrel.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3e2410';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const lamp of dec.postes || []) {
      const glowR = sky && sky.id > 1 ? 34 : 18;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, glowR);
      g.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
      g.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (map.caixaMisteriosa) {
      const box = map.caixaMisteriosa;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const pulse = 0.5 + 0.5 * Math.sin(now / 520);
      const auraR = 28 + pulse * 10;

      const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, auraR);
      aura.addColorStop(0, 'rgba(56, 189, 248, 0.56)');
      aura.addColorStop(0.55, 'rgba(29, 78, 216, 0.26)');
      aura.addColorStop(1, 'rgba(29, 78, 216, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#3b281c';
      ctx.fillRect(box.x, box.y, box.w, box.h);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      ctx.strokeStyle = `rgba(125, 211, 252, ${0.55 + pulse * 0.45})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(box.x + 5, cy);
      ctx.lineTo(box.x + box.w - 5, cy);
      ctx.moveTo(cx, box.y + 5);
      ctx.lineTo(cx, box.y + box.h - 5);
      ctx.stroke();

      const sparkOffset = (now / 36) % 14;
      ctx.fillStyle = `rgba(125, 211, 252, ${1 - sparkOffset / 14})`;
      ctx.beginPath();
      ctx.arc(cx + Math.sin(now / 300) * 6, box.y - 4 - sparkOffset, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawCaboDosNaufragios(map, now) {
    const ctx = this.ctx;
    const w = map.width;
    const h = map.height;
    const dec = map.decoracoes || {};

    const ridgeGrad = ctx.createLinearGradient(0, 0, 0, map.grassEndY);
    ridgeGrad.addColorStop(0, '#3c454f');
    ridgeGrad.addColorStop(1, '#585f56');
    ctx.fillStyle = ridgeGrad;
    ctx.fillRect(0, 0, w, map.grassEndY);

    const beachGrad = ctx.createLinearGradient(0, map.grassEndY, 0, map.seaStartY);
    beachGrad.addColorStop(0, '#8f846b');
    beachGrad.addColorStop(0.55, '#b6a47c');
    beachGrad.addColorStop(1, '#8c8167');
    ctx.fillStyle = beachGrad;
    ctx.fillRect(0, map.grassEndY, w, map.seaStartY - map.grassEndY + 6);

    for (const plank of dec.tabuas || []) {
      ctx.save();
      ctx.translate(plank.x, plank.y);
      ctx.rotate(plank.angle || 0);
      ctx.fillStyle = '#5c4028';
      ctx.fillRect(-16, -3, 32, 6);
      ctx.restore();
    }

    this.drawSea(w, h, map.seaStartY, now, '#134e6f', '#0c3754', '#061d30');

    for (const reef of dec.recifes || []) {
      ctx.save();
      ctx.translate(reef.x, reef.y);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, reef.rx + 8, reef.ry + 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(0, 0, reef.rx, reef.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, reef.rx * 0.85, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    for (const rock of dec.rochedos || []) {
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(rock.x, rock.y, rock.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#7c8b9e';
      ctx.beginPath();
      ctx.arc(rock.x - rock.r * 0.25, rock.y - rock.r * 0.25, rock.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const wreck of dec.destrocos || []) {
      const cx = wreck.x + wreck.w / 2;
      const cy = wreck.y + wreck.h / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(wreck.angle || 0);

      ctx.fillStyle = '#5a3921';
      ctx.beginPath();
      ctx.moveTo(-wreck.w / 2, -wreck.h / 2 + 4);
      ctx.lineTo(wreck.w / 2 - 8, -wreck.h / 2);
      ctx.lineTo(wreck.w / 2, 0);
      ctx.lineTo(wreck.w / 2 - 12, wreck.h / 2);
      ctx.lineTo(-wreck.w / 2 + 4, wreck.h / 2 - 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#2d1a0d';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.strokeStyle = '#7c5132';
      ctx.lineWidth = 2;
      for (let rx = -wreck.w / 2 + 12; rx < wreck.w / 2 - 12; rx += 14) {
        ctx.beginPath();
        ctx.moveTo(rx, -wreck.h / 2 + 4);
        ctx.lineTo(rx, wreck.h / 2 - 4);
        ctx.stroke();
      }

      if (wreck.mastro) {
        ctx.strokeStyle = '#3b2414';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(14, -22);
        ctx.stroke();

        ctx.fillStyle = 'rgba(226, 219, 198, 0.72)';
        ctx.beginPath();
        ctx.moveTo(14, -22);
        ctx.lineTo(28, -10);
        ctx.lineTo(4, -6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    if (dec.fogueira) {
      const f = dec.fogueira;
      const flicker = 0.5 + 0.5 * Math.sin(now / 120);
      const glow = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, 34 + flicker * 8);
      glow.addColorStop(0, 'rgba(251, 146, 60, 0.65)');
      glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 34 + flicker * 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a2c12';
      ctx.fillRect(f.x - 8, f.y - 2, 16, 4);
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(f.x, f.y - 2, 5 + flicker * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(f.x, f.y - 3, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawSea(w, h, seaStartY, now, topColor, midColor, botColor) {
    const ctx = this.ctx;
    const seaGrad = ctx.createLinearGradient(0, seaStartY, 0, h);
    seaGrad.addColorStop(0, topColor);
    seaGrad.addColorStop(0.5, midColor);
    seaGrad.addColorStop(1, botColor);
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, seaStartY, w, h - seaStartY);

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let sx = 0; sx <= w; sx += 20) {
      const sy = seaStartY + 2 + Math.sin(sx * 0.04 + now / 500) * 2.5;
      if (sx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    const waveShift = Math.sin(now / 650) * 6;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.lineWidth = 2;
    for (let wy = seaStartY + 26; wy < h - 12; wy += 28) {
      for (let wx = 26; wx < w - 40; wx += 95) {
        const px = wx + (wy % 2 === 0 ? 1 : -1) * waveShift;
        ctx.beginPath();
        ctx.arc(px, wy, 14, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
    }
  }

  drawPortals(map, now) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(now / 360);

    for (const portal of map.portals || []) {
      const cx = portal.x + portal.w / 2;
      const cy = portal.y + portal.h / 2;
      const color = portal.color || '#38bdf8';

      const aura = ctx.createRadialGradient(cx, cy, 4, cx, cy, 46 + pulse * 10);
      aura.addColorStop(0, `${color}aa`);
      aura.addColorStop(0.6, `${color}33`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, 46 + pulse * 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.fillStyle = `${color}55`;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(portal.x, portal.y, portal.w, portal.h, 12);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.5 + pulse * 0.4;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, portal.y + 10);
      ctx.lineTo(cx, portal.y + portal.h - 10);
      ctx.stroke();
      ctx.restore();

      const isEast = cx > map.width / 2;
      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = isEast ? 'right' : 'left';
      const labelX = isEast ? portal.x - 8 : portal.x + portal.w + 8;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
      ctx.strokeText(portal.label || 'Portal', labelX, cy + 4);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(portal.label || 'Portal', labelX, cy + 4);
    }
  }

  drawZones(zones, now) {
    const ctx = this.ctx;
    for (const z of zones || []) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      ctx.save();
      ctx.translate(z.x, z.y);
      if (z.kind === 'curse') {
        ctx.fillStyle = 'rgba(109, 40, 217, 0.24)';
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
        ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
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

  drawTurrets(turrets, now) {
    const ctx = this.ctx;
    for (const t of turrets || []) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 180);
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.rotate(now / 320);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();

      const pct = Math.max(0, Math.min(1, t.remainingMs / 6000));
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(t.x - 16, t.y - 22, 32, 4);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(t.x - 16, t.y - 22, 32 * pct, 4);
    }
  }

  drawEnemies(enemies, now) {
    const ctx = this.ctx;
    for (const e of enemies || []) {
      if (!e.alive) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${e.nome} (${(e.respawnMs / 1000).toFixed(1)}s)`, e.x, e.y);
        ctx.restore();
        continue;
      }

      ctx.save();
      ctx.translate(e.x, e.y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 13, 14, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = e.cor;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = e.corDetalhe;
      ctx.beginPath();
      ctx.arc(0, -5, 9, Math.PI, 0);
      ctx.fill();

      const swingOff = e.swingMs > 0 ? 0.5 : 0;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(e.facing) * 10, Math.sin(e.facing) * 10);
      ctx.lineTo(Math.cos(e.facing + swingOff) * 20, Math.sin(e.facing + swingOff) * 20);
      ctx.stroke();

      if (e.rooted) {
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 4, 18, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (e.stunned) {
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, -18, 12, 4, Math.sin(now / 120) * 0.25, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(e.nome, e.x, e.y - 28);
      ctx.fillStyle = '#fee2e2';
      ctx.fillText(e.nome, e.x, e.y - 28);

      const hpPct = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(e.x - 22, e.y - 23, 44, 5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(e.x - 22, e.y - 23, 44 * hpPct, 5);
    }
  }

  drawPlayers(players, myId, now) {
    const ctx = this.ctx;
    for (const p of players || []) {
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.dead) ctx.globalAlpha = 0.35;

      ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.buffed) {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + 0.35 * Math.sin(now / 120)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (p.id === myId) {
        ctx.strokeStyle = 'rgba(234, 185, 103, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = p.color || '#38bdf8';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(Math.cos(p.facing) * 11, Math.sin(p.facing) * 11, 3.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      ctx.font = 'bold 11px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)';
      const tag = `${p.name} [Nv.${p.level}]`;
      ctx.strokeText(tag, p.x, p.y - 26);
      ctx.fillStyle = p.id === myId ? '#fde68a' : '#f8fafc';
      ctx.fillText(tag, p.x, p.y - 26);

      const hpPct = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(p.x - 20, p.y - 21, 40, 5);
      ctx.fillStyle = p.id === myId ? '#22c55e' : '#38bdf8';
      ctx.fillRect(p.x - 20, p.y - 21, 40 * hpPct, 5);
    }
  }

  drawProjectiles(projectiles) {
    const ctx = this.ctx;
    for (const pr of projectiles || []) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.angle);

      if (pr.kind === 'arrow') {
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(8, 0);
        ctx.stroke();
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(4, -3.5);
        ctx.lineTo(4, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (pr.kind === 'fireball') {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 16);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(0.55, '#f97316');
        g.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawVfx(mapId, now) {
    const ctx = this.ctx;
    for (let i = this.activeVfx.length - 1; i >= 0; i -= 1) {
      const fx = this.activeVfx[i];
      const elapsed = now - fx.createdAt;
      if (elapsed >= fx.duration) {
        this.activeVfx.splice(i, 1);
        continue;
      }
      if (fx.mapId !== mapId) continue;
      const t = elapsed / fx.duration;
      const alpha = 1 - t;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (fx.type === 'slash') {
        ctx.strokeStyle = fx.color || '#ffffff';
        ctx.lineWidth = 6 * (1 - t * 0.5);
        ctx.beginPath();
        const half = (fx.arc || 1.45) / 2;
        ctx.arc(fx.x, fx.y, (fx.range || 56) * (0.7 + t * 0.35), fx.angle - half, fx.angle + half);
        ctx.stroke();
      } else if (fx.type === 'ring' || fx.type === 'levelup') {
        ctx.strokeStyle = fx.color || '#4ade80';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.radius * (0.3 + t * 0.7), 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.type === 'explosion') {
        const r = fx.radius * (0.35 + t * 0.75);
        const g = ctx.createRadialGradient(fx.x, fx.y, 4, fx.x, fx.y, r);
        g.addColorStop(0, '#fef08a');
        g.addColorStop(0.55, fx.color || '#fb923c');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.type === 'dash') {
        ctx.strokeStyle = fx.color || '#cbd5e1';
        ctx.lineWidth = 10 * alpha;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx.fromX, fx.fromY);
        ctx.lineTo(fx.x, fx.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawFloatingTexts(mapId, now) {
    const ctx = this.ctx;
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      const elapsed = now - ft.createdAt;
      if (elapsed >= ft.duration) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      if (ft.mapId !== mapId) continue;
      const t = elapsed / ft.duration;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t * t);
      ctx.font = ft.kind === 'crit' || ft.kind === 'levelup'
        ? '900 15px "Segoe UI", sans-serif'
        : '800 12px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      const y = ft.y - t * 30;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.78)';
      ctx.strokeText(ft.text, ft.x, y);
      ctx.fillStyle = ft.color || '#ffffff';
      ctx.fillText(ft.text, ft.x, y);
      ctx.restore();
    }
  }

  drawDynamicSky(map, sky, dt, now) {
    const ctx = this.ctx;
    const skyId = (sky && sky.id) || 1;
    const w = map.width;
    const h = map.height;

    if (skyId === 1) {
      const sun = ctx.createRadialGradient(w * 0.85, 0, 20, w * 0.85, 0, 460);
      sun.addColorStop(0, 'rgba(255, 245, 200, 0.22)');
      sun.addColorStop(1, 'rgba(255, 245, 200, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (skyId === 2) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      for (let i = 0; i < 4; i += 1) {
        const cx = ((now * 0.025 + i * 240) % (w + 260)) - 130;
        const cy = 76 + i * 88;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 130, 44, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    ctx.fillStyle = 'rgba(6, 12, 26, 0.56)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (const drop of this.rainDrops) {
      drop.x -= drop.speed * 0.24 * dt;
      drop.y += drop.speed * dt;
      if (drop.y > h) {
        drop.y = -drop.len;
        drop.x = Math.random() * (w + 120);
      }
      if (drop.x < -20) drop.x = w + 40;
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.len * 0.25, drop.y + drop.len);
    }
    ctx.stroke();

    if (now >= this.nextLightningAt) {
      this.lightningAlpha = 0.65 + Math.random() * 0.25;
      this.nextLightningAt = now + 2600 + Math.random() * 4200;
    }

    if (this.lightningAlpha > 0.01) {
      ctx.fillStyle = `rgba(224, 242, 254, ${this.lightningAlpha})`;
      ctx.fillRect(0, 0, w, h);
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.6);
    }
  }
}
