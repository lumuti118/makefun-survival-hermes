var canvas, ctx, TIMESCALE = 1, LAST = 0;

function getParam(name) {
  try {
    var m = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : null;
  } catch (e) { return null; }
}

function startGame() {
  var t = el('title-screen'); if (t) t.classList.add('hidden');
  var w = el('win-screen'); if (w) w.classList.add('hidden');
  var o = el('over-screen'); if (o) o.classList.add('hidden');
  newGame(getParam('seed') || 'ashfall-1');
  buildWorld(G.seed);
  G.started = true;
  G.over = false;
  G.won = false;
  G.msg = '';
  G.pyreLit = false;
  hideDialog();
  addLog('Day 1 — You wash up on Ashfall Isle. Gather wood and stone before dark.');
  addLog('Find Mara at her hut. Build a campfire before Night 1.');
  updateHUD();
  window.__game = G;
}

function togglePause() {
  if (!G || !G.started || G.over) return;
  G.paused = !G.paused;
  var ps = el('pause-screen');
  if (ps) { if (G.paused) ps.classList.remove('hidden'); else ps.classList.add('hidden'); }
  addLog(G.paused ? 'Paused.' : 'Resumed.');
  updateHUD();
}

function endGame(won, reason) {
  if (!G || G.over) return;
  G.over = true;
  G.won = !!won;
  if (won) {
    G.pyreLit = true;
    showWin({ nights: TOTAL_NIGHTS, kills: G.kills || 0, gathered: G.gathered || 0, crafted: G.crafted || 0, days: G.day });
    addLog('RESCUE! A fishing boat answers your signal fire. You survived Ashfall Isle!');
  } else {
    showOver(reason || 'You did not survive the island.');
  }
  updateHUD();
}

function spawnWolves(n) {
  for (var i = 0; i < n; i++) {
    var edge = randInt(G.rng, 0, 3);
    var x, y;
    if (edge === 0) { x = randInt(G.rng, 0, WORLD_W); y = 10; }
    else if (edge === 1) { x = WORLD_W - 10; y = randInt(G.rng, 0, WORLD_H); }
    else if (edge === 2) { x = randInt(G.rng, 0, WORLD_W); y = WORLD_H - 10; }
    else { x = 10; y = randInt(G.rng, 0, WORLD_H); }
    G.wolves.push({
      x: x, y: y, hp: 3, maxHp: 3,
      dir: 0, speed: WOLF_SPEED + (G.day || 1) * 4,
      atkCd: 0, flash: 0, target: null
    });
  }
  addLog('Wolves howl in the dark... (' + G.wolves.length + ')');
}

function updateWolves(dt) {
  if (!G.wolves) return;
  var px = G.player.x, py = G.player.y;
  for (var i = G.wolves.length - 1; i >= 0; i--) {
    var w = G.wolves[i];
    if (w.hp <= 0) { G.wolves.splice(i, 1); continue; }
    var d = dist(w.x, w.y, px, py);
    var nearFire = G.fire && G.firePos && dist(w.x, w.y, G.firePos.x, G.firePos.y) < 200;
    var tx, ty;
    if (nearFire) {
      var fx = w.x - G.firePos.x, fy = w.y - G.firePos.y;
      var fl = Math.sqrt(fx * fx + fy * fy) || 1;
      tx = w.x + (fx / fl) * w.speed * dt * 1.4;
      ty = w.y + (fy / fl) * w.speed * dt * 1.4;
      w.hp -= dt * 1;
      w.flash = Math.max(w.flash || 0, 0.1);
      w.x = clamp(tx, 0, WORLD_W);
      w.y = clamp(ty, 0, WORLD_H);
    } else if (d < 700) {
      var dx = px - w.x, dy = py - w.y;
      var dl = Math.sqrt(dx * dx + dy * dy) || 1;
      w.x += (dx / dl) * w.speed * dt;
      w.y += (dy / dl) * w.speed * dt;
      w.dir = Math.atan2(dy, dx);
    } else {
      w.wanderT = (w.wanderT || 0) - dt;
      if (w.wanderT <= 0) { w.wanderT = 1 + G.rng() * 2; w.wanderDir = G.rng() * Math.PI * 2; }
      w.x += Math.cos(w.wanderDir || 0) * w.speed * 0.25 * dt;
      w.y += Math.sin(w.wanderDir || 0) * w.speed * 0.25 * dt;
    }
    w.x = clamp(w.x, 0, WORLD_W);
    w.y = clamp(w.y, 0, WORLD_H);
    if (w.atkCd > 0) w.atkCd -= dt;
    if (w.flash > 0) w.flash -= dt;
    if (dist(w.x, w.y, px, py) < 26 && w.atkCd <= 0) {
      hurtPlayer(9 + (G.day || 1), 'A wolf mauled you.');
      w.atkCd = 1.1;
      var kx = px - w.x, ky = py - w.y;
      var kl = Math.sqrt(kx * kx + ky * ky) || 1;
      G.player.x = clamp(px + (kx / kl) * 26, 0, WORLD_W);
      G.player.y = clamp(py + (ky / kl) * 26, 0, WORLD_H);
    }
  }
}

