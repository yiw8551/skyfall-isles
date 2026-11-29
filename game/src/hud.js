// Everything the player reads: the in-game HUD, the hotbar, toasts and the
// title, pause and end screens. Game logic lives elsewhere; this file only
// paints state and forwards button presses.
import { BLOCKS, HOTBAR, TUNING } from './config.js';
import { blockIcon } from './textures.js';

const byId = (id) => document.getElementById(id);

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

export class Hud {
  constructor(handlers) {
    this.handlers = handlers;
    this.root = byId('hud');
    this.crystals = byId('stat-crystals');
    this.score = byId('stat-score');
    this.time = byId('stat-time');
    this.integrityFill = byId('integrity-fill');
    this.integrityValue = byId('integrity-value');
    this.integrityHint = byId('integrity-hint');
    this.hotbar = byId('hotbar');
    this.mineRing = byId('mine-ring');
    this.toastEl = byId('toast');

    this.title = byId('title');
    this.pause = byId('pause');
    this.end = byId('end');
    this.endCard = this.end.querySelector('.end-card');
    this.endEyebrow = byId('end-eyebrow');
    this.endTitle = byId('end-title');
    this.endReason = byId('end-reason');
    this.endStats = byId('end-stats');
    this.endButton = byId('end-button');
    this.endFineprint = byId('end-fineprint');

    this.slots = [];
    this.toastTimer = 0;
    this.buildHotbar();

    byId('start-button').addEventListener('click', () => this.handlers.start());
    byId('resume-button').addEventListener('click', () => this.handlers.resume());
    byId('pause-restart').addEventListener('click', () => this.handlers.restart());
    this.endButton.addEventListener('click', () => this.handlers.restart());
  }

  buildHotbar() {
    for (let i = 0; i < HOTBAR.length; i++) {
      const block = BLOCKS[HOTBAR[i]];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.setAttribute('role', 'option');

      const icon = blockIcon(block, 48);
      icon.setAttribute('aria-hidden', 'true');

      const count = document.createElement('span');
      count.className = 'slot-count';
      count.textContent = '0';

      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(i + 1);

      slot.appendChild(icon);
      slot.appendChild(count);
      slot.appendChild(key);
      slot.title = block.name;
      this.hotbar.appendChild(slot);
      this.slots.push({ slot, count });
    }
  }

  setInventory(inventory, selected) {
    for (let i = 0; i < HOTBAR.length; i++) {
      const id = HOTBAR[i];
      const entry = this.slots[i];
      const amount = inventory[id] || 0;
      entry.count.textContent = String(amount);
      entry.slot.classList.toggle('active', i === selected);
      entry.slot.classList.toggle('empty', amount === 0);
      entry.slot.setAttribute('aria-selected', i === selected ? 'true' : 'false');
    }
  }

  setStats(stats) {
    this.crystals.textContent = String(stats.crystals);
    this.score.textContent = String(Math.round(stats.score));
    this.time.textContent = formatTime(stats.time);

    const integrity = Math.max(0, Math.min(100, stats.integrity));
    this.integrityFill.style.width = `${integrity}%`;
    this.integrityValue.textContent = `${Math.round(integrity)}%`;
    this.integrityFill.classList.toggle('warn', integrity < 60 && integrity >= 30);
    this.integrityFill.classList.toggle('critical', integrity < 30);
    this.integrityValue.style.color =
      integrity < 30 ? 'var(--danger)' : integrity < 60 ? 'var(--amber)' : 'var(--crystal)';
    this.integrityHint.textContent =
      integrity < 30
        ? 'Critical — stack blocks on the rim to push it back'
        : integrity < 60
          ? 'The edge is thinning. Build outward for integrity'
          : 'The rim is falling away — build outward';
  }

  setMining(progress) {
    if (progress <= 0) {
      this.mineRing.classList.remove('active');
      return;
    }
    this.mineRing.classList.add('active');
    this.mineRing.style.transform = `scale(${0.22 + progress * 1.1})`;
    this.mineRing.style.borderColor =
      progress > 0.75 ? 'rgba(242, 200, 121, 0.95)' : 'rgba(111, 227, 239, 0.9)';
  }

  toast(text, kind = '') {
    const el = this.toastEl;
    el.textContent = text;
    el.className = `toast show${kind ? ' ' + kind : ''}`;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      el.classList.remove('show');
    }, 2100);
  }

  showTitle() {
    this.title.classList.remove('hidden');
    this.pause.classList.add('hidden');
    this.end.classList.add('hidden');
    this.root.classList.add('hidden');
  }

  showPlaying() {
    this.title.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.end.classList.add('hidden');
    this.root.classList.remove('hidden');
  }

  showPaused() {
    this.pause.classList.remove('hidden');
  }

  hidePaused() {
    this.pause.classList.add('hidden');
  }

  showEnd(result) {
    this.end.classList.remove('hidden');
    this.pause.classList.add('hidden');
    this.endCard.classList.toggle('lost', !result.won);
    this.endEyebrow.textContent = result.won ? 'The isle holds' : 'The isle is lost';
    this.endTitle.textContent = result.won ? 'Sky Crystals found' : 'The isle is lost';
    this.endReason.textContent = result.reason;
    this.endButton.textContent = result.won ? 'PLAY AGAIN' : 'RESTART';
    this.endFineprint.textContent = result.won
      ? 'Same seed, same isle — faster next time.'
      : 'Every run starts from the same isle.';

    const stats = [
      ['Time', formatTime(result.time)],
      ['Score', String(Math.round(result.score))],
      ['Crystals', `${result.crystals} / ${TUNING.crystalsToWin}`],
      ['Integrity', `${Math.round(Math.max(0, result.integrity))}%`],
    ];
    this.endStats.innerHTML = '';
    for (const [label, value] of stats) {
      const cell = document.createElement('div');
      cell.className = 'end-stat';
      const name = document.createElement('span');
      name.textContent = label;
      const strong = document.createElement('strong');
      strong.textContent = value;
      cell.appendChild(name);
      cell.appendChild(strong);
      this.endStats.appendChild(cell);
    }
    this.root.classList.add('hidden');
  }
}
