const SLOT_LABELS = {
  arma: 'Arma',
  secundaria: 'Secundária',
  armadura: 'Armadura',
  elmo: 'Elmo',
  botas: 'Botas',
  acessorio: 'Acessório'
};

const ATTR_NAMES = {
  FOR: 'Força',
  DES: 'Destreza',
  CON: 'Constituição',
  INT: 'Inteligência',
  SAB: 'Sabedoria',
  CAR: 'Carisma'
};

export class UIController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.gameData = null;
    this.itemsById = {};
    this.skillsById = {};
    this.classesById = {};
    this.lastPlayer = null;
    this.activePanel = null;
    this.authMode = 'login';
    this.toastTimer = null;
    this.errTimer = null;

    // Auth DOM
    this.tabLogin = document.getElementById('tab-login');
    this.tabRegister = document.getElementById('tab-register');
    this.authForm = document.getElementById('auth-form');
    this.authUsername = document.getElementById('auth-username');
    this.authPassword = document.getElementById('auth-password');
    this.authSubmit = document.getElementById('auth-submit');
    this.authError = document.getElementById('auth-error');

    // Select Character DOM
    this.selectAccountName = document.getElementById('select-account-name');
    this.characterSlotsGrid = document.getElementById('character-slots-grid');
    this.selectError = document.getElementById('select-error');

    // Creator DOM
    this.creatorAccountName = document.getElementById('creator-account-name');
    this.creatorForm = document.getElementById('creator-form');
    this.charName = document.getElementById('char-name');
    this.charRace = document.getElementById('char-race');
    this.charClass = document.getElementById('char-class');
    this.charBg = document.getElementById('char-bg');
    this.creatorSubmit = document.getElementById('creator-submit');
    this.creatorError = document.getElementById('creator-error');
    this.previewAttrs = document.getElementById('preview-attrs');
    this.previewStats = document.getElementById('preview-stats');
    this.previewRace = document.getElementById('preview-race');
    this.previewClass = document.getElementById('preview-class');

    // HUD DOM
    this.hudName = document.getElementById('hud-name');
    this.hudLevel = document.getElementById('hud-level');
    this.hudIdentity = document.getElementById('hud-identity');
    this.hudHpText = document.getElementById('hud-hp-text');
    this.hudHpFill = document.getElementById('hud-hp-fill');
    this.hudMpText = document.getElementById('hud-mp-text');
    this.hudMpFill = document.getElementById('hud-mp-fill');
    this.hudXpText = document.getElementById('hud-xp-text');
    this.hudXpFill = document.getElementById('hud-xp-fill');
    this.hudGold = document.getElementById('hud-gold');
    this.hudZone = document.getElementById('hud-zone');
    this.hudMap = document.getElementById('hud-map');
    this.hudSky = document.getElementById('hud-sky');
    this.statPointsDot = document.getElementById('stat-points-dot');
    this.mapToast = document.getElementById('map-toast');
    this.errorToast = document.getElementById('error-toast');

    // Hotbar & Panels DOM
    this.hotbarSlots = Array.from(document.querySelectorAll('#hotbar .hotbar-slot'));
    this.panelBackdrop = document.getElementById('panel-backdrop');
    this.panels = {
      inventory: document.getElementById('panel-inventory'),
      skills: document.getElementById('panel-skills'),
      sheet: document.getElementById('panel-sheet')
    };
    this.equipSlotsGrid = document.getElementById('equip-slots-grid');
    this.bagItemsGrid = document.getElementById('bag-items-grid');
    this.skillsList = document.getElementById('skills-list');
    this.sheetPointsBanner = document.getElementById('sheet-points-banner');
    this.sheetAttrsGrid = document.getElementById('sheet-attrs-grid');
    this.sheetCombatStats = document.getElementById('sheet-combat-stats');

    // Chat DOM
    this.chatBox = document.getElementById('chat-box');
    this.chatToggle = document.getElementById('chat-toggle');
    this.chatLog = document.getElementById('chat-log');
    this.chatForm = document.getElementById('chat-form');
    this.chatInput = document.getElementById('chat-input');

    this.bindEvents();
  }

  bindEvents() {
    this.tabLogin.addEventListener('click', () => this.setAuthMode('login'));
    this.tabRegister.addEventListener('click', () => this.setAuthMode('register'));

    this.authForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.setAuthError('');
      this.authSubmit.disabled = true;
      const payload = { username: this.authUsername.value.trim(), password: this.authPassword.value };
      if (this.authMode === 'login') this.cb.onLogin(payload);
      else this.cb.onRegister(payload);
    });

    document.getElementById('btn-select-logout').addEventListener('click', () => this.cb.onLogout());
    document.getElementById('btn-creator-back').addEventListener('click', () => this.setScreen('select'));
    document.getElementById('btn-switch-char').addEventListener('click', () => this.cb.onSwitchCharacter());
    document.getElementById('btn-game-logout').addEventListener('click', () => this.cb.onLogout());

    this.charRace.addEventListener('change', () => this.updateCreatorPreview());
    this.charClass.addEventListener('change', () => this.updateCreatorPreview());
    this.charBg.addEventListener('change', () => this.updateCreatorPreview());

    this.creatorForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.setCreatorError('');
      this.creatorSubmit.disabled = true;
      this.cb.onCreateCharacter({
        name: this.charName.value.trim(),
        raceId: this.charRace.value,
        classId: this.charClass.value,
        backgroundId: this.charBg.value
      });
    });

    document.getElementById('btn-open-inv').addEventListener('click', () => this.togglePanel('inventory'));
    document.getElementById('btn-open-skills').addEventListener('click', () => this.togglePanel('skills'));
    document.getElementById('btn-open-sheet').addEventListener('click', () => this.togglePanel('sheet'));

    for (const btn of document.querySelectorAll('[data-close-panel]')) {
      btn.addEventListener('click', () => this.closePanels());
    }
    this.panelBackdrop.addEventListener('click', (e) => {
      if (e.target === this.panelBackdrop) this.closePanels();
    });

    if (window.innerWidth <= 820) this.chatBox.classList.add('collapsed');
    this.chatToggle.addEventListener('click', () => this.chatBox.classList.toggle('collapsed'));

    this.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.chatInput.value.trim();
      if (!text) return;
      this.cb.onSendChat(text);
      this.chatInput.value = '';
      this.chatInput.blur();
    });
  }

  setScreen(screen) {
    document.body.classList.remove('screen-auth', 'screen-select', 'screen-creator', 'screen-game');
    document.body.classList.add(`screen-${screen}`);
  }

  setAuthMode(mode) {
    this.authMode = mode;
    const isLogin = mode === 'login';
    this.tabLogin.classList.toggle('active', isLogin);
    this.tabRegister.classList.toggle('active', !isLogin);
    this.authSubmit.textContent = isLogin ? 'Entrar em Yggdrasil' : 'Criar Conta e Continuar';
    this.authPassword.autocomplete = isLogin ? 'current-password' : 'new-password';
    this.setAuthError('');
  }

  setAuthError(msg) {
    this.authError.textContent = msg || '';
    this.authSubmit.disabled = false;
  }

  setSelectError(msg) {
    this.selectError.textContent = msg || '';
  }

  setAccountName(username) {
    this.selectAccountName.textContent = username || '—';
    this.creatorAccountName.textContent = username || '—';
  }

  setCreatorError(msg) {
    this.creatorError.textContent = msg || '';
    this.creatorSubmit.disabled = false;
  }

  resetCreatorForm() {
    this.charName.value = '';
    this.setCreatorError('');
    this.creatorSubmit.disabled = false;
    this.updateCreatorPreview();
  }

  setGameData(data) {
    this.gameData = data;
    this.itemsById = Object.fromEntries((data.items || []).map((i) => [i.id, i]));
    this.skillsById = Object.fromEntries((data.skills || []).map((s) => [s.id, s]));
    this.classesById = Object.fromEntries((data.classes || []).map((c) => [c.id, c]));
    this.populateCreatorSelects();
  }

  renderCharacterSlots(characters, maxSlots = 3) {
    this.characterSlotsGrid.innerHTML = '';
    const list = characters || [];

    for (let i = 0; i < maxSlots; i += 1) {
      const char = list[i];
      const card = document.createElement('div');

      if (char) {
        card.className = 'char-slot-card';
        card.innerHTML = `
          <div>
            <div class="char-slot-head">
              <div class="char-avatar" style="background:${char.classColor || '#38bdf8'}"></div>
              <div>
                <div class="char-slot-name">${char.name}</div>
                <div class="char-slot-sub">${char.raceName} · ${char.className}</div>
              </div>
            </div>
            <div class="char-slot-stats" style="margin-top:12px">
              <div>Nível: <strong>${char.level}</strong></div>
              <div>Ouro: <strong style="color:#fde047">${char.gold}</strong></div>
              <div>HP: <strong>${char.hp}/${char.maxHp}</strong></div>
              <div>MP: <strong>${char.mp}/${char.maxMp}</strong></div>
              <div style="grid-column:1 / -1">Mapa: <strong>${char.mapName}</strong></div>
            </div>
          </div>
        `;
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'primary-btn';
        playBtn.textContent = 'Jogar';
        playBtn.addEventListener('click', () => this.cb.onSelectCharacter(char));
        card.appendChild(playBtn);
      } else {
        card.className = 'char-slot-card empty-slot';
        card.innerHTML = `
          <div style="color:#9fb3c8;font-size:13px">Slot ${i + 1} Disponível</div>
        `;
        const createBtn = document.createElement('button');
        createBtn.type = 'button';
        createBtn.className = 'primary-btn';
        createBtn.textContent = '+ Criar Novo Personagem';
        createBtn.addEventListener('click', () => {
          this.resetCreatorForm();
          this.setScreen('creator');
        });
        card.appendChild(createBtn);
      }

      this.characterSlotsGrid.appendChild(card);
    }
  }

  populateCreatorSelects() {
    if (!this.gameData) return;

    this.charRace.innerHTML = '';
    for (const r of this.gameData.races) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = `${r.nome} — ${r.tracoNome}`;
      this.charRace.appendChild(opt);
    }

    this.charClass.innerHTML = '';
    for (const c of this.gameData.classes) {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.nome} (${c.atributoPrincipal}) — HP ${c.hpBase} / MP ${c.mpBase || 50}`;
      this.charClass.appendChild(opt);
    }

    this.charBg.innerHTML = '';
    for (const b of this.gameData.backgrounds) {
      const bonusStr = Object.entries(b.bonus).map(([k, v]) => `+${v} ${k}`).join(', ');
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = `${b.nome} (${bonusStr})`;
      this.charBg.appendChild(opt);
    }

    this.updateCreatorPreview();
  }

  updateCreatorPreview() {
    if (!this.gameData) return;
    const race = this.gameData.races.find((r) => r.id === this.charRace.value) || this.gameData.races[0];
    const cls = this.gameData.classes.find((c) => c.id === this.charClass.value) || this.gameData.classes[0];
    const bg = this.gameData.backgrounds.find((b) => b.id === this.charBg.value) || this.gameData.backgrounds[0];

    const attrs = { FOR: 10, DES: 10, CON: 10, INT: 10, SAB: 10, CAR: 10 };
    for (const [k, v] of Object.entries(bg.bonus || {})) attrs[k] += v;

    const raceMod = race.modificadores || {};
    const maxHp = Math.round(cls.hpBase + (attrs.CON - 10) * 8 + (attrs.SAB - 10) * 2 + (raceMod.bonusHp || 0));
    const maxMp = Math.round((cls.mpBase || 50) + (attrs.INT - 10) * 5 + (attrs.SAB - 10) * 5 + (attrs.CAR - 10) * 3);
    const speed = Math.round(cls.velocidade + (attrs.DES - 10) * 5 + (raceMod.bonusSpeed || 0));
    const mainDelta = Math.max(0, attrs[cls.atributoPrincipal] - 10);
    const atk = Math.max(6, Math.round((cls.danoBase + mainDelta * 2) * (1 + (raceMod.bonusDano || 0))));

    this.previewAttrs.innerHTML = '';
    for (const key of ['FOR', 'DES', 'CON', 'INT', 'SAB', 'CAR']) {
      const bonus = (bg.bonus && bg.bonus[key]) || 0;
      const cell = document.createElement('div');
      cell.className = `attr-pill${bonus ? ' boosted' : ''}`;
      cell.innerHTML = `<span>${key}</span><strong>${attrs[key]}</strong><small>${bonus ? '+' + bonus : ''}</small>`;
      this.previewAttrs.appendChild(cell);
    }

    this.previewStats.innerHTML = [
      ['HP Máximo', maxHp],
      ['MP Máximo', maxMp],
      ['ATK Base', atk],
      ['Velocidade', speed]
    ].map(([k, v]) => `<div class="stat-row"><span>${k}</span><strong>${v}</strong></div>`).join('');

    this.previewRace.innerHTML = `
      <strong>${race.nome} — ${race.tracoNome}</strong>
      <div class="sub">Origem: ${race.origem}</div>
      <div>${race.tracoDescricao}</div>
    `;

    this.previewClass.innerHTML = `
      <strong>${cls.nome} · Especial Nív. 1: ${cls.habilidadeEspecial?.nome || 'Habilidade'}</strong>
      <div class="sub">Atributo Principal: ${cls.atributoPrincipal} · Alcance: ${cls.alcanceAtaque}</div>
      <div>${cls.habilidadeEspecial?.descricao || ''}</div>
    `;
  }

  getItemLockReasons(player, item) {
    const reasons = [];
    const req = item.requirements || {};
    if (req.minLevel && player.level < req.minLevel) reasons.push(`Nível ${req.minLevel}`);
    if (Array.isArray(req.allowedClasses) && req.allowedClasses.length > 0) {
      if (!req.allowedClasses.includes(player.classId)) {
        const names = req.allowedClasses.map((id) => this.classesById[id]?.nome || id).join(', ');
        reasons.push(`Classe: ${names}`);
      }
    }
    if (req.minStats) {
      const eff = player.effectiveAttributes || player.attributes || {};
      for (const [stat, val] of Object.entries(req.minStats)) {
        if ((eff[stat] || 10) < val) reasons.push(`${stat} ${val} (atual: ${eff[stat] || 10})`);
      }
    }
    if (item.slot === 'secundaria' && player.equipment?.arma) {
      const mainW = this.itemsById[player.equipment.arma];
      if (mainW && mainW.twoHanded) reasons.push(`Arma 2 mãos equipada (${mainW.nome})`);
    }
    return reasons;
  }

  getSkillLockReasons(player, skill) {
    const reasons = [];
    if (skill.minLevel && player.level < skill.minLevel) {
      reasons.push(`Nível ${skill.minLevel} (atual: ${player.level})`);
    }
    if (skill.minStats) {
      const eff = player.effectiveAttributes || player.attributes || {};
      for (const [stat, val] of Object.entries(skill.minStats)) {
        if ((eff[stat] || 10) < val) reasons.push(`${stat} ${val} (atual: ${eff[stat] || 10})`);
      }
    }
    if (skill.requiredWeaponType) {
      const w = player.equipment?.arma ? this.itemsById[player.equipment.arma] : null;
      if (!w || w.weaponType !== skill.requiredWeaponType) {
        reasons.push(`Requer arma: ${skill.requiredWeaponType}`);
      }
    }
    return reasons;
  }

  formatBonuses(bonus) {
    if (!bonus) return '';
    return Object.entries(bonus)
      .map(([k, v]) => (k === 'crit' ? `+${Math.round(v * 100)}% Crít` : `+${v} ${k.toUpperCase()}`))
      .join(' · ');
  }

  togglePanel(name) {
    if (this.activePanel === name) {
      this.closePanels();
      return;
    }
    this.activePanel = name;
    this.panelBackdrop.classList.remove('hidden');
    for (const [key, el] of Object.entries(this.panels)) {
      el.classList.toggle('hidden', key !== name);
    }
    this.renderActivePanel();
  }

  closePanels() {
    this.activePanel = null;
    this.panelBackdrop.classList.add('hidden');
    for (const el of Object.values(this.panels)) el.classList.add('hidden');
  }

  renderActivePanel() {
    if (!this.activePanel || !this.lastPlayer) return;
    if (this.activePanel === 'inventory') this.renderInventoryPanel(this.lastPlayer);
    else if (this.activePanel === 'skills') this.renderSkillsPanel(this.lastPlayer);
    else if (this.activePanel === 'sheet') this.renderSheetPanel(this.lastPlayer);
  }

  renderInventoryPanel(player) {
    this.equipSlotsGrid.innerHTML = '';
    for (const [slotKey, slotLabel] of Object.entries(SLOT_LABELS)) {
      const itemId = player.equipment?.[slotKey];
      const item = itemId ? this.itemsById[itemId] : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `equip-slot-card${item ? ' filled' : ''}`;
      btn.innerHTML = `
        <small>${slotLabel}</small>
        <strong>${item ? item.nome : 'Vazio'}</strong>
        <div class="item-meta">${item ? this.formatBonuses(item.statsBonus) + (item.twoHanded ? ' · 2 Mãos' : '') : '—'}</div>
      `;
      if (item) btn.addEventListener('click', () => this.cb.onUnequipItem(slotKey));
      this.equipSlotsGrid.appendChild(btn);
    }

    this.bagItemsGrid.innerHTML = '';
    const inv = player.inventory || [];
    if (inv.length === 0) {
      this.bagItemsGrid.innerHTML = '<div class="panel-note">Sua mochila está vazia.</div>';
      return;
    }

    inv.forEach((itemId, index) => {
      const item = this.itemsById[itemId];
      if (!item) return;

      const isConsumable = item.tipo === 'consumivel';
      const lockReasons = isConsumable ? [] : this.getItemLockReasons(player, item);
      const isLocked = lockReasons.length > 0;

      const card = document.createElement('div');
      card.className = `bag-item${isLocked ? ' locked' : ''}`;
      if (isLocked) card.title = `Travado: ${lockReasons.join(' | ')}`;

      const bonusStr = isConsumable
        ? item.descricao
        : this.formatBonuses(item.statsBonus) + (item.twoHanded ? ' · 2 Mãos' : '');

      card.innerHTML = `
        <div>
          <div class="bag-item-head">
            <strong>${isLocked ? '🔒 ' : ''}${item.nome}</strong>
            <small>${isConsumable ? 'Consumível' : SLOT_LABELS[item.slot] || ''}</small>
          </div>
          <div class="bag-item-bonus">${bonusStr}</div>
          ${isLocked ? `<div class="bag-item-lock">🔒 Requer: ${lockReasons.join(' · ')}</div>` : `<div class="bag-item-desc">${item.descricao}</div>`}
        </div>
      `;

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      if (isConsumable) {
        actionBtn.className = 'item-action-btn consume';
        actionBtn.textContent = 'Usar';
        actionBtn.addEventListener('click', () => this.cb.onUseConsumable(index));
      } else {
        actionBtn.className = `item-action-btn${isLocked ? ' locked-btn' : ''}`;
        actionBtn.textContent = isLocked ? '🔒 Bloqueado' : 'Equipar';
        actionBtn.addEventListener('click', () => this.cb.onEquipItem(index));
      }
      card.appendChild(actionBtn);
      this.bagItemsGrid.appendChild(card);
    });
  }

  renderSkillsPanel(player) {
    this.skillsList.innerHTML = '';
    const classSkills = (this.gameData?.skills || [])
      .filter((s) => s.allowedClasses.includes(player.classId))
      .sort((a, b) => a.minLevel - b.minLevel);

    for (const skill of classSkills) {
      const lockReasons = this.getSkillLockReasons(player, skill);
      const levelOrStatLocked = lockReasons.some((r) => !r.startsWith('Requer arma:'));
      const weaponWarning = lockReasons.find((r) => r.startsWith('Requer arma:'));

      const card = document.createElement('div');
      card.className = `skill-card${levelOrStatLocked ? ' locked' : ''}`;
      card.innerHTML = `
        <div class="skill-card-head">
          <strong>${levelOrStatLocked ? '🔒 ' : '✦ '}${skill.nome}</strong>
          <span class="skill-tags">Nív. ${skill.minLevel} · ${skill.mpCost} MP · ${(skill.cooldownMs / 1000).toFixed(1)}s</span>
        </div>
        <div class="skill-desc">${skill.descricao}</div>
        ${levelOrStatLocked ? `<div class="skill-lock-reason">🔒 Travada — falta: ${lockReasons.join(' · ')}</div>` : ''}
        ${!levelOrStatLocked && weaponWarning ? `<div class="skill-lock-reason">⚠ ${weaponWarning}</div>` : ''}
      `;

      if (!levelOrStatLocked) {
        const row = document.createElement('div');
        row.className = 'hotbar-assign-row';
        for (let slot = 0; slot < 4; slot += 1) {
          const equippedHere = player.hotbar?.[slot] === skill.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `assign-btn${equippedHere ? ' active' : ''}`;
          btn.textContent = equippedHere ? `Hotbar ${slot + 1} ✓` : `Slot ${slot + 1}`;
          btn.addEventListener('click', () => this.cb.onAssignHotbar(slot, skill.id));
          row.appendChild(btn);
        }
        card.appendChild(row);
      }

      this.skillsList.appendChild(card);
    }
  }

  renderSheetPanel(player) {
    const pts = player.statPoints || 0;
    this.sheetPointsBanner.textContent = pts > 0
      ? `Você tem ${pts} ponto(s) de atributo para distribuir!`
      : 'Suba de nível para ganhar pontos de atributo (+1 por nível).';

    this.sheetAttrsGrid.innerHTML = '';
    const baseAttrs = player.attributes || {};
    const effAttrs = player.effectiveAttributes || baseAttrs;

    for (const [key, label] of Object.entries(ATTR_NAMES)) {
      const base = baseAttrs[key] || 10;
      const eff = effAttrs[key] || base;
      const bonus = eff - base;

      const row = document.createElement('div');
      row.className = 'sheet-attr-row';
      row.innerHTML = `
        <div>
          <strong>${key}</strong>
          <div style="font-size:11px;color:#9fb3c8">${label}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="sheet-attr-val">${eff}${bonus > 0 ? `<small>(+${bonus})</small>` : ''}</span>
        </div>
      `;

      const plusBtn = document.createElement('button');
      plusBtn.type = 'button';
      plusBtn.className = 'plus-stat-btn';
      plusBtn.textContent = '+';
      plusBtn.disabled = pts <= 0;
      plusBtn.addEventListener('click', () => this.cb.onAllocateStat(key));
      row.lastElementChild.appendChild(plusBtn);
      this.sheetAttrsGrid.appendChild(row);
    }

    const st = player.stats || {};
    this.sheetCombatStats.innerHTML = [
      ['HP Máximo', `${player.hp} / ${player.maxHp}`],
      ['MP Máximo', `${player.mp} / ${player.maxMp}`],
      ['Ataque (ATK)', st.atk ?? 0],
      ['Defesa (DEF)', st.def ?? 0],
      ['Velocidade', st.speed ?? 0],
      ['Crítico', `${Math.round((st.critChance || 0.1) * 100)}%`]
    ].map(([k, v]) => `<div class="stat-row"><span>${k}</span><strong>${v}</strong></div>`).join('');
  }

  updateHud({ player, map, sky }) {
    if (player) {
      this.lastPlayer = player;
      this.hudName.textContent = player.name;
      this.hudLevel.textContent = `Nív. ${player.level}`;
      this.hudIdentity.textContent = `${player.raceName} · ${player.className}`;

      this.hudHpText.textContent = `${player.hp} / ${player.maxHp}`;
      this.hudHpFill.style.width = `${Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100))}%`;

      this.hudMpText.textContent = `${player.mp} / ${player.maxMp}`;
      this.hudMpFill.style.width = `${Math.max(0, Math.min(100, (player.mp / Math.max(1, player.maxMp)) * 100))}%`;

      this.hudXpText.textContent = `${player.xp} / ${player.xpToNext}`;
      this.hudXpFill.style.width = `${Math.max(0, Math.min(100, (player.xp / Math.max(1, player.xpToNext)) * 100))}%`;

      this.hudGold.textContent = String(player.gold ?? 0);

      const pts = player.statPoints || 0;
      this.statPointsDot.textContent = String(pts);
      this.statPointsDot.classList.toggle('show', pts > 0);

      this.updateHotbar(player);
    }

    if (map) {
      this.hudMap.textContent = map.nome;
      this.hudZone.textContent = map.safeZone ? 'Zona Segura' : 'Zona de Aventura';
      this.hudZone.className = `zone-badge ${map.safeZone ? 'safe' : 'adventure'}`;
    }

    if (sky) this.hudSky.textContent = sky.nome;
  }

  updateHotbar(player) {
    const hotbar = player.hotbar || [null, null, null, null];
    const cooldowns = player.cooldowns || {};

    this.hotbarSlots.forEach((btn, idx) => {
      const skillId = hotbar[idx];
      const skill = skillId ? this.skillsById[skillId] : null;
      const nameEl = btn.querySelector('.slot-name');
      const mpEl = btn.querySelector('.slot-mp');
      const cdEl = btn.querySelector('.slot-cd');

      if (!skill) {
        btn.classList.add('empty');
        btn.classList.remove('no-mp', 'on-cooldown');
        nameEl.textContent = 'Vazio';
        mpEl.textContent = '';
        cdEl.textContent = '';
        return;
      }

      btn.classList.remove('empty');
      nameEl.textContent = skill.nome;
      mpEl.textContent = `${skill.mpCost} MP`;

      const remMs = cooldowns[skill.id] || 0;
      btn.classList.toggle('no-mp', player.mp < skill.mpCost);
      btn.classList.toggle('on-cooldown', remMs > 0);
      cdEl.textContent = remMs > 0 ? `${(remMs / 1000).toFixed(1)}s` : '';
    });
  }

  showMapToast(text) {
    this.mapToast.textContent = text;
    this.mapToast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.mapToast.classList.remove('show'), 2500);
  }

  showErrorToast(text) {
    this.errorToast.textContent = text;
    this.errorToast.classList.add('show');
    clearTimeout(this.errTimer);
    this.errTimer = setTimeout(() => this.errorToast.classList.remove('show'), 3200);
  }

  clearChat() {
    this.chatLog.innerHTML = '';
  }

  appendChat(msg) {
    const li = document.createElement('li');
    if (msg.system) {
      li.className = 'system';
      li.textContent = msg.text;
    } else {
      const strong = document.createElement('strong');
      strong.textContent = `${msg.name}: `;
      strong.style.color = msg.color || '#eab967';
      li.appendChild(strong);
      li.appendChild(document.createTextNode(msg.text));
    }
    this.chatLog.appendChild(li);
    while (this.chatLog.children.length > 50) {
      this.chatLog.removeChild(this.chatLog.firstChild);
    }
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }
}
