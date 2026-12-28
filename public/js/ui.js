import {
  drawSprite25DCharacter,
  getRaceScaleInfo,
  HUE_PRESETS,
  AURA_PRESETS,
  onSpriteLoaded,
  preloadClassSprites
} from './spriteRenderer.js';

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

const CLASS_ICONS = {
  barbaro: '🪓',
  bardo: '🎵',
  bruxo: '🔮',
  clerigo: '✨',
  druida: '🌿',
  feiticeiro: '⚡',
  guerreiro: '⚔️',
  ladino: '🗡️',
  mago: '🔥',
  monge: '👊',
  paladino: '🛡️',
  patrulheiro: '🏹',
  artifice: '⚙️'
};

const STARTER_WEAPON_PREVIEW = {
  barbaro: 'machado',
  bardo: 'espada',
  bruxo: 'cajado',
  clerigo: 'maca',
  druida: 'cajado',
  feiticeiro: 'cajado',
  guerreiro: 'espada',
  ladino: 'adaga',
  mago: 'cajado',
  monge: 'manopla',
  paladino: 'espada',
  patrulheiro: 'arco',
  artifice: 'besta'
};

const DIFFICULTY_META = {
  facil: { label: 'Fácil', color: '#4ade80', icon: '●' },
  moderado: { label: 'Moderado', color: '#38bdf8', icon: '◆' },
  dificil: { label: 'Difícil', color: '#facc15', icon: '▲' },
  muito_dificil: { label: 'Muito Difícil', color: '#f97316', icon: '★' },
  quase_impossivel: { label: 'Quase Impossível', color: '#ef4444', icon: '☠' }
};

const HUE_KEYS = Object.keys(HUE_PRESETS);

const FACE_FALLBACK_ICONS = {
  jovem: '🌟',
  veterano: '⚔️',
  nobre: '👑',
  selvagem: '🐺',
  sereno: '🕊️',
  misterioso: '🌙'
};

const STARTER_WEAPON_LABEL = {
  barbaro: 'Machado Grande',
  bardo: 'Espada Curta',
  bruxo: 'Cajado Arcano',
  clerigo: 'Maça de Ferro',
  druida: 'Cajado Arcano',
  feiticeiro: 'Cajado Arcano',
  guerreiro: 'Espada Curta',
  ladino: 'Adaga Costeira',
  mago: 'Cajado Arcano',
  monge: 'Manoplas do Vento',
  paladino: 'Espada Curta',
  patrulheiro: 'Arco Curto',
  artifice: 'Besta Rúnica'
};

const FALLBACK_APPEARANCE_OPTIONS = {
  bodies: [
    { id: 'masculino', nome: 'Masculino', baseGender: 'm', scaleX: 1.0, scaleY: 1.0 },
    { id: 'feminino', nome: 'Feminino', baseGender: 'f', scaleX: 0.96, scaleY: 0.98 },
    { id: 'robusto', nome: 'Robusto', baseGender: 'm', scaleX: 1.12, scaleY: 1.05 },
    { id: 'esguio', nome: 'Esguio', baseGender: 'f', scaleX: 0.90, scaleY: 1.02 }
  ],
  faces: [
    { id: 'jovem', nome: 'Jovem', thumbnailPattern: '/assets/portraits/presets/jovem_{gender}.png' },
    { id: 'veterano', nome: 'Veterano', thumbnailPattern: '/assets/portraits/presets/veterano_{gender}.png' },
    { id: 'nobre', nome: 'Nobre', thumbnailPattern: '/assets/portraits/presets/nobre_{gender}.png' },
    { id: 'selvagem', nome: 'Selvagem', thumbnailPattern: '/assets/portraits/presets/selvagem_{gender}.png' },
    { id: 'sereno', nome: 'Sereno', thumbnailPattern: '/assets/portraits/presets/sereno_{gender}.png' },
    { id: 'misterioso', nome: 'Misterioso', thumbnailPattern: '/assets/portraits/presets/misterioso_{gender}.png' }
  ],
  hairStyles: [
    { id: 'curto', nome: 'Curto' },
    { id: 'longo', nome: 'Longo' },
    { id: 'trancado', nome: 'Trançado' },
    { id: 'arrepiado', nome: 'Arrepiado' },
    { id: 'capuz', nome: 'Capuz' },
    { id: 'careca', nome: 'Careca' }
  ],
  hairColors: [
    { id: 'preto', nome: 'Preto', hex: '#18181b' },
    { id: 'castanho', nome: 'Castanho', hex: '#5c341d' },
    { id: 'loiro', nome: 'Loiro', hex: '#eab308' },
    { id: 'ruivo', nome: 'Ruivo', hex: '#c2410c' },
    { id: 'prateado', nome: 'Prateado', hex: '#cbd5e1' },
    { id: 'branco', nome: 'Branco', hex: '#f8fafc' },
    { id: 'azul_meia_noite', nome: 'Azul-Meia-Noite', hex: '#1e3a8a' },
    { id: 'esmeralda', nome: 'Esmeralda', hex: '#15803d' }
  ],
  skinPalettes: {
    humanoide: {
      label: 'Tons de Pele',
      colors: [
        { nome: 'Marfim', hex: '#f8e2ce' },
        { nome: 'Pêssego', hex: '#f1c29b' },
        { nome: 'Bronzeado', hex: '#d99b6c' },
        { nome: 'Âmbar', hex: '#b47448' },
        { nome: 'Castanho', hex: '#8a5230' },
        { nome: 'Ébano', hex: '#53311d' }
      ]
    }
  },
  racePaletteMap: {}
};

