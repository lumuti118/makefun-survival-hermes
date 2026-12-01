// main.js — Ashfall Isle: boot, game loop, camera, sound, autopilot.
// One job: run the world. It owns the canvas, the frame loop and the
// debug handle the play-test driver uses; the rules live in world.js.

import { createWorld, updateWorld, drawWorld, contextAction, craft, eat, WORLD_W, WORLD_H } from './world.js';
import { createInput } from './input.js';
import { createUI } from './ui.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const AUTO = params.get('auto') === '1';
const SPEED = Math.max(1, Math.min(12, parseInt(params.get('speed') || '1', 10) || 1));

const input = createInput(canvas);
let world = createWorld();
let running = false;
let paused = false;
let muted = false;
let last = performance.now();
let elapsed = 0;
let logSeen = 0;

const cam = { x: 0, y: 0 };
function updateCamera() {
  const p = world.player;
  cam.x = Math.max(0, Math.min(WORLD_W - canvas.width, p.x - canvas.width / 2));
  cam.y = Math.max(0, Math.min(WORLD_H - canvas.height, p.y - canvas.height / 2));
}

// ---- tiny synth: no audio files, no network, just oscillators ----
let audioCtx = null;
function tone(freq, dur, type, vol, delay = 0) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const t0 = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  } catch (e) { /* audio is garnish; a game without it still plays */ }
}
function sfx(name) {
  if (name === 'pickup') tone(660, 0.07, 'triangle', 0.05);
  else if (name === 'craft') { tone(520, 0.08, 'triangle', 0.06); tone(780, 0.1, 'triangle', 0.05, 0.07); }
  else if (name === 'hurt') tone(140, 0.18, 'sawtooth', 0.07);
  else if (name === 'wolf') tone(220, 0.25, 'sawtooth', 0.05);
  else if (name === 'win') { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.06, i * 0.12)); }
  else if (name === 'lose') { [330, 262, 196].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.05, i * 0.15)); }
  else if (name === 'note') { tone(880, 0.12, 'sine', 0.05); tone(1174, 0.16, 'sine', 0.04, 0.09); }
}

// Sounds follow the world's own log: a new line is a new event.
function drainLogSounds() {
  for (let i = logSeen; i < world.log.length; i++) {
    const line = world.log[i];
    if (/Wolf down|Crafted|tablet|pyre catches|ship turns/.test(line.text)) sfx(line.text.includes('Wolf down') ? 'wolf' : line.text.includes('tablet') ? 'note' : 'craft');
    else if (line.kind === 'bad') sfx('hurt');
    else if (/^\+\d/.test(line.text)) sfx('pickup');
  }
  logSeen = world.log.length;
}

const ui = createUI({
  onCraft: (kind) => { if (running && !paused && craft(world, kind)) sfx('craft'); },
  onEat: () => { if (running && !paused && eat(world)) sfx('pickup'); },
  onStart: () => startGame(),
  onResume: () => { paused = false; ui.showPause(false); },
  onAgain: () => startGame(),
});

function startGame() {
  world = createWorld();
  logSeen = 0;
  running = true;
  paused = false;
  elapsed = 0;
  world.log.push({ text: 'Day 1. Gather wood, stone, fiber and berries — and find Mara by the hut.', kind: '', t: 0 });
  ui.showGame();
  ui.toast('Day 1 — gather before dark', 2400);
  updateCamera();
}

function endStatsHtml() {
  const s = world.stats;
  const rows = [
    ['Nights survived', `${world.night} / 5`],
    ['Wood cut', `${s.woodCut}`],
    ['Stone mined', `${s.stoneMined}`],
    ['Berries picked', `${s.berriesPicked}`],
    ['Tablets read', `${s.notesFound} / 3`],
    ['Wolves defeated', `${s.wolvesKilled}`],
    ['Things crafted', `${s.crafted}`],
    ['Time on the isle', `${Math.floor(world.time / 60)}m ${Math.floor(world.time % 60)}s`],
  ];
  return rows.map(([k, v]) => `<div>${k}: <b>${v}</b></div>`).join('');
}

let endShown = false;
function checkEnd() {
  if (!running || endShown) return;
  if (world.won) {
    endShown = true;
    sfx('win');
    ui.showEnd(true, '', endStatsHtml());
  } else if (world.lost) {
    endShown = true;
    sfx('lose');
    ui.showEnd(false, world.loseReason, endStatsHtml());
  }
}

// ---- autopilot: plays the game through the same input a human uses ----
// Only on when the page is opened with ?auto=1. The driver uses it to
// prove the game is winnable; a human player never sees it.
const auto = { target: null, thinkT: 0, stuckT: 0, lastX: 0, lastY: 0 };

