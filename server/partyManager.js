'use strict';

const MAX_PARTY_SIZE = 6;
const INVITE_TIMEOUT_MS = 30000;

class PartyManager {
  constructor({ io, activePlayers, mapsManager }) {
    this.io = io;
    this.activePlayers = activePlayers;
    this.mapsManager = mapsManager;

    this.parties = new Map(); // partyId -> { id, leaderId, memberIds: [] }
    this.socketParty = new Map(); // socketId -> partyId
    this.pendingInvites = new Map(); // inviteId -> { id, fromSocketId, fromName, toSocketId, partyId, expiresAt, timer }
    this.seq = 1;
  }

  nextId(prefix) {
    this.seq += 1;
    return `${prefix}_${this.seq}`;
  }

  getPartyId(socketId) {
    return this.socketParty.get(socketId) || null;
  }

  getPartyOf(socketId) {
    const pid = this.socketParty.get(socketId);
    return pid ? this.parties.get(pid) || null : null;
  }

  areAllies(socketA, socketB) {
    if (!socketA || !socketB) return false;
    if (socketA === socketB) return true;
    const pa = this.socketParty.get(socketA);
    return Boolean(pa && pa === this.socketParty.get(socketB));
  }

  getPartyMembers(socketId) {
    const party = this.getPartyOf(socketId);
    if (!party) {
      const solo = this.activePlayers.get(socketId);
      return solo ? [solo] : [];
    }
    const members = [];
    for (const sid of party.memberIds) {
      const p = this.activePlayers.get(sid);
      if (p) members.push(p);
    }
    return members;
  }

  getPartyMembersInMap(socketId, mapId) {
    return this.getPartyMembers(socketId).filter((p) => p.mapId === mapId);
  }

  getPartyBonusMultiplier(membersInMapCount) {
    if (membersInMapCount >= 6) return 1.20;
    if (membersInMapCount >= 4) return 1.15;
    if (membersInMapCount >= 2) return 1.10;
    return 1.0;
  }

  findPlayerByName(rawName) {
    const target = String(rawName || '').trim().toLowerCase();
    if (!target) return null;
    for (const p of this.activePlayers.values()) {
      if (p.name.toLowerCase() === target) return p;
    }
    for (const p of this.activePlayers.values()) {
      if (p.name.toLowerCase().includes(target)) return p;
    }
    return null;
  }

  serializeParty(party, now = Date.now()) {
    if (!party) return null;
    const members = [];
    for (const sid of party.memberIds) {
      const p = this.activePlayers.get(sid);
      if (!p) continue;
      const map = this.mapsManager.getMap(p.mapId);
      members.push({
        id: p.socketId,
        characterId: p.characterId,
        name: p.name,
        classId: p.classId,
        className: p.className,
        raceId: p.raceId,
        color: p.color,
        level: p.level,
        hp: Math.round(p.hp),
        maxHp: Math.round(p.maxHp),
        mp: Math.round(p.mp),
        maxMp: Math.round(p.maxMp),
        mapId: p.mapId,
        mapName: map ? map.nome : p.mapId,
        dead: Boolean(p.dead),
        downed: Boolean(p.downed),
        downedMs: p.downed ? Math.max(0, (p.downedUntil || 0) - now) : 0,
        isLeader: party.leaderId === p.socketId,
        appearance: p.appearance || {}
      });
    }
    return {
      id: party.id,
      maxSize: MAX_PARTY_SIZE,
      leaderId: party.leaderId,
      members
    };
  }

  broadcastPartyUpdate(partyId, now = Date.now()) {
    const party = this.parties.get(partyId);
    if (!party) return;
    const payload = this.serializeParty(party, now);
    for (const sid of party.memberIds) {
      const sock = this.io.sockets.sockets.get(sid);
      if (sock) sock.emit('party:update', payload);
    }
  }

  syncAllParties(now = Date.now()) {
    for (const partyId of this.parties.keys()) {
      this.broadcastPartyUpdate(partyId, now);
    }
  }

  emitPartySystemMessage(partyId, text) {
    const party = this.parties.get(partyId);
    if (!party) return;
    for (const sid of party.memberIds) {
      const sock = this.io.sockets.sockets.get(sid);
      if (sock) sock.emit('chat', { party: true, system: true, text });
    }
  }

