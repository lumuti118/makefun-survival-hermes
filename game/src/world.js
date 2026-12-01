// world.js — Ashfall Isle: the island, its rules, its creatures.
// One job: own the simulation. No DOM here, no canvas element here —
// updateWorld() advances the state, drawWorld() paints it. main.js wires both.

export const WORLD_W = 1920;
export const WORLD_H = 1280;
export const DAY_LEN = 50;
export const NIGHT_LEN = 40;
export const TOTAL_NIGHTS = 5;

export const RECIPES = {
  torch: { wood: 2, fiber: 1, name: 'Torch' },
  axe: { wood: 2, stone: 2, name: 'Stone Axe' },
  spear: { wood: 3, stone: 2, name: 'Spear' },
  shelter: { wood: 6, stone: 4, name: 'Shelter' },
};
export const PYRE_COST = { wood: 10, stone: 4 };

export const NOTE_TEXTS = [
  'The keepers raised this circle so a fire could be seen from the sea. Wood and stone, and a brave heart, are all it asks.',
  "Mara's grandmother traded with the ships that came for salt. When the mountain woke, the ships stopped coming. The fire is the only letter left.",
  'The wolves are not cruel. They are cold, as we are cold. Keep your fire high and they will keep their distance.',
];
export const MARA_TIPS = [
  'Chop the pale birches first — they fall faster than the old pines.',
  'Wolves will not cross the firelight. Stand inside it and they pace outside.',
  'Berries grow thick by the pond. Eat before you are hungry, not after.',
  'The pyre wants ten wood and four stone. Light it with a torch, on any night.',
  'When the ash cloud rolls over you, get under the shelter or by the fire.',
];

// Small deterministic RNG so every play-test sees the same island.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
export const lerp = (a, b, t) => a + (b - a) * t;

function scatter(rng, n, margin, avoid) {
  const pts = [];
  let guard = 0;
  while (pts.length < n && guard++ < n * 40) {
    const x = margin + rng() * (WORLD_W - margin * 2);
    const y = margin + rng() * (WORLD_H - margin * 2);
    if (avoid.some((a) => dist(x, y, a.x, a.y) < a.r)) continue;
    if (pts.some((p) => dist(x, y, p.x, p.y) < 70)) continue;
    pts.push({ x, y });
  }
  return pts;
}

export function createWorld(seed = 20261201) {
  const rng = mulberry32(seed);
  const camp = { x: 960, y: 760 };
  const circle = { x: 960, y: 430 };
  const pond = { x: 1380, y: 980, rx: 150, ry: 95 };
  const avoid = [
    { x: camp.x, y: camp.y, r: 190 },
    { x: circle.x, y: circle.y, r: 170 },
    { x: pond.x, y: pond.y, r: 190 },
    { x: 860, y: 850, r: 120 },
  ];
  const nodes = [];
  for (const p of scatter(rng, 26, 90, avoid)) nodes.push({ kind: 'tree', x: p.x, y: p.y, hp: 2, maxHp: 2, gone: 0 });
  for (const p of scatter(rng, 16, 90, avoid)) nodes.push({ kind: 'rock', x: p.x, y: p.y, hp: 2, maxHp: 2, gone: 0 });
  for (const p of scatter(rng, 14, 90, avoid)) nodes.push({ kind: 'bush', x: p.x, y: p.y, hp: 1, maxHp: 1, gone: 0 });
  for (const p of scatter(rng, 10, 90, avoid)) nodes.push({ kind: 'berry', x: p.x, y: p.y, hp: 1, maxHp: 1, gone: 0 });

  const notes = [
    { x: 330, y: 330, found: false },
    { x: 1620, y: 380, found: false },
    { x: 1560, y: 1080, found: false },
  ];
  const ashClouds = [];
  for (let i = 0; i < 5; i++) {
    ashClouds.push({
      x: 200 + rng() * 1520, y: 200 + rng() * 880,
      r: 90 + rng() * 55, vx: (rng() - 0.5) * 14, vy: (rng() - 0.5) * 10,
    });
  }

  return {
    seed,
    time: 0,
    day: 1,
    night: 0,
    phase: 'day',
    phaseT: 0,
    player: {
      x: camp.x, y: camp.y + 90, r: 16, speed: 178,
      hp: 100, hunger: 100, warmth: 100,
      facing: 1, moving: false, swing: 0, swingCd: 0, hurtT: 0, gatherT: 0,
    },
    inv: { wood: 0, stone: 0, fiber: 0, berries: 0, meat: 0, torch: 0, axe: false, spear: false, shelter: false },
    nodes,
    wolves: [],
    notes,
    mara: { x: 860, y: 850, met: false, tipIdx: 0 },
    camp,
    circle,
    pond,
    pyre: { built: false, lit: false },
    ashClouds,
    particles: [],
    stats: { woodCut: 0, stoneMined: 0, fiberCut: 0, berriesPicked: 0, wolvesKilled: 0, crafted: 0, eaten: 0, hits: 0 },
    won: false,
    lost: false,
    loseReason: '',
    shake: 0,
    log: [],
  };
}

