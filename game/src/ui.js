// ui.js — the HUD, overlays and message log for Ashfall Isle.
// One job: mirror the world into the DOM. It never changes the world,
// except through the callbacks main.js hands it (craft, eat, start, again).

import { objectives, RECIPES, PYRE_COST, canAfford } from './world.js';

function $(id) { return document.getElementById(id); }

export function createUI(hooks) {
  const els = {
    hud: $('hud'),
    dayLabel: $('day-label'),
    phaseLabel: $('phase-label'),
    nightNum: $('night-num'),
    hpFill: $('hp-fill'),
    hungerFill: $('hunger-fill'),
    warmthFill: $('warmth-fill'),
    hpNum: $('hp-num'),
    hungerNum: $('hunger-num'),
    warmthNum: $('warmth-num'),
    invWood: $('inv-wood'),
    invStone: $('inv-stone'),
    invFiber: $('inv-fiber'),
    invBerries: $('inv-berries'),
    invMeat: $('inv-meat'),
    invTorch: $('inv-torch'),
    invAxe: $('inv-axe'),
    invSpear: $('inv-spear'),
    objList: $('obj-list'),
    prompt: $('prompt'),
    log: $('log'),
    toast: $('toast'),
    startScreen: $('start-screen'),
    pauseScreen: $('pause-screen'),
    endScreen: $('end-screen'),
    endTitle: $('end-title'),
    endText: $('end-text'),
    endStats: $('end-stats'),
  };

  let shownLog = 0;
  let toastTimer = 0;

  document.querySelectorAll('.craft[data-craft]').forEach((btn) => {
    btn.addEventListener('click', () => hooks.onCraft(btn.dataset.craft));
  });
  $('eat-btn').addEventListener('click', () => hooks.onEat());
  $('start-btn').addEventListener('click', () => hooks.onStart());
  $('resume-btn').addEventListener('click', () => hooks.onResume());
  $('again-btn').addEventListener('click', () => hooks.onAgain());

  function setBar(fill, num, v) {
    fill.style.width = `${Math.max(0, Math.min(100, v))}%`;
    num.textContent = String(Math.round(v));
  }

  function render(world, promptText) {
    const p = world.player;
    els.dayLabel.textContent = world.won || world.lost ? `Day ${world.day}` : `Day ${world.day}`;
    els.phaseLabel.textContent = world.phase === 'day'
      ? (world.day > 5 ? 'Rescue dawn' : 'Daylight — gather')
      : `Night ${world.night} — wolves hunt`;
    els.nightNum.textContent = String(world.night);
    setBar(els.hpFill, els.hpNum, p.hp);
    setBar(els.hungerFill, els.hungerNum, p.hunger);
    setBar(els.warmthFill, els.warmthNum, p.warmth);
    els.invWood.textContent = String(world.inv.wood);
    els.invStone.textContent = String(world.inv.stone);
    els.invFiber.textContent = String(world.inv.fiber);
    els.invBerries.textContent = String(world.inv.berries);
    els.invMeat.textContent = String(world.inv.meat);
    els.invTorch.textContent = String(world.inv.torch);
    els.invAxe.textContent = world.inv.axe ? 'yes' : '—';
    els.invSpear.textContent = world.inv.spear ? 'yes' : '—';

    // Objectives.
    const objs = objectives(world);
    let html = '';
    let seenNow = false;
    for (const o of objs) {
      const cls = o.done ? 'done' : (!seenNow ? 'now' : '');
      if (!o.done && !seenNow) seenNow = true;
      html += `<li class="${cls}">${o.done ? '✓ ' : ''}${o.text}</li>`;
    }
    els.objList.innerHTML = html;

    // Craft buttons: enabled when affordable, highlighted when newly affordable.
    for (const [kind, recipe] of Object.entries(RECIPES)) {
      const btn = $(`craft-${kind}`);
      if (!btn) continue;
      const owned = (kind === 'axe' && world.inv.axe) || (kind === 'spear' && world.inv.spear) || (kind === 'shelter' && world.inv.shelter);
      const cost = { wood: recipe.wood, stone: recipe.stone ?? 0, fiber: recipe.fiber ?? 0 };
      const afford = !owned && canAfford(world.inv, cost);
      btn.disabled = owned || !afford;
      btn.classList.toggle('afford', afford);
      if (owned) btn.style.opacity = '0.45';
    }

    // Context prompt.
    if (promptText) {
      els.prompt.innerHTML = `<b>[E]</b> ${promptText}`;
      els.prompt.classList.remove('hidden');
    } else {
      els.prompt.classList.add('hidden');
    }

    // Message log: append only the lines we have not shown yet.
    for (let i = shownLog; i < world.log.length; i++) {
      const line = world.log[i];
      const div = document.createElement('div');
      if (line.kind) div.className = line.kind;
      div.textContent = line.text;
      els.log.appendChild(div);
      while (els.log.children.length > 5) els.log.removeChild(els.log.firstChild);
    }
    shownLog = world.log.length;
  }

  function toast(text, ms = 2200) {
    els.toast.textContent = text;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), ms);
  }

  function showStart() {
    els.startScreen.classList.remove('hidden');
    els.pauseScreen.classList.add('hidden');
    els.endScreen.classList.add('hidden');
    els.hud.classList.add('hidden');
  }
  function showGame() {
    els.startScreen.classList.add('hidden');
    els.pauseScreen.classList.add('hidden');
    els.endScreen.classList.add('hidden');
    els.hud.classList.remove('hidden');
  }
  function showPause(paused) {
    els.pauseScreen.classList.toggle('hidden', !paused);
  }
  function showEnd(won, reason, statsHtml) {
    els.endTitle.textContent = won ? 'RESCUED AT DAWN' : 'THE ISLE KEEPS YOU';
    els.endText.textContent = won
      ? 'A ship turns toward your smoke. Five nights, and you are still standing.'
      : reason;
    els.endStats.innerHTML = statsHtml;
    els.endScreen.classList.remove('hidden');
  }

  return { render, toast, showStart, showGame, showPause, showEnd };
}

export { PYRE_COST };
