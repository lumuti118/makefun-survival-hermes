function updateHUD() {
  if (!G) return;
  var e;
  e = el('hud-day'); if (e) e.textContent = 'DAY ' + G.day + ' / 6';
  e = el('hud-phase'); if (e) e.textContent = dayPhaseName();
  e = el('hud-clock'); if (e) e.textContent = fmtClock(G.phaseT) + (G.phase === 'day' ? ' to dusk' : ' to dawn');

  e = el('hud-hp-fill');
  if (e) {
    e.style.width = clamp(G.hp, 0, 100) + '%';
    if (G.hp < 30) e.classList.add('low'); else e.classList.remove('low');
  }
  e = el('hud-hp-text'); if (e) e.textContent = Math.round(G.hp) + '/100';

  e = el('hud-hunger-fill');
  if (e) e.style.width = clamp(G.hunger, 0, 100) + '%';
  e = el('hud-hunger-text'); if (e) e.textContent = Math.round(G.hunger) + '/100';

  function setInv(id, v) { var n = el(id); if (n) n.textContent = v; }
  setInv('inv-wood', G.inv.wood);
  setInv('inv-stone', G.inv.stone);
  setInv('inv-fiber', G.inv.fiber);
  setInv('inv-berry', G.inv.berry);
  setInv('inv-meat', G.inv.meat);
  setInv('inv-cooked', G.inv.cooked);
  setInv('inv-spear', G.spear === 2 ? 'Stone Spear' : (G.spear === 1 ? 'Wooden Spear' : '—'));

  var ol = el('obj-list');
  if (ol) {
    var html = '';
    if (G.objectives && G.objectives.length) {
      for (var i = 0; i < G.objectives.length; i++) {
        var o = G.objectives[i];
        var done = !!o.done;
        html += '<li class="' + (done ? 'done' : '') + '">' + (done ? '✓ ' : '○ ') + esc(o.text) + '</li>';
      }
    }
    ol.innerHTML = html;
  }

  var th = el('threat');
  if (th) {
    if (!G.started) {
      th.textContent = '—';
      th.classList.remove('danger');
    } else {
      var near = 0;
      var wolves = G.wolves || [];
      for (var w = 0; w < wolves.length; w++) {
        var wl = wolves[w];
        if (wl && wl.alive !== false) {
          if (dist(wl.x, wl.y, G.player.x, G.player.y) <= 320) near++;
        }
      }
      if (near > 0) {
        th.textContent = 'WOLVES NEAR: ' + near;
        th.classList.add('danger');
      } else {
        th.textContent = 'No wolves near';
        th.classList.remove('danger');
      }
    }
  }

  var we = el('weather');
  if (we) {
    we.textContent = G.storm ? '🌫 ASHFALL STORM — seek fire/shelter' :
      (isNight() ? '🌙 Night — wolves hunt' : '☀️ Clear');
  }

  var cbar = el('craft-bar');
  if (cbar) {
    var btns = cbar.querySelectorAll('[data-craft]');
    for (var b = 0; b < btns.length; b++) {
      var btn = btns[b];
      var kind = btn.getAttribute('data-craft');
      var rec = RECIPES ? RECIPES[kind] : null;
      var costStr = '';
      var afford = true;
      var owned = false;
      if (rec) {
        if (rec.cost) {
          var parts = [];
          for (var k in rec.cost) {
            if (Object.prototype.hasOwnProperty.call(rec.cost, k)) parts.push(rec.cost[k] + ' ' + k);
          }
          costStr = parts.join(' + ');
        }
        afford = hasCost(rec.cost);
        if (kind === 'campfire' && G.fire) owned = true;
        if (kind === 'shelter' && G.shelter) owned = true;
        if (kind === 'pyre' && G.pyre) owned = true;
        if (kind === 'spearWood' && G.spear >= 1) owned = true;
        if (kind === 'spearStone' && G.spear >= 2) owned = true;
      }
      btn.title = costStr;
      if (owned || !afford) btn.classList.add('disabled'); else btn.classList.remove('disabled');
      btn.disabled = owned || !afford;
    }
  }

  var lg = el('log');
  if (lg) {
    var lines = G.log || [];
    var start = Math.max(0, lines.length - 6);
    var lhtml = '';
    for (var li = start; li < lines.length; li++) {
      lhtml += '<div class="log-line">' + esc(String(lines[li])) + '</div>';
    }
    lg.innerHTML = lhtml;
    lg.scrollTop = lg.scrollHeight;
  }

  var m = el('msg');
  if (m) {
    if (G.msg && G.msgT > 0) {
      m.textContent = G.msg;
      m.classList.remove('hidden');
    } else {
      m.textContent = '';
      m.classList.add('hidden');
    }
  }
}