export function logLine(world, text, kind = '') {
  world.log.push({ text, kind, t: world.time });
  if (world.log.length > 40) world.log.shift();
}

// What the E key would do right now, for the prompt line. Null = nothing near.
export function contextAction(world) {
  const p = world.player;
  if (dist(p.x, p.y, world.mara.x, world.mara.y) < 64) {
    return { kind: 'mara', label: world.mara.met ? 'Talk to Mara' : 'Talk to Mara the trader' };
  }
  if (!world.pyre.built && dist(p.x, p.y, world.circle.x, world.circle.y) < 90) {
    return { kind: 'pyre-build', label: `Build the signal pyre (${PYRE_COST.wood} wood, ${PYRE_COST.stone} stone)` };
  }
  if (world.pyre.built && !world.pyre.lit && dist(p.x, p.y, world.circle.x, world.circle.y) < 90) {
    return { kind: 'pyre-light', label: 'Light the signal pyre (needs a torch)' };
  }
  let best = null;
  let bestD = 72;
  for (const n of world.nodes) {
    if (n.gone > 0) continue;
    const d = dist(p.x, p.y, n.x, n.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  if (!best) return null;
  const labels = { tree: 'Chop tree', rock: 'Mine rock', bush: 'Cut fiber bush', berry: 'Pick berries' };
  return { kind: 'node', label: labels[best.kind], node: best };
}

export function canAfford(inv, cost) {
  return Object.entries(cost).every(([k, v]) => (inv[k] ?? 0) >= v);
}
export function payCost(inv, cost) {
  for (const [k, v] of Object.entries(cost)) inv[k] -= v;
}

export function craft(world, kind) {
  const recipe = RECIPES[kind];
  if (!recipe || world.won || world.lost) return false;
  if (kind === 'axe' && world.inv.axe) return false;
  if (kind === 'spear' && world.inv.spear) return false;
  if (kind === 'shelter' && world.inv.shelter) return false;
  const cost = { wood: recipe.wood, stone: recipe.stone ?? 0, fiber: recipe.fiber ?? 0 };
  if (!canAfford(world.inv, cost)) return false;
  payCost(world.inv, cost);
  if (kind === 'torch') world.inv.torch += 1;
  else if (kind === 'axe') world.inv.axe = true;
  else if (kind === 'spear') world.inv.spear = true;
  else if (kind === 'shelter') world.inv.shelter = true;
  world.stats.crafted++;
  logLine(world, `Crafted a ${recipe.name}.`, 'good');
  burst(world, world.player.x, world.player.y - 10, 'craft', 10);
  return true;
}

export function eat(world) {
  const p = world.player;
  if (world.won || world.lost) return false;
  if (world.inv.berries > 0) {
    world.inv.berries--;
    p.hunger = clamp(p.hunger + 30, 0, 100);
    world.stats.eaten++;
    logLine(world, 'Ate berries. (+30 hunger)', 'good');
    return true;
  }
  if (world.inv.meat > 0) {
    world.inv.meat--;
    p.hunger = clamp(p.hunger + 45, 0, 100);
    p.hp = clamp(p.hp + 5, 0, 100);
    world.stats.eaten++;
    logLine(world, 'Ate cooked wolf meat. (+45 hunger, +5 health)', 'good');
    return true;
  }
  logLine(world, 'Nothing to eat. Berries grow by the pond.', 'bad');
  return false;
}

export function burst(world, x, y, kind, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 20 + Math.random() * 70;
    world.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
      life: 0.4 + Math.random() * 0.5, maxLife: 0.9, kind,
      size: 2 + Math.random() * 3,
    });
  }
  if (world.particles.length > 320) world.particles.splice(0, world.particles.length - 320);
}

// ---- simulation ----

function nearestWolf(world, x, y, range) {
  let best = null;
  let bestD = range;
  for (const w of world.wolves) {
    const d = dist(x, y, w.x, w.y);
    if (d < bestD) { bestD = d; best = w; }
  }
  return best;
}

