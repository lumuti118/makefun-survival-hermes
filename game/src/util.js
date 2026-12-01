function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  var h = 2166136261 >>> 0;
  for (var i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist(x1, y1, x2, y2) { var dx = x2 - x1, dy = y2 - y1; return Math.sqrt(dx * dx + dy * dy); }
function randInt(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }
function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }

function el(id) { return document.getElementById(id); }

function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec));
  var m = Math.floor(sec / 60), s = sec % 60;
  return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
}

var SPRITES = {};

function loadSprite(name, src) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        var g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        var d = g.getImageData(0, 0, c.width, c.height);
        var p = d.data;
        for (var i = 0; i < p.length; i += 4) {
          if (p[i] > 200 && p[i + 1] < 90 && p[i + 2] > 200) p[i + 3] = 0;
        }
        g.putImageData(d, 0, 0);
        SPRITES[name] = c;
      } catch (e) {
        SPRITES[name] = img;
      }
      resolve(SPRITES[name]);
    };
    img.onerror = function () { SPRITES[name] = null; resolve(null); };
    img.src = src;
  });
}

function loadImageNoKey(name, src) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { SPRITES[name] = img; resolve(img); };
    img.onerror = function () { SPRITES[name] = null; resolve(null); };
    img.src = src;
  });
}

function loadAllAssets() {
  var base = "assets/";
  return Promise.all([
    loadImageNoKey("terrain", base + "terrain.jpg"),
    loadImageNoKey("hero", base + "hero.jpg"),
    loadSprite("player", base + "player.png"),
    loadSprite("wolf", base + "wolf.png"),
    loadSprite("mara", base + "mara.png")
  ]).then(function () { return true; }, function () { return true; });
}

function drawSprite(ctx, name, x, y, w, h, flip) {
  var s = SPRITES[name];
  if (!s) return;
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(s, -w / 2, -h / 2, w, h);
  ctx.restore();
}

var _audioCtx = null;

function _getAudio() {
  if (_audioCtx) return _audioCtx;
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    _audioCtx = new AC();
  } catch (e) { _audioCtx = null; }
  return _audioCtx;
}

function beep(freq, dur, type, vol) {
  var ac = _getAudio();
  if (!ac) return;
  try {
    var o = ac.createOscillator();
    var g = ac.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    var v = (typeof vol === "number") ? vol : 0.08;
    g.gain.setValueAtTime(v, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + dur + 0.02);
  } catch (e) { /* ignore */ }
}

function sfx(name) {
  switch (name) {
    case "pickup": beep(660, 0.08, "sine", 0.07); break;
    case "chop": beep(180, 0.07, "square", 0.06); break;
    case "hurt": beep(110, 0.2, "sawtooth", 0.09); break;
    case "craft":
      beep(520, 0.09, "sine", 0.07);
      setTimeout(function () { beep(780, 0.1, "sine", 0.07); }, 100);
      break;
    case "wolf": beep(90, 0.3, "sawtooth", 0.09); break;
    case "win":
      beep(523, 0.12, "sine", 0.08);
      setTimeout(function () { beep(659, 0.12, "sine", 0.08); }, 130);
      setTimeout(function () { beep(784, 0.18, "sine", 0.08); }, 260);
      break;
    case "lose":
      beep(220, 0.15, "sine", 0.08);
      setTimeout(function () { beep(180, 0.15, "sine", 0.08); }, 160);
      setTimeout(function () { beep(140, 0.25, "sine", 0.08); }, 320);
      break;
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
