'use strict';

const fs = require('fs');
const path = require('path');

const MAPS_DIR = path.join(__dirname, '..', 'data', 'maps');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DEFAULT_MAP_ID = 'porto_valenmar';
const STARTER_MAP_ID = 'taberna_ancora_dourada';

class MapsManager {
  constructor() {
    this.maps = new Map();
    this.bootVersion = Math.floor(Date.now() / 1000);
    this.loadMaps();
  }

  withCacheVersion(bgUrl) {
    if (!bgUrl || typeof bgUrl !== 'string') return { url: bgUrl, version: this.bootVersion };
    let cleanUrl = bgUrl.split('?')[0];
    let version = this.bootVersion;
    if (cleanUrl.startsWith('/')) {
      const rel = cleanUrl.replace(/^\/+/, '');
      let diskPath = path.join(PUBLIC_DIR, rel);
      if (!fs.existsSync(diskPath)) {
        const parsed = path.parse(rel);
        for (const ext of ['.jpeg', '.jpg', '.png', '.webp']) {
          const altRel = path.posix.join(parsed.dir.replace(/\\/g, '/'), `${parsed.name}${ext}`);
          const altDisk = path.join(PUBLIC_DIR, altRel);
          if (fs.existsSync(altDisk)) {
            diskPath = altDisk;
            cleanUrl = `/${altRel}`;
            break;
          }
        }
      }
      try {
        const stat = fs.statSync(diskPath);
        version = Math.floor(stat.mtimeMs);
      } catch {
        version = this.bootVersion;
      }
    }
    return { url: `${cleanUrl}?v=${version}`, version };
  }

  loadMaps() {
    this.maps.clear();
    if (!fs.existsSync(MAPS_DIR)) {
      throw new Error(`Diretório de mapas não encontrado: ${MAPS_DIR}`);
    }
    const files = fs.readdirSync(MAPS_DIR).filter((file) => file.endsWith('.json'));
    for (const file of files) {
      const fullPath = path.join(MAPS_DIR, file);
      const mapData = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      if (!mapData.id) {
        mapData.id = path.basename(file, '.json');
      }
      if (mapData.backgroundImage) {
        const versioned = this.withCacheVersion(mapData.backgroundImage);
        mapData.backgroundImage = versioned.url;
        mapData.bgVersion = versioned.version;
      }
      this.maps.set(mapData.id, mapData);
    }

    if (!this.maps.has(DEFAULT_MAP_ID)) {
      throw new Error(`Mapa padrão '${DEFAULT_MAP_ID}' não foi encontrado em ${MAPS_DIR}`);
    }

    this.validatePortals();
  }

  validatePortals() {
    let totalPortals = 0;
    let missingCount = 0;
    for (const map of this.maps.values()) {
      for (const portal of map.portals || []) {
        totalPortals += 1;
        if (!portal.targetMapId || !this.maps.has(portal.targetMapId)) {
          missingCount += 1;
          console.warn(
            `[MapsManager] AVISO: Portal "${portal.id || portal.label}" em "${map.id}" aponta para mapa ausente "${portal.targetMapId}".`
          );
        }
      }
    }
    if (missingCount === 0) {
      console.log(`[MapsManager] ✓ ${this.maps.size} mapas carregados e ${totalPortals} portais validados sem destinos quebrados.`);
    } else {
      console.warn(`[MapsManager] ! ${this.maps.size} mapas carregados com ${missingCount} destino(s) de portal ausente(s).`);
    }
    return { mapsCount: this.maps.size, totalPortals, missingCount };
  }

  getDefaultMapId() {
    return DEFAULT_MAP_ID;
  }

  getStarterMapId() {
    return this.maps.has(STARTER_MAP_ID) ? STARTER_MAP_ID : DEFAULT_MAP_ID;
  }

  getMap(mapId) {
    return this.maps.get(mapId) || this.maps.get(DEFAULT_MAP_ID);
  }

  getAllMaps() {
    return Array.from(this.maps.values());
  }

  getRoomName(mapId) {
    return `map:${mapId}`;
  }

  circleIntersectsRect(cx, cy, radius, rect) {
    const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < radius * radius;
  }