function initUI() {
  var b;
  b = el('btn-start'); if (b) b.addEventListener('click', function () { startGame(); });
  b = el('btn-restart'); if (b) b.addEventListener('click', function () { startGame(); });
  b = el('btn-again'); if (b) b.addEventListener('click', function () { startGame(); });

  var cbar = el('craft-bar');
  if (cbar) {
    cbar.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || !t.closest) return;
      var cb = t.closest('[data-craft]');
      if (cb) { craft(cb.getAttribute('data-craft')); updateHUD(); return; }
      var eb = t.closest('[data-eat]');
      if (eb) { eat(eb.getAttribute('data-eat')); updateHUD(); return; }
      var kb = t.closest('[data-cook]');
      if (kb) { cookMeat(); updateHUD(); return; }
    });
  }

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' || ev.keyCode === 13) {
      var ts = el('title-screen');
      if (ts && !ts.classList.contains('hidden')) {
        ev.preventDefault();
        startGame();
      }
    }
  });
}

function showDialog(title, bodyHTML, buttons) {
  var dt = el('dialog-title'); if (dt) dt.textContent = title || '';
  var db = el('dialog-body'); if (db) db.innerHTML = bodyHTML || '';
  var dbt = el('dialog-buttons');
  if (dbt) {
    dbt.innerHTML = '';
    buttons = buttons || [];
    for (var i = 0; i < buttons.length; i++) {
      (function (bdef) {
        var btn = document.createElement('button');
        btn.textContent = bdef.label || '';
        btn.setAttribute('data-act', bdef.act || 'stay');
        if (bdef.disabled) { btn.disabled = true; btn.classList.add('disabled'); }
        btn.addEventListener('click', function () {
          if (typeof bdef.action === 'function') { bdef.action(); }
          else { onDialogAct(bdef.act); if (bdef.act !== 'stay') hideDialog(); }
        });
        dbt.appendChild(btn);
      })(buttons[i]);
    }
  }
  var d = el('dialog'); if (d) d.classList.remove('hidden');
}

function hideDialog() {
  var d = el('dialog'); if (d) d.classList.add('hidden');
}

function closeDialog() { hideDialog(); }

function onDialogAct(act) {
  switch (act) {
    case 'trade-fiber':
      if (G.inv.berry >= 5) {
        G.inv.berry -= 5;
        addItem('fiber', 3);
        addLog('Mara trades: 5 berries → 3 fiber.');
      } else addLog('Not enough berries (need 5).');
      break;
    case 'trade-heal':
      if (G.inv.meat >= 3) {
        G.inv.meat -= 3;
        G.hp = clamp(G.hp + 25, 0, 100);
        addLog('Mara bandages you. +25 HP.');
      } else addLog('Not enough meat (need 3).');
      break;
    case 'trade-meal':
      if (G.inv.cooked >= 2) {
        G.inv.cooked -= 2;
        G.hunger = 100;
        addLog('A hot meal by Mara\u2019s fire. Hunger full.');
      } else addLog('Not enough cooked meat (need 2).');
      break;
    case 'pyre-hint':
      addLog('Mara: "Build the pyre at the stone circle, north. Tall fire, tall hope. Survive the fifth night."');
      break;
    case 'stay':
    default:
      break;
  }
  updateHUD();
}

function showJournal(text) {
  showDialog('Torn Journal Page', '<p>' + esc(text) + '</p>', [{ label: 'Keep reading the island', act: 'stay' }]);
}

function showTitle() {
  var t = el('title-screen'); if (t) t.classList.remove('hidden');
  var w = el('win-screen'); if (w) w.classList.add('hidden');
  var o = el('over-screen'); if (o) o.classList.add('hidden');
  var img = el('title-art-img');
  if (img) img.src = 'assets/hero.jpg';
  var ta = el('title-art');
  if (ta) ta.style.backgroundImage = 'url(assets/hero.jpg)';
  var tf = el('title-features');
  if (tf) tf.textContent = '5 nights · day/night cycle · gather & craft · wolves · trader Mara · signal-pyre finale';
}

function showWin(stats) {
  var t = el('title-screen'); if (t) t.classList.add('hidden');
  var o = el('over-screen'); if (o) o.classList.add('hidden');
  var w = el('win-screen'); if (w) w.classList.remove('hidden');
  var ws = el('win-stats');
  if (ws) {
    stats = stats || {};
    ws.innerHTML = 'You survived ' + TOTAL_NIGHTS + ' nights on Ashfall Isle!<br>' +
      'Nights: ' + (stats.nights || 0) +
      ' · Wolves slain: ' + (stats.kills || 0) +
      ' · Resources gathered: ' + (stats.gathered || 0) +
      ' · Crafted: ' + (stats.crafted || 0) +
      ' · Days: ' + (stats.days || 0);
  }
  if (typeof sfx === 'function') sfx('win');
}

function showOver(reason) {
  var t = el('title-screen'); if (t) t.classList.add('hidden');
  var w = el('win-screen'); if (w) w.classList.add('hidden');
  var o = el('over-screen'); if (o) o.classList.remove('hidden');
  var or = el('over-reason');
  if (or) or.textContent = (reason || 'You died') + ' — The island keeps its dead. Try again.';
  if (typeof sfx === 'function') sfx('lose');
}

function flashMsg(text, dur) {
  if (!G) return;
  G.msg = text;
  G.msgT = dur || 2.5;
}