  sendPartyChat(fromSocketId, text) {
    const sender = this.activePlayers.get(fromSocketId);
    const party = this.getPartyOf(fromSocketId);
    if (!sender) return { ok: false, error: 'Jogador não encontrado.' };
    if (!party) {
      return { ok: false, error: 'Você não está em um grupo. Use /grupo <Nome> ou a tecla P para convidar aliados.' };
    }
    for (const sid of party.memberIds) {
      const sock = this.io.sockets.sockets.get(sid);
      if (sock) {
        sock.emit('chat', {
          party: true,
          name: sender.name,
          color: sender.color,
          text
        });
      }
    }
    return { ok: true };
  }

  invitePlayer(fromSocketId, { targetSocketId = null, targetName = null } = {}) {
    const inviter = this.activePlayers.get(fromSocketId);
    if (!inviter) return { ok: false, error: 'Jogador não encontrado.' };

    const target = targetSocketId
      ? this.activePlayers.get(targetSocketId)
      : this.findPlayerByName(targetName);

    if (!target) {
      return { ok: false, error: 'Aventureiro não encontrado ou offline.' };
    }
    if (target.socketId === fromSocketId) {
      return { ok: false, error: 'Você não pode convidar a si mesmo.' };
    }

    const existingParty = this.getPartyOf(fromSocketId);
    if (existingParty) {
      if (existingParty.leaderId !== fromSocketId) {
        return { ok: false, error: 'Apenas o líder do grupo pode enviar convites.' };
      }
      if (existingParty.memberIds.length >= MAX_PARTY_SIZE) {
        return { ok: false, error: `Grupo cheio! Limite máximo de ${MAX_PARTY_SIZE} jogadores.` };
      }
    }

    if (this.socketParty.has(target.socketId)) {
      return { ok: false, error: `${target.name} já está em um grupo.` };
    }

    // Avoid duplicate pending invite to same target
    for (const inv of this.pendingInvites.values()) {
      if (inv.toSocketId === target.socketId && inv.fromSocketId === fromSocketId) {
        return { ok: false, error: `Já existe um convite pendente para ${target.name}.` };
      }
    }

    const inviteId = this.nextId('inv');
    const expiresAt = Date.now() + INVITE_TIMEOUT_MS;
    const timer = setTimeout(() => {
      const inv = this.pendingInvites.get(inviteId);
      if (!inv) return;
      this.pendingInvites.delete(inviteId);
      const fromSock = this.io.sockets.sockets.get(inv.fromSocketId);
      const toSock = this.io.sockets.sockets.get(inv.toSocketId);
      if (fromSock) fromSock.emit('chat', { system: true, text: `Convite de grupo para ${target.name} expirou.` });
      if (toSock) toSock.emit('party:inviteExpired', { inviteId });
    }, INVITE_TIMEOUT_MS);

    this.pendingInvites.set(inviteId, {
      id: inviteId,
      fromSocketId,
      fromName: inviter.name,
      fromClass: inviter.className,
      fromLevel: inviter.level,
      toSocketId: target.socketId,
      partyId: existingParty ? existingParty.id : null,
      expiresAt,
      timer
    });

    const targetSock = this.io.sockets.sockets.get(target.socketId);
    if (targetSock) {
      targetSock.emit('party:invited', {
        inviteId,
        fromSocketId,
        fromName: inviter.name,
        fromClass: inviter.className,
        fromLevel: inviter.level,
        expiresInMs: INVITE_TIMEOUT_MS
      });
    }

    return { ok: true, targetName: target.name, inviteId };
  }

  respondInvite(targetSocketId, inviteId, accept) {
    const inv = this.pendingInvites.get(inviteId);
    if (!inv || inv.toSocketId !== targetSocketId) {
      return { ok: false, error: 'Convite expirado ou inválido.' };
    }
    clearTimeout(inv.timer);
    this.pendingInvites.delete(inviteId);

    const target = this.activePlayers.get(targetSocketId);
    const inviter = this.activePlayers.get(inv.fromSocketId);
    const inviterSock = this.io.sockets.sockets.get(inv.fromSocketId);

    if (!accept) {
      if (inviterSock && target) {
        inviterSock.emit('chat', { system: true, text: `${target.name} recusou o convite de grupo.` });
      }
      return { ok: true, accepted: false };
    }

    if (!inviter || !target) {
      return { ok: false, error: 'O líder do convite não está mais online.' };
    }
    if (this.socketParty.has(targetSocketId)) {
      return { ok: false, error: 'Você já está em um grupo.' };
    }

    let party = this.getPartyOf(inv.fromSocketId);
    if (!party) {
      const partyId = this.nextId('party');
      party = {
        id: partyId,
        leaderId: inv.fromSocketId,
        memberIds: [inv.fromSocketId]
      };
      this.parties.set(partyId, party);
      this.socketParty.set(inv.fromSocketId, partyId);
    }

    if (party.memberIds.length >= MAX_PARTY_SIZE) {
      return { ok: false, error: `O grupo atingiu o limite máximo de ${MAX_PARTY_SIZE} jogadores.` };
    }

    party.memberIds.push(targetSocketId);
    this.socketParty.set(targetSocketId, party.id);

    this.broadcastPartyUpdate(party.id);
    this.emitPartySystemMessage(
      party.id,
      `${target.name} entrou no grupo (${party.memberIds.length}/${MAX_PARTY_SIZE})!`
    );
    return { ok: true, accepted: true, partyId: party.id };
  }

