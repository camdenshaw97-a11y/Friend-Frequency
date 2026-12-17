/* Friend Frequency — shared by the TV page and the phone page. */
(function () {
  'use strict';
  var G = window.Game = {};
  var R = window.Rules;

  G.TITLE = 'Friend Frequency';
  // Goes up with every change; CHANGELOG.md says what each one was.
  G.VERSION = '1.5.0';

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

/* ---- Game Night: back to the hub ----
   The same block is at the end of common.js in every game on Game Night, so the way back looks
   and works the same everywhere. On a phone the house button sits in the game's own top bar
   when there is one (GN.dock), otherwise in a corner. On the TV it is a small "Game Night" tab at
   the top that fades out until someone moves the mouse. If this page is in a room, it asks first.
   The only line that differs between games is GN below. */
(function () {
  'use strict';
  var HUB = 'https://friendgamenight.onrender.com/';
  var GN = { phone: 'top-left', tv: 'top-center', dock: '.bar-right', before: '.icon-btn', cls: 'icon-btn' };
  // phone/tv: top-left, top-center, top-right, bottom-left… for the loose button.
  // dock: selectors (comma = try in order) for a bar on the phone page to sit in; before: put it
  // in front of this child (else first); cls: the game's own small round button class.
  if (window.__gnHome) return;
  window.__gnHome = true;

  // Know whether this page is in a room: any live connection means leaving needs a yes.
  var socks = [];
  var Native = window.WebSocket;
  if (Native) {
    var Wrapped = function (url, protocols) {
      var s = protocols === undefined ? new Native(url) : new Native(url, protocols);
      socks.push(s);
      return s;
    };
    Wrapped.prototype = Native.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) { Wrapped[k] = Native[k]; });
    window.WebSocket = Wrapped;
  }
  function inRoom() {
    socks = socks.filter(function (s) { return s.readyState === 0 || s.readyState === 1; });
    return socks.length > 0;
  }

  function start() {
    if (!document.body || document.getElementById('gn-home')) return;
    var tv = /^\/tv(\.html)?\/?$/.test(location.pathname);
    var pos = (tv ? GN.tv : GN.phone) || 'top-left';
    var v = pos.split('-');
    var side = v[1] === 'center' ? 'left:50%;margin-left:-58px' : v[1] + ':calc(10px + env(safe-area-inset-' + v[1] + ',0px))';

    var css = document.createElement('style');
    css.textContent =
      '#gn-home{position:fixed;' + v[0] + ':calc(10px + env(safe-area-inset-' + v[0] + ',0px));' + side + ';' +
      'z-index:45;display:flex;align-items:center;gap:7px;height:36px;min-width:36px;padding:0 9px;box-sizing:border-box;margin:0;' +
      'border:1px solid rgba(255,255,255,.28);border-radius:999px;background:rgba(7,11,36,.62);color:#fff;cursor:pointer;' +
      'font:700 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.01em;-webkit-tap-highlight-color:transparent;' +
      'backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(0,0,0,.3);opacity:.8;transition:opacity .35s,transform .15s}' +
      '#gn-home:hover,#gn-home:focus-visible{opacity:1}#gn-home:active{transform:scale(.94)}' +
      '#gn-home:focus-visible{outline:2px solid #F7C948;outline-offset:2px}' +
      '#gn-home svg{width:18px;height:18px;flex:none;display:block}' +
      '#gn-home span{display:none;white-space:nowrap}' +
      '#gn-home.gn-tv{height:40px;padding:0 14px 0 11px;font-size:15px}#gn-home.gn-tv span{display:inline}' +
      '#gn-home.gn-tv.gn-rest{opacity:0;pointer-events:none}#gn-home.gn-off{display:none}' +
      '#gn-dock{flex:none;cursor:pointer;-webkit-tap-highlight-color:transparent;padding:0;vertical-align:middle}' +
      '#gn-dock.gn-plain{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;margin:0 8px 0 0;border-radius:50%;' +
      'border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:inherit}' +
      '#gn-dock svg{width:1.15em;height:1.15em;display:block;margin:auto}#gn-dock.gn-plain svg{width:17px;height:17px}' +
      '#gn-dock:focus-visible{outline:2px solid #F7C948;outline-offset:2px}' +
      '#gn-sheet{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;' +
      'background:rgba(4,6,20,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:gnIn .18s ease-out;' +
      'font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '#gn-sheet .gn-box{width:100%;max-width:340px;background:#0E1542;color:#fff;border:2px solid #2B3784;border-radius:18px;padding:22px 20px 18px;' +
      'text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.55)}' +
      '#gn-sheet h2{margin:0 0 8px;font-size:20px;font-weight:800;color:#fff;letter-spacing:0;text-transform:none}' +
      '#gn-sheet p{margin:0 0 18px;font-size:15px;color:#C9CFF2}' +
      '#gn-sheet button{display:block;width:100%;margin:0 0 10px;padding:13px 16px;border-radius:12px;font-family:inherit;font-size:16px;font-weight:800;line-height:1.2;cursor:pointer;' +
      'letter-spacing:0;text-transform:none;-webkit-tap-highlight-color:transparent}' +
      '#gn-sheet .gn-go{background:#F7C948;color:#070B24;border:0;box-shadow:0 3px 0 #B8901E}' +
      '#gn-sheet .gn-stay{background:transparent;color:#fff;border:1px solid #2B3784;margin:0}' +
      '#gn-sheet button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
      '@keyframes gnIn{from{opacity:0}to{opacity:1}}' +
      '@media print{#gn-home,#gn-sheet{display:none}}';
    document.head.appendChild(css);

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'gn-home';
    if (tv) btn.className = 'gn-tv';
    btn.setAttribute('aria-label', 'Back to Game Night');
    btn.title = 'Back to Game Night to switch games';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg><span>Game Night</span>';
    document.body.appendChild(btn);

    // On the TV the button rests out of sight and comes back when the mouse moves.
    if (tv) {
      var rest = null;
      var wake = function () {
        btn.classList.remove('gn-rest');
        clearTimeout(rest);
        rest = setTimeout(function () { if (document.activeElement !== btn) btn.classList.add('gn-rest'); }, 4000);
      };
      ['mousemove', 'mousedown', 'touchstart', 'keydown'].forEach(function (e) { window.addEventListener(e, wake, { passive: true }); });
      btn.addEventListener('blur', wake);
      wake();
      clearTimeout(rest);
      rest = setTimeout(function () { btn.classList.add('gn-rest'); }, 8000);
    }

    // Phone: sit in the game's own top bar while one is on screen. Games redraw their bars, so
    // keep putting it back; the loose corner button shows only when there is no bar to sit in.
    var HOUSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 11.2 12 4l9 7.2"/><path d="M5.5 9.6V20h4.8v-5.6h3.4V20h4.8V9.6"/></svg>';
    if (!tv && GN.dock) {
      var dock = document.createElement('button');
      dock.type = 'button';
      dock.id = 'gn-dock';
      dock.className = GN.cls || 'gn-plain';
      dock.setAttribute('aria-label', 'Back to Game Night');
      dock.title = 'Back to Game Night to switch games';
      dock.innerHTML = HOUSE;
      dock.addEventListener('click', press);
      var seen = function (el) { return !!(el && el.offsetParent !== null); };
      var place = function () {
        var sels = GN.dock.split(','), host = null, i, list, j;
        for (i = 0; i < sels.length && !host; i++) {
          list = document.querySelectorAll(sels[i]);
          for (j = 0; j < list.length; j++) if (seen(list[j])) { host = list[j]; break; }
        }
        if (host) {
          var ref = GN.before ? host.querySelector(':scope > ' + GN.before) : host.firstChild;
          if (dock.parentNode !== host || (ref && dock.nextSibling !== ref && ref !== dock)) host.insertBefore(dock, ref || null);
        } else if (dock.parentNode) dock.parentNode.removeChild(dock);
        var on = seen(dock);
        if (btn.classList.contains('gn-off') !== on) btn.classList.toggle('gn-off', on);
      };
      new MutationObserver(place).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
      place();
    }

    function go() {
      try { window.location.replace(HUB); } catch (e) { window.location.href = HUB; }
    }

    function ask() {
      if (document.getElementById('gn-sheet')) return;
      var back = document.activeElement;
      var wrap = document.createElement('div');
      wrap.id = 'gn-sheet';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-labelledby', 'gn-head');
      wrap.innerHTML = '<div class="gn-box"><h2 id="gn-head">Switch games?</h2><p>' +
        (tv ? 'This screen goes back to Game Night. Anyone still playing loses the big screen for this game.'
            : 'This phone leaves the game and goes back to Game Night. Everyone else keeps playing.') +
        '</p><button type="button" class="gn-go">Back to Game Night</button><button type="button" class="gn-stay">Stay in this game</button></div>';
      function close() {
        document.removeEventListener('keydown', key, true);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        if (back && back.focus) try { back.focus(); } catch (e) { /* gone */ }
      }
      function key(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        else if (e.key === 'Tab') {
          var b = wrap.querySelectorAll('button'), first = b[0], last = b[b.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        e.stopPropagation();
      }
      wrap.querySelector('.gn-go').onclick = go;
      wrap.querySelector('.gn-stay').onclick = close;
      wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
      ['pointerdown', 'touchstart', 'mousedown', 'keyup', 'keypress'].forEach(function (t) {
        wrap.addEventListener(t, function (e) { e.stopPropagation(); });
      });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(wrap);
      wrap.querySelector('.gn-stay').focus();
    }

    function press(e) {
      e.preventDefault();
      e.stopPropagation();
      if (inRoom()) ask(); else go();
    }
    btn.addEventListener('click', press);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* ---- Game Night profiles (same block in every game; master copy in the Game-Night repo, profiles/gnp-block.js) ----
   Lets a phone play as a Game Night profile so the game's result is saved to that person's stats.
   - The hub hands the profile over in the address (#gnp=...); it is kept on this phone.
   - Guest is the default. A switch appears wherever the page has <div class="gnp-slot"></div>
     (the join screen). The choice is remembered on this phone.
   - The page adds GNP.token() to its join messages; '' means guest.
   - An input with data-gnp-name gets the profile's name when the player picks their profile. */
(function () {
  'use strict';
  if (window.GNP) return;
  var HUB = 'https://friendgamenight.onrender.com';
  var KEY = 'gn-profile', USE = 'gn-profile-use';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function read() {
    try {
      var p = JSON.parse(get(KEY) || 'null');
      return p && /^[0-9a-f]{32,64}$/.test(p.token || '') ? { token: p.token, name: String(p.name || '').slice(0, 16), emoji: String(p.emoji || '🙂').slice(0, 8) } : null;
    } catch (e) { return null; }
  }
  // The hub sends #gnp=<base64 of {"token","name","emoji"}> (or #gnp=out to sign out here).
  (function fromHash() {
    var m = /(?:^#|&)gnp=([^&]*)/.exec(location.hash || '');
    if (!m) return;
    if (m[1] === 'out') { put(KEY, null); put(USE, null); }
    else {
      try {
        var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
        var p = JSON.parse(decodeURIComponent(escape(atob(b))));
        if (p && /^[0-9a-f]{32,64}$/.test(p.token || '')) {
          var old = read();
          put(KEY, JSON.stringify({ token: p.token, name: p.name, emoji: p.emoji }));
          if (!old || old.token !== p.token || p.use) put(USE, '1');   // just signed in on the hub: play as yourself
        }
      } catch (e) { /* bad link: ignore */ }
    }
    var rest = (location.hash || '').replace(/^#/, '').split('&').filter(function (s) { return !/^gnp=/.test(s); }).join('&');
    try { history.replaceState(history.state, '', location.pathname + location.search + (rest ? '#' + rest : '')); } catch (e) { /* old browser */ }
  })();

  var GNP = window.GNP = {
    profile: read,
    using: function () { return !!read() && get(USE) === '1'; },
    token: function () { var p = read(); return p && get(USE) === '1' ? p.token : ''; },
    use: function (on) { put(USE, on ? '1' : '0'); paint(); },
    signInLink: function () { return HUB + '/#profile=' + encodeURIComponent(location.origin + location.pathname + location.search); }
  };

  var css = '.gnp{margin:12px auto 4px;max-width:340px;text-align:center;font:inherit;font-size:14px;line-height:1.3}' +
    '.gnp-seg{display:flex;gap:0;border-radius:999px;padding:3px;background:rgba(127,127,127,.18);border:1px solid rgba(127,127,127,.35)}' +
    '.gnp-seg button{flex:1;min-width:0;border:0;border-radius:999px;padding:9px 10px;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.75}' +
    '.gnp-seg button[aria-pressed="true"]{background:rgba(255,255,255,.92);color:#111;opacity:1;box-shadow:0 1px 3px rgba(0,0,0,.25)}' +
    '.gnp-note{margin-top:6px;opacity:.7;font-size:12.5px}.gnp a{color:inherit;opacity:.8;text-decoration:underline;text-underline-offset:2px}';
  function addCss() {
    if (document.getElementById('gnp-css')) return;
    var s = document.createElement('style'); s.id = 'gnp-css'; s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function fill(slot) {
    var p = read(), using = GNP.using(), html;
    if (!p) {
      html = '<div class="gnp-note"><a href="' + esc(GNP.signInLink()) + '">Track your stats with a Game Night profile</a></div>';
    } else {
      html = '<div class="gnp-seg" role="group" aria-label="Play as">' +
        '<button type="button" data-gnp="0" aria-pressed="' + !using + '">Guest</button>' +
        '<button type="button" data-gnp="1" aria-pressed="' + using + '">' + esc(p.emoji + ' ' + p.name) + '</button></div>' +
        '<div class="gnp-note">' + (using ? 'This game will be saved to your stats.' : 'Guest games aren\u2019t saved. Pick your profile to save stats.') + '</div>';
    }
    var key = (p ? p.token.slice(0, 6) + using : 'none');
    if (slot.getAttribute('data-gnp-key') === key) return;
    slot.setAttribute('data-gnp-key', key);
    if (slot.classList) slot.classList.add('gnp');
    slot.innerHTML = html;
    var bs = slot.querySelectorAll('button[data-gnp]');
    for (var i = 0; i < bs.length; i++) bs[i].onclick = function (e) {
      e.preventDefault();
      var on = this.getAttribute('data-gnp') === '1', prof = read();
      GNP.use(on);
      var ins = document.querySelectorAll('input[data-gnp-name]'), input = ins[ins.length - 1];
      if (input && prof) {
        if (on && (!input.value || input.value === input.getAttribute('data-gnp-was'))) { input.value = prof.name.slice(0, input.maxLength > 0 ? input.maxLength : 16); input.setAttribute('data-gnp-was', input.value); try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e2) { /* old browser */ } }
      }
    };
  }
  function paint() {
    var slots = document.querySelectorAll('.gnp-slot');
    if (!slots.length) return;
    addCss();
    for (var i = 0; i < slots.length; i++) fill(slots[i]);
  }
  GNP.paint = paint;
  function start() {
    paint();
    if (window.MutationObserver) new MutationObserver(function () { paint(); }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === USE) { var s = document.querySelectorAll('.gnp-slot'); for (var i = 0; i < s.length; i++) s[i].removeAttribute('data-gnp-key'); paint(); } });
})();