  isWalkable(mapId, x, y, radius) {
    const map = this.getMap(mapId);
    if (!map) return false;

    if (x < radius || y < radius || x > map.width - radius || y > map.height - radius) {
      return false;
    }

    if (map.caixaMisteriosa && this.circleIntersectsRect(x, y, radius * 0.85, map.caixaMisteriosa)) {
      return false;
    }

    for (const collider of map.colliders || []) {
      if (this.circleIntersectsRect(x, y, radius * 0.85, collider)) {
        return false;
      }
    }

    for (const obstacle of map.obstacles || []) {
      if (this.circleIntersectsRect(x, y, radius * 0.85, obstacle)) {
        return false;
      }
    }

    if (typeof map.seaStartY === 'number' && y + radius * 0.45 > map.seaStartY) {
      const onPier = (map.piers || []).some(
        (pier) =>
          x >= pier.x + radius * 0.4 &&
          x <= pier.x + pier.w - radius * 0.4 &&
          y >= pier.y &&
          y <= pier.y + pier.h - radius * 0.4
      );
      if (!onPier) return false;
    }

    return true;
  }

  moveEntity(entity, dx, dy, radius) {
    if (dx && this.isWalkable(entity.mapId, entity.x + dx, entity.y, radius)) {
      entity.x += dx;
    }
    if (dy && this.isWalkable(entity.mapId, entity.x, entity.y + dy, radius)) {
      entity.y += dy;
    }
  }

  findPortalCollision(entity, radius) {
    const map = this.getMap(entity.mapId);
    if (!map || !Array.isArray(map.portals)) return null;

    for (const portal of map.portals) {
      if (this.circleIntersectsRect(entity.x, entity.y, radius, portal)) {
        return portal;
      }
    }
    return null;
  }

  findNearbyDoor(entity, maxDist = 92) {
    const map = this.getMap(entity.mapId);
    if (!map || !Array.isArray(map.portals)) return null;

    let closest = null;
    let best = maxDist;
    for (const portal of map.portals) {
      if (portal.type !== 'door') continue;
      const cx = portal.x + portal.w / 2;
      const cy = portal.y + portal.h / 2;
      const dist = Math.hypot(entity.x - cx, entity.y - cy);
      if (dist <= best) {
        best = dist;
        closest = portal;
      }
    }
    return closest;
  }

  joinMapRoom(socket, mapId) {
    socket.join(this.getRoomName(mapId));
  }

  leaveMapRoom(socket, mapId) {
    socket.leave(this.getRoomName(mapId));
  }

  teleportPlayer({ io, socket, player, portal, database, getPlayersInMap, getNpcsInMap, serializePlayer, currentSky }) {
    const targetMap = this.maps.get(portal.targetMapId);
    if (!targetMap) return false;

    const oldMapId = player.mapId;
    this.leaveMapRoom(socket, oldMapId);

    player.mapId = targetMap.id;
    player.x = typeof portal.targetX === 'number' ? portal.targetX : targetMap.spawn.x;
    player.y = typeof portal.targetY === 'number' ? portal.targetY : targetMap.spawn.y;
    player.portalCooldownUntil = Date.now() + 900;

    this.joinMapRoom(socket, targetMap.id);
    Promise.resolve(database.saveCharacterState(player)).catch((err) => {
      console.error('Erro ao salvar teleporte no banco:', err.message);
    });

    socket.emit('mapChanged', {
      map: targetMap,
      player: serializePlayer(player),
      players: getPlayersInMap(targetMap.id),
      npcs: getNpcsInMap ? getNpcsInMap(targetMap.id) : [],
      sky: currentSky
    });

    io.to(this.getRoomName(oldMapId)).emit('mapState', {
      mapId: oldMapId,
      sky: currentSky,
      players: getPlayersInMap(oldMapId)
    });

    io.to(this.getRoomName(targetMap.id)).emit('mapState', {
      mapId: targetMap.id,
      sky: currentSky,
      players: getPlayersInMap(targetMap.id)
    });

    socket.emit('chat', {
      system: true,
      text: `Você entrou em ${targetMap.nome} (${targetMap.safeZone ? 'Zona Segura' : 'Zona de Aventura'}).`
    });

    return true;
  }
}

module.exports = MapsManager;
