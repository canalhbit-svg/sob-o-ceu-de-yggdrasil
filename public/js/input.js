export class InputController {
  constructor({ onInputChange, onAttack, onUseSkill, onInteract, onTogglePanel, onEscape, onToggleDevMode }) {
    this.onInputChange = onInputChange;
    this.onAttack = onAttack;
    this.onUseSkill = onUseSkill;
    this.onInteract = onInteract;
    this.onTogglePanel = onTogglePanel;
    this.onEscape = onEscape;
    this.onToggleDevMode = onToggleDevMode;

    this.enabled = false;
    this.keys = { up: false, down: false, left: false, right: false };
    this.touch = { up: false, down: false, left: false, right: false };

    this.dpadButtons = Array.from(document.querySelectorAll('#dpad button[data-dir]'));
    this.attackBtn = document.getElementById('btn-attack');
    this.interactBtn = document.getElementById('btn-interact');
    this.hotbarButtons = Array.from(document.querySelectorAll('#hotbar .hotbar-slot'));

    this.bindKeyboard();
    this.bindTouchAndButtons();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this.reset();
  }

  reset() {
    this.keys = { up: false, down: false, left: false, right: false };
    this.touch = { up: false, down: false, left: false, right: false };
    for (const btn of this.dpadButtons) btn.classList.remove('held');
    this.attackBtn?.classList.remove('held');
    for (const btn of this.hotbarButtons) btn.classList.remove('held');
    this.emit();
  }

  getState() {
    return {
      up: this.keys.up || this.touch.up,
      down: this.keys.down || this.touch.down,
      left: this.keys.left || this.touch.left,
      right: this.keys.right || this.touch.right
    };
  }

  emit() {
    if (!this.enabled) return;
    this.onInputChange(this.getState());
  }

  isTyping() {
    const el = document.activeElement;
    return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'));
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || this.isTyping()) return;

      if (e.code === 'Escape') {
        this.onEscape?.();
        return;
      }

      if (e.code === 'F9') {
        e.preventDefault();
        this.onToggleDevMode?.();
        return;
      }

      if (e.code === 'KeyF') {
        e.preventDefault();
        this.onInteract?.();
        return;
      }

      if (e.code === 'KeyI') {
        e.preventDefault();
        this.onTogglePanel?.('inventory');
        return;
      }
      if (e.code === 'KeyK') {
        e.preventDefault();
        this.onTogglePanel?.('skills');
        return;
      }
      if (e.code === 'KeyC') {
        e.preventDefault();
        this.onTogglePanel?.('sheet');
        return;
      }
      if (e.code === 'KeyM') {
        e.preventDefault();
        this.onTogglePanel?.('atlas');
        return;
      }
      if (e.code === 'KeyJ') {
        e.preventDefault();
        this.onTogglePanel?.('journal');
        return;
      }
      if (e.code === 'KeyP') {
        e.preventDefault();
        this.onTogglePanel?.('party');
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        this.attackBtn?.classList.add('held');
        this.onAttack?.();
        return;
      }

      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        e.preventDefault();
        const slot = Number(e.code.slice(-1)) - 1;
        this.hotbarButtons[slot]?.classList.add('held');
        this.onUseSkill?.(slot);
        return;
      }

      const dir = this.codeToDir(e.code);
      if (!dir) return;
      e.preventDefault();
      if (!this.keys[dir]) {
        this.keys[dir] = true;
        this.emit();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.attackBtn?.classList.remove('held');
      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        const slot = Number(e.code.slice(-1)) - 1;
        this.hotbarButtons[slot]?.classList.remove('held');
      }

      const dir = this.codeToDir(e.code);
      if (!dir) return;
      if (this.keys[dir]) {
        this.keys[dir] = false;
        this.emit();
      }
    });

    window.addEventListener('blur', () => {
      if (this.enabled) this.reset();
    });
  }

  bindTouchAndButtons() {
    for (const btn of this.dpadButtons) {
      const dir = btn.dataset.dir;
      const press = (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.touch[dir] = true;
        btn.classList.add('held');
        this.emit();
      };
      const release = (e) => {
        e.preventDefault();
        if (!this.touch[dir]) return;
        this.touch[dir] = false;
        btn.classList.remove('held');
        this.emit();
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    }

    if (this.attackBtn) {
      this.attackBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.attackBtn.classList.add('held');
        this.onAttack?.();
      });
      const relAtk = () => this.attackBtn.classList.remove('held');
      this.attackBtn.addEventListener('pointerup', relAtk);
      this.attackBtn.addEventListener('pointercancel', relAtk);
      this.attackBtn.addEventListener('pointerleave', relAtk);
    }

    for (const btn of this.hotbarButtons) {
      const slot = Number(btn.dataset.slot);
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        btn.classList.add('held');
        this.onUseSkill?.(slot);
      });
      const rel = () => btn.classList.remove('held');
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
      btn.addEventListener('pointerleave', rel);
    }

    if (this.interactBtn) {
      this.interactBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (!this.enabled) return;
        this.onInteract?.();
      });
    }
  }

  codeToDir(code) {
    if (code === 'KeyW' || code === 'ArrowUp') return 'up';
    if (code === 'KeyS' || code === 'ArrowDown') return 'down';
    if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
    if (code === 'KeyD' || code === 'ArrowRight') return 'right';
    return null;
  }
}