function tick(dt) {
  if (!G || !G.started || G.over || G.paused) return;
  G.elapsed += dt;
  G.phaseT -= dt;

  var hungerRate = (G.phase === 'night') ? (100 / 170) : (100 / 240);
  if (G.phase === 'night' && G.shelter) hungerRate *= 0.5;
  if (G.storm) hungerRate += 100 / 300;
  G.hunger -= hungerRate * dt;

  if (G.hunger <= 0) {
    G.hunger = 0;
    G.hp -= 2.5 * dt;
    if (!G.starveWarned) { addLog('Starving!'); G.starveWarned = true; }
  } else if (G.hunger > 0) {
    G.starveWarned = false;
  }

  if (G.storm) {
    var safe = false;
    if (G.fire && G.firePos && dist(G.player.x, G.player.y, G.firePos.x, G.firePos.y) < 170) safe = true;
    if (G.shelter) safe = true;
    if (!safe) G.hp -= 1 * dt;
  }

  if (G.player.swing > 0) G.player.swing -= dt;
  if (G.player.hurt > 0) G.player.hurt -= dt;

  handleKeys(dt);
  tryGather(dt);
  updateWolves(dt);
  updateCamera();

  if (G.phaseT <= 0) {
    if (G.phase === 'day') {
      G.phase = 'night';
      G.phaseT = NIGHT_LEN;
      spawnWolves(1 + (G.day || 1));
      addLog('Night ' + G.day + ' falls. The wolves come out. Stay near fire!');
      sfx('wolf');
      if (G.day >= 3 && G.rng() < 0.5) {
        G.storm = true; G.stormT = 25;
        addLog('An ashfall storm rolls in! Seek fire or shelter.');
      }
    } else if (G.phase === 'night') {
      G.day++;
      if (G.day > TOTAL_NIGHTS) {
        if (G.pyre) { G.pyreLit = true; endGame(true, 'rescued'); return; }
        endGame(false, 'Dawn of Day 6 came with no signal fire. No one knew you were here.');
        return;
      }
      G.phase = 'day';
      G.phaseT = DAY_LEN;
      G.storm = false;
      G.wolves = [];
      addLog('Dawn of Day ' + G.day + '. You survived the night. The wolves melt back into the forest.');
    }
  }

  if (G.storm) {
    G.stormT -= dt;
    if (G.stormT <= 0) G.storm = false;
  }

  if (G.msgT > 0) { G.msgT -= dt; if (G.msgT <= 0) G.msg = ''; }

  if (G.hp <= 0 && !G.over) {
    endGame(false, 'The island took you. Your story ends here.');
    return;
  }

  updateHUD();
}

