var KEYS = {};
var MOUSE = {x: 0, y: 0, down: false};
var CAM = {x: 0, y: 0};
var PRESSED = {};

function initInput(canvas) {
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    KEYS[k] = true;
    if (!e.repeat) PRESSED[k] = true;
    if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ' || k === 'spacebar') {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', function (e) {
    var k = e.key.toLowerCase();
    KEYS[k] = false;
  });

  canvas.addEventListener('mousemove', function (e) {
    var r = canvas.getBoundingClientRect();
    MOUSE.x = (e.clientX - r.left) * (VIEW_W / r.width);
    MOUSE.y = (e.clientY - r.top) * (VIEW_H / r.height);
  });

  canvas.addEventListener('mousedown', function (e) {
    var r = canvas.getBoundingClientRect();
    MOUSE.x = (e.clientX - r.left) * (VIEW_W / r.width);
    MOUSE.y = (e.clientY - r.top) * (VIEW_H / r.height);
    MOUSE.down = true;
    onMouseDown();
  });

  window.addEventListener('mouseup', function () {
    MOUSE.down = false;
  });
}

function handleKeys(dt) {
  if (!G.started || G.over || G.paused) {
    for (var kk in PRESSED) delete PRESSED[kk];
    return;
  }

  var p = G.player;
  var dx = 0, dy = 0;
  if (KEYS['w'] || KEYS['arrowup']) dy -= 1;
  if (KEYS['s'] || KEYS['arrowdown']) dy += 1;
  if (KEYS['a'] || KEYS['arrowleft']) dx -= 1;
  if (KEYS['d'] || KEYS['arrowright']) dx += 1;

  var moving = false;

  if (dx !== 0 || dy !== 0) {
    G.moveTarget = null;
    var len = Math.sqrt(dx * dx + dy * dy);
    dx /= len; dy /= len;
    p.x += dx * PLAYER_SPEED * dt;
    p.y += dy * PLAYER_SPEED * dt;
    if (dx < 0) p.dir = -1;
    else if (dx > 0) p.dir = 1;
    moving = true;
  } else if (G.moveTarget) {
    var tdx = G.moveTarget.x - p.x;
    var tdy = G.moveTarget.y - p.y;
    var td = Math.sqrt(tdx * tdx + tdy * tdy);
    if (td <= 12) {
      G.moveTarget = null;
    } else {
      var spd = PLAYER_SPEED * dt;
      if (spd > td) spd = td;
      p.x += (tdx / td) * spd;
      p.y += (tdy / td) * spd;
      if (tdx < 0) p.dir = -1;
      else if (tdx > 0) p.dir = 1;
      moving = true;
    }
  }

  p.x = clamp(p.x, 40, WORLD_W - 40);
  p.y = clamp(p.y, 40, WORLD_H - 40);
  p.moving = moving;

  if (G.swingCd > 0) G.swingCd -= dt;
  if (G.swingCd < 0) G.swingCd = 0;

  if ((KEYS[' '] || KEYS['spacebar'] || MOUSE.down) && G.swingCd <= 0) {
    if (!p.swing || p.swing <= 0) {
      tryAttack();
    }
  }

  if (PRESSED['e']) tryInteract();

  if (PRESSED['1']) craft('campfire');
  if (PRESSED['2']) craft('shelter');
  if (PRESSED['3']) craft('spearWood');
  if (PRESSED['4']) craft('spearStone');
  if (PRESSED['5']) craft('pyre');

  if (PRESSED['q']) eat('berry');
  if (PRESSED['x']) eat('cooked');
  if (PRESSED['c']) cookMeat();

  if (PRESSED['p'] || PRESSED['escape']) togglePause();

  for (var k2 in PRESSED) delete PRESSED[k2];
}

function tryAttack() {
  var p = G.player;
  if (p.swing > 0 || G.swingCd > 0) return;
  p.swing = 0.28;
  G.swingCd = 0.45;
  sfx('chop');

  var enemies = G.wolves || [];
  for (var i = enemies.length - 1; i >= 0; i--) {
    var w = enemies[i];
    var d = dist(p.x, p.y, w.x, w.y);
    var inFront = (w.x - p.x) * p.dir > 0;
    if (d <= 70 || (d <= 90 && inFront)) {
      var dmg = G.spear === 2 ? 2 : (G.spear === 1 ? 1 : 0);
      w.flash = 0.2;
      if (dmg <= 0) {
        addLog('You have no weapon — craft a spear!');
      } else {
        w.hp -= dmg;
        sfx('hit');
      }
      if (w.hp <= 0) {
        enemies.splice(i, 1);
        G.kills = (G.kills || 0) + 1;
        addItem('meat', 1);
        addLog('Wolf slain! +1 raw meat.');
        sfx('craft');
      } else {
        var ang = Math.atan2(w.y - p.y, w.x - p.x);
        w.x += Math.cos(ang) * (dmg > 0 ? 40 : 60);
        w.y += Math.sin(ang) * (dmg > 0 ? 40 : 60);
        w.x = clamp(w.x, 20, WORLD_W - 20);
        w.y = clamp(w.y, 20, WORLD_H - 20);
      }
    }
  }
}

