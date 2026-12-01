// game/src/world.js
// World generation + rendering for ASHFALL ISLE.

// ---------------------------------------------------------------------------
// World construction
// ---------------------------------------------------------------------------

function buildWorld(seed) {
  G.rng = mulberry32(hashSeed(seed)); // local rng for world gen (state.js may also own G.rng — we reuse if present)
  G.nodes = [];

  var MARGIN = 60;
  var sx = WORLD_W / 2, sy = WORLD_H / 2; // spawn-ish centre
  var hut = { x: 1120, y: 300 };
  var circle = { x: 800, y: 180 };

  function farFromKey(x, y) {
    if (dist(x, y, sx, sy) < 220) return false;
    if (dist(x, y, hut.x, hut.y) < 180) return false;
    if (dist(x, y, circle.x, circle.y) < 180) return false;
    return true;
  }

  function farFromNodes(x, y, list) {
    for (var i = 0; i < list.length; i++) {
      if (dist(x, y, list[i].x, list[i].y) < 70) return false;
    }
    return true;
  }

  function placeNode(spec) {
    var tries = 0;
    var x, y;
    do {
      x = MARGIN + G.rng() * (WORLD_W - MARGIN * 2);
      y = MARGIN + G.rng() * (WORLD_H - MARGIN * 2);
      tries++;
      if (tries >= 20) break;
    } while (!farFromKey(x, y) || !farFromNodes(x, y, G.nodes));
    var node = {
      type: spec.type,
      x: x,
      y: y,
      amount: spec.amount,
      max: spec.amount,
      icon: spec.icon
    };
    if (spec.label) node.label = spec.label;
    if (spec.text) node.text = spec.text;
    G.nodes.push(node);
    return node;
  }

  var i;
  for (i = 0; i < 26; i++) placeNode({ type: 'tree', amount: 3, icon: '🌲', label: 'Pine' });
  for (i = 0; i < 16; i++) placeNode({ type: 'rock', amount: 3, icon: '🪨', label: 'Rock' });
  for (i = 0; i < 14; i++) placeNode({ type: 'bush', amount: 3, icon: '🫐', label: 'Berry bush' });
  for (i = 0; i < 18; i++) placeNode({ type: 'grass', amount: 2, icon: '🌾', label: 'Fiber grass' });

  var journalTexts = [
    'Day 3 — The wolves own the dark here. Fire keeps them honest. — Mara',
    'The old stone circle points at the sea. A tall fire there could be seen for miles. If anyone is left to see it.',
    'Berries by the south shore, stone by the grey cliffs. Eat before you are hungry, or the island eats you.'
  ];
  for (i = 0; i < 3; i++) {
    placeNode({ type: 'note', amount: 1, icon: '📜', label: 'Torn journal page', text: journalTexts[i] });
  }

  G.hut = hut;
  G.circle = circle;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function nearestNode(x, y, type, maxD) {
  if (!G.nodes) return null;
  var best = null;
  var bestD = (typeof maxD === 'number') ? maxD : Infinity;
  for (var i = 0; i < G.nodes.length; i++) {
    var n = G.nodes[i];
    if (!n) continue;
    if (n.amount !== undefined && n.amount <= 0) continue;
    if (type && n.type !== type) continue;
    var d = dist(x, y, n.x, n.y);
    if (d <= bestD) { bestD = d; best = n; }
  }
  return best;
}

function nodeAt(x, y) {
  if (!G.nodes) return null;
  var best = null, bestD = 46;
  for (var i = 0; i < G.nodes.length; i++) {
    var n = G.nodes[i];
    if (!n) continue;
    var d = dist(x, y, n.x, n.y);
    if (d < bestD) { bestD = d; best = n; }
  }
  return best;
}

function worldToScreen(wx, wy, cam) {
  return { x: wx - cam.x, y: wy - cam.y };
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function _drawSpriteOr(ctx, key, x, y, w, h, flip) {
  var img = (typeof SPRITES !== 'undefined' && SPRITES) ? SPRITES[key] : null;
  var ok = false;
  if (img) {
    try { ok = !!img.width || !!(img.naturalWidth); } catch (e) { ok = false; }
  }
  if (ok && typeof drawSprite === 'function') {
    try {
      var prevFlip = null;
      if (flip) { ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1); drawSprite(ctx, key, 0, 0, w, h); ctx.restore(); }
      else drawSprite(ctx, key, x, y, w, h);
      return true;
    } catch (e) { /* fall through */ }
  }
  return false;
}

function _wy(ctx, cam, fn) {
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  fn();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// World drawing
// ---------------------------------------------------------------------------

function drawWorld(ctx, cam) {
  _wy(ctx, cam, function () {
    _drawGround(ctx);
    _drawCircleAndPyre(ctx);
    _drawHut(ctx);
    _drawFireAndShelter(ctx);
    _drawNodes(ctx);
    _drawWolves(ctx);
    _drawPlayer(ctx);
    _drawGatherRing(ctx);
  });
}

function _drawGround(ctx) {
  var terrain = (typeof SPRITES !== 'undefined' && SPRITES) ? SPRITES.terrain : null;
  var drew = false;
  if (terrain) {
    try {
      if (terrain.width || terrain.naturalWidth) {
        ctx.drawImage(terrain, 0, 0, WORLD_W, WORLD_H);
        drew = true;
      }
    } catch (e) { drew = false; }
  }
  if (!drew) {
    var g = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    g.addColorStop(0, '#3b5c33');
    g.addColorStop(0.5, '#4a6a3a');
    g.addColorStop(1, '#5a5138');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    var srnd = mulberry32(0xA5F11);
    ctx.fillStyle = 'rgba(20,40,20,0.25)';
    for (var i = 0; i < 900; i++) {
      var px = srnd() * WORLD_W, py = srnd() * WORLD_H;
      var sz = 1 + srnd() * 2.5;
      ctx.fillRect(px, py, sz, sz);
    }
    ctx.fillStyle = 'rgba(120,140,90,0.15)';
    for (var j = 0; j < 500; j++) {
      var qx = srnd() * WORLD_W, qy = srnd() * WORLD_H;
      ctx.fillRect(qx, qy, 2, 1);
    }
  }
}

function _drawCircleAndPyre(ctx) {
  var c = G.circle;
  if (!c) return;
  var stones = 7;
  for (var i = 0; i < stones; i++) {
    var a = (i / stones) * Math.PI * 2 - Math.PI / 2;
    var sx = c.x + Math.cos(a) * 78;
    var sy = c.y + Math.sin(a) * 58;
    ctx.fillStyle = '#7c7c7c';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 22 + (i % 2) * 4, 16 + (i % 3) * 2, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(sx - 3, sy - 4, 12, 8, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,40,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // carved centre
  ctx.fillStyle = 'rgba(30,30,30,0.35)';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,200,180,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 26, 0, Math.PI * 2);
  ctx.stroke();
  for (var k = 0; k < 6; k++) {
    var ka = (k / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(ka) * 26, c.y + Math.sin(ka) * 26);
    ctx.lineTo(c.x + Math.cos(ka) * 34, c.y + Math.sin(ka) * 34);
    ctx.stroke();
  }

  if (G.pyre) {
    // stacked log triangle
    var px = c.x, py = c.y + 6;
    ctx.fillStyle = '#6b452a';
    for (var li = 0; li < 3; li++) {
      var w = 90 - li * 22;
      var y = py - li * 12;
      ctx.fillRect(px - w / 2, y, w, 10);
      ctx.fillStyle = li === 2 ? '#8a5c38' : '#5a3a22';
    }
    ctx.fillStyle = '#4a3018';
    ctx.beginPath();
    ctx.moveTo(px - 44, py + 8);
    ctx.lineTo(px, py - 40);
    ctx.lineTo(px + 44, py + 8);
    ctx.closePath();
    ctx.fill();

    if (G.pyreLit) {
      var t = (typeof G.elapsed === 'number' ? G.elapsed : 0) * 6;
      for (var f = 0; f < 3; f++) {
        var fx = px + Math.sin(t + f * 2.1) * 8;
        var fh = 46 + Math.sin(t * 1.3 + f) * 14;
        ctx.fillStyle = f === 0 ? 'rgba(255,170,40,0.85)' : (f === 1 ? 'rgba(255,220,90,0.75)' : 'rgba(255,120,20,0.6)');
        ctx.beginPath();
        ctx.moveTo(fx - 10, py - 28);
        ctx.lineTo(fx, py - 28 - fh);
        ctx.lineTo(fx + 10, py - 28);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
}

function _drawHut(ctx) {
  var h = G.hut;
  if (!h) return;
  var x = h.x, y = h.y;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(x, y + 42, 70, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  // body
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(x - 46, y - 20, 92, 62);
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.fillRect(x - 46, y + 20, 92, 4);
  // roof
  ctx.fillStyle = '#4d3320';
  ctx.beginPath();
  ctx.moveTo(x - 60, y - 20);
  ctx.lineTo(x, y - 78);
  ctx.lineTo(x + 60, y - 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5e3f28';
  ctx.beginPath();
  ctx.moveTo(x - 60, y - 20);
  ctx.lineTo(x, y - 78);
  ctx.lineTo(x - 10, y - 20);
  ctx.closePath();
  ctx.fill();
  // door
  ctx.fillStyle = '#3a2416';
  ctx.fillRect(x - 14, y + 4, 28, 38);
  ctx.fillStyle = '#c9a25a';
  ctx.beginPath();
  ctx.arc(x + 8, y + 24, 2.5, 0, Math.PI * 2);
  ctx.fill();
  // window
  ctx.fillStyle = '#ffcf7a';
  ctx.fillRect(x + 22, y - 4, 14, 12);
  ctx.strokeStyle = '#3a2416';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 22, y - 4, 14, 12);

  // smoke puffs
  var t = (typeof G.elapsed === 'number' ? G.elapsed : 0);
  for (var i = 0; i < 4; i++) {
    var prog = ((t * 0.25 + i * 0.25) % 1);
    var sxp = x + 6 + Math.sin(t + i * 2) * 8;
    var syp = y - 82 - prog * 70;
    var r = 6 + prog * 12;
    ctx.fillStyle = 'rgba(200,200,200,' + (0.35 * (1 - prog)).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(sxp, syp, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Mara sprite by the door
  var maraH = 64;
  var mx = x - 30, my = y + 42 - maraH;
  if (!_drawSpriteOr(ctx, 'mara', mx, my, maraH * 0.72, maraH, false)) {
    ctx.fillStyle = '#c9a25a';
    ctx.beginPath();
    ctx.arc(mx + 22, my + 18, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(mx + 10, my + 30, 24, 30);
  }
}

function _drawFireAndShelter(ctx) {
  if (G.fire && G.firePos) {
    var fp = G.firePos;
    for (var i = 0; i < 7; i++) {
      var a = (i / 7) * Math.PI * 2;
      ctx.fillStyle = '#7c7c7c';
      ctx.beginPath();
      ctx.ellipse(fp.x + Math.cos(a) * 24, fp.y + Math.sin(a) * 16, 8, 6, a, 0, Math.PI * 2);
      ctx.fill();
    }
    // logs
    ctx.strokeStyle = '#6b452a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(fp.x - 12, fp.y + 4);
    ctx.lineTo(fp.x + 12, fp.y - 4);
    ctx.moveTo(fp.x - 12, fp.y - 4);
    ctx.lineTo(fp.x + 12, fp.y + 4);
    ctx.stroke();
    // flame
    var t = (typeof G.elapsed === 'number' ? G.elapsed : 0) * 7;
    for (var f = 0; f < 3; f++) {
      var fx = fp.x + Math.sin(t + f * 1.7) * 4;
      var fh = 26 + Math.sin(t * 1.4 + f) * 8;
      ctx.fillStyle = f === 0 ? 'rgba(255,150,40,0.9)' : (f === 1 ? 'rgba(255,220,90,0.8)' : 'rgba(255,110,20,0.7)');
      ctx.beginPath();
      ctx.moveTo(fx - 7, fp.y - 2);
      ctx.lineTo(fx, fp.y - 2 - fh);
      ctx.lineTo(fx + 7, fp.y - 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (G.shelter && G.shelterPos) {
    var sp = G.shelterPos;
    ctx.fillStyle = '#5a3a22';
    ctx.beginPath();
    ctx.moveTo(sp.x - 46, sp.y + 20);
    ctx.lineTo(sp.x, sp.y - 40);
    ctx.lineTo(sp.x + 46, sp.y + 20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#3a2416';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sp.x - 46, sp.y + 20);
    ctx.lineTo(sp.x - 46, sp.y - 4);
    ctx.moveTo(sp.x + 46, sp.y + 20);
    ctx.lineTo(sp.x + 46, sp.y - 4);
    ctx.stroke();
  }
}

function _drawNodes(ctx) {
  if (!G.nodes) return;
  for (var i = 0; i < G.nodes.length; i++) {
    var n = G.nodes[i];
    if (!n || n.amount <= 0) continue;
    var x = n.x, y = n.y;

    if (n.type === 'tree') {
      ctx.fillStyle = '#3d2a18';
      ctx.fillRect(x - 5, y - 6, 10, 22);
      ctx.fillStyle = '#1f4a24';
      ctx.beginPath();
      ctx.moveTo(x, y - 60);
      ctx.lineTo(x - 30, y - 4);
      ctx.lineTo(x + 30, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2a6a30';
      ctx.beginPath();
      ctx.moveTo(x, y - 68);
      ctx.lineTo(x - 22, y - 22);
      ctx.lineTo(x + 22, y - 22);
      ctx.closePath();
      ctx.fill();
    } else if (n.type === 'rock') {
      ctx.fillStyle = '#8a8a8a';
      ctx.beginPath();
      ctx.ellipse(x, y + 4, 26, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.ellipse(x - 6, y - 2, 12, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,40,40,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (n.type === 'bush') {
      ctx.fillStyle = '#2f6a34';
      ctx.beginPath();
      ctx.arc(x - 12, y + 2, 14, 0, Math.PI * 2);
      ctx.arc(x + 12, y + 2, 14, 0, Math.PI * 2);
      ctx.arc(x, y - 8, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6a3a8a';
      for (var b = 0; b < 5; b++) {
        var ba = (b / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(x + Math.cos(ba) * 10, y + Math.sin(ba) * 6 - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (n.type === 'grass') {
      ctx.strokeStyle = '#a8b84a';
      ctx.lineWidth = 2.5;
      for (var g = 0; g < 6; g++) {
        var ga = -Math.PI / 2 + (g - 3) * 0.28;
        ctx.beginPath();
        ctx.moveTo(x, y + 8);
        ctx.quadraticCurveTo(x + Math.cos(ga) * 10, y - 6, x + Math.cos(ga) * 16, y - 20);
        ctx.stroke();
      }
    } else if (n.type === 'note') {
      ctx.fillStyle = '#f2e8c8';
      ctx.fillRect(x - 12, y - 14, 24, 28);
      ctx.fillStyle = '#d8c9a0';
      ctx.beginPath();
      ctx.moveTo(x + 4, y - 14);
      ctx.lineTo(x + 12, y - 6);
      ctx.lineTo(x + 4, y - 6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,60,0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 12, y - 14, 24, 28);
    }

    // icon above
    if (n.icon) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(n.icon, x, y - 44);
    }

    // amount pips
    var maxPips = n.max || n.amount;
    for (var p = 0; p < maxPips; p++) {
      ctx.fillStyle = p < n.amount ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.arc(x + (p - (maxPips - 1) / 2) * 8, y + 30, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function _drawWolves(ctx) {
  if (!G.wolves) return;
  for (var i = 0; i < G.wolves.length; i++) {
    var w = G.wolves[i];
    if (!w || w.dead) continue;
    var ww = 72, wh = 54;
    var wx = w.x - ww / 2, wy = w.y - wh / 2;
    var flip = Math.cos(typeof w.dir === 'number' ? w.dir : 0) > 0;
    if (!_drawSpriteOr(ctx, 'wolf', wx, wy, ww, wh, flip)) {
      ctx.fillStyle = '#4a4a52';
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 28, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w.x + (flip ? -22 : 22), w.y - 8, 12, 0, Math.PI * 2);
      ctx.fill();
      // ears
      ctx.beginPath();
      ctx.moveTo(w.x + (flip ? -30 : 14), w.y - 18);
      ctx.lineTo(w.x + (flip ? -24 : 20), w.y - 30);
      ctx.lineTo(w.x + (flip ? -18 : 26), w.y - 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ff3020';
      ctx.beginPath();
      ctx.arc(w.x + (flip ? -28 : 16), w.y - 10, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // health bar
    var hp = (typeof w.hp === 'number') ? w.hp : (typeof w.health === 'number' ? w.health : 10);
    var maxHp = (typeof w.maxHp === 'number') ? w.maxHp : (typeof w.maxHealth === 'number' ? w.maxHealth : 10);
    var frac = maxHp > 0 ? clamp(hp / maxHp, 0, 1) : 0;
    var bw = 40, bh = 5;
    var bx = w.x - bw / 2, by = w.y - 46;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    ctx.fillStyle = '#c02020';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = '#40d050';
    ctx.fillRect(bx, by, bw * frac, bh);
  }
}

function _drawPlayer(ctx) {
  var p = G.player;
  if (!p) return;
  var ph = 64;
  var px = p.x - ph * 0.4, py = p.y - ph;
  var flip = (typeof p.dir === 'number' && p.dir < 0);

  if (p.hurt > 0) {
    ctx.strokeStyle = 'rgba(255,40,40,0.8)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(p.x, p.y - ph * 0.5, ph * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (!_drawSpriteOr(ctx, 'player', px, py, ph * 0.62, ph, flip)) {
    ctx.fillStyle = '#e08a3c';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 20, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c89a';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 46, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2416';
    ctx.beginPath();
    ctx.arc(p.x - 4, p.y - 48, 2, 0, Math.PI * 2);
    ctx.arc(p.x + 4, p.y - 48, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.swing > 0) {
    var facing = (typeof p.dir === 'number') ? (p.dir < 0 ? Math.PI : 0) : 0;
    var arc = 1.1;
    var start = facing - arc / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 34, 40, start, start + arc);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(p.x, p.y - 34, 40, start + 0.2, start + arc - 0.2);
    ctx.stroke();
    ctx.restore();
  }
}

function _drawGatherRing(ctx) {
  var t = G.gatherTarget;
  if (!t) return;
  var frac = (typeof G.gatherP === 'number') ? clamp(G.gatherP / GATHER_TIME, 0, 1) : 0;
  var r = 30;
  var cx = t.x, cy = t.y - 60;
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#ffd34a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(Math.round(frac * 100) + '%', cx, cy);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

// ---------------------------------------------------------------------------
// Sky / overlay drawing (screen space)
// ---------------------------------------------------------------------------

function drawSky(ctx, cam) {
  var phase = G.phase;
  var phaseT = (typeof G.phaseT === 'number') ? G.phaseT : 0;
  var alpha = 0;

  if (typeof isNight === 'function') {
    // Prefer explicit night/dusk computation
  }
  if (phase === 'night') {
    alpha = 0.55;
  } else if (phase === 'dusk' || phase === 'dawn') {
    var p = clamp(phaseT, 0, 1);
    if (phase === 'dusk') alpha = 0.5 * p;
    else alpha = 0.5 * (1 - p);
  } else if (phase === 'day') {
    alpha = 0;
  } else {
    // fallback: use isNight if available
    try { if (typeof isNight === 'function' && isNight()) alpha = 0.55; } catch (e) { }
  }

  if (alpha > 0.001) {
    ctx.fillStyle = 'rgba(8,12,40,' + alpha.toFixed(3) + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // storm / ash overlay
  if (G.storm) {
    ctx.fillStyle = 'rgba(70,70,80,0.28)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    var t = (typeof G.elapsed === 'number' ? G.elapsed : 0);
    ctx.strokeStyle = 'rgba(200,200,200,0.35)';
    ctx.lineWidth = 1.5;
    for (var i = 0; i < 90; i++) {
      var seed = i * 2654435761;
      var rnd = mulberry32(seed ^ 0xA5BE);
      var bx0 = rnd() * VIEW_W;
      var speed = 40 + rnd() * 60;
      var off = (t * speed) % (VIEW_H + 40);
      var by0 = off - 40 + rnd() * 40;
      var drift = Math.sin(t * 1.2 + i) * 20;
      var len = 8 + rnd() * 10;
      ctx.beginPath();
      ctx.moveTo(bx0 + drift, by0);
      ctx.lineTo(bx0 + drift + 3, by0 + len);
      ctx.stroke();
    }
  }

  // sun/moon disc
  var discX = VIEW_W - 90;
  var discY = 90;
  var isNightNow = (phase === 'night') || (phase === 'dusk' && phaseT > 0.5) || (phase === 'dawn' && phaseT < 0.5);
  var heightFactor;
  if (phase === 'day') heightFactor = 1 - clamp(phaseT, 0, 1);
  else if (phase === 'night') heightFactor = clamp(phaseT, 0, 1);
  else if (phase === 'dusk') heightFactor = clamp(phaseT, 0, 1);
  else heightFactor = 1 - clamp(phaseT, 0, 1);
  discY = 40 + heightFactor * (VIEW_H * 0.55);

  ctx.save();
  ctx.globalAlpha = 0.9;
  if (isNightNow) {
    ctx.fillStyle = '#e8ecf5';
    ctx.beginPath();
    ctx.arc(discX, discY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,14,40,0.9)';
    ctx.beginPath();
    ctx.arc(discX - 8, discY - 6, 22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    var grad = ctx.createRadialGradient(discX, discY, 6, discX, discY, 46);
    grad.addColorStop(0, 'rgba(255,240,160,1)');
    grad.addColorStop(0.5, 'rgba(255,200,60,0.65)');
    grad.addColorStop(1, 'rgba(255,180,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(discX, discY, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd84a';
    ctx.beginPath();
    ctx.arc(discX, discY, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // warm glow around fire/pyre at night
  if (alpha > 0.2) {
    var warmTargets = [];
    if (G.fire && G.firePos) warmTargets.push(G.firePos);
    if (G.pyre && G.pyreLit && G.circle) warmTargets.push(G.circle);
    for (var k = 0; k < warmTargets.length; k++) {
      var sp = worldToScreen(warmTargets[k].x, warmTargets[k].y, cam);
      if (sp.x < -200 || sp.x > VIEW_W + 200 || sp.y < -200 || sp.y > VIEW_H + 200) continue;
      var rg = ctx.createRadialGradient(sp.x, sp.y, 10, sp.x, sp.y, 220);
      rg.addColorStop(0, 'rgba(255,180,80,' + (0.35 * alpha).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 220, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