function doInteract(world) {
  const act = contextAction(world);
  if (!act) return false;
  const p = world.player;
  if (act.kind === 'mara') {
    if (!world.mara.met) {
      world.mara.met = true;
      world.inv.torch += 1;
      logLine(world, 'Mara hands you a torch. "The dark here bites, sailor. Keep it lit."', 'good');
    } else {
      const tip = MARA_TIPS[world.mara.tipIdx % MARA_TIPS.length];
      world.mara.tipIdx++;
      logLine(world, `Mara: "${tip}"`);
    }
    return true;
  }
  if (act.kind === 'pyre-build') {
    if (!canAfford(world.inv, PYRE_COST)) {
      logLine(world, `The pyre needs ${PYRE_COST.wood} wood and ${PYRE_COST.stone} stone.`, 'bad');
      return false;
    }
    payCost(world.inv, PYRE_COST);
    world.pyre.built = true;
    logLine(world, 'The signal pyre stands at the stone circle. Now light it.', 'good');
    burst(world, world.circle.x, world.circle.y, 'craft', 16);
    return true;
  }
  if (act.kind === 'pyre-light') {
    if (world.inv.torch < 1) {
      logLine(world, 'You need a torch to light the pyre. Craft one (2 wood, 1 fiber).', 'bad');
      return false;
    }
    world.inv.torch -= 1;
    world.pyre.lit = true;
    logLine(world, 'The pyre catches! Smoke climbs into the ash sky. Hold until dawn.', 'good');
    burst(world, world.circle.x, world.circle.y - 20, 'fire', 26);
    return true;
  }
  // Gather node.
  const n = act.node;
  const hitPower = world.inv.axe && (n.kind === 'tree' || n.kind === 'rock') ? 2 : 1;
  n.hp -= hitPower;
  p.gatherT = 0.28;
  burst(world, n.x, n.y - 8, n.kind, 6);
  if (n.hp > 0) return true;
  n.gone = 90; // regrows after 90 s
  n.hp = n.maxHp;
  if (n.kind === 'tree') { world.inv.wood += 3; world.stats.woodCut += 3; logLine(world, '+3 wood'); }
  if (n.kind === 'rock') { world.inv.stone += 2; world.stats.stoneMined += 2; logLine(world, '+2 stone'); }
  if (n.kind === 'bush') { world.inv.fiber += 2; world.stats.fiberCut += 2; logLine(world, '+2 fiber'); }
  if (n.kind === 'berry') { world.inv.berries += 3; world.stats.berriesPicked += 3; logLine(world, '+3 berries'); }
  return true;
}

function doAttack(world) {
  const p = world.player;
  if (p.swingCd > 0 || world.won || world.lost) return false;
  p.swingCd = 0.45;
  p.swing = 0.22;
  const range = world.inv.spear ? 82 : 56;
  const dmg = world.inv.spear ? 18 : 8;
  const w = nearestWolf(world, p.x, p.y, range);
  if (!w) return true; // swing at the air
  w.hp -= dmg;
  w.flash = 0.18;
  world.stats.hits++;
  burst(world, w.x, w.y - 6, 'hit', 8);
  if (w.hp <= 0) {
    w.dead = true;
    world.stats.wolvesKilled++;
    world.inv.meat += 2;
    logLine(world, 'Wolf down! +2 meat. Cook it by eating — the fire does the rest.', 'good');
    burst(world, w.x, w.y, 'hit', 18);
  }
  return true;
}

function spawnNightWolves(world) {
  const count = Math.min(world.night, 5);
  for (let i = 0; i < count; i++) {
    const edge = Math.floor(Math.random() * 4);
    const m = 60;
    let x, y;
    if (edge === 0) { x = m + Math.random() * (WORLD_W - 2 * m); y = m; }
    else if (edge === 1) { x = m + Math.random() * (WORLD_W - 2 * m); y = WORLD_H - m; }
    else if (edge === 2) { x = m; y = m + Math.random() * (WORLD_H - 2 * m); }
    else { x = WORLD_W - m; y = m + Math.random() * (WORLD_H - 2 * m); }
    world.wolves.push({ x, y, hp: 30, speed: 96 + world.night * 4, hitCd: 0, flash: 0, dead: false, phase: Math.random() * 6 });
  }
  logLine(world, `Night ${world.night}: ${count} ember ${count === 1 ? 'wolf' : 'wolves'} slip out of the dark.`, 'bad');
}

function updateWolves(world, dt) {
  const p = world.player;
  for (const w of world.wolves) {
    if (w.dead) continue;
    w.flash = Math.max(0, w.flash - dt);
    w.hitCd = Math.max(0, w.hitCd - dt);
    w.phase += dt * 6;
    const dFire = dist(w.x, w.y, world.camp.x, world.camp.y);
    const dPlayer = dist(w.x, w.y, p.x, p.y);
    // Wolves will not step into the campfire light; they pace at its edge.
    let tx, ty;
    if (dPlayer < 130 || dFire > 130) { tx = p.x; ty = p.y; }
    else { tx = w.x + (w.x - world.camp.x) * 0.1; ty = w.y + (w.y - world.camp.y) * 0.1; }
    const d = dist(w.x, w.y, tx, ty) || 1;
    const step = w.speed * dt;
    let nx = w.x + ((tx - w.x) / d) * step;
    let ny = w.y + ((ty - w.y) / d) * step;
    if (dist(nx, ny, world.camp.x, world.camp.y) < 96 && dist(w.x, w.y, world.camp.x, world.camp.y) >= 96) {
      nx = w.x; ny = w.y; // held at the fire's edge
    }
    w.x = clamp(nx, 30, WORLD_W - 30);
    w.y = clamp(ny, 30, WORLD_H - 30);
    if (dPlayer < 34 && w.hitCd <= 0) {
      w.hitCd = 1.0;
      p.hp -= 10;
      p.hurtT = 0.6;
      world.shake = 0.35;
      logLine(world, 'A wolf tears at you! (-10 health)', 'bad');
      burst(world, p.x, p.y - 8, 'hit', 10);
      if (p.hp <= 0) {
        p.hp = 0;
        world.lost = true;
        world.loseReason = 'The ember wolves dragged you down on night ' + world.night + '.';
      }
    }
  }
  world.wolves = world.wolves.filter((w) => !w.dead);
}

