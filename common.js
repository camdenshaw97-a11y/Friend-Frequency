/* Friend Frequency — shared by the TV page and the phone page. */
(function () {
  'use strict';
  var G = window.Game = {};
  var R = window.Rules;

  G.TITLE = 'Friend Frequency';
  // Goes up with every change; CHANGELOG.md says what each one was.
  G.VERSION = '1.3.1';

  G.$ = function (sel, root) { return (root || document).querySelector(sel); };
  G.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  G.plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); };

  G.store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
  };

  /* ---- live connection with automatic reconnect ---- */
  G.connect = function (opts) {
    var ws = null, timer = null, tries = 0;
    var myBuild = document.documentElement.getAttribute('data-build');
    function freshCheck() {
      if (!myBuild || !window.fetch) return;
      fetch('/version', { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (v) {
        if (!/^[0-9a-f]{12}$/.test(v) || v === myBuild) return;
        var last = Number(G.store.get('ff.reloadAt', 0));
        if (Date.now() - last < 30000) return;
        G.store.set('ff.reloadAt', Date.now());
        location.reload();
      }).catch(function () { /* offline: try again next time */ });
    }
    function open() {
      timer = null;
      try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return retry(); }
      var mine = ws;
      mine.onopen = function () {
        tries = 0; freshCheck();
        if (opts.onStatus) opts.onStatus(true);
        var h = opts.hello && opts.hello();
        if (h) mine.send(JSON.stringify(h));
      };
      mine.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (err) { return; } opts.onMessage(m); };
      mine.onclose = function () { if (ws !== mine) return; if (opts.onStatus) opts.onStatus(false); retry(); };
      mine.onerror = function () { try { mine.close(); } catch (e) { /* ignore */ } };
    }
    function retry() { if (timer) return; timer = setTimeout(open, Math.min(4000, 300 + 500 * tries++)); }
    var api = { send: function (m) { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; } };
    open();
    setInterval(function () { api.send({ t: 'ping' }); }, 20000);
    setInterval(function () { try { fetch('/health').catch(function () {}); freshCheck(); } catch (e) { /* ignore */ } }, 4 * 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && (!ws || ws.readyState > 1)) { if (timer) { clearTimeout(timer); timer = null; } tries = 0; open(); }
    });
    return api;
  };

  G.stayAwake = function () {
    var lock = null;
    function ask() {
      if (!navigator.wakeLock || document.hidden) return;
      try { navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () {}); } catch (e) { /* not allowed here */ }
    }
    ask();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) ask(); });
    document.addEventListener('click', function () { if (!lock) ask(); }, { passive: true });
  };

  /* ---- the clock: the server's time, not this device's ---- */
  var skew = 0, speed = 1;
  G.sync = function (state) { skew = state.now - Date.now(); speed = state.speed || 1; };
  // Milliseconds of game time until a moment the server named.
  G.msUntil = function (at) { return at ? Math.max(0, (at - (Date.now() + skew)) * speed) : 0; };

  /* ---- pieces of the look ---- */
  G.team = function (id) { return R.TEAMS[id] || R.TEAMS[0]; };
  G.teamStyle = function (id) { var t = id === 'crew' ? R.CREW : G.team(id); return '--tc:' + t.color + ';--ti:' + t.ink; };
  G.logo = function (cls) {
    return '<div class="logo ' + (cls || '') + '">' +
      '<svg class="logo-mark" viewBox="0 0 64 40" aria-hidden="true"><path d="M4 36a28 28 0 0 1 56 0z" fill="#F6F4EE"/><path d="M32 36 20.6 10.4A28 28 0 0 1 32 8z" fill="#FFC93C"/><path d="M32 36V8a28 28 0 0 1 11.4 2.4z" fill="#E4002B"/><path d="M32 36 46 9" stroke="#17110F" stroke-width="4.5" stroke-linecap="round"/><circle cx="32" cy="36" r="5.5" fill="#17110F"/></svg>' +
      '<div class="logo-words"><span class="logo-a">Friend</span><span class="logo-b">Frequency</span></div></div>';
  };
  G.WEDGE = { 2: '#FFC93C', 3: '#FF8A3D', 4: '#E4002B' };

  /* ---- the dial ----
   * A half circle from 0 (left) to 180 (right). The target's slices are only drawn when this
   * screen has been told where the target is: the Psychic's phone, and everyone at the reveal.
   *   o.target  where the middle of the target is, or null if this screen does not know
   *   o.cover   'closed' (hidden under the cover), 'opening' (the reveal), 'open' or 'none'
   *   o.value   where the needle points; o.needle === false leaves the needle off
   *   o.drag    true when this screen may turn the dial
   */
  var CX = 200, CY = 206, RAD = 184;
  function pt(a, r, cx, cy) { var t = a * Math.PI / 180; return (cx - r * Math.cos(t)).toFixed(1) + ' ' + (cy - r * Math.sin(t)).toFixed(1); }
  function sector(a0, a1, r, cx, cy) { return 'M' + cx + ' ' + cy + 'L' + pt(a0, r, cx, cy) + 'A' + r + ' ' + r + ' 0 0 1 ' + pt(a1, r, cx, cy) + 'Z'; }
  function half(r, cx, cy) { return 'M' + (cx - r) + ' ' + cy + 'A' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy + 'Z'; }
  function wedges(t, r, cx, cy) {
    var s = '';
    R.ZONES.slice().reverse().forEach(function (z) { s += '<path d="' + sector(t - z.half, t + z.half, r, cx, cy) + '" fill="' + G.WEDGE[z.pts] + '"/>'; });
    return s;
  }
  G.dial = function (o) {
    o = o || {};
    var id = o.id || 'dial', s = '', a;
    s += '<svg viewBox="0 0 400 232" role="img" aria-label="The dial"><defs>' +
      '<clipPath id="' + id + 'c"><path d="' + half(RAD, CX, CY) + '"/></clipPath>' +
      '<pattern id="' + id + 'g" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4.5" cy="4.5" r="1.8" fill="#B8320B"/></pattern></defs>';
    s += '<path d="' + half(RAD + 10, CX, CY + 2) + '" fill="#17110F" opacity=".28"/>';                       // the well the dial sits in
    s += '<path class="face" d="' + half(RAD, CX, CY) + '"/>';
    s += '<g clip-path="url(#' + id + 'c)">';
    if (o.target != null) {
      s += '<g class="target">' + wedges(o.target, RAD, CX, CY);
      [[-16, 2], [-8, 3], [0, 4], [8, 3], [16, 2]].forEach(function (w) {
        a = o.target + w[0];
        if (a < 3 || a > 177) return;
        s += '<text class="wedge-n" transform="translate(' + pt(a, RAD - 24, CX, CY).replace(' ', ',') + ') rotate(' + (a - 90).toFixed(1) + ')" fill="' + (w[1] === 2 ? '#17110F' : '#fff') + '">' + w[1] + '</text>';
      });
      s += '</g>';
    }
    for (a = 10; a < 180; a += 10) s += '<path class="tick' + (a % 30 === 0 ? ' big' : '') + '" d="M' + pt(a, RAD - 2, CX, CY) + 'L' + pt(a, RAD - (a % 30 === 0 ? 15 : 9), CX, CY) + '"/>';
    if (o.cover && o.cover !== 'none') {
      s += '<g class="cover ' + o.cover + '"><path d="' + half(RAD - 5, CX, CY) + '" fill="#F04E23"/><path d="' + half(RAD - 5, CX, CY) + '" fill="url(#' + id + 'g)"/>';
      [62, 104, 146].forEach(function (r) { s += '<path d="M' + (CX - r) + ' ' + CY + 'A' + r + ' ' + r + ' 0 0 1 ' + (CX + r) + ' ' + CY + '" fill="none" stroke="#F04E23" stroke-width="8"/>'; });
      s += '</g>';
    }
    s += '</g>';
    if (o.needle !== false) {
      s += '<g class="needle" style="transform:rotate(' + ((o.value == null ? R.DIAL_START : o.value) - 90).toFixed(1) + 'deg)">' +
        '<path d="M200 206V30" stroke="#F6F4EE" stroke-width="10" stroke-linecap="round"/><path d="M200 206V30" stroke="#17110F" stroke-width="6" stroke-linecap="round"/>' +
        '<circle class="knob" cx="200" cy="30" r="10.5" fill="#FFC93C" stroke="#17110F" stroke-width="4"/></g>';
    }
    s += '<circle cx="200" cy="206" r="25" fill="#17110F"/><circle cx="200" cy="206" r="9" fill="#FFC93C"/></svg>';
    return '<div class="dial' + (o.drag ? ' drag' : '') + '" data-dial>' + s + '</div>';
  };
  G.setNeedle = function (root, v) {
    var n = (root || document).querySelector('.dial .needle');
    if (n) n.style.transform = 'rotate(' + (v - 90).toFixed(1) + 'deg)';
  };
  // Let a finger (or a mouse) turn the dial. onMove(value, done) is called as it turns.
  G.bindDial = function (el, onMove) {
    var svg = el.querySelector('svg'), on = false;
    function value(e) {
      var b = svg.getBoundingClientRect(), k = 400 / b.width;
      var dx = (e.clientX - b.left) * k - CX, dy = CY - (e.clientY - b.top) * k;
      if (dy <= 0) return dx < 0 ? 0 : 180;
      return R.clampDial(180 - Math.atan2(dy, dx) * 180 / Math.PI);
    }
    function move(e, done) { var v = value(e); G.setNeedle(el.parentNode, v); onMove(v, done); }
    el.addEventListener('pointerdown', function (e) { on = true; try { el.setPointerCapture(e.pointerId); } catch (x) { /* older browser */ } el.classList.add('held'); e.preventDefault(); move(e, false); });
    el.addEventListener('pointermove', function (e) { if (on) move(e, false); });
    function up(e) { if (!on) return; on = false; el.classList.remove('held'); move(e, true); }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', function () { on = false; el.classList.remove('held'); });
    return { held: function () { return on; } };
  };
  // A small picture of how a finished round went, for the scoresheet.
  G.mini = function (target, dial, key) {
    var cx = 50, cy = 52, r = 48, id = 'mini' + key;
    return '<svg class="mini" viewBox="0 0 100 58" aria-hidden="true"><defs><clipPath id="' + id + '"><path d="' + half(r, cx, cy) + '"/></clipPath></defs>' +
      '<path d="' + half(r, cx, cy) + '" fill="#F6F4EE"/><g clip-path="url(#' + id + ')">' + wedges(target, r, cx, cy) + '</g>' +
      '<path d="M' + cx + ' ' + cy + 'L' + pt(dial, r - 3, cx, cy) + '" stroke="#17110F" stroke-width="3.4" stroke-linecap="round"/><circle cx="' + cx + '" cy="' + cy + '" r="5" fill="#17110F"/></svg>';
  };
  G.ends = function (card, cls) {
    return '<div class="ends ' + (cls || '') + '"><span class="end l"><i>◀</i>' + G.esc(card.left) + '</span><span class="end r">' + G.esc(card.right) + '<i>▶</i></span></div>';
  };
  G.clueText = function (r) { return r.clue ? '“' + G.esc(r.clue) + '”' : (r.spoken ? 'Said out loud' : ''); };
  // What happens after this reveal, in a few words for the button.
  G.nextLabel = function (res, coop) {
    if (!res) return 'Next round';
    if (res.next === 'over') return 'See the final score';
    if (res.next === 'again') return 'They go again';
    if (res.next === 'sudden') return 'Sudden death';
    return coop ? 'Next card' : 'Next round';
  };

  /* ---- sounds, made on the spot ---- */
  var ac = null, muted = G.store.get('ff.muted', false);
  function audio() {
    if (muted) return null;
    try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { return null; }
    return ac;
  }
  document.addEventListener('pointerdown', function () { audio(); }, { passive: true });
  function tone(freq, start, dur, type, vol, slideTo) {
    var a = audio(); if (!a) return;
    var o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + start;
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  // Radio static: filtered noise that can sweep, like turning past stations.
  function hiss(start, dur, vol, from, to) {
    var a = audio(); if (!a) return;
    var n = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t0 = a.currentTime + start;
    src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(from || 1200, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.15, t0 + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(a.destination); src.start(t0);
  }
  G.sound = {
    join: function () { tone(880, 0, 0.09, 'sine', 0.12); tone(1175, 0.07, 0.14, 'sine', 0.12); },
    start: function () { hiss(0, 0.5, 0.12, 400, 3200); [392, 523, 659, 784].forEach(function (f, i) { tone(f, 0.35 + i * 0.1, 0.22, 'triangle', 0.2); }); },
    picked: function () { tone(520, 0, 0.08, 'triangle', 0.16); tone(780, 0.07, 0.14, 'triangle', 0.16); },
    clue: function () { hiss(0, 0.22, 0.08, 2600, 900); tone(988, 0.16, 0.12, 'sine', 0.2); tone(1319, 0.27, 0.3, 'sine', 0.2); },
    tick: function () { tone(1500, 0, 0.025, 'square', 0.035); },
    beep: function (last) { tone(last ? 1320 : 880, 0, last ? 0.3 : 0.1, 'square', 0.07); },
    lock: function () { tone(660, 0, 0.09, 'triangle', 0.16); },
    unlock: function () { tone(500, 0, 0.1, 'sine', 0.12); tone(380, 0.08, 0.14, 'sine', 0.12); },
    locked: function () { tone(180, 0, 0.16, 'square', 0.14, 90); tone(90, 0.02, 0.22, 'sine', 0.3, 50); },
    side: function () { tone(700, 0, 0.07, 'triangle', 0.14); },
    round: function () { hiss(0, 0.3, 0.07, 800, 2400); tone(587, 0.2, 0.16, 'triangle', 0.16); },
    // The cover sweeps open, then the result: static for a miss, brighter chimes the closer it was.
    reveal: function (pts, bull) {
      hiss(0, 1.3, 0.13, 300, 4200);
      var at = 1.35;
      if (!pts) { hiss(at, 0.7, 0.2, 900, 500); tone(160, at, 0.6, 'sawtooth', 0.12, 80); return; }
      var notes = bull ? [523, 659, 784, 1047, 1319, 1568] : pts === 3 ? [523, 659, 784, 1047] : [523, 659, 784];
      notes.forEach(function (f, i) { tone(f, at + i * 0.1, 0.32, 'triangle', 0.22); });
      if (bull) tone(2093, at + 0.62, 0.6, 'sine', 0.12);
    },
    over: function () { [523, 659, 784, 1047, 784, 1047, 1319].forEach(function (f, i) { tone(f, i * 0.13, 0.32, 'triangle', 0.22); }); },
    muted: function () { return muted; },
    toggle: function () { muted = !muted; G.store.set('ff.muted', muted); return muted; }
  };
  G.buzz = function (pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* not supported */ } };

  /* ---- confetti for the winners ---- */
  G.confetti = function (colors) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
    var x = c.getContext('2d'), w = c.width = innerWidth, h = c.height = innerHeight, bits = [], t0 = performance.now();
    colors = colors || ['#FFC93C', '#17110F', '#F6F4EE', '#2FD9A6', '#4D6BFF', '#E4002B'];
    for (var i = 0; i < 180; i++) bits.push({ x: Math.random() * w, y: -20 - Math.random() * h * 0.6, s: 6 + Math.random() * 10, vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4, c: colors[i % colors.length] });
    (function frame(now) {
      x.clearRect(0, 0, w, h);
      bits.forEach(function (b) { b.x += b.vx; b.y += b.vy; b.r += b.vr; x.save(); x.translate(b.x, b.y); x.rotate(b.r); x.fillStyle = b.c; x.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); x.restore(); });
      if (now - t0 < 6000) requestAnimationFrame(frame); else c.remove();
    })(t0);
  };

  /* ---- pop-ups ---- */
  G.toast = function (text) {
    var el = document.createElement('div'); el.className = 'toast'; el.textContent = text; document.body.appendChild(el);
    setTimeout(function () { el.classList.add('out'); setTimeout(function () { el.remove(); }, 400); }, 2600);
  };
  // A pop-up. Its body scrolls on its own; the X in the corner, the backdrop and Escape always close it.
  G.sheet = function (html, title, cls) {
    var wrap = document.createElement('div'); wrap.className = 'sheet-wrap';
    wrap.innerHTML = '<div class="sheet ' + (cls || '') + '" role="dialog" aria-modal="true">' +
      '<div class="sheet-head"><h3>' + G.esc(title || '') + '</h3><button class="sheet-x" data-x="close" aria-label="Close">✕</button></div>' +
      '<div class="sheet-body">' + html + '</div></div>';
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.closest('[data-x="close"]')) G.closeSheet(wrap); });
    wrap.addEventListener('touchmove', function (e) { if (!e.target.closest('.sheet-body')) e.preventDefault(); }, { passive: false });
    document.body.appendChild(wrap); document.documentElement.classList.add('locked');
    return wrap;
  };
  // The host picks how many points win: a quick choice, or any number they type.
  G.playToSheet = function (R, cur, done) {
    var w = G.sheet('<div class="playto">' + R.CHOICES.target.map(function (v) {
      return '<button class="btn ' + (v === cur ? 'primary' : 'dark') + '" data-v="' + v + '">' + v + '</button>';
    }).join('') + '</div>' +
      '<form class="stack" id="ptForm" autocomplete="off" novalidate><label class="field">Or type any number from ' + R.PLAY_TO_MIN + ' to ' + R.PLAY_TO_MAX +
      '<input id="ptIn" class="pt-in" type="number" inputmode="numeric" pattern="[0-9]*" min="' + R.PLAY_TO_MIN + '" max="' + R.PLAY_TO_MAX + '" value="' + cur + '"></label>' +
      '<div class="err" id="ptErr"></div><div class="sheet-btns"><button class="btn primary" type="submit">Play to this</button></div></form>', 'First to how many points?');
    function go(v) {
      if (!R.okSetting('target', v)) { w.querySelector('#ptErr').textContent = 'Pick a whole number from ' + R.PLAY_TO_MIN + ' to ' + R.PLAY_TO_MAX + '.'; return; }
      G.closeSheet(w); done(v);
    }
    w.addEventListener('click', function (e) { var b = e.target.closest('[data-v]'); if (b) go(Number(b.getAttribute('data-v'))); });
    w.querySelector('#ptForm').addEventListener('submit', function (e) { e.preventDefault(); go(Number(w.querySelector('#ptIn').value)); });
    return w;
  };
  G.onSheetClose = null;
  G.closeSheet = function (w) {
    if (G.onSheetClose) G.onSheetClose(w);
    w.remove();
    if (!document.querySelector('.sheet-wrap')) document.documentElement.classList.remove('locked');
  };
  G.closeSheets = function () { document.querySelectorAll('.sheet-wrap').forEach(G.closeSheet); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { var all = document.querySelectorAll('.sheet-wrap'); if (all.length) G.closeSheet(all[all.length - 1]); } });
  G.ask = function (title, body, yes, onYes, no) {
    var w = G.sheet((body ? '<p>' + G.esc(body) + '</p>' : '') +
      '<div class="sheet-btns"><button class="btn ghost" data-x="close">' + G.esc(no || 'Cancel') + '</button><button class="btn primary" data-y="1">' + G.esc(yes) + '</button></div>', title);
    w.addEventListener('click', function (e) { if (e.target.closest('[data-y]')) { G.closeSheet(w); onYes(); } });
    return w;
  };
  // Ask for one line of text (a team name, a game code).
  G.prompt = function (title, label, value, max, yes, onYes, caps) {
    var w = G.sheet('<form><label class="field">' + G.esc(label) + '<input maxlength="' + max + '" value="' + G.esc(value || '') + '"' + (caps ? ' class="code" autocapitalize="characters" autocomplete="off" placeholder="ABCD"' : '') + '></label>' +
      '<div class="sheet-btns"><button class="btn ghost" type="button" data-x="close">Cancel</button><button class="btn primary" type="submit">' + G.esc(yes) + '</button></div></form>', title);
    var input = w.querySelector('input'); setTimeout(function () { input.focus(); input.select(); }, 40);
    w.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); var v = input.value.trim(); G.closeSheet(w); if (v) onYes(v); });
    return w;
  };
  G.HOW = function (coop) {
    return '<div class="help"><p>Every card has two opposite ends, like <b>Freezing</b> and <b>Scorching</b>. Somewhere between them, a target is hidden on the dial.</p>' +
      '<h3>Each round</h3><ol><li>One player is the <b>Psychic</b>. Only they see where the target is.</li><li>The Psychic gives <b>one clue</b>: something that belongs at that spot between the two ends.</li>' +
      '<li>Their ' + (coop ? 'friends' : 'team') + ' talk it over and turn the dial to where the clue points, then lock it in.</li>' +
      (coop ? '' : '<li>The other team calls it: is the target <b>left</b> or <b>right</b> of the needle?</li>') + '<li>The cover opens.</li></ol>' +
      '<h3>Points</h3><ul><li>The middle of the target is worth <b>' + (coop ? '3, plus a bonus card' : '4') + '</b>. The slices beside it are worth <b>3</b>, the outer ones <b>2</b>.</li>' +
      (coop ? '<li>Play every card and see how in tune you are. 16 points in a 7-card game is a win.</li>'
        : '<li>A right left-or-right call is worth <b>1</b>, unless the needle was dead on.</li><li>The team that goes second starts with 1 point.</li><li>A team of one? When it’s their turn, the other team turns the dial for them, and nobody calls left or right.</li><li>Hit the middle while still behind and your team goes again.</li><li>First team to the finish wins. A tie goes to sudden death.</li>') + '</ul>' +
      '<h3>A good clue</h3><ul><li>One idea, a few words. No numbers, no “a bit left of middle”.</li><li>Don’t use the words on the card.</li><li>Once the clue is out, the Psychic keeps a straight face.</li></ul></div>';
  };
})();