export class UIController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.gameData = null;
    this.itemsById = {};
    this.skillsById = {};
    this.classesById = {};
    this.questsList = [];
    this.questsById = {};
    this.activeShopNpc = null;
    this.shopMode = 'buy';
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
    this.previewClassSkills = document.getElementById('preview-class-skills');
    this.previewBg = document.getElementById('preview-bg');
    this.previewScaleInfo = document.getElementById('preview-scale-info');
    this.raceSearch = document.getElementById('race-search');
    this.raceGrid = document.getElementById('race-grid');
    this.classGrid = document.getElementById('class-grid');
    this.faceGrid = document.getElementById('face-grid');
    this.hairStyleGrid = document.getElementById('hair-style-grid');
    this.skinPaletteLabel = document.getElementById('skin-palette-label');
    this.creatorDynamicSummary = document.getElementById('creator-dynamic-summary');
    this.bodyButtons = Array.from(document.querySelectorAll('[data-body]'));
    this.btnGenerateAiVisual = document.getElementById('btn-generate-ai-visual');
    this.btnRegenerateAiVisual = document.getElementById('btn-regenerate-ai-visual');
    this.aiGenStatus = document.getElementById('ai-gen-status');
    this.creatorPortraitCanvas = document.getElementById('creator-portrait-canvas');
    this.creatorPortraitImg = document.getElementById('creator-portrait-img');
    this.creatorPortraitCaption = document.getElementById('creator-portrait-caption');
    this.creatorStepTabs = Array.from(document.querySelectorAll('[data-creator-tab]'));
    this.creatorPanes = Array.from(document.querySelectorAll('[data-creator-pane]'));
    this.previewCanvas = document.getElementById('creator-preview-canvas');
    this.previewCtx = this.previewCanvas ? this.previewCanvas.getContext('2d') : null;
    this.btnFlipPreview = document.getElementById('btn-flip-preview');
    this.animButtons = Array.from(document.querySelectorAll('.mini-anim-btn'));
    this.btnRandomVisual = document.getElementById('btn-random-visual');
    this.previewDir = 'right';
    this.previewAnim = 'idle';
    this.previewRaf = null;
    this.lastSlotCharacters = null;
    this.lastMaxSlots = 3;
    this.lastHudPortraitKey = '';
    this.appearanceOptions = FALLBACK_APPEARANCE_OPTIONS;
    this.appearance = {
      gender: 'm',
      bodyId: 'masculino',
      bodyType: 'masculino',
      faceId: 'jovem',
      faceStyle: 'jovem',
      hairStyle: 'curto',
      hairColor: '#5c341d',
      skinTone: '#f1c29b',
      skinColor: '#f1c29b',
      hueShift: 'original',
      auraColor: 'none',
      customSpriteUrl: null,
      portraitUrl: null,
      spritesheetUrl: null
    };

    // HUD DOM
    this.sceneFade = document.getElementById('scene-fade');
    this.hudPortraitCanvas = document.getElementById('hud-portrait-canvas');
    this.hudPortraitImg = document.getElementById('hud-portrait-img');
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
      sheet: document.getElementById('panel-sheet'),
      npc: document.getElementById('panel-npc'),
      shop: document.getElementById('panel-shop'),
      journal: document.getElementById('panel-journal'),
      party: document.getElementById('panel-party'),
      atlas: document.getElementById('panel-atlas'),
      menu: document.getElementById('panel-menu')
    };
    this.partyState = null;
    this.playersInMap = [];
    this.mySocketId = null;
    this.currentMapId = null;
    this.pendingInvite = null;
    this.chatChannel = 'global';
    this.partyHud = document.getElementById('party-hud');
    this.partyHudToggle = document.getElementById('party-hud-toggle');
    this.partyHudCount = document.getElementById('party-hud-count');
    this.partyHudList = document.getElementById('party-hud-list');
    this.partyInviteBanner = document.getElementById('party-invite-banner');
    this.partyInviteText = document.getElementById('party-invite-text');
    this.btnPartyAccept = document.getElementById('btn-party-accept');
    this.btnPartyDecline = document.getElementById('btn-party-decline');
    this.partyInviteForm = document.getElementById('party-invite-form');
    this.partyInviteInput = document.getElementById('party-invite-input');
    this.partyModalCount = document.getElementById('party-modal-count');
    this.partyMembersList = document.getElementById('party-members-list');
    this.partyModalActions = document.getElementById('party-modal-actions');
    this.partyNearbyList = document.getElementById('party-nearby-list');
    this.chatChanGlobal = document.getElementById('chat-chan-global');
    this.chatChanParty = document.getElementById('chat-chan-party');
    this.journalMode = 'main';
    this.journalTabMain = document.getElementById('journal-tab-main');
    this.journalTabSide = document.getElementById('journal-tab-side');
    this.journalSummary = document.getElementById('journal-summary');
    this.journalList = document.getElementById('journal-list');
    this.btnMenuShake = document.getElementById('btn-menu-shake');
    this.qtToggle = document.getElementById('qt-toggle');
    this.worldAtlas = null;
    this.activeAtlasRealmId = 'all';
    this.atlasMapSvg = document.getElementById('atlas-map-svg');
    this.atlasSummary = document.getElementById('atlas-summary');
    this.atlasRealmTabs = document.getElementById('atlas-realm-tabs');
    this.atlasRealmDesc = document.getElementById('atlas-realm-desc');
    this.atlasLocationsList = document.getElementById('atlas-locations-list');
    this.npcDialogTopics = document.getElementById('npc-dialog-topics');
    this.equipSlotsGrid = document.getElementById('equip-slots-grid');
    this.bagItemsGrid = document.getElementById('bag-items-grid');
    this.skillsList = document.getElementById('skills-list');
    this.sheetPointsBanner = document.getElementById('sheet-points-banner');
    this.sheetAttrsGrid = document.getElementById('sheet-attrs-grid');
    this.sheetCombatStats = document.getElementById('sheet-combat-stats');
    this.btnToggleShake = document.getElementById('btn-toggle-shake');

    // Quest Tracker, NPC Dialogue & Shop DOM
    this.questTracker = document.getElementById('quest-tracker');
    this.qtTitle = document.getElementById('qt-title');
    this.qtObjectives = document.getElementById('qt-objectives');
    this.npcInteractBar = document.getElementById('npc-interact-bar');
    this.npcInteractHint = document.getElementById('npc-interact-hint');
    this.btnInteract = document.getElementById('btn-interact');
    this.npcDialogName = document.getElementById('npc-dialog-name');
    this.npcDialogTitle = document.getElementById('npc-dialog-title');
    this.npcDialogGreeting = document.getElementById('npc-dialog-greeting');
    this.npcQuestBox = document.getElementById('npc-quest-box');
    this.npcDialogActions = document.getElementById('npc-dialog-actions');
    this.shopTitle = document.getElementById('shop-title');
    this.shopPlayerGold = document.getElementById('shop-player-gold');
    this.shopTabBuy = document.getElementById('shop-tab-buy');
    this.shopTabSell = document.getElementById('shop-tab-sell');
    this.shopList = document.getElementById('shop-list');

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
    this.charClass.addEventListener('change', () => {
      this.clearGeneratedVisualNote();
      this.updateCreatorPreview();
    });
    this.charBg.addEventListener('change', () => this.updateCreatorPreview());
    this.charName.addEventListener('input', () => this.updateDynamicSummary());
    this.raceSearch?.addEventListener('input', () => this.renderRaceGrid(this.raceSearch.value));

    this.btnFlipPreview?.addEventListener('click', () => {
      this.previewDir = this.previewDir === 'left' ? 'right' : 'left';
      this.btnFlipPreview.classList.toggle('active', this.previewDir === 'left');
    });

    for (const aBtn of this.animButtons) {
      aBtn.addEventListener('click', () => {
        this.previewAnim = aBtn.dataset.anim;
        for (const b of this.animButtons) b.classList.toggle('active', b === aBtn);
      });
    }

    for (const bBtn of this.bodyButtons) {
      bBtn.addEventListener('click', () => {
        const bodyId = bBtn.dataset.body || 'masculino';
        const bodyCfg = (this.appearanceOptions.bodies || []).find((x) => x.id === bodyId);
        this.appearance.bodyId = bodyId;
        this.appearance.bodyType = bodyId;
        this.appearance.gender = bodyCfg?.baseGender || (bodyId === 'feminino' || bodyId === 'esguio' ? 'f' : 'm');
        for (const b of this.bodyButtons) b.classList.toggle('active', b === bBtn);
        this.clearGeneratedVisualNote();
        this.renderFaceCards();
        this.drawCreatorPreviewSprite();
        this.updateCreatorPortrait();
        this.updateDynamicSummary();
      });
    }

    this.btnGenerateAiVisual?.addEventListener('click', () => this.handleGenerateAiVisual(false));
    this.btnRegenerateAiVisual?.addEventListener('click', () => this.handleGenerateAiVisual(true));
    this.btnRandomVisual?.addEventListener('click', () => this.randomizeVisual());

    this.renderFaceCards();
    this.renderHairStyles();
    this.renderSwatches();
    this.startPreviewLoop();

    // Redraw portraits automatically as soon as any 2.5D PNG finishes loading
    onSpriteLoaded(() => {
      if (this.lastSlotCharacters && document.body.classList.contains('screen-select')) {
        this.redrawSlotPortraits();
      }
      if (document.body.classList.contains('screen-creator')) {
        this.updateCreatorPortrait();
      }
      if (this.lastPlayer && document.body.classList.contains('screen-game')) {
        this.updateHudPortrait(this.lastPlayer, true);
      }
    });

    for (const tabBtn of this.creatorStepTabs) {
      tabBtn.addEventListener('click', () => this.setCreatorTab(tabBtn.dataset.creatorTab));
    }
    for (const jumpBtn of document.querySelectorAll('[data-jump-tab]')) {
      jumpBtn.addEventListener('click', () => this.setCreatorTab(jumpBtn.dataset.jumpTab));
    }

    this.creatorForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const charName = this.charName.value.trim();
      if (charName.length < 2) {
        this.setCreatorTab('final');
        this.charName.focus();
        this.setCreatorError('Informe um nome com pelo menos 2 letras na aba 4.');
        return;
      }
      this.setCreatorError('');
      this.creatorSubmit.disabled = true;
      this.cb.onCreateCharacter({
        name: charName,
        raceId: this.charRace.value,
        classId: this.charClass.value,
        backgroundId: this.charBg.value,
        appearance: { ...this.appearance }
      });
    });

    document.getElementById('btn-open-inv').addEventListener('click', () => this.togglePanel('inventory'));
    document.getElementById('btn-open-skills').addEventListener('click', () => this.togglePanel('skills'));
    document.getElementById('btn-open-sheet').addEventListener('click', () => this.togglePanel('sheet'));
    document.getElementById('btn-open-journal')?.addEventListener('click', () => this.togglePanel('journal'));
    document.getElementById('btn-open-party')?.addEventListener('click', () => this.togglePanel('party'));
    document.getElementById('btn-open-atlas')?.addEventListener('click', () => this.togglePanel('atlas'));

    if (window.innerWidth <= 820) this.partyHud?.classList.add('collapsed');
    this.partyHudToggle?.addEventListener('click', () => {
      this.partyHud?.classList.toggle('collapsed');
    });

    this.btnPartyAccept?.addEventListener('click', () => {
      if (!this.pendingInvite) return;
      this.cb.onPartyRespond?.(this.pendingInvite.inviteId, true);
      this.hidePartyInvite(this.pendingInvite.inviteId);
    });
    this.btnPartyDecline?.addEventListener('click', () => {
      if (!this.pendingInvite) return;
      this.cb.onPartyRespond?.(this.pendingInvite.inviteId, false);
      this.hidePartyInvite(this.pendingInvite.inviteId);
    });

    this.partyInviteForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const targetName = this.partyInviteInput?.value.trim();
      if (!targetName) return;
      this.cb.onPartyInvite?.({ targetName });
      if (this.partyInviteInput) this.partyInviteInput.value = '';
    });

    this.chatChanGlobal?.addEventListener('click', () => this.setChatChannel('global'));
    this.chatChanParty?.addEventListener('click', () => this.setChatChannel('party'));
    document.getElementById('btn-open-menu')?.addEventListener('click', () => this.togglePanel('menu'));

    this.journalTabMain?.addEventListener('click', () => {
      this.journalMode = 'main';
      if (this.lastPlayer) this.renderJournalPanel(this.lastPlayer);
    });
    this.journalTabSide?.addEventListener('click', () => {
      this.journalMode = 'side';
      if (this.lastPlayer) this.renderJournalPanel(this.lastPlayer);
    });

    const syncShakeLabels = (on) => {
      const txt = `Tremor de Câmera: ${on ? 'Ligado' : 'Desligado'}`;
      if (this.btnToggleShake) this.btnToggleShake.textContent = txt;
      if (this.btnMenuShake) this.btnMenuShake.textContent = txt;
    };
    if (this.cb.isShakeEnabled) syncShakeLabels(this.cb.isShakeEnabled());
    this.btnToggleShake?.addEventListener('click', () => {
      if (this.cb.onToggleShake) syncShakeLabels(this.cb.onToggleShake());
    });
    this.btnMenuShake?.addEventListener('click', () => {
      if (this.cb.onToggleShake) syncShakeLabels(this.cb.onToggleShake());
    });

    this.qtToggle?.addEventListener('click', () => {
      const collapsed = this.questTracker.classList.toggle('collapsed');
      this.qtToggle.textContent = collapsed ? '▸' : '▾';
    });
    this.shopTabBuy.addEventListener('click', () => {
      this.shopMode = 'buy';
      this.renderShopPanel();
    });
    this.shopTabSell.addEventListener('click', () => {
      this.shopMode = 'sell';
      this.renderShopPanel();
    });

    for (const btn of document.querySelectorAll('[data-close-panel]')) {
      btn.addEventListener('click', () => this.closePanels());
    }
    this.panelBackdrop.addEventListener('click', (e) => {
      if (e.target === this.panelBackdrop) this.closePanels();
    });

    if (window.innerWidth <= 820) this.chatBox.classList.add('collapsed');
    this.chatToggle.addEventListener('click', () => {
      const isCollapsed = this.chatBox.classList.toggle('collapsed');
      if (!isCollapsed) {
        this.chatBox.classList.remove('passive');
        this.chatLog.scrollTop = this.chatLog.scrollHeight;
      } else {
        this.chatBox.classList.add('passive');
      }
    });

    this.chatInput.addEventListener('focus', () => {
      this.chatBox.classList.remove('collapsed', 'passive');
      this.chatLog.scrollTop = this.chatLog.scrollHeight;
    });

    this.chatInput.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement !== this.chatInput) {
          this.chatBox.classList.add('passive');
        }
      }, 150);
    });

    // Pressing Enter opens & focuses the collapsible chat cleanly
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && document.body.classList.contains('screen-game') && !this.activePanel) {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          this.chatBox.classList.remove('collapsed', 'passive');
          this.chatInput.focus();
        }
      }
    });

    this.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.chatInput.value.trim();
      if (!text) {
        this.chatInput.blur();
        return;
      }
      const outbound = this.chatChannel === 'party' && !text.startsWith('/') ? `/p ${text}` : text;
      this.cb.onSendChat(outbound);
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

  setCreatorTab(tabName) {
    for (const btn of this.creatorStepTabs) {
      btn.classList.toggle('active', btn.dataset.creatorTab === tabName);
    }
    for (const pane of this.creatorPanes) {
      pane.classList.toggle('active', pane.dataset.creatorPane === tabName);
    }
  }

  clearGeneratedVisualNote() {
    if (this.appearance.customSpriteUrl || this.appearance.portraitUrl || this.appearance.spritesheetUrl) {
      this.appearance.customSpriteUrl = null;
      this.appearance.portraitUrl = null;
      this.appearance.spritesheetUrl = null;
      this.btnRegenerateAiVisual?.classList.add('hidden');
      if (this.aiGenStatus) {
        this.aiGenStatus.textContent = 'Aparência alterada — clique em "✨ Gerar Visual Único (IA)" para pintar esta combinação.';
      }
      this.updateCreatorPortrait();
    }
  }

  async handleGenerateAiVisual(regenerate = false) {
    if (!this.cb.onGenerateVisual || !this.btnGenerateAiVisual) return;
    this.btnGenerateAiVisual.disabled = true;
    if (this.btnRegenerateAiVisual) this.btnRegenerateAiVisual.disabled = true;
    const origText = this.btnGenerateAiVisual.textContent;
    this.btnGenerateAiVisual.textContent = regenerate ? '⏳ Regerando variação (~5s)...' : '⏳ Pintando Sprite e Retrato (~5s)...';
    if (this.aiGenStatus) {
      this.aiGenStatus.textContent = 'Gerando visual exclusivo via Cloudflare Workers AI e salvando no Supabase Storage...';
    }

    try {
      const res = await this.cb.onGenerateVisual({
        raceId: this.charRace.value || 'humano',
        classId: this.charClass.value || 'guerreiro',
        bodyId: this.appearance.bodyId || 'masculino',
        faceId: this.appearance.faceId || 'jovem',
        hairStyle: this.appearance.hairStyle || 'curto',
        hairColor: this.appearance.hairColor || '#5c341d',
        skinTone: this.appearance.skinTone || '#f1c29b',
        regenerate
      });

      if (res && res.ok && res.customSpriteUrl) {
        this.appearance.customSpriteUrl = res.customSpriteUrl;
        this.appearance.portraitUrl = res.portraitUrl || null;
        this.appearance.spritesheetUrl = res.spritesheetUrl || null;
        this.btnRegenerateAiVisual?.classList.remove('hidden');
        if (this.aiGenStatus) {
          const storageLabel = res.storage === 'supabase' ? 'salvo na nuvem (Supabase)' : 'salvo localmente';
          this.aiGenStatus.textContent = res.cached
            ? '✓ Visual exclusivo carregado do cache com sucesso!'
            : `✓ Sprite 2.5D transparente e Retrato exclusivo gerados (${storageLabel})!`;
        }
        this.updateCreatorPortrait();
        this.drawCreatorPreviewSprite();
      } else {
        if (this.aiGenStatus) {
          this.aiGenStatus.textContent = (res && res.error) || 'Cota indisponível no momento — usando sprite padrão da classe.';
        }
      }
    } catch (err) {
      if (this.aiGenStatus) {
        this.aiGenStatus.textContent = `${err.message || 'Falha na geração'} — usando sprite padrão da classe.`;
      }
    } finally {
      this.btnGenerateAiVisual.disabled = false;
      if (this.btnRegenerateAiVisual) this.btnRegenerateAiVisual.disabled = false;
      this.btnGenerateAiVisual.textContent = origText;
    }
  }

  resetCreatorForm() {
    this.charName.value = '';
    if (this.raceSearch) this.raceSearch.value = '';
    this.appearance.customSpriteUrl = null;
    this.appearance.portraitUrl = null;
    this.appearance.spritesheetUrl = null;
    this.btnRegenerateAiVisual?.classList.add('hidden');
    if (this.aiGenStatus) {
      this.aiGenStatus.textContent = 'Opcional (~4-6s): pinta um Sprite 2.5D transparente e Retrato sob medida salvos na nuvem.';
    }
    this.setCreatorError('');
    this.creatorSubmit.disabled = false;
    this.setCreatorTab('raca');
    this.renderRaceGrid('');
    this.renderClassGrid();
    this.renderFaceCards();
    this.renderHairStyles();
    this.renderSwatches();
    this.updateCreatorPreview();
  }

  getActiveSkinPalette(raceId) {
    const opts = this.appearanceOptions || FALLBACK_APPEARANCE_OPTIONS;
    const key = (opts.racePaletteMap && opts.racePaletteMap[raceId]) || 'humanoide';
    const pal = (opts.skinPalettes && opts.skinPalettes[key]) || opts.skinPalettes?.humanoide || FALLBACK_APPEARANCE_OPTIONS.skinPalettes.humanoide;
    return pal;
  }

  randomizeVisual() {
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const opts = this.appearanceOptions || FALLBACK_APPEARANCE_OPTIONS;
    const bodyObj = pick(opts.bodies || FALLBACK_APPEARANCE_OPTIONS.bodies);
    const faceObj = pick(opts.faces || FALLBACK_APPEARANCE_OPTIONS.faces);
    const hairStyleObj = pick(opts.hairStyles || FALLBACK_APPEARANCE_OPTIONS.hairStyles);
    const hairColorObj = pick(opts.hairColors || FALLBACK_APPEARANCE_OPTIONS.hairColors);
    const skinPal = this.getActiveSkinPalette(this.charRace.value || 'humano');
    const skinObj = pick(skinPal.colors);

    this.appearance = {
      gender: bodyObj.baseGender || 'm',
      bodyId: bodyObj.id,
      bodyType: bodyObj.id,
      faceId: faceObj.id,
      faceStyle: faceObj.id,
      hairStyle: hairStyleObj.id,
      hairColor: hairColorObj.hex,
      skinTone: skinObj.hex,
      skinColor: skinObj.hex,
      hueShift: pick(HUE_KEYS),
      auraColor: pick(AURA_PRESETS).id,
      customSpriteUrl: null,
      portraitUrl: null
    };
    this.btnRegenerateAiVisual?.classList.add('hidden');
    for (const b of this.bodyButtons) b.classList.toggle('active', b.dataset.body === bodyObj.id);
    this.renderFaceCards();
    this.renderHairStyles();
    this.renderSwatches();
    this.updateCreatorPortrait();
    this.updateDynamicSummary();
    this.drawCreatorPreviewSprite();
  }

  getPresetFaceUrl(faceId, gender) {
    const g = gender === 'f' ? 'f' : 'm';
    const f = (this.appearanceOptions?.faces || []).find((x) => x.id === faceId);
    if (f && f.thumbnailPattern) {
      return f.thumbnailPattern.replace('{gender}', g);
    }
    return `/assets/portraits/presets/${faceId || 'jovem'}_${g}.png`;
  }

  renderPortraitInto(imgEl, canvasEl, charData, allowPresetFallback = false) {
    if (!imgEl || !canvasEl) return;
    const customUrl = charData?.appearance?.portraitUrl || null;
    const presetUrl = allowPresetFallback
      ? this.getPresetFaceUrl(charData?.appearance?.faceId || charData?.appearance?.faceStyle || 'jovem', charData?.appearance?.gender)
      : null;
    const targetUrl = customUrl || presetUrl;

    if (targetUrl) {
      if (imgEl.dataset.loadedUrl !== targetUrl) {
        imgEl.dataset.loadedUrl = targetUrl;
        imgEl.onerror = () => {
          imgEl.classList.add('hidden');
          canvasEl.classList.remove('hidden');
          this.drawBustFallbackCanvas(canvasEl, charData);
        };
        imgEl.src = targetUrl;
      }
      imgEl.classList.remove('hidden');
      canvasEl.classList.add('hidden');
      return;
    }

    imgEl.classList.add('hidden');
    imgEl.removeAttribute('src');
    delete imgEl.dataset.loadedUrl;
    canvasEl.classList.remove('hidden');
    this.drawBustFallbackCanvas(canvasEl, charData);
  }

  drawBustFallbackCanvas(canvasEl, charData) {
    const ctx = canvasEl.getContext('2d');
    const w = canvasEl.width;
    const h = canvasEl.height;
    ctx.clearRect(0, 0, w, h);
    drawSprite25DCharacter(ctx, charData, w / 2, h * 1.48, 0, { state: 'idle', time: 0 }, {
      baseHeight: h * 1.62,
      flipX: false,
      ignoreRaceScale: true
    });
  }

  updateCreatorPortrait() {
    const clsId = this.charClass.value || 'guerreiro';
    const raceId = this.charRace.value || 'humano';
    if (this.creatorPortraitCaption) {
      this.creatorPortraitCaption.textContent = this.appearance.portraitUrl ? 'Retrato IA' : 'Retrato';
    }
    this.renderPortraitInto(
      this.creatorPortraitImg,
      this.creatorPortraitCanvas,
      { raceId, classId: clsId, appearance: this.appearance },
      true
    );
  }

  updateHudPortrait(player, force = false) {
    if (!player || !this.hudPortraitImg || !this.hudPortraitCanvas) return;
    const key = `${player.characterId}|${player.classId}|${player.appearance?.portraitUrl || ''}|${player.appearance?.customSpriteUrl || ''}|${player.appearance?.hueShift || ''}|${player.appearance?.bodyType || ''}`;
    if (!force && key === this.lastHudPortraitKey) return;
    this.lastHudPortraitKey = key;
    this.renderPortraitInto(this.hudPortraitImg, this.hudPortraitCanvas, player);
  }

  triggerSceneFade() {
    if (!this.sceneFade) return;
    this.sceneFade.classList.add('active');
    clearTimeout(this.fadeTimer);
    this.fadeTimer = setTimeout(() => {
      this.sceneFade.classList.remove('active');
    }, 240);
  }

  startPreviewLoop() {
    const step = (now) => {
      if (document.body.classList.contains('screen-creator')) {
        this.drawCreatorPreviewSprite(now);
      }
      this.previewRaf = requestAnimationFrame(step);
    };
    this.previewRaf = requestAnimationFrame(step);
  }

  setGameData(data) {
    this.gameData = data;
    this.itemsById = Object.fromEntries((data.items || []).map((i) => [i.id, i]));
    this.skillsById = Object.fromEntries((data.skills || []).map((s) => [s.id, s]));
    this.classesById = Object.fromEntries((data.classes || []).map((c) => [c.id, c]));
    this.questsList = data.quests || [];
    this.questsById = Object.fromEntries(this.questsList.map((q) => [q.id, q]));
    this.worldAtlas = data.worldAtlas || null;
    if (data.appearanceOptions) {
      this.appearanceOptions = data.appearanceOptions;
    }
    preloadClassSprites((data.classes || []).map((c) => c.id));
    this.populateCreatorSelects();
    this.renderFaceCards();
    this.renderHairStyles();
    this.renderSwatches();
  }

  redrawSlotPortraits() {
    const avatars = this.characterSlotsGrid.querySelectorAll('.char-avatar[data-char-idx]');
    for (const box of avatars) {
      const idx = Number(box.dataset.charIdx);
      const char = this.lastSlotCharacters && this.lastSlotCharacters[idx];
      if (!char) continue;
      const imgEl = box.querySelector('img');
      const canvasEl = box.querySelector('canvas');
      if (char.appearance?.portraitUrl && imgEl && canvasEl) {
        this.renderPortraitInto(imgEl, canvasEl, char);
      } else if (canvasEl) {
        if (imgEl) imgEl.classList.add('hidden');
        canvasEl.classList.remove('hidden');
        const mctx = canvasEl.getContext('2d');
        mctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        drawSprite25DCharacter(mctx, char, canvasEl.width / 2, canvasEl.height - 8, 0, {
          state: 'idle',
          time: 0
        }, {
          baseHeight: 54,
          flipX: false
        });
      }
    }
  }

  renderCharacterSlots(characters, maxSlots = 3) {
    this.lastSlotCharacters = characters || [];
    this.lastMaxSlots = maxSlots;
    this.characterSlotsGrid.innerHTML = '';
    const list = this.lastSlotCharacters;

    for (let i = 0; i < maxSlots; i += 1) {
      const char = list[i];
      const card = document.createElement('div');

      if (char) {
        card.className = 'char-slot-card';
        card.innerHTML = `
          <div>
            <div class="char-slot-head">
              <div class="char-avatar" data-char-idx="${i}">
                <canvas width="64" height="74"></canvas>
                <img class="hidden" alt="${char.name}">
              </div>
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

    this.redrawSlotPortraits();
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

    this.renderRaceGrid('');
    this.renderClassGrid();
    this.updateCreatorPreview();
  }

  renderRaceGrid(filterText = '') {
    if (!this.raceGrid || !this.gameData) return;
    const q = String(filterText || '').trim().toLowerCase();
    const selectedId = this.charRace.value || (this.gameData.races[0] && this.gameData.races[0].id);
    this.raceGrid.innerHTML = '';

    const races = this.gameData.races.filter((r) => {
      if (!q) return true;
      return (
        r.nome.toLowerCase().includes(q) ||
        r.tracoNome.toLowerCase().includes(q) ||
        r.origem.toLowerCase().includes(q)
      );
    });

    for (const r of races) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `race-card-btn${r.id === selectedId ? ' active' : ''}`;
      btn.innerHTML = `<strong>${r.nome}</strong><small>${r.origem} · ${r.tracoNome}</small>`;
      btn.addEventListener('click', () => {
        this.charRace.value = r.id;
        const pal = this.getActiveSkinPalette(r.id);
        if (pal && pal.colors && pal.colors.length > 0) {
          const valid = pal.colors.some((c) => c.hex.toLowerCase() === String(this.appearance.skinTone || '').toLowerCase());
          if (!valid) {
            this.appearance.skinTone = pal.colors[0].hex;
            this.appearance.skinColor = pal.colors[0].hex;
          }
        }
        this.clearGeneratedVisualNote();
        this.renderRaceGrid(this.raceSearch ? this.raceSearch.value : '');
        this.renderSwatches();
        this.updateCreatorPreview();
      });
      this.raceGrid.appendChild(btn);
    }
  }

  renderClassGrid() {
    if (!this.classGrid || !this.gameData) return;
    const selectedId = this.charClass.value || (this.gameData.classes[0] && this.gameData.classes[0].id);
    this.classGrid.innerHTML = '';
    for (const c of this.gameData.classes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `class-card-btn${c.id === selectedId ? ' active' : ''}`;
      btn.innerHTML = `
        <span class="class-card-icon">${CLASS_ICONS[c.id] || '⚔️'}</span>
        <div>
          <strong>${c.nome}</strong>
          <small>${c.atributoPrincipal} · HP ${c.hpBase}</small>
        </div>
      `;
      btn.addEventListener('click', () => {
        this.charClass.value = c.id;
        this.clearGeneratedVisualNote();
        this.renderClassGrid();
        this.updateCreatorPreview();
      });
      this.classGrid.appendChild(btn);
    }
  }

  renderFaceCards() {
    if (!this.faceGrid) return;
    const faces = this.appearanceOptions?.faces || FALLBACK_APPEARANCE_OPTIONS.faces;
    const g = this.appearance.gender === 'f' ? 'f' : 'm';
    const currentFace = this.appearance.faceId || this.appearance.faceStyle || 'jovem';
    this.faceGrid.innerHTML = '';

    for (const f of faces) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `face-card-btn${f.id === currentFace ? ' active' : ''}`;
      const thumbUrl = this.getPresetFaceUrl(f.id, g);
      const fallbackEmoji = FACE_FALLBACK_ICONS[f.id] || '🧑';
      btn.innerHTML = `
        <div class="face-thumb-box">
          <img src="${thumbUrl}" alt="${f.nome}" onerror="this.style.display='none';this.nextElementSibling.style.display='inline'">
          <span style="display:none">${fallbackEmoji}</span>
        </div>
        <span>${f.nome}</span>
      `;
      btn.addEventListener('click', () => {
        this.appearance.faceId = f.id;
        this.appearance.faceStyle = f.id;
        this.clearGeneratedVisualNote();
        this.renderFaceCards();
        this.updateCreatorPortrait();
        this.updateDynamicSummary();
      });
      this.faceGrid.appendChild(btn);
    }
  }

  renderHairStyles() {
    if (!this.hairStyleGrid) return;
    const styles = this.appearanceOptions?.hairStyles || FALLBACK_APPEARANCE_OPTIONS.hairStyles;
    this.hairStyleGrid.innerHTML = '';
    for (const hs of styles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `choice-pill${this.appearance.hairStyle === hs.id ? ' active' : ''}`;
      btn.textContent = hs.nome;
      btn.addEventListener('click', () => {
        this.appearance.hairStyle = hs.id;
        this.clearGeneratedVisualNote();
        this.renderHairStyles();
        this.updateDynamicSummary();
      });
      this.hairStyleGrid.appendChild(btn);
    }
  }

  updateDynamicSummary() {
    if (!this.creatorDynamicSummary || !this.gameData) return;
    const race = this.gameData.races.find((r) => r.id === this.charRace.value) || this.gameData.races[0];
    const cls = this.gameData.classes.find((c) => c.id === this.charClass.value) || this.gameData.classes[0];
    const body = (this.appearanceOptions?.bodies || []).find((b) => b.id === this.appearance.bodyId);
    const face = (this.appearanceOptions?.faces || []).find((f) => f.id === this.appearance.faceId);
    const heroName = (this.charName && this.charName.value.trim()) || 'Novo Aventureiro';
    const weaponName = STARTER_WEAPON_LABEL[cls.id] || 'Arma Inicial';

    this.creatorDynamicSummary.innerHTML = `
      <div class="sum-title">${heroName}</div>
      <div class="sum-meta">${race.nome} · ${CLASS_ICONS[cls.id] || '⚔️'} ${cls.nome} (${weaponName})</div>
      <div class="sum-trait"><strong>Traço:</strong> ${race.tracoNome} · <strong>Visual:</strong> ${body?.nome || 'Masculino'} / Rosto ${face?.nome || 'Jovem'}</div>
    `;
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
      const pct = Math.min(100, Math.round((attrs[key] / 16) * 100));
      const row = document.createElement('div');
      row.className = 'attr-bar-item';
      row.innerHTML = `
        <span class="attr-bar-key">${key}</span>
        <div class="attr-bar-track"><div class="attr-bar-fill${bonus ? ' boosted' : ''}" style="width:${pct}%"></div></div>
        <span class="attr-bar-val">${attrs[key]}${bonus ? `<small>+${bonus}</small>` : ''}</span>
      `;
      this.previewAttrs.appendChild(row);
    }

    this.previewStats.innerHTML = [
      ['HP Máximo', maxHp],
      ['MP Máximo', maxMp],
      ['ATK Base', atk],
      ['Velocidade', speed]
    ].map(([k, v]) => `<div class="stat-row"><span>${k}</span><strong>${v}</strong></div>`).join('');

    const scaleInfo = getRaceScaleInfo(race.id);
    this.previewRace.innerHTML = `
      <strong>${race.nome} — ${race.tracoNome}</strong>
      <div class="sub">Origem: ${race.origem} · Escala 2.5D: ${scaleInfo.label}</div>
      <div>${race.tracoDescricao}</div>
    `;

    if (this.previewScaleInfo) {
      this.previewScaleInfo.innerHTML = `
        <div>
          <strong>${race.nome}</strong>
          <div class="sub">Ajuste automático de altura no mapa e na prévia.</div>
        </div>
        <span class="scale-badge">${scaleInfo.label}</span>
      `;
    }

    this.previewClass.innerHTML = `
      <strong>${CLASS_ICONS[cls.id] || '⚔️'} ${cls.nome} (${cls.atributoPrincipal})</strong>
      <div class="sub">HP Base: ${cls.hpBase} · MP Base: ${cls.mpBase || 50} · Alcance: ${cls.alcanceAtaque}</div>
      <div>${cls.habilidadeEspecial?.descricao || ''}</div>
    `;

    if (this.previewClassSkills) {
      const clsSkills = (this.gameData?.skills || [])
        .filter((s) => s.allowedClasses.includes(cls.id))
        .sort((a, b) => a.minLevel - b.minLevel);
      this.previewClassSkills.innerHTML = clsSkills
        .map((s) => `<div class="creator-skill-chip"><strong>Nv.${s.minLevel} · ${s.nome}</strong><small>${s.mpCost} MP · ${s.tipo}</small></div>`)
        .join('');
    }

    if (this.previewBg) {
      const bonusStr = Object.entries(bg.bonus || {}).map(([k, v]) => `+${v} ${k}`).join(' · ');
      this.previewBg.innerHTML = `
        <strong>${bg.nome} (${bonusStr})</strong>
        <div>${bg.descricao || ''}</div>
      `;
    }

    this.updateDynamicSummary();
    this.updateCreatorPortrait();
    this.drawCreatorPreviewSprite();
  }

  renderSwatches() {
    const opts = this.appearanceOptions || FALLBACK_APPEARANCE_OPTIONS;
    const raceId = this.charRace?.value || 'humano';
    const skinPal = this.getActiveSkinPalette(raceId);
    if (this.skinPaletteLabel && skinPal?.label) {
      this.skinPaletteLabel.textContent = skinPal.label;
    }

    const skinEl = document.getElementById('palette-skin');
    if (skinEl && skinPal?.colors) {
      skinEl.innerHTML = '';
      for (const c of skinPal.colors) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const active = String(this.appearance.skinTone || '').toLowerCase() === c.hex.toLowerCase();
        btn.className = `swatch-btn${active ? ' active' : ''}`;
        btn.style.background = c.hex;
        btn.title = c.nome;
        btn.addEventListener('click', () => {
          this.appearance.skinTone = c.hex;
          this.appearance.skinColor = c.hex;
          this.clearGeneratedVisualNote();
          this.renderSwatches();
        });
        skinEl.appendChild(btn);
      }
    }

    const hairEl = document.getElementById('palette-hair');
    if (hairEl) {
      hairEl.innerHTML = '';
      for (const hc of opts.hairColors || FALLBACK_APPEARANCE_OPTIONS.hairColors) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const active = String(this.appearance.hairColor || '').toLowerCase() === hc.hex.toLowerCase();
        btn.className = `swatch-btn${active ? ' active' : ''}`;
        btn.style.background = hc.hex;
        btn.title = hc.nome;
        btn.addEventListener('click', () => {
          this.appearance.hairColor = hc.hex;
          this.clearGeneratedVisualNote();
          this.renderSwatches();
        });
        hairEl.appendChild(btn);
      }
    }

    const hueEl = document.getElementById('palette-hue');
    if (hueEl) {
      hueEl.innerHTML = '';
      for (const preset of Object.values(HUE_PRESETS)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `hue-pill${this.appearance.hueShift === preset.id ? ' active' : ''}`;
        btn.innerHTML = `<span class="hue-dot" style="background:${preset.swatch}"></span><span>${preset.label}</span>`;
        btn.addEventListener('click', () => {
          this.appearance.hueShift = preset.id;
          this.renderSwatches();
          this.drawCreatorPreviewSprite();
        });
        hueEl.appendChild(btn);
      }
    }

    const auraEl = document.getElementById('palette-aura');
    if (auraEl) {
      auraEl.innerHTML = '';
      for (const preset of AURA_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isNone = preset.id === 'none';
        btn.className = `swatch-btn${isNone ? ' no-cape' : ''}${this.appearance.auraColor === preset.id ? ' active' : ''}`;
        btn.title = preset.label;
        if (isNone) btn.textContent = 'Nenhuma';
        else btn.style.background = preset.id;
        btn.addEventListener('click', () => {
          this.appearance.auraColor = preset.id;
          this.renderSwatches();
          this.drawCreatorPreviewSprite();
        });
        auraEl.appendChild(btn);
      }
    }
  }

  drawCreatorPreviewSprite(now = performance.now()) {
    if (!this.previewCtx || !this.previewCanvas) return;
    const ctx = this.previewCtx;
    const w = this.previewCanvas.width;
    const h = this.previewCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Stone pedestal with soft sapphire/gold glow
    const pedX = Math.floor(w / 2);
    const pedY = h - 24;
    const glow = ctx.createRadialGradient(pedX, pedY, 10, pedX, pedY, 80);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(pedX, pedY, 80, 24, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#c8a253';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(pedX, pedY + 4, 64, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.ellipse(pedX, pedY, 58, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    const clsId = this.charClass.value || 'guerreiro';
    const raceId = this.charRace.value || 'humano';
    const clsObj = this.classesById[clsId];
    drawSprite25DCharacter(
      ctx,
      {
        raceId,
        classId: clsId,
        color: clsObj?.cor || '#38bdf8',
        appearance: this.appearance,
        equipment: {}
      },
      pedX,
      pedY + 2,
      this.previewDir === 'left' ? Math.PI : 0,
      {
        state: this.previewAnim,
        time: now,
        walkPhase: now / 85
      },
      {
        baseHeight: 132,
        flipX: this.previewDir === 'left',
        weaponType: STARTER_WEAPON_PREVIEW[clsId] || 'espada'
      }
    );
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
    if (!this.activePanel) return;
    if (this.activePanel === 'atlas') {
      this.renderAtlasPanel();
      return;
    }
    if (!this.lastPlayer) return;
    if (this.activePanel === 'inventory') this.renderInventoryPanel(this.lastPlayer);
    else if (this.activePanel === 'skills') this.renderSkillsPanel(this.lastPlayer);
    else if (this.activePanel === 'sheet') this.renderSheetPanel(this.lastPlayer);
    else if (this.activePanel === 'journal') this.renderJournalPanel(this.lastPlayer);
    else if (this.activePanel === 'party') this.renderPartyPanel();
    else if (this.activePanel === 'shop') this.renderShopPanel();
  }

  setChatChannel(channel) {
    this.chatChannel = channel === 'party' ? 'party' : 'global';
    this.chatChanGlobal?.classList.toggle('active', this.chatChannel === 'global');
    this.chatChanParty?.classList.toggle('active', this.chatChannel === 'party');
    if (this.chatInput) {
      this.chatInput.placeholder =
        this.chatChannel === 'party'
          ? 'Mensagem exclusiva do Grupo (/p)...'
          : 'Enter p/ falar, /p msg ou /grupo Nome';
    }
  }

  showPartyInvite(invite) {
    this.pendingInvite = invite;
    if (!this.partyInviteBanner || !this.partyInviteText) return;
    this.partyInviteText.textContent = `👥 ${invite.fromName} (${invite.fromClass} Nv.${invite.fromLevel}) convidou você para o Grupo!`;
    this.partyInviteBanner.classList.remove('hidden');
  }

  hidePartyInvite(inviteId) {
    if (this.pendingInvite && inviteId && this.pendingInvite.inviteId !== inviteId) return;
    this.pendingInvite = null;
    this.partyInviteBanner?.classList.add('hidden');
  }

  updatePartyState(party, playersInMap, mySocketId, currentMapId) {
    this.partyState = party || null;
    if (Array.isArray(playersInMap)) this.playersInMap = playersInMap;
    if (mySocketId) this.mySocketId = mySocketId;
    if (currentMapId) this.currentMapId = currentMapId;
    this.renderPartyHud();
    if (this.activePanel === 'party') this.renderPartyPanel();
  }

  renderPartyHud() {
    if (!this.partyHud || !this.partyHudList) return;
    const party = this.partyState;
    if (!party || !Array.isArray(party.members) || party.members.length <= 1) {
      this.partyHud.classList.add('hidden');
      return;
    }

    this.partyHud.classList.remove('hidden');
    if (this.partyHudCount) this.partyHudCount.textContent = String(party.members.length);

    const teammates = party.members.filter((m) => m.id !== this.mySocketId).slice(0, 5);
    this.partyHudList.innerHTML = '';

    for (const m of teammates) {
      const hpPct = Math.max(0, Math.min(100, Math.round((m.hp / Math.max(1, m.maxHp)) * 100)));
      const mpPct = Math.max(0, Math.min(100, Math.round((m.mp / Math.max(1, m.maxMp)) * 100)));
      const otherMap = this.currentMapId && m.mapId !== this.currentMapId;
      const portraitSrc = m.appearance?.portraitUrl || `/assets/sprites/classes/${m.classId}.png`;
      const row = document.createElement('div');
      row.className = `party-hud-row${m.downed ? ' downed' : ''}${m.dead ? ' dead' : ''}`;
      row.innerHTML = `
        <div class="ph-avatar">
          <img src="${portraitSrc}" alt="" onerror="this.style.display='none'">
          ${m.isLeader ? '<span class="ph-crown" title="Líder">👑</span>' : ''}
        </div>
        <div class="ph-info">
          <div class="ph-top">
            <span class="ph-name">${m.downed ? '🆘 ' : ''}${m.name}</span>
            <span class="ph-lv">Nv.${m.level}</span>
          </div>
          <div class="ph-bar hp"><div style="width:${hpPct}%"></div></div>
          <div class="ph-bar mp"><div style="width:${mpPct}%"></div></div>
          ${otherMap ? `<div class="ph-map">📍 ${m.mapName}</div>` : m.downed ? `<div class="ph-downed">CAÍDO (${(m.downedMs / 1000).toFixed(0)}s)</div>` : ''}
        </div>
      `;
      this.partyHudList.appendChild(row);
    }
  }

  renderPartyPanel() {
    if (!this.partyMembersList || !this.partyNearbyList) return;
    const party = this.partyState;
    const members = (party && party.members) || [];
    const amLeader = Boolean(party && party.leaderId === this.mySocketId);

    if (this.partyModalCount) this.partyModalCount.textContent = String(members.length);
    this.partyMembersList.innerHTML = '';
    this.partyModalActions.innerHTML = '';

    if (members.length === 0) {
      this.partyMembersList.innerHTML = '<div class="panel-note">Você ainda não está em um grupo. Convide até 5 amigos para bônus de até +20% de XP e Ouro!</div>';
    } else {
      for (const m of members) {
        const card = document.createElement('div');
        card.className = 'party-modal-row';
        card.innerHTML = `
          <div>
            <strong>${m.isLeader ? '👑 ' : ''}${m.name}</strong>
            <div class="sub">${m.className} · Nv.${m.level} · HP ${m.hp}/${m.maxHp} · 📍 ${m.mapName}${m.downed ? ' · 🆘 CAÍDO' : ''}</div>
          </div>
        `;
        const btns = document.createElement('div');
        btns.className = 'party-row-btns';
        if (amLeader && m.id !== this.mySocketId) {
          const promBtn = document.createElement('button');
          promBtn.type = 'button';
          promBtn.className = 'ghost-btn sm-btn';
          promBtn.textContent = '👑 Promover';
          promBtn.addEventListener('click', () => this.cb.onPartyPromote?.(m.id));
          btns.appendChild(promBtn);

          const kickBtn = document.createElement('button');
          kickBtn.type = 'button';
          kickBtn.className = 'ghost-btn sm-btn danger-btn';
          kickBtn.textContent = 'Expulsar';
          kickBtn.addEventListener('click', () => this.cb.onPartyKick?.(m.id));
          btns.appendChild(kickBtn);
        }
        card.appendChild(btns);
        this.partyMembersList.appendChild(card);
      }

      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'ghost-btn danger-btn';
      leaveBtn.textContent = 'Sair do Grupo';
      leaveBtn.addEventListener('click', () => this.cb.onPartyLeave?.());
      this.partyModalActions.appendChild(leaveBtn);
    }

    // Online players in current map for 1-click invite
    const memberIds = new Set(members.map((m) => m.id));
    const others = (this.playersInMap || []).filter((p) => p.id !== this.mySocketId && !memberIds.has(p.id));
    this.partyNearbyList.innerHTML = '';
    if (others.length === 0) {
      this.partyNearbyList.innerHTML = '<div class="panel-note">Nenhum outro jogador disponível neste mapa agora. Você também pode convidar por nome acima ou com /grupo Nome.</div>';
    } else {
      for (const p of others) {
        const row = document.createElement('div');
        row.className = 'party-modal-row';
        row.innerHTML = `<div><strong>${p.name}</strong><div class="sub">${p.className} · Nv.${p.level}</div></div>`;
        const invBtn = document.createElement('button');
        invBtn.type = 'button';
        invBtn.className = 'primary-btn sm-btn';
        invBtn.textContent = '+ Convidar';
        invBtn.addEventListener('click', () => this.cb.onPartyInvite?.({ targetSocketId: p.id }));
        row.appendChild(invBtn);
        this.partyNearbyList.appendChild(row);
      }
    }
  }

  diffBadgeHtml(difficulty) {
    const meta = DIFFICULTY_META[difficulty] || DIFFICULTY_META.facil;
    return `<span class="diff-badge diff-${difficulty || 'facil'}" style="border-color:${meta.color};color:${meta.color}">${meta.icon} ${meta.label}</span>`;
  }

  renderJournalPanel(player) {
    if (!this.journalList || !player) return;
    const qState = player.quests || { active: {}, completed: [], choices: {}, titles: [], pinnedQuestId: null };
    const activeMap = qState.active || {};
    const completedSet = new Set(qState.completed || []);
    const atlasById = Object.fromEntries(((this.worldAtlas && this.worldAtlas.locais) || []).map((l) => [l.id, l]));

    const mainQuests = this.questsList.filter((q) => (q.category || 'side') === 'main');
    const sideQuests = this.questsList.filter((q) => (q.category || 'side') !== 'main');
    const mainDone = mainQuests.filter((q) => completedSet.has(q.id)).length;
    const sideDone = sideQuests.filter((q) => completedSet.has(q.id)).length;

    if (this.journalSummary) {
      const titleTag = qState.activeTitle ? ` · Título: "${qState.activeTitle}"` : '';
      this.journalSummary.textContent = `Campanha: ${mainDone}/${mainQuests.length} · Side Quests: ${sideDone}/${sideQuests.length}${titleTag}`;
    }

    this.journalTabMain?.classList.toggle('active', this.journalMode === 'main');
    this.journalTabSide?.classList.toggle('active', this.journalMode === 'side');

    const list = this.journalMode === 'main' ? mainQuests : sideQuests;
    this.journalList.innerHTML = '';

    if (list.length === 0) {
      this.journalList.innerHTML = '<div class="panel-note">Nenhuma missão registrada nesta categoria.</div>';
      return;
    }

    for (const quest of list) {
      const isActive = Boolean(activeMap[quest.id]);
      const isCompleted = completedSet.has(quest.id);
      const prereq = quest.prerequisiteQuestId || quest.prereqQuestId || null;
      const isLocked = !isActive && !isCompleted && Boolean(prereq && !completedSet.has(prereq));
      const isPinned = qState.pinnedQuestId === quest.id;
      const targetLoc = quest.targetMapId ? atlasById[quest.targetMapId] : null;
      const entry = activeMap[quest.id] || {};

      const statusBadge = isActive
        ? '<span class="j-status active">Em Andamento</span>'
        : isCompleted
          ? '<span class="j-status done">✓ Concluída</span>'
          : isLocked
            ? '<span class="j-status locked">🔒 Bloqueada</span>'
            : '<span class="j-status avail">Disponível</span>';

      const objsHtml = (quest.objetivos || [])
        .map((obj) => {
          const cur = isCompleted
            ? obj.required
            : obj.tipo === 'item'
              ? Math.min(obj.required, (player.inventory || []).filter((id) => id === obj.itemId).length)
              : Math.min(obj.required, (entry.progress && entry.progress[obj.id]) || 0);
          return `<li class="${cur >= obj.required ? 'done' : ''}">${cur >= obj.required ? '✓' : '•'} ${obj.label}: ${cur}/${obj.required}</li>`;
        })
        .join('');

      const rew = quest.recompensas || {};
      const rewParts = [];
      if (rew.xp) rewParts.push(`${rew.xp} XP`);
      if (rew.gold) rewParts.push(`${rew.gold} Ouro`);
      if (rew.title) rewParts.push(`Título "${rew.title}"`);
      if (rew.classLevel3Gear) rewParts.push('Equipamento Nív.3');

      const card = document.createElement('div');
      card.className = `journal-card${isActive ? ' active' : ''}${isCompleted ? ' completed' : ''}${isLocked ? ' locked' : ''}`;
      card.innerHTML = `
        <div class="journal-card-head">
          <div>
            <strong>${quest.nome}</strong>
            <div class="journal-meta">
              ${this.diffBadgeHtml(quest.difficulty)}
              <span>Nv.${quest.recommendedLevel || 1}</span>
              <span>Grupo: ${quest.recommendedParty || '1'}</span>
              ${targetLoc ? `<span>📍 ${targetLoc.nome}</span>` : ''}
            </div>
          </div>
          ${statusBadge}
        </div>
        <p class="journal-desc">${quest.descricao}</p>
        <ul class="npc-quest-objs">${objsHtml}</ul>
        <div class="journal-footer">
          <span class="npc-quest-rewards">Recompensas: ${rewParts.join(' · ') || '—'}</span>
          ${isActive ? `<button type="button" class="ghost-btn j-pin-btn" data-pin-quest="${quest.id}">${isPinned ? '📌 Fixada no HUD' : '📌 Fixar no HUD'}</button>` : ''}
        </div>
      `;

      const pinBtn = card.querySelector('[data-pin-quest]');
      if (pinBtn) {
        pinBtn.addEventListener('click', () => {
          if (this.cb.onPinQuest) this.cb.onPinQuest(quest.id);
        });
      }
      this.journalList.appendChild(card);
    }
  }

  renderAtlasPanel() {
    if (!this.worldAtlas || !this.atlasLocationsList) return;
    const reinos = this.worldAtlas.reinos || [];
    const locais = this.worldAtlas.locais || [];
    const byId = Object.fromEntries(locais.map((l) => [l.id, l]));
    const activeCount = locais.filter((l) => l.status === 'ativo').length;

    if (this.atlasSummary) {
      this.atlasSummary.textContent = `${reinos.length} Grandes Reinos · ${locais.length} Locais (${activeCount} ativos)`;
    }

    // Realm filter tabs
    if (this.atlasRealmTabs) {
      this.atlasRealmTabs.innerHTML = '';
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = `atlas-realm-btn${this.activeAtlasRealmId === 'all' ? ' active' : ''}`;
      allBtn.textContent = `Todos (${locais.length})`;
      allBtn.addEventListener('click', () => {
        this.activeAtlasRealmId = 'all';
        this.renderAtlasPanel();
      });
      this.atlasRealmTabs.appendChild(allBtn);

      for (const r of reinos) {
        const count = locais.filter((l) => l.reinoId === r.id).length;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `atlas-realm-btn${this.activeAtlasRealmId === r.id ? ' active' : ''}`;
        btn.textContent = `${r.nome} (${count})`;
        btn.addEventListener('click', () => {
          this.activeAtlasRealmId = r.id;
          this.renderAtlasPanel();
        });
        this.atlasRealmTabs.appendChild(btn);
      }
    }

    const activeRealm = reinos.find((r) => r.id === this.activeAtlasRealmId) || null;
    if (this.atlasRealmDesc) {
      this.atlasRealmDesc.textContent = activeRealm
        ? `${activeRealm.nome} (Níveis ${activeRealm.faixaNivel}) — ${activeRealm.descricao}`
        : 'Selecione um Reino abaixo ou clique em qualquer ponto do mapa para inspecionar rotas entre as 54 regiões de Yggdrasil.';
    }

    // Render SVG World Map with route styles (safe / shortcut / secret), crossroads & difficulty colors
    if (this.atlasMapSvg) {
      const drawnEdges = new Set();
      let linesHtml = '';
      for (const loc of locais) {
        for (const targetId of loc.conexoes || []) {
          const other = byId[targetId];
          if (!other) continue;
          const key = [loc.id, other.id].sort().join('|');
          if (drawnEdges.has(key)) continue;
          drawnEdges.add(key);
          const rType = (loc.routeTypes && loc.routeTypes[targetId]) || (other.routeTypes && other.routeTypes[loc.id]) || 'safe';
          const bothActive = loc.status === 'ativo' && other.status === 'ativo';
          const stroke =
            rType === 'secret'
              ? '#e879f9'
              : rType === 'shortcut'
                ? '#f97316'
                : bothActive
                  ? '#38bdf8'
                  : '#64748b';
          const dash = rType === 'secret' ? '0.9 0.9' : rType === 'shortcut' ? '1.8 1.0' : bothActive ? '' : '1.2 1.2';
          const width = rType === 'safe' && bothActive ? 0.72 : rType !== 'safe' ? 0.55 : 0.36;
          linesHtml += `<line x1="${loc.x}" y1="${loc.y}" x2="${other.x}" y2="${other.y}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" opacity="${bothActive || rType !== 'safe' ? 0.92 : 0.55}" />`;
        }
      }

      let nodesHtml = '';
      for (const loc of locais) {
        const inFilter = this.activeAtlasRealmId === 'all' || loc.reinoId === this.activeAtlasRealmId;
        const isActive = loc.status === 'ativo';
        const isHere = this.lastPlayer && (this.lastPlayer.mapId === loc.id || (loc.id === 'porto_valenmar' && /valenmar|taberna|forja|emporio|guilda|capitania/.test(this.lastPlayer.mapId || '')));
        const diffMeta = DIFFICULTY_META[loc.dificuldade] || DIFFICULTY_META.facil;
        const col = diffMeta.color;
        const r = isHere ? 2.2 : loc.isCrossroads ? 1.75 : isActive ? 1.65 : 1.15;
        nodesHtml += `<g opacity="${inFilter ? 1 : 0.25}">
          ${loc.isCrossroads ? `<rect x="${loc.x - 2.1}" y="${loc.y - 2.1}" width="4.2" height="4.2" transform="rotate(45 ${loc.x} ${loc.y})" fill="none" stroke="#facc15" stroke-width="0.32" opacity="0.85" />` : ''}
          ${isHere ? `<circle cx="${loc.x}" cy="${loc.y}" r="3.6" fill="none" stroke="#ffffff" stroke-width="0.5" />` : ''}
          <circle cx="${loc.x}" cy="${loc.y}" r="${r}" fill="${col}" stroke="#0b1120" stroke-width="0.38"><title>${loc.nome} (${loc.reino} · Nv.${loc.nivelRecomendado} · ${diffMeta.label}${loc.isCrossroads ? ' · Encruzilhada' : ''})</title></circle>
          ${isActive || loc.isCrossroads ? `<text x="${loc.x}" y="${loc.y - 2.8}" text-anchor="middle" font-size="${isActive ? 2.4 : 1.85}" font-weight="700" fill="${isActive ? '#fef3c7' : '#cbd5e1'}">${loc.nome}</text>` : ''}
        </g>`;
      }

      this.atlasMapSvg.innerHTML = `
        <rect width="100" height="100" fill="transparent" />
        ${linesHtml}
        ${nodesHtml}
      `;
    }

    const filtered = activeRealm ? locais.filter((l) => l.reinoId === activeRealm.id) : locais;
    this.atlasLocationsList.innerHTML = '';
    for (const loc of filtered) {
      const card = document.createElement('div');
      card.className = `atlas-loc-card ${loc.status}`;
      const connNames = (loc.conexoes || [])
        .map((id) => {
          const rType = loc.routeTypes && loc.routeTypes[id];
          const tag = rType === 'secret' ? ' [Secreta]' : rType === 'shortcut' ? ' [Atalho]' : '';
          return `${byId[id] ? byId[id].nome : id}${tag}`;
        })
        .join(' · ');
      card.innerHTML = `
        <div class="atlas-loc-head">
          <strong>${loc.isCrossroads ? '❖ ' : ''}${loc.nome}</strong>
          <span class="atlas-status-pill ${loc.status}">${loc.status === 'ativo' ? 'Ativo' : 'Em breve'}</span>
        </div>
        <div class="atlas-loc-meta">${this.diffBadgeHtml(loc.dificuldade)} · Nv.${loc.nivelRecomendado} · ${loc.tipo}</div>
        <div class="atlas-loc-desc">${loc.descricao || ''}</div>
        ${connNames ? `<div class="atlas-loc-meta" style="margin-top:4px;color:#94a3b8">Rotas: ${connNames}</div>` : ''}
      `;
      this.atlasLocationsList.appendChild(card);
    }
  }

  updateNearbyInteractable({ npc, door, downedAlly }) {
    if (downedAlly) {
      this.npcInteractHint.textContent = `🆘 Aperte F ou toque em Reviver — ${downedAlly.name} (2s)`;
      if (this.btnInteract) this.btnInteract.innerHTML = 'REVIVER <small>[F]</small>';
      this.npcInteractBar.classList.remove('hidden');
      return;
    }
    if (npc) {
      this.npcInteractHint.textContent = `Aperte F ou toque em Conversar — ${npc.nome}`;
      if (this.btnInteract) this.btnInteract.innerHTML = 'CONVERSAR <small>[F]</small>';
      this.npcInteractBar.classList.remove('hidden');
      return;
    }
    if (door) {
      const isExit = /sair/i.test(door.label || '');
      this.npcInteractHint.textContent = isExit
        ? `Aperte F ou toque para ${door.label}`
        : `Aperte F ou toque para entrar em ${door.label}`;
      if (this.btnInteract) {
        this.btnInteract.innerHTML = isExit ? 'SAIR <small>[F]</small>' : 'ENTRAR <small>[F]</small>';
      }
      this.npcInteractBar.classList.remove('hidden');
      return;
    }
    this.npcInteractBar.classList.add('hidden');
  }

  updateNearbyNpc(npc) {
    this.updateNearbyInteractable({ npc, door: null });
  }

  updateQuestTracker(player) {
    if (!player) {
      this.questTracker.classList.add('hidden');
      return;
    }
    const q = player.quests || { active: {}, completed: [] };
    const activeIds = Object.keys(q.active || {});

    if (activeIds.length === 0) {
      if (!(q.completed || []).includes('quest_cais_piratas')) {
        this.questTracker.classList.remove('hidden');
        this.qtTitle.textContent = 'Missão Disponível';
        this.qtObjectives.innerHTML = '<li>Fale com Mestre Torin no cais</li>';
      } else if (!(q.completed || []).includes('quest_pedra_safira')) {
        this.questTracker.classList.remove('hidden');
        this.qtTitle.textContent = 'Nova Missão';
        this.qtObjectives.innerHTML = '<li>Fale com Mestre Torin no cais</li>';
      } else {
        this.questTracker.classList.add('hidden');
      }
      return;
    }

    const pinnedId = q.pinnedQuestId && q.active[q.pinnedQuestId] ? q.pinnedQuestId : activeIds[0];
    const quest = this.questsById[pinnedId];
    if (!quest) {
      this.questTracker.classList.add('hidden');
      return;
    }

    const entry = q.active[quest.id] || {};
    this.questTracker.classList.remove('hidden');
    const prefix = quest.category === 'main' ? '★ ' : '◆ ';
    this.qtTitle.textContent = `${prefix}${quest.nome}`;
    this.qtObjectives.innerHTML = '';

    let allDone = true;
    for (const obj of quest.objetivos || []) {
      const current =
        obj.tipo === 'item'
          ? Math.min(obj.required, (player.inventory || []).filter((id) => id === obj.itemId).length)
          : Math.min(obj.required, (entry.progress && entry.progress[obj.id]) || 0);
      const done = current >= obj.required;
      if (!done) allDone = false;
      const li = document.createElement('li');
      if (done) li.className = 'done';
      li.textContent = `${done ? '✓ ' : '• '}${obj.label}: ${current}/${obj.required}`;
      this.qtObjectives.appendChild(li);
    }

    if (allDone) {
      const li = document.createElement('li');
      li.className = 'ready';
      li.textContent = '★ Pronta! Entregue a Mestre Torin.';
      this.qtObjectives.appendChild(li);
    }
  }

  openNpcDialogue({ npc, greeting, quest }) {
    this.activePanel = 'npc';
    this.panelBackdrop.classList.remove('hidden');
    for (const [key, el] of Object.entries(this.panels)) {
      el.classList.toggle('hidden', key !== 'npc');
    }

    this.npcDialogName.textContent = npc.nome;
    this.npcDialogTitle.textContent = npc.titulo || '';
    this.npcDialogGreeting.textContent = greeting || '';
    this.npcDialogActions.innerHTML = '';

    // Dynamic clickable dialogue topic buttons (rumors, city info, lore hooks)
    if (this.npcDialogTopics) {
      const topics = Array.isArray(npc.opcoesDialogo) ? npc.opcoesDialogo : [];
      this.npcDialogTopics.innerHTML = '';
      if (topics.length > 0) {
        this.npcDialogTopics.classList.remove('hidden');
        for (const topic of topics) {
          const tBtn = document.createElement('button');
          tBtn.type = 'button';
          tBtn.className = 'npc-topic-btn';
          tBtn.textContent = `💬 ${topic.label}`;
          tBtn.addEventListener('click', () => {
            this.npcDialogGreeting.textContent = topic.resposta || greeting;
            for (const el of this.npcDialogTopics.querySelectorAll('.npc-topic-btn')) {
              el.classList.toggle('active', el === tBtn);
            }
          });
          this.npcDialogTopics.appendChild(tBtn);
        }
      } else {
        this.npcDialogTopics.classList.add('hidden');
      }
    }

    if (quest) {
      this.npcQuestBox.classList.remove('hidden');
      const rew = quest.recompensas || {};
      const rewParts = [];
      if (rew.xp) rewParts.push(`${rew.xp} XP`);
      if (rew.gold) rewParts.push(`${rew.gold} Ouro`);
      if (rew.reputation) {
        for (const [fac, val] of Object.entries(rew.reputation)) {
          rewParts.push(`+${val} Reputação (${fac})`);
        }
      }
      if (rew.classLevel3Gear) rewParts.push('Equipamento Nív. 3 da Classe');

      const objsHtml = (quest.objetivos || [])
        .map((o) => {
          const done = o.current >= o.required;
          return `<li class="${done ? 'done' : ''}">${done ? '✓' : '•'} ${o.label}: ${o.current}/${o.required}</li>`;
        })
        .join('');

      const catTag = quest.category === 'main' ? '<span class="q-cat main">★ Principal</span>' : '<span class="q-cat side">◆ Side Quest</span>';
      this.npcQuestBox.innerHTML = `
        <div class="npc-quest-badges">${catTag} ${this.diffBadgeHtml(quest.difficulty)} <span class="q-lv">Nv.${quest.recommendedLevel || 1} · Grupo ${quest.recommendedParty || '1'}</span></div>
        <h3>${quest.nome}</h3>
        <p>${quest.dialogo || quest.descricao}</p>
        <ul class="npc-quest-objs">${objsHtml}</ul>
        <div class="npc-quest-rewards">Recompensas: ${rewParts.join(' · ')}</div>
      `;

      if (quest.status === 'available') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'primary-btn';
        btn.textContent = 'Aceitar Missão';
        btn.addEventListener('click', () => this.cb.onAcceptQuest(quest.id));
        this.npcDialogActions.appendChild(btn);
      } else if (quest.status === 'turnin') {
        if (Array.isArray(quest.choices) && quest.choices.length > 0) {
          const choicesWrap = document.createElement('div');
          choicesWrap.className = 'quest-choices-wrap';
          choicesWrap.innerHTML = '<div class="quest-choices-title">⚖ Escolha sua Decisão:</div>';
          for (const ch of quest.choices) {
            const cBtn = document.createElement('button');
            cBtn.type = 'button';
            cBtn.className = 'choice-decision-btn';
            cBtn.innerHTML = `<strong>${ch.label}</strong><small>${ch.descricao || ''}</small>`;
            cBtn.addEventListener('click', () => this.cb.onTurnInQuest(quest.id, ch.id));
            choicesWrap.appendChild(cBtn);
          }
          this.npcQuestBox.appendChild(choicesWrap);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'primary-btn';
          btn.textContent = 'Entregar Missão';
          btn.addEventListener('click', () => this.cb.onTurnInQuest(quest.id, null));
          this.npcDialogActions.appendChild(btn);
        }
      }
    } else {
      this.npcQuestBox.classList.add('hidden');
    }

    if (npc.opensAtlas || npc.role === 'atlas') {
      const atlasBtn = document.createElement('button');
      atlasBtn.type = 'button';
      atlasBtn.className = 'primary-btn';
      atlasBtn.textContent = '🗺 Abrir Atlas dos Reinos';
      atlasBtn.addEventListener('click', () => this.togglePanel('atlas'));
      this.npcDialogActions.appendChild(atlasBtn);
    }

    if (npc.role === 'shop') {
      const shopBtn = document.createElement('button');
      shopBtn.type = 'button';
      shopBtn.className = 'primary-btn';
      shopBtn.textContent = 'Abrir Loja';
      shopBtn.addEventListener('click', () => this.openShopPanel(npc));
      this.npcDialogActions.appendChild(shopBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ghost-btn';
    closeBtn.textContent = 'Fechar';
    closeBtn.addEventListener('click', () => this.closePanels());
    this.npcDialogActions.appendChild(closeBtn);
  }

  openShopPanel(npc) {
    this.activeShopNpc = npc;
    this.shopMode = 'buy';
    this.activePanel = 'shop';
    this.panelBackdrop.classList.remove('hidden');
    for (const [key, el] of Object.entries(this.panels)) {
      el.classList.toggle('hidden', key !== 'shop');
    }
    this.renderShopPanel();
  }

  itemIconHtml(itemId, size = '') {
    if (!itemId) return '';
    const cls = size === 'sm' ? 'item-icon-wrap sm' : 'item-icon-wrap';
    return `<span class="${cls}"><img src="/assets/icons/items/${itemId}.png" alt="" loading="lazy" onerror="this.parentElement.remove()"></span>`;
  }

  renderShopPanel() {
    const npc = this.activeShopNpc;
    const player = this.lastPlayer;
    if (!npc || !player) return;

    this.shopTitle.textContent = npc.nome;
    this.shopPlayerGold.textContent = String(player.gold ?? 0);
    this.shopTabBuy.classList.toggle('active', this.shopMode === 'buy');
    this.shopTabSell.classList.toggle('active', this.shopMode === 'sell');
    this.shopList.innerHTML = '';

    if (this.shopMode === 'buy') {
      for (const itemId of npc.shopItems || []) {
        const item = this.itemsById[itemId];
        if (!item) continue;
        const isConsumable = item.tipo === 'consumivel';
        const locks = isConsumable ? [] : this.getItemLockReasons(player, item);
        const isLocked = locks.length > 0;
        const canAfford = (player.gold || 0) >= (item.valorOuro || 0);

        const card = document.createElement('div');
        card.className = `bag-item${isLocked ? ' locked' : ''}`;
        const bonusStr = isConsumable
          ? item.descricao
          : this.formatBonuses(item.statsBonus) + (item.twoHanded ? ' · 2 Mãos' : '');

        card.innerHTML = `
          <div>
            <div class="item-row-with-icon">
              ${this.itemIconHtml(item.id)}
              <div style="flex:1;min-width:0">
                <div class="bag-item-head">
                  <strong>${isLocked ? '🔒 ' : ''}${item.nome}</strong>
                  <strong style="color:#fde047">${item.valorOuro} Ouro</strong>
                </div>
                <div class="bag-item-bonus">${bonusStr}</div>
              </div>
            </div>
            ${isLocked ? `<div class="bag-item-lock">🔒 Trava: ${locks.join(' · ')}</div>` : `<div class="bag-item-desc">${item.descricao}</div>`}
          </div>
        `;

        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = `item-action-btn${canAfford ? ' consume' : ' locked-btn'}`;
        buyBtn.textContent = canAfford ? `Comprar (${item.valorOuro}g)` : `Falta Ouro (${item.valorOuro}g)`;
        buyBtn.addEventListener('click', () => this.cb.onShopBuy(npc.id, item.id));
        card.appendChild(buyBtn);
        this.shopList.appendChild(card);
      }
      return;
    }

    // Sell tab
    const inv = player.inventory || [];
    if (inv.length === 0) {
      this.shopList.innerHTML = '<div class="panel-note">Sua mochila está vazia.</div>';
      return;
    }

    inv.forEach((itemId, index) => {
      const item = this.itemsById[itemId];
      if (!item) return;
      const isQuest = item.tipo === 'quest';
      const sellPrice = Math.max(1, Math.floor((item.valorOuro || 0) * 0.5));

      const card = document.createElement('div');
      card.className = `bag-item${isQuest ? ' locked' : ''}`;
      card.innerHTML = `
        <div>
          <div class="item-row-with-icon">
            ${this.itemIconHtml(item.id)}
            <div style="flex:1;min-width:0">
              <div class="bag-item-head">
                <strong>${item.nome}</strong>
                <strong style="color:#fde047">${isQuest ? 'Missão' : `+${sellPrice} Ouro`}</strong>
              </div>
              <div class="bag-item-desc">${item.descricao}</div>
            </div>
          </div>
        </div>
      `;

      const sellBtn = document.createElement('button');
      sellBtn.type = 'button';
      sellBtn.className = `item-action-btn${isQuest ? ' locked-btn' : ''}`;
      sellBtn.textContent = isQuest ? 'Item de Missão' : `Vender (+${sellPrice}g)`;
      sellBtn.disabled = isQuest;
      if (!isQuest) {
        sellBtn.addEventListener('click', () => this.cb.onShopSell(npc.id, index));
      }
      card.appendChild(sellBtn);
      this.shopList.appendChild(card);
    });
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
        <div class="item-row-with-icon">
          ${item ? this.itemIconHtml(item.id, 'sm') : ''}
          <div style="min-width:0">
            <small>${slotLabel}</small>
            <strong>${item ? item.nome : 'Vazio'}</strong>
          </div>
        </div>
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
      const isQuestItem = item.tipo === 'quest';
      const lockReasons = isConsumable || isQuestItem ? [] : this.getItemLockReasons(player, item);
      const isLocked = lockReasons.length > 0;

      const card = document.createElement('div');
      card.className = `bag-item${isLocked ? ' locked' : ''}`;
      if (isLocked) card.title = `Travado: ${lockReasons.join(' | ')}`;

      const bonusStr = isConsumable || isQuestItem
        ? item.descricao
        : this.formatBonuses(item.statsBonus) + (item.twoHanded ? ' · 2 Mãos' : '');

      card.innerHTML = `
        <div>
          <div class="item-row-with-icon">
            ${this.itemIconHtml(item.id)}
            <div style="flex:1;min-width:0">
              <div class="bag-item-head">
                <strong>${isLocked ? '🔒 ' : isQuestItem ? '💎 ' : ''}${item.nome}</strong>
                <small>${isQuestItem ? 'Item de Missão' : isConsumable ? 'Consumível' : SLOT_LABELS[item.slot] || ''}</small>
              </div>
              <div class="bag-item-bonus">${bonusStr}</div>
            </div>
          </div>
          ${isLocked ? `<div class="bag-item-lock">🔒 Requer: ${lockReasons.join(' · ')}</div>` : `<div class="bag-item-desc">${isConsumable || isQuestItem ? '' : item.descricao}</div>`}
        </div>
      `;

      if (!isQuestItem) {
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
      }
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
      this.hudLevel.textContent = String(player.level);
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
      this.updateQuestTracker(player);
      this.updateHudPortrait(player);
    }

    if (map) {
      this.hudMap.textContent = map.nome;
      this.hudZone.textContent = map.safeZone ? 'Segura' : 'Combate';
      this.hudZone.className = `zone-badge ${map.safeZone ? 'safe' : 'adventure'}`;
    }

    if (sky) {
      const skyIcons = { 1: '☀', 2: '⛅', 3: '⛈' };
      this.hudSky.textContent = skyIcons[sky.id] || '☀';
      this.hudSky.title = `${sky.nome} (/ceu ${sky.id || 1})`;
    }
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
      const totalCd = Math.max(1000, skill.cooldownMs || 6000);
      const pct = remMs > 0 ? Math.min(100, Math.round((remMs / totalCd) * 100)) : 0;
      btn.classList.toggle('no-mp', player.mp < skill.mpCost);
      btn.classList.toggle('on-cooldown', remMs > 0);
      cdEl.style.setProperty('--cd-pct', String(pct));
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
    if (msg.party) {
      li.className = msg.system ? 'party system' : 'party';
      if (msg.system) {
        li.textContent = `[Grupo] ${msg.text}`;
      } else {
        const tag = document.createElement('strong');
        tag.textContent = `[Grupo] ${msg.name}: `;
        tag.style.color = '#22d3ee';
        li.appendChild(tag);
        li.appendChild(document.createTextNode(msg.text));
      }
    } else if (msg.system) {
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