function autoThink() {
  const p = world.player;
  const inv = world.inv;
  const v = input.virtual;

  // Eat before hunger bites.
  if (p.hunger < 45 && (inv.berries > 0 || inv.meat > 0)) input.pressed.add('eat');

  // Craft what we can afford, cheapest survival first.
  if (inv.torch === 0 && inv.wood >= 2 && inv.fiber >= 1) { input.pressed.add('craft1'); return; }
  if (!inv.axe && inv.wood >= 2 && inv.stone >= 2) { input.pressed.add('craft2'); return; }
  if (!inv.spear && inv.wood >= 3 && inv.stone >= 2 && world.night >= 1) { input.pressed.add('craft3'); return; }
  if (!inv.shelter && inv.wood >= 6 && inv.stone >= 4 && world.day >= 2) { input.pressed.add('craft4'); return; }

  // Wolves at night: fight them if we have a weapon, else fall back to fire.
  const nearWolf = world.wolves.length > 0
    ? world.wolves.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b))
    : null;
  if (world.phase === 'night' && nearWolf) {
    const d = Math.hypot(nearWolf.x - p.x, nearWolf.y - p.y);
    if (d < 70) { v.attack = true; v.x = 0; v.y = 0; return; }
    if (d < 160 && !inv.spear && !inv.axe) { auto.target = { x: world.camp.x, y: world.camp.y, r: 60 }; }
    else if (d < 200) { auto.target = { x: nearWolf.x, y: nearWolf.y, r: 44 }; return; }
  }

  // The pyre is the goal: build it, then light it.
  if (!world.pyre.built && inv.wood >= 10 && inv.stone >= 4) {
    auto.target = { x: world.circle.x, y: world.circle.y, r: 70 };
    if (Math.hypot(p.x - world.circle.x, p.y - world.circle.y) < 80) v.interact = true;
    return;
  }
  if (world.pyre.built && !world.pyre.lit && inv.torch >= 1) {
    auto.target = { x: world.circle.x, y: world.circle.y, r: 70 };
    if (Math.hypot(p.x - world.circle.x, p.y - world.circle.y) < 80) v.interact = true;
    return;
  }

  // Mara's free torch, early.
  if (!world.mara.met && inv.torch === 0 && world.day === 1) {
    auto.target = { x: world.mara.x, y: world.mara.y, r: 50 };
    if (Math.hypot(p.x - world.mara.x, p.y - world.mara.y) < 56) v.interact = true;
    return;
  }

  // Night: hold the fire, swing at anything that comes close.
  if (world.phase === 'night') {
    auto.target = { x: world.camp.x, y: world.camp.y + 30, r: 60 };
    if (nearWolf && Math.hypot(nearWolf.x - p.x, nearWolf.y - p.y) < 80) v.attack = true;
    return;
  }

  // Day: gather what we need most, nearest first. Detour for tablets.
  const unread = world.notes.find((n) => !n.found);
  if (unread && Math.hypot(unread.x - p.x, unread.y - p.y) < 420) {
    auto.target = { x: unread.x, y: unread.y, r: 30 };
    return;
  }
  const need = [];
  if (inv.wood < 12 || !world.pyre.built) need.push('tree');
  if (inv.stone < 6 || !world.pyre.built) need.push('rock');
  if (inv.fiber < 3) need.push('bush');
  if (inv.berries < 4 || p.hunger < 70) need.push('berry');
  let best = null;
  let bestD = Infinity;
  for (const n of world.nodes) {
    if (n.gone > 0 || !need.includes(n.kind)) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  if (best) {
    auto.target = { x: best.x, y: best.y, r: 52 };
    if (bestD < 58) v.interact = true;
    return;
  }
  // Nothing needed: drift to camp and wait for the next phase.
  auto.target = { x: world.camp.x, y: world.camp.y + 40, r: 60 };
}

function autoStep(dt) {
  auto.thinkT -= dt;
  if (auto.thinkT <= 0) {
    auto.thinkT = 0.2;
    autoThink();
  }
  const t = auto.target;
  if (!t) { input.virtual.x = 0; input.virtual.y = 0; return; }
  const p = world.player;
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d <= t.r) { input.virtual.x = 0; input.virtual.y = 0; return; }
  input.virtual.x = dx / d;
  input.virtual.y = dy / d;
}

function snapshot() {
  const p = world.player;
  return {
    phase: world.phase, day: world.day, night: world.night,
    won: world.won, lost: world.lost, loseReason: world.loseReason,
    hp: Math.round(p.hp), hunger: Math.round(p.hunger), warmth: Math.round(p.warmth),
    x: Math.round(p.x), y: Math.round(p.y),
    wood: world.inv.wood, stone: world.inv.stone, fiber: world.inv.fiber,
    berries: world.inv.berries, meat: world.inv.meat, torch: world.inv.torch,
    axe: world.inv.axe, spear: world.inv.spear, shelter: world.inv.shelter,
    pyreBuilt: world.pyre.built, pyreLit: world.pyre.lit,
    notesFound: world.stats.notesFound, wolves: world.wolves.length,
    wolvesKilled: world.stats.wolvesKilled, time: Math.round(world.time),
    running, paused,
  };
}

// Debug handle for the play-test driver (and nothing else).
window.__ashfall = { snapshot, start: startGame, version: 'ashfall-v2' };

function frame(now) {
  requestAnimationFrame(frame);
  const dt0 = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (input.tapped('pause') && running) {
    paused = !paused;
    ui.showPause(paused);
  }
  if (input.tapped('mute')) muted = !muted;

  if (running && !paused && !world.won && !world.lost) {
    for (let s = 0; s < SPEED; s++) {
      if (AUTO) autoStep(dt0);
      updateWorld(world, input, dt0);
      input.endStep();
      elapsed += dt0;
      if (world.won || world.lost) break;
    }
    drainLogSounds();
    checkEnd();
  } else {
    input.endStep();
  }

  updateCamera();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx, world, cam, elapsed);
  ctx.restore();

  if (running) {
    const act = world.won || world.lost ? null : contextAction(world);
    ui.render(world, act ? act.label : null);
  }
}

ui.showStart();
updateCamera();
requestAnimationFrame(frame);