function updateNeeds(world, dt) {
  const p = world.player;
  const isNight = world.phase === 'night';
  const dFire = dist(p.x, p.y, world.camp.x, world.camp.y);
  const dPyre = world.pyre.lit ? dist(p.x, p.y, world.circle.x, world.circle.y) : 1e9;
  const nearFire = dFire < 150 || dPyre < 170;
  const inAsh = world.ashClouds.some((c) => dist(p.x, p.y, c.x, c.y) < c.r);
  const inShelter = world.inv.shelter && dFire < 190;

  p.hunger = clamp(p.hunger - (isNight ? 0.34 : 0.28) * dt, 0, 100);
  let warmthDelta = isNight ? -1.05 : -0.12;
  if (nearFire) warmthDelta += 7;
  if (world.inv.torch > 0 && isNight) warmthDelta += 2.5;
  if (inShelter && isNight) warmthDelta += 4;
  if (inAsh) warmthDelta -= 1.5;
  p.warmth = clamp(p.warmth + warmthDelta * dt, 0, 100);

  if (p.warmth <= 0) { p.hp -= 2.5 * dt; if (Math.random() < dt * 0.5) logLine(world, 'You are freezing! Get to the fire.', 'bad'); }
  if (p.hunger <= 0) { p.hp -= 1.5 * dt; if (Math.random() < dt * 0.5) logLine(world, 'Starving. Eat berries or meat (Q).', 'bad'); }
  if (p.hp > 0 && p.hunger > 50 && p.warmth > 50 && p.hurtT <= 0) p.hp = clamp(p.hp + 1.2 * dt, 0, 100);
  if (inShelter && isNight) p.hp = clamp(p.hp + 1.5 * dt, 0, 100);
  if (p.hp <= 0) {
    p.hp = 0;
    world.lost = true;
    world.loseReason = p.warmth <= 0
      ? 'The cold took you on night ' + world.night + '.'
      : 'Hunger took you on night ' + world.night + '.';
  }
}

function updateCycle(world, dt) {
  world.phaseT += dt;
  const len = world.phase === 'day' ? DAY_LEN : NIGHT_LEN;
  if (world.phaseT < len) return;
  world.phaseT = 0;
  if (world.phase === 'day') {
    world.phase = 'night';
    world.night++;
    spawnNightWolves(world);
  } else {
    world.phase = 'day';
    world.wolves = [];
    if (world.day >= TOTAL_NIGHTS + 1) return;
    world.day++;
    if (world.day === TOTAL_NIGHTS + 1) {
      // Dawn of day six: the rescue comes only if the pyre burns.
      if (world.pyre.lit) {
        world.won = true;
        logLine(world, 'Dawn breaks — and a ship turns toward your smoke!', 'good');
      } else {
        world.lost = true;
        world.loseReason = 'Dawn of day six came and no ship saw a signal. The isle keeps you.';
      }
      return;
    }
    logLine(world, `Day ${world.day} breaks. The ash falls softer in daylight.`);
  }
}