  leaveParty(socketId, reasonText = null) {
    const party = this.getPartyOf(socketId);
    if (!party) return { ok: false, error: 'Você não está em um grupo.' };

    const leaver = this.activePlayers.get(socketId);
    const leaverName = leaver ? leaver.name : 'Um membro';

    party.memberIds = party.memberIds.filter((id) => id !== socketId);
    this.socketParty.delete(socketId);

    const leaverSock = this.io.sockets.sockets.get(socketId);
    if (leaverSock) {
      leaverSock.emit('party:update', null);
    }

    if (party.memberIds.length <= 1) {
      // Dissolve single-member party cleanly
      const remainingId = party.memberIds[0];
      if (remainingId) {
        this.socketParty.delete(remainingId);
        const remSock = this.io.sockets.sockets.get(remainingId);
        if (remSock) {
          remSock.emit('party:update', null);
          remSock.emit('chat', {
            party: true,
            system: true,
            text: reasonText || `${leaverName} saiu e o grupo foi desfeito.`
          });
        }
      }
      this.parties.delete(party.id);
      return { ok: true, dissolved: true };
    }

    let promotedText = '';
    if (party.leaderId === socketId) {
      party.leaderId = party.memberIds[0];
      const newLeader = this.activePlayers.get(party.leaderId);
      if (newLeader) promotedText = ` ${newLeader.name} agora é o líder do grupo!`;
    }

    this.broadcastPartyUpdate(party.id);
    this.emitPartySystemMessage(party.id, (reasonText || `${leaverName} saiu do grupo.`) + promotedText);
    return { ok: true, dissolved: false };
  }

  kickMember(leaderSocketId, targetSocketId) {
    const party = this.getPartyOf(leaderSocketId);
    if (!party) return { ok: false, error: 'Você não está em um grupo.' };
    if (party.leaderId !== leaderSocketId) {
      return { ok: false, error: 'Apenas o líder pode remover membros.' };
    }
    if (leaderSocketId === targetSocketId) {
      return { ok: false, error: 'Use Sair do Grupo para deixar o grupo.' };
    }
    if (!party.memberIds.includes(targetSocketId)) {
      return { ok: false, error: 'Jogador não está no seu grupo.' };
    }

    const target = this.activePlayers.get(targetSocketId);
    const targetName = target ? target.name : 'Membro';
    const targetSock = this.io.sockets.sockets.get(targetSocketId);
    this.leaveParty(targetSocketId, `${targetName} foi removido do grupo.`);
    if (targetSock) {
      targetSock.emit('chat', { system: true, text: 'Você foi removido do grupo pelo líder.' });
    }
    return { ok: true };
  }

  promoteMember(leaderSocketId, targetSocketId) {
    const party = this.getPartyOf(leaderSocketId);
    if (!party) return { ok: false, error: 'Você não está em um grupo.' };
    if (party.leaderId !== leaderSocketId) {
      return { ok: false, error: 'Apenas o líder pode promover outro membro.' };
    }
    if (!party.memberIds.includes(targetSocketId)) {
      return { ok: false, error: 'Jogador não está no seu grupo.' };
    }
    party.leaderId = targetSocketId;
    const target = this.activePlayers.get(targetSocketId);
    this.broadcastPartyUpdate(party.id);
    this.emitPartySystemMessage(party.id, `${target ? target.name : 'Um aliado'} foi promovido a Líder do Grupo!`);
    return { ok: true };
  }

  handleDisconnect(socketId) {
    for (const [invId, inv] of this.pendingInvites.entries()) {
      if (inv.fromSocketId === socketId || inv.toSocketId === socketId) {
        clearTimeout(inv.timer);
        this.pendingInvites.delete(invId);
      }
    }
    if (this.socketParty.has(socketId)) {
      this.leaveParty(socketId);
    }
  }
}

module.exports = {
  PartyManager,
  MAX_PARTY_SIZE,
  INVITE_TIMEOUT_MS
};