function render() {
  if (!ctx) return;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (!G || !G.started) {
    if (SPRITES && SPRITES.hero && SPRITES.hero.width) {
      try { ctx.drawImage(SPRITES.hero, 0, 0, VIEW_W, VIEW_H); } catch (e) {}
    }
    var g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#0b0e14');
    g.addColorStop(1, '#1a1210');
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = 1;
    return;
  }
  drawWorld(ctx, CAM);
  drawSky(ctx, CAM);
}

function loop(ts) {
  var dt = clamp((ts - LAST) / 1000, 0, 0.05);
  LAST = ts;
  tick(dt * TIMESCALE);
  render();
  if (G && G.paused) updateHUD();
  requestAnimationFrame(loop);
}

function applyShot(name) {
  if (!G) return false;
  var n = String(name || '').toLowerCase();

  function placeNearTree() {
    if (G.nodes) {
      var best = null, bd = 1e9;
      var p0 = { x: WORLD_W / 2, y: WORLD_H / 2 };
      for (var i = 0; i < G.nodes.length; i++) {
        var nd = G.nodes[i];
        if (nd.type === 'tree') {
          var d = dist(nd.x, nd.y, p0.x, p0.y);
          if (d < bd) { bd = d; best = nd; }
        }
      }
      if (best) { G.player.x = best.x - 30; G.player.y = best.y + 10; }
    }
  }

  function clearWolves() { G.wolves = []; }

  if (n === 'start') {
    G.day = 1; G.phase = 'day'; G.phaseT = 60;
    G.inv = { wood: 11, stone: 4, fiber: 2, berry: 3, meat: 0, cooked: 0 };
    G.spear = 0;
    if (G.player) { G.hp = 100; G.player.stamina = 100; G.player.swing = 0; G.player.hurt = 0; }
    placeNearTree();
    if (G.objectives) {
      setObjective('gather-wood', true);
    }
    addLog('Gathered wood (+3).');
    addLog('Found stone near the shore.');
    updateHUD();
    window.__game = G;
    return true;
  }

  if (n === 'night') {
    G.day = 2; G.phase = 'night'; G.phaseT = 28;
    G.inv = { wood: 12, stone: 5, fiber: 4, berry: 2, meat: 1, cooked: 1 };
    G.spear = 1;
    G.shelter = false;
    G.storm = false;
    if (G.player) { G.hp = 78; G.player.stamina = 74; G.player.swing = 0; G.player.hurt = 0; }
    G.fire = true;
    var fx = G.player.x + 60, fy = G.player.y + 20;
    G.firePos = { x: clamp(fx, 0, WORLD_W), y: clamp(fy, 0, WORLD_H) };
    clearWolves();
    for (var i = 0; i < 3; i++) {
      var a = (i / 3) * Math.PI * 2 + 0.4;
      var r = 200 + i * 55;
      var wx = clamp(G.player.x + Math.cos(a) * r, 0, WORLD_W);
      var wy = clamp(G.player.y + Math.sin(a) * r, 0, WORLD_H);
      G.wolves.push({ x: wx, y: wy, hp: 3, maxHp: 3, dir: a, speed: WOLF_SPEED + G.day * 4, atkCd: 0, flash: 0, target: null });
    }
    if (G.objectives) {
      setObjective('gather-wood', true);
      setObjective('campfire', true);
      setObjective('meet-mara', true);
    }
    addLog('The fire crackles. The wolves circle.');
    addLog('Night 2 — keep the flames alive.');
    updateHUD();
    window.__game = G;
    return true;
  }

  if (n === 'pyre') {
    G.day = 5; G.phase = 'day'; G.phaseT = 40;
    G.inv = { wood: 14, stone: 8, fiber: 7, berry: 4, meat: 2, cooked: 2 };
    G.spear = 2;
    G.fire = true;
    G.shelter = true;
    G.storm = false;
    G.pyre = true;
    G.pyreLit = false;
    if (G.player) { G.hp = 92; G.player.stamina = 88; G.player.swing = 0; G.player.hurt = 0; }
    clearWolves();
    var cx = (typeof G.circle !== 'undefined' && G.circle) ? G.circle.x : (WORLD_W / 2);
    var cy = (typeof G.circle !== 'undefined' && G.circle) ? G.circle.y : (WORLD_H / 2);
    G.player.x = clamp(cx - 70, 0, WORLD_W);
    G.player.y = clamp(cy + 30, 0, WORLD_H);
    G.firePos = { x: clamp(G.player.x + 40, 0, WORLD_W), y: clamp(G.player.y + 10, 0, WORLD_H) };
    G.shelterPos = { x: clamp(G.player.x - 90, 0, WORLD_W), y: clamp(G.player.y + 60, 0, WORLD_H) };
    if (G.objectives) {
      setObjective('gather-wood', true);
      setObjective('meet-mara', true);
      setObjective('campfire', true);
      setObjective('shelter', true);
      setObjective('spear', true);
      setObjective('pyre', true);
    }
    addLog('The signal pyre is built. Light it before Day 6.');
    addLog('Mara: "One more night. Then you go home."');
    updateHUD();
    window.__game = G;
    return true;
  }

  if (n === 'win') {
    // Set up like pyre
    G.day = 6; G.phase = 'day'; G.phaseT = 70;
    G.inv = { wood: 14, stone: 8, fiber: 7, berry: 4, meat: 2, cooked: 2 };
    G.spear = 2;
    G.fire = true;
    G.shelter = true;
    G.storm = false;
    G.pyre = true;
    G.pyreLit = true;
    if (G.player) { G.hp = 90; G.player.stamina = 85; G.player.swing = 0; G.player.hurt = 0; }
    clearWolves();
    var cx2 = (typeof G.circle !== 'undefined' && G.circle) ? G.circle.x : (WORLD_W / 2);
    var cy2 = (typeof G.circle !== 'undefined' && G.circle) ? G.circle.y : (WORLD_H / 2);
    G.player.x = clamp(cx2 - 70, 0, WORLD_W);
    G.player.y = clamp(cy2 + 30, 0, WORLD_H);
    G.firePos = { x: clamp(G.player.x + 40, 0, WORLD_W), y: clamp(G.player.y + 10, 0, WORLD_H) };
    G.shelterPos = { x: clamp(G.player.x - 90, 0, WORLD_W), y: clamp(G.player.y + 60, 0, WORLD_H) };
    G.kills = 4; G.gathered = 57; G.crafted = 5;
    if (G.objectives) {
      setObjective('gather-wood', true);
      setObjective('meet-mara', true);
      setObjective('campfire', true);
      setObjective('shelter', true);
      setObjective('spear', true);
      setObjective('pyre', true);
      setObjective('survive', true);
    }
    addLog('The signal pyre blazes against the grey sky...');
    G.over = false; G.won = false;
    updateHUD();
    endGame(true, 'rescued');
    window.__game = G;
    return true;
  }

  return false;
}

window.__game = null;
window.__ashfall = {
  startGame: startGame,
  endGame: endGame,
  craft: function () { return craft.apply(null, arguments); },
  eat: function () { return eat.apply(null, arguments); },
  newGame: function () { return newGame.apply(null, arguments); },
  applyShot: applyShot,
  get G() { return G; }
};

function boot() {
  canvas = el('game');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  var tscale = parseFloat(getParam('timescale') || '1');
  TIMESCALE = (!isNaN(tscale) && tscale > 0) ? tscale : 1;
  initInput(canvas);
  initUI();
  loadAllAssets().then(function () {
    newGame(getParam('seed') || 'ashfall-1');
    buildWorld(G.seed);
    showTitle();
    updateHUD();
    var shot = getParam('shot');
    if (shot) {
      startGame();
      applyShot(shot);
    }
    requestAnimationFrame(function (ts) {
      LAST = ts;
      requestAnimationFrame(loop);
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