export function updateWorld(world, input, dt) {
  if (world.won || world.lost) return;
  world.time += dt;
  world.shake = Math.max(0, world.shake - dt);
  const p = world.player;
  p.swingCd = Math.max(0, p.swingCd - dt);
  p.swing = Math.max(0, p.swing - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.gatherT = Math.max(0, p.gatherT - dt);

  // Move.
  const a = input.axis();
  p.moving = Math.hypot(a.x, a.y) > 0.1;
  if (p.moving) {
    p.x = clamp(p.x + a.x * p.speed * dt, 30, WORLD_W - 30);
    p.y = clamp(p.y + a.y * p.speed * dt, 30, WORLD_H - 30);
    if (Math.abs(a.x) > 0.1) p.facing = a.x > 0 ? 1 : -1;
  }

  // Actions.
  if (input.tapped('interact')) doInteract(world);
  if (input.tapped('attack')) doAttack(world);
  if (input.tapped('eat')) eat(world);
  if (input.tapped('craft1')) craft(world, 'torch');
  if (input.tapped('craft2')) craft(world, 'axe');
  if (input.tapped('craft3')) craft(world, 'spear');
  if (input.tapped('craft4')) craft(world, 'shelter');

  // Notes are read by walking over them.
  for (let i = 0; i < world.notes.length; i++) {
    const n = world.notes[i];
    if (!n.found && dist(p.x, p.y, n.x, n.y) < 46) {
      n.found = true;
      world.stats.notesFound = world.notes.filter((m) => m.found).length;
      logLine(world, `Stone tablet ${world.stats.notesFound}/3: "${NOTE_TEXTS[i]}"`, 'good');
    }
  }

  // Nodes regrow.
  for (const n of world.nodes) if (n.gone > 0) n.gone -= dt;

  // Ash clouds drift.
  for (const c of world.ashClouds) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    if (c.x < 80 || c.x > WORLD_W - 80) c.vx *= -1;
    if (c.y < 80 || c.y > WORLD_H - 80) c.vy *= -1;
  }

  // Ambient particles: embers from the fire, ash flakes in the air.
  if (Math.random() < dt * 22) {
    const src = world.pyre.lit && Math.random() < 0.5 ? world.circle : world.camp;
    world.particles.push({
      x: src.x + (Math.random() - 0.5) * 26, y: src.y - 6,
      vx: (Math.random() - 0.5) * 12, vy: -26 - Math.random() * 30,
      life: 0, maxLife: 0.9 + Math.random() * 0.8, kind: 'ember', size: 1.5 + Math.random() * 2,
    });
  }
  if (Math.random() < dt * 14) {
    world.particles.push({
      x: p.x + (Math.random() - 0.5) * 900, y: p.y - 320,
      vx: -6 - Math.random() * 10, vy: 16 + Math.random() * 22,
      life: 0, maxLife: 2.2, kind: 'ash', size: 1 + Math.random() * 2,
    });
  }
  for (const pt of world.particles) {
    pt.life += dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }
  world.particles = world.particles.filter((pt) => pt.life < pt.maxLife);

  updateWolves(world, dt);
  updateNeeds(world, dt);
  updateCycle(world, dt);
}

// Objectives for the HUD: each with done flag; the first undone one is "now".
export function objectives(world) {
  return [
    { text: 'Gather 6 wood', done: world.stats.woodCut >= 6 },
    { text: 'Craft a torch', done: world.stats.crafted >= 1 && (world.inv.torch >= 1 || world.mara.met) },
    { text: 'Read the 3 stone tablets', done: world.stats.notesFound >= 3 },
    { text: 'Build the signal pyre', done: world.pyre.built },
    { text: 'Light the pyre', done: world.pyre.lit },
    { text: 'Survive to the dawn of day 6', done: world.won },
  ];
}

// ---- rendering ----

function ellipsePath(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}

function drawTree(ctx, n, t) {
  const sway = Math.sin(t * 1.2 + n.x * 0.05) * 2;
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(n.x - 3, n.y - 14, 6, 18);
  ctx.fillStyle = '#2e5230';
  ellipsePath(ctx, n.x + sway, n.y - 26, 20, 16); ctx.fill();
  ctx.fillStyle = '#3a6b38';
  ellipsePath(ctx, n.x + sway - 6, n.y - 34, 13, 10); ctx.fill();
  ctx.fillStyle = '#4c7d44';
  ellipsePath(ctx, n.x + sway + 5, n.y - 30, 9, 7); ctx.fill();
}