function tryGather(dt) {
  var p = G.player;
  var node = nearestNode(p.x, p.y, null, 60);

  if (!node || node.type === 'note' || node.exhausted) {
    G.gatherTarget = null;
    G.gatherP = 0;
    return;
  }

  G.gatherTarget = node;
  G.gatherP += dt;

  if (G.gatherP >= GATHER_TIME) {
    G.gatherP = 0;
    node.amount--;
    var RESMAP = {tree: 'wood', rock: 'stone', grass: 'fiber', bush: 'berry'};
    var res = RESMAP[node.type];
    addItem(res, 1);
    sfx('pickup');
    var names = {wood: 'wood', stone: 'stone', fiber: 'fiber', berry: 'berry'};
    addLog('+1 ' + (names[res] || res));
    if (node.amount <= 0) {
      node.exhausted = true;
      G.gatherTarget = null;
      addLog(node.label + ' exhausted.');
    }
  }
}

function tryInteract() {
  var p = G.player;

  var note = null;
  var bestNoteD = 80;
  if (G.nodes) {
    for (var i = 0; i < G.nodes.length; i++) {
      var n = G.nodes[i];
      if (n.type === 'note' && !n.exhausted) {
        var d = dist(p.x, p.y, n.x, n.y);
        if (d < bestNoteD) { bestNoteD = d; note = n; }
      }
    }
  }
  if (note) {
    showJournal(note.text);
    note.amount = 0;
    note.exhausted = true;
    G.notesFound = (G.notesFound || 0) + 1;
    addLog('Journal page found (' + G.notesFound + '/3).');
    sfx('pickup');
    return;
  }

  if (G.hut && dist(p.x, p.y, G.hut.x, G.hut.y) < 90) {
    var body = 'Mara the Hermit regards you from the shadows of her hut. "Survive the nights, stranger, and light the pyre at dawn of the sixth day."';
    var buttons = [];
    buttons.push({label: 'Trade: 5 berries → 3 fiber', action: function () {
      if (G.inv.berry >= 5) {
        G.inv.berry -= 5;
        addItem('fiber', 3);
        addLog('Traded 5 berries for 3 fiber.');
        sfx('pickup');
      } else {
        addLog('Not enough berries.');
      }
      closeDialog();
    }});
    buttons.push({label: 'Trade: 3 meat → heal 25', action: function () {
      if (G.inv.meat >= 3) {
        G.inv.meat -= 3;
        G.hp = clamp(G.hp + 25, 0, 100);
        addLog('Mara tends your wounds.');
        sfx('pickup');
      } else {
        addLog('Not enough meat.');
      }
      closeDialog();
    }});
    buttons.push({label: 'Ask about the pyre', action: function () {
      addLog('Mara: "Build the pyre at the circle. It lights itself at dawn of the sixth day."');
      closeDialog();
    }});
    buttons.push({label: 'Leave', action: function () {
      closeDialog();
    }});
    showDialog('Mara the Hermit', body, buttons);
    if (!G.traderMet) {
      G.traderMet = true;
      setObjective('meet-mara', true);
    }
    return;
  }

  if (G.firePos && dist(p.x, p.y, G.firePos.x, G.firePos.y) < 90) {
    cookMeat();
    return;
  }

  if (G.circle && dist(p.x, p.y, G.circle.x, G.circle.y) < 120) {
    if (!G.pyre) {
      addLog('Press 5 to build the Signal Pyre here.');
    } else if (!G.pyreLit) {
      addLog('The pyre is ready. Survive Night 5 — it lights itself at dawn.');
    }
    return;
  }
}

function onMouseDown() {
  if (!G.started || G.over) return;
  var wx = MOUSE.x + CAM.x;
  var wy = MOUSE.y + CAM.y;
  var p = G.player;

  var node = nearestNode(wx, wy, null, 60);
  if (node && !node.exhausted && dist(p.x, p.y, node.x, node.y) < 120) {
    G.moveTarget = {x: node.x, y: node.y};
  } else {
    if (wx < p.x) p.dir = -1;
    else p.dir = 1;
    tryAttack();
  }
}

function updateCamera() {
  CAM.x = clamp(G.player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
  CAM.y = clamp(G.player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
}

if (typeof closeDialog !== 'function') {
  function closeDialog() {
    var d = el('dialog');
    if (d) d.classList.add('hidden');
  }
}