function drawRock(ctx, n) {
  ctx.fillStyle = '#6f6a63';
  ctx.beginPath();
  ctx.moveTo(n.x - 16, n.y + 6);
  ctx.lineTo(n.x - 10, n.y - 12);
  ctx.lineTo(n.x + 6, n.y - 14);
  ctx.lineTo(n.x + 16, n.y + 4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8b857c';
  ctx.beginPath();
  ctx.moveTo(n.x - 10, n.y - 12);
  ctx.lineTo(n.x + 6, n.y - 14);
  ctx.lineTo(n.x + 2, n.y - 4);
  ctx.closePath(); ctx.fill();
}

function drawBush(ctx, n, berry) {
  ctx.fillStyle = '#3f6b35';
  ellipsePath(ctx, n.x, n.y - 4, 15, 10); ctx.fill();
  ctx.fillStyle = '#548c46';
  ellipsePath(ctx, n.x - 6, n.y - 8, 8, 6); ctx.fill();
  ellipsePath(ctx, n.x + 7, n.y - 7, 7, 5); ctx.fill();
  if (berry) {
    ctx.fillStyle = '#d64570';
    for (const [dx, dy] of [[-6, -6], [4, -9], [9, -3], [-1, -3]]) {
      ctx.beginPath(); ctx.arc(n.x + dx, n.y + dy, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawWolf(ctx, w, t) {
  const bob = Math.sin(w.phase) * 2;
  const flash = w.flash > 0;
  ctx.fillStyle = flash ? '#8a8a8a' : '#26211d';
  ellipsePath(ctx, w.x, w.y - 12 + bob, 20, 11); ctx.fill(); // body
  ctx.beginPath(); ctx.arc(w.x + 16, w.y - 18 + bob, 8, 0, Math.PI * 2); ctx.fill(); // head
  ctx.beginPath(); // ears
  ctx.moveTo(w.x + 11, w.y - 24 + bob); ctx.lineTo(w.x + 13, w.y - 32 + bob); ctx.lineTo(w.x + 17, w.y - 25 + bob);
  ctx.moveTo(w.x + 18, w.y - 25 + bob); ctx.lineTo(w.x + 21, w.y - 32 + bob); ctx.lineTo(w.x + 23, w.y - 24 + bob);
  ctx.fill();
  ctx.strokeStyle = flash ? '#8a8a8a' : '#26211d';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(w.x - 18, w.y - 14 + bob); ctx.quadraticCurveTo(w.x - 30, w.y - 20, w.x - 26, w.y - 30 + bob); ctx.stroke();
  ctx.fillStyle = '#ff7a2a'; // ember eyes
  ctx.beginPath(); ctx.arc(w.x + 18, w.y - 19 + bob, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(w.x + 14, w.y - 19 + bob, 1.8, 0, Math.PI * 2); ctx.fill();
}

function drawPlayer(ctx, p, inv, t) {
  const bob = p.moving ? Math.sin(t * 11) * 2 : Math.sin(t * 2) * 0.8;
  const x = p.x;
  const y = p.y + bob * 0.4;
  if (p.hurtT > 0 && Math.floor(t * 12) % 2 === 0) return; // hurt blink
  // cloak
  ctx.fillStyle = '#7a5a34';
  ctx.beginPath();
  ctx.moveTo(x, y - 26);
  ctx.quadraticCurveTo(x - 15, y - 6, x - 12, y + 8);
  ctx.lineTo(x + 12, y + 8);
  ctx.quadraticCurveTo(x + 15, y - 6, x, y - 26);
  ctx.fill();
  ctx.fillStyle = '#5d4426';
  ctx.fillRect(x - 12, y + 6, 24, 3);
  // hood + face
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath(); ctx.arc(x, y - 22, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b1d12';
  ctx.beginPath(); ctx.arc(x + p.facing * 3, y - 21, 5.5, 0, Math.PI * 2); ctx.fill();
  // spear over the shoulder
  if (inv.spear) {
    ctx.strokeStyle = '#8a6a42'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - p.facing * 8, y - 30); ctx.lineTo(x + p.facing * 14, y + 6); ctx.stroke();
    ctx.fillStyle = '#c9c9c9';
    ctx.beginPath(); ctx.moveTo(x + p.facing * 14, y + 6); ctx.lineTo(x + p.facing * 20, y - 2); ctx.lineTo(x + p.facing * 11, y + 1); ctx.closePath(); ctx.fill();
  }
  // axe at the belt
  if (inv.axe) {
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - p.facing * 10, y - 4); ctx.lineTo(x - p.facing * 4, y + 4); ctx.stroke();
  }
  // torch flame in hand
  if (inv.torch > 0) {
    const fl = 5 + Math.sin(t * 9) * 1.6;
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath();
    ctx.moveTo(x + p.facing * 14, y - 8);
    ctx.quadraticCurveTo(x + p.facing * 14 + fl, y - 16, x + p.facing * 14, y - 24);
    ctx.quadraticCurveTo(x + p.facing * 14 - fl, y - 16, x + p.facing * 14, y - 8);
    ctx.fill();
  }
  // gathering swing
  if (p.gatherT > 0) {
    ctx.strokeStyle = '#f3e9d2'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x + p.facing * 20, y - 12, 8, -1.2, 1.2); ctx.stroke();
  }
  // attack swing
  if (p.swing > 0) {
    ctx.strokeStyle = 'rgba(243, 233, 210, 0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y - 10, 34, -0.9 * p.facing, 0.9 * p.facing); ctx.stroke();
  }
}

function drawFire(ctx, x, y, big, t) {
  const s = big ? 1.7 : 1;
  ctx.fillStyle = '#5d5a55';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * 16 * s, y + Math.sin(a) * 7 * s, 4.5 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 4 * s;
  ctx.beginPath(); ctx.moveTo(x - 12 * s, y); ctx.lineTo(x + 12 * s, y - 3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 12 * s, y - 3); ctx.lineTo(x + 12 * s, y); ctx.stroke();
  const f1 = 15 * s + Math.sin(t * 9) * 3 * s;
  const f2 = 10 * s + Math.cos(t * 12) * 2 * s;
  ctx.fillStyle = '#e4572e';
  ctx.beginPath();
  ctx.moveTo(x, y - 4 - f1);
  ctx.quadraticCurveTo(x + 9 * s, y - 8, x, y);
  ctx.quadraticCurveTo(x - 9 * s, y - 8, x, y - 4 - f1);
  ctx.fill();
  ctx.fillStyle = '#ff9a3c';
  ctx.beginPath();
  ctx.moveTo(x, y - 2 - f2);
  ctx.quadraticCurveTo(x + 6 * s, y - 6, x, y);
  ctx.quadraticCurveTo(x - 6 * s, y - 6, x, y - 2 - f2);
  ctx.fill();
  ctx.fillStyle = '#ffd97a';
  ellipsePath(ctx, x, y - 4, 3.5 * s, 5 * s); ctx.fill();
}

export function drawWorld(ctx, world, cam, t) {
  const isNight = world.phase === 'night';
  const nightK = isNight ? 1 : world.phaseT > DAY_LEN - 6 ? (world.phaseT - (DAY_LEN - 6)) / 6 : 0;

  ctx.save();
  if (world.shake > 0) ctx.translate((Math.random() - 0.5) * world.shake * 14, (Math.random() - 0.5) * world.shake * 14);

  // Sea and island.
  ctx.fillStyle = '#16324a';
  ctx.fillRect(cam.x - 20, cam.y - 20, 1000, 640);
  ctx.fillStyle = '#274b63';
  for (let i = 0; i < 5; i++) {
    const wy = cam.y + ((i * 137 + Math.floor(t * 12)) % 640);
    ctx.fillRect(cam.x - 20, wy, 1000, 3);
  }
  ctx.fillStyle = '#3d6b35';
  ellipsePath(ctx, WORLD_W / 2, WORLD_H / 2, 940, 620); ctx.fill();
  ctx.fillStyle = '#c9b183'; // sand ring
  ctx.beginPath();
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, 940, 620, 0, 0, Math.PI * 2);
  ctx.ellipse(WORLD_W / 2, WORLD_H / 2, 880, 565, 0, 0, Math.PI * 2, true);
  ctx.fill();
  ctx.fillStyle = '#35682f';
  ellipsePath(ctx, WORLD_W / 2, WORLD_H / 2, 880, 565); ctx.fill();
  // Grass mottling.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
  for (let i = 0; i < 90; i++) {
    const gx = ((i * 197) % WORLD_W);
    const gy = ((i * 331) % WORLD_H);
    ellipsePath(ctx, gx, gy, 40 + (i % 5) * 12, 22 + (i % 3) * 8); ctx.fill();
  }
  // Pond.
  ctx.fillStyle = '#2e6b7a';
  ellipsePath(ctx, world.pond.x, world.pond.y, world.pond.rx, world.pond.ry); ctx.fill();
  ctx.fillStyle = '#3f8a9c';
  ellipsePath(ctx, world.pond.x - 20, world.pond.y - 12, world.pond.rx - 34, world.pond.ry - 26); ctx.fill();

  // Stone circle.
  ctx.fillStyle = '#4a4440';
  ellipsePath(ctx, world.circle.x, world.circle.y, 74, 30); ctx.fill();
  ctx.fillStyle = '#8b857c';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
    const sx = world.circle.x + Math.cos(a) * 62;
    const sy = world.circle.y + Math.sin(a) * 24;
    ctx.fillRect(sx - 5, sy - 26, 10, 26);
  }
  // Pyre.
  if (world.pyre.built) {
    ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 5;
    for (const [dx, dy] of [[-10, 0], [10, 0], [0, -8]]) {
      ctx.beginPath(); ctx.moveTo(world.circle.x + dx, world.circle.y + 4); ctx.lineTo(world.circle.x - dx * 0.4, world.circle.y - 22 + dy); ctx.stroke();
    }
    if (world.pyre.lit) drawFire(ctx, world.circle.x, world.circle.y - 6, true, t);
  } else {
    ctx.strokeStyle = 'rgba(243, 233, 210, 0.55)'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(world.circle.x, world.circle.y, 30, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  // Mara's hut.
  const hx = world.mara.x;
  const hy = world.mara.y;
  ctx.fillStyle = '#5d4426';
  ctx.fillRect(hx - 34, hy - 30, 68, 34);
  ctx.fillStyle = '#8a6a42';
  ctx.beginPath();
  ctx.moveTo(hx - 42, hy - 28); ctx.lineTo(hx, hy - 58); ctx.lineTo(hx + 42, hy - 28); ctx.closePath(); ctx.fill();
  ctx.fillStyle = isNight ? '#ffd97a' : '#2b1d12';
  ctx.fillRect(hx - 8, hy - 18, 16, 22);
  // Mara herself.
  ctx.fillStyle = '#a34d6b';
  ctx.beginPath(); ctx.arc(hx + 46, hy + 2, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c96f8f';
  ctx.fillRect(hx + 38, hy + 6, 16, 18);
  ctx.fillStyle = '#f3e9d2';
  ctx.beginPath(); ctx.arc(hx + 46, hy - 4, 6, 0, Math.PI * 2); ctx.fill();

  // Shelter, if built, beside the campfire.
  if (world.inv.shelter) {
    const sx = world.camp.x - 90;
    const sy = world.camp.y + 26;
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath();
    ctx.moveTo(sx - 26, sy + 12); ctx.lineTo(sx, sy - 24); ctx.lineTo(sx + 26, sy + 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2b1d12';
    ctx.beginPath(); ctx.moveTo(sx - 8, sy + 12); ctx.lineTo(sx, sy - 6); ctx.lineTo(sx + 8, sy + 12); ctx.closePath(); ctx.fill();
  }

  // Nodes, sorted so nearer things draw over farther ones.
  const drawables = [];
  for (const n of world.nodes) if (n.gone <= 0) drawables.push({ y: n.y, f: () => {
    if (n.kind === 'tree') drawTree(ctx, n, t);
    else if (n.kind === 'rock') drawRock(ctx, n);
    else drawBush(ctx, n, n.kind === 'berry');
  } });
  for (const n of world.notes) drawables.push({ y: n.y, f: () => {
    const pulse = n.found ? 0 : 0.5 + Math.sin(t * 3 + n.x) * 0.5;
    ctx.fillStyle = '#7d7468';
    ctx.fillRect(n.x - 7, n.y - 34, 14, 34);
    ctx.fillStyle = n.found ? '#8b857c' : '#c9b183';
    ctx.beginPath(); ctx.moveTo(n.x - 7, n.y - 34); ctx.lineTo(n.x, n.y - 42); ctx.lineTo(n.x + 7, n.y - 34); ctx.closePath(); ctx.fill();
    if (!n.found) {
      ctx.fillStyle = `rgba(255, 217, 122, ${0.35 + pulse * 0.5})`;
      ctx.beginPath(); ctx.arc(n.x, n.y - 18, 5 + pulse * 2, 0, Math.PI * 2); ctx.fill();
    }
  } });
  for (const w of world.wolves) drawables.push({ y: w.y, f: () => drawWolf(ctx, w, t) });
  drawables.push({ y: world.player.y, f: () => drawPlayer(ctx, world.player, world.inv, t) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.f();

  // Campfire on top of the ground, under nothing.
  drawFire(ctx, world.camp.x, world.camp.y, false, t);

  // Particles.
  for (const pt of world.particles) {
    const k = 1 - pt.life / pt.maxLife;
    if (pt.kind === 'ember') ctx.fillStyle = `rgba(255, ${140 + Math.floor(60 * k)}, 60, ${k})`;
    else if (pt.kind === 'ash') ctx.fillStyle = `rgba(220, 220, 215, ${k * 0.7})`;
    else if (pt.kind === 'hit') ctx.fillStyle = `rgba(255, 240, 200, ${k})`;
    else ctx.fillStyle = `rgba(180, 255, 180, ${k})`;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }

  // Ash clouds: grey veils drifting over the island.
  for (const c of world.ashClouds) {
    const g = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.r);
    g.addColorStop(0, 'rgba(120, 116, 110, 0.30)');
    g.addColorStop(1, 'rgba(120, 116, 110, 0)');
    ctx.fillStyle = g;
    ellipsePath(ctx, c.x, c.y, c.r, c.r * 0.75); ctx.fill();
  }

  // Night darkness, with warm light pooling around fires and the torch.
  if (nightK > 0) {
    ctx.fillStyle = `rgba(6, 10, 26, ${0.52 * nightK})`;
    ctx.fillRect(cam.x - 20, cam.y - 20, 1000, 640);
    ctx.globalCompositeOperation = 'lighter';
    const lights = [
      { x: world.camp.x, y: world.camp.y - 6, r: 190, a: 0.30 },
      { x: world.player.x, y: world.player.y - 10, r: world.inv.torch > 0 ? 130 : 70, a: 0.16 },
    ];
    if (world.pyre.lit) lights.push({ x: world.circle.x, y: world.circle.y - 10, r: 260, a: 0.36 });
    for (const l of lights) {
      const g = ctx.createRadialGradient(l.x, l.y, 8, l.x, l.y, l.r);
      g.addColorStop(0, `rgba(255, 170, 80, ${l.a * nightK})`);
      g.addColorStop(1, 'rgba(255, 170, 80, 0)');
      ctx.fillStyle = g;
      ellipsePath(ctx, l.x, l.y, l.r, l.r); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}
