'use strict';
/*
 * Friend Frequency — the server.
 * A mind-reading party game. One player (the Psychic) sees where a hidden target sits on a dial
 * between two opposites, and gives one clue. Their friends turn the dial to where they think the
 * clue points. The closer the needle, the more points.
 *
 * One process holds every room in memory. A room is started either by the TV page (TV + phones)
 * or by a phone (phones only), others join with a 4-letter code, and the server is the single
 * source of truth: it deals the cards, hides the target, keeps score, and pushes a fresh snapshot
 * to every screen after each change. Only the Psychic's phone is ever sent the target before the
 * reveal.
 *
 * Built the same way as the other Game Night games: /, /tv, /?code=ABCD, /health, /version,
 * /uptime, /qr.svg, automatic reconnect, and a sealed backup that the TV and every phone hold and
 * hand back after a restart.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');
const Ended = require('./ended-rooms.js');   // ending a room from the Game Night hub
const QRCode = require('qrcode');
const Rules = require('./rules');
const Deck = require('./deck');
const Profiles = require('./profiles');

const PORT = process.env.PORT || 3000;
const PUB = __dirname;
const FONTS = ['righteous.woff2', 'outfit-400.woff2', 'outfit-500.woff2', 'outfit-700.woff2', 'outfit-800.woff2'];
const PAGES = ['index.html', 'tv.html', 'common.js', 'ended.js', 'guide.js', 'rules.js', 'style.css'];
const PAGE_FILES = new Set(PAGES.concat(FONTS, ['icon.svg']));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'
};

// A fingerprint of the pages as they are right now, so a screen left open across an update reloads itself.
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  for (const f of PAGES) { try { h.update(fs.readFileSync(path.join(PUB, f))); } catch (e) { /* missing file */ } }
  return h.digest('hex').slice(0, 12);
})();

const SPEED = Number(process.env.SPEED_UP) || 1;       // tests run the clocks faster
const LOCK_MS = 3000;                                  // "locking in 3, 2, 1": time for a teammate to object
const REVEAL_MIN_MS = 4500;                            // the reveal plays out before anyone can move on
const CAPTAIN_GRACE_MS = 20000;
const OPTIONS = 5;                                     // cards the Psychic chooses between each round
const DARK_OPTIONS = 3;                                // of those, how many are spicy in an After Dark game                        // a host whose phone blinks off keeps the job this long
const ROOM_IDLE_MS = 6 * 60 * 60 * 1000;
const BOOT = Date.now();
const BACKUP_DELAY_MS = 150;
const BACKUP_MAX = 300 * 1024;
const BACKUP_KEY = (() => {
  let seed = process.env.BACKUP_KEY || process.env.RENDER_SERVICE_ID;
  if (!seed) {
    const file = path.join(__dirname, '.backup-key');
    try { seed = fs.readFileSync(file, 'utf8').trim(); } catch (e) { /* first run */ }
    if (!seed) {
      seed = crypto.randomBytes(32).toString('hex');
      try { fs.writeFileSync(file, seed + '\n', { mode: 0o600 }); } catch (e) { /* read-only disk */ }
    }
  }
  return crypto.createHash('sha256').update('friend-frequency room backup|' + seed).digest();
})();

const rooms = new Map();

// Admin controls on a phone are unlocked with a PIN. It is set on the server (Render: Environment,
// ADMIN_PIN) and never written into the code. With no ADMIN_PIN set, the admin panel stays locked.
const ADMIN_PIN_HASH = process.env.ADMIN_PIN ? crypto.createHash('sha256').update(String(process.env.ADMIN_PIN).trim()).digest() : null;
const PIN_TRIES = 5, PIN_LOCK_MS = 60 * 1000, ROOM_PIN_TRIES = 20, ROOM_PIN_LOCK_MS = 10 * 60 * 1000;
function pinMatches(pin) {
  if (!ADMIN_PIN_HASH) return false;
  const h = crypto.createHash('sha256').update(String(pin == null ? '' : pin).trim()).digest();
  return crypto.timingSafeEqual(h, ADMIN_PIN_HASH);
}

/* ------------------------------------------------------------------ http */

const server = http.createServer((req, res) => {
  let u, p;
  try { u = new URL(req.url, 'http://localhost'); p = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (p === '/rooms') return listRooms(req, res);
  if (Ended.http(req, res, p, rooms, wss)) return;
  if (p === '/version') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end(BUILD); }
  if (p === '/uptime') {
    res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    return res.end('started ' + new Date(BOOT).toISOString() + ' · up ' + Math.round((Date.now() - BOOT) / 1000) + 's');
  }
  if (p === '/qr.svg') {
    const text = (u.searchParams.get('u') || '').slice(0, 300);
    return QRCode.toString(text || ' ', { type: 'svg', margin: 1, errorCorrectionLevel: 'L' }, (err, svg) => {
      if (err) { res.writeHead(500); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' });
      res.end(svg);
    });
  }
  if (p === '/') p = '/index.html';
  if (p === '/tv') p = '/tv.html';
  const rel = p.replace(/^\/+/, '');
  if (!PAGE_FILES.has(rel)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
  fs.readFile(path.join(PUB, rel), (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    const ext = path.extname(rel);
    if (ext === '.html') data = Buffer.from(String(data).replace('<html lang="en">', '<html lang="en" data-build="' + BUILD + '">'));
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': ext === '.woff2' ? 'public, max-age=604800' : 'no-cache' });
    res.end(data);
  });
});

/* --------------------------------------------------------------- helpers */

const rid = (n = 12) => crypto.randomBytes(n).toString('base64url');
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// Every room code starts with this game's own letter, so the Game Night hub can tell from a code
// alone which game it belongs to (and wake only that one). The other three letters are random.
const CODE_LETTER = 'R';
function makeCode() {
  const letters = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
  for (;;) {
    let c = CODE_LETTER;
    for (let i = 1; i < 4; i++) c += letters[crypto.randomInt(letters.length)];
    if (!rooms.has(c) && !Ended.has(c)) return c;
  }
}

// GET /rooms: the rooms open right now, for the hub's "Join a game" button. Only the codes, how
// many people are in and whether the game has started. No names, nothing else.
const HUB = 'https://friendgamenight.onrender.com';
const LIST_IDLE_MS = 45 * 60 * 1000;
function listRooms(req, res) {
  const now = Date.now(), list = [];
  for (const [code, room] of rooms) {
    if (now - (room.touched || 0) > LIST_IDLE_MS) continue;
    // Count only phones connected right now, and leave off a room nobody has open (no phone, no TV),
    // so the hub never offers a game everyone has walked away from.
    let players = 0;
    if (room.players && typeof room.players.values === 'function') for (const pl of room.players.values()) if (pl && !pl.bot && pl.connected) players++;
    const screens = room.displays || room.tvs;
    if (!players && !(screens && screens.size)) continue;
    list.push({ code, players, started: !!room.game, idle: Math.max(0, Math.round((now - (room.touched || now)) / 60000)) });
  }
  list.sort((a, b) => a.idle - b.idle);
  const origin = req.headers.origin === HUB ? HUB : null;
  const head = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
  if (origin) head['access-control-allow-origin'] = origin;
  res.writeHead(200, head);
  res.end(JSON.stringify({ game: 'frequency', letter: CODE_LETTER, rooms: list.slice(0, 12) }));
}
function clean(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function send(ws, msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
const ms = n => Math.max(20, Math.round(n / SPEED));
const round1 = n => Math.round(n * 10) / 10;

/* ----------------------------------------------------------------- rooms */

function newRoom(hostKind) {
  const room = {
    code: makeCode(), adminToken: rid(18), hostKind: hostKind || 'tv', touched: Date.now(),
    settings: Object.assign({}, Rules.DEFAULTS),
    teams: Rules.TEAMS.map(t => ({ id: t.id, name: t.name })),
    players: new Map(), captainId: null, game: null, used: [], pile: [], blocked: [], pinFails: [],
    tvs: new Set(), timer: null, backupTimer: null
  };
  rooms.set(room.code, room);
  return room;
}
const byJoin = (a, b) => a.joinedAt - b.joinedAt;
function everyone(room) { return [...room.players.values()].sort(byJoin); }
function teamPlayers(room, teamId) { return everyone(room).filter(p => p.team === teamId); }
function smallestTeam(room) {
  let best = 0, n = Infinity;
  for (const t of room.teams) { const c = teamPlayers(room, t.id).length; if (c < n) { n = c; best = t.id; } }
  return best;
}
function pickCaptain(room) {
  const cur = room.players.get(room.captainId);
  if (cur && (cur.connected || Date.now() - (cur.offAt || 0) < ms(CAPTAIN_GRACE_MS))) return;
  const next = everyone(room).filter(p => p.connected)[0];
  if (next) room.captainId = next.id;
}
function clearTimer(room) { if (room.timer) { clearTimeout(room.timer); room.timer = null; } }
function arm(room, delay, fn) {
  clearTimer(room);
  room.timer = setTimeout(() => { room.timer = null; try { fn(); } catch (e) { console.error('timer error', e); } }, delay);
}
function fx(room, k, extra) {
  const msg = Object.assign({ t: 'fx', k }, extra || {});
  for (const ws of room.tvs) send(ws, msg);
  for (const p of room.players.values()) send(p.ws, msg);
}
function cardOut(id) { const c = Deck.BY_ID.get(id); return c ? { id: c.id, left: c.left, right: c.right } : null; }
const freshStats = () => ({ pts: 0, turns: 0, bulls: 0 });

/* ------------------------------------------------------------------ game */

function canStart(room) {
  if (room.settings.mode === 'coop') return room.players.size < Rules.MIN_COOP ? 'You need at least ' + Rules.MIN_COOP + ' players.' : '';
  if (room.teams.some(t => teamPlayers(room, t.id).length < Rules.MIN_TEAM)) return 'Each team needs at least one player.';
  return '';
}
// The pile of cards still to come. A room does not see a card twice until it has been through the whole deck.
function buildPile(room) {
  const pool = room.settings.rating === 'dark' ? Deck.ALL : Deck.family;
  const used = new Set(room.used);
  let fresh = pool.filter(c => !used.has(c.id));
  if (fresh.length < 12) { room.used = []; fresh = pool.slice(); }
  room.pile = shuffle(fresh.map(c => c.id));
}
// The cards the Psychic chooses between. After Dark: three spicy and two regular, for as long as the spicy ones last.
function drawOptions(room) {
  const out = [], dark = room.settings.rating === 'dark';
  const isDark = id => { const c = Deck.BY_ID.get(id); return !!c && c.rating === 'dark'; };
  const take = test => {
    const i = room.pile.findIndex(id => !out.includes(id) && test(id));
    if (i < 0) return false;
    out.push(room.pile.splice(i, 1)[0]); return true;
  };
  for (let pass = 0; pass < 2 && out.length < OPTIONS; pass++) {
    if (pass) { buildPile(room); room.pile = room.pile.filter(id => !out.includes(id)); }   // the pile ran low: shuffle a fresh one
    if (dark) {
      while (out.filter(isDark).length < DARK_OPTIONS && take(isDark));
      while (out.length < OPTIONS && out.filter(id => !isDark(id)).length < OPTIONS - DARK_OPTIONS && take(id => !isDark(id)));
    }
    while (out.length < OPTIONS && take(() => true));
  }
  return shuffle(out);
}
function otherTeam(team) { return team === 0 ? 1 : 0; }
// The players who take turns as Psychic for this turn: one team, or everybody when playing all together.
function crew(room, g, team) { return g.mode === 'coop' ? everyone(room) : teamPlayers(room, team); }
// A team of one has nobody to turn the dial, so the other team turns it for them and nobody calls left or right.
// Worked out from who is on the team right now, so someone joining or switching teams mid-round counts at once.
function isSolo(room, g) {
  const r = g && g.round;
  return !!(r && g.mode === 'teams' && r.psychic && teamPlayers(room, r.team).every(p => p.id === r.psychic));
}
function roleOf(room, g, p) {
  const r = g.round;
  if (!r) return 'watcher';
  if (r.psychic === p.id) return 'psychic';
  if (g.mode === 'coop') return 'guesser';
  if (isSolo(room, g)) return p.team === r.team ? 'watcher' : 'guesser';
  return p.team === r.team ? 'guesser' : 'caller';
}

function startGame(room) {
  const coop = room.settings.mode === 'coop';
  buildPile(room);
  const order = coop ? [0] : shuffle([0, 1]);
  room.game = {
    mode: coop ? 'coop' : 'teams', phase: 'pick', n: 0, target: room.settings.target, rating: room.settings.rating,
    order, scores: { 0: 0, 1: 0 }, psyIdx: { 0: 0, 1: 0 }, round: null, history: [], sudden: null,
    coop: coop ? { cards: room.settings.cards, played: 0, score: 0 } : null,
    lrPts: { 0: 0, 1: 0 }, winners: null, awards: null, verdict: null
  };
  // The team that goes second starts one point up.
  if (!coop) room.game.scores[order[1]] = 1;
  for (const p of room.players.values()) p.stats = freshStats();
  setUpRound(room, order[0]);
  fx(room, 'start');
}
// Deal a new round: the next Psychic on that team, and five cards for them to choose between.
function setUpRound(room, team, keepNumber) {
  const g = room.game, list = crew(room, g, team), key = g.mode === 'coop' ? 0 : team;
  let psychic = null;
  if (list.length) {
    const start = g.psyIdx[key] % list.length;
    for (let i = 0; i < list.length; i++) { const p = list[(start + i) % list.length]; if (p.connected) { psychic = p; g.psyIdx[key] = (start + i) % list.length; break; } }
    if (!psychic) psychic = list[start];
  }
  if (!keepNumber) g.n++;
  g.phase = 'pick';
  g.round = {
    team, psychic: psychic ? psychic.id : null, options: drawOptions(room), card: null, target: null,
    clue: '', spoken: false, dial: Rules.DIAL_START, lockAt: 0, lockBy: '', lr: '', lrBy: '', lrLockAt: 0, result: null, revealedAt: 0
  };
}
// The Psychic stepped away, or left: same team, next Psychic, fresh cards.
function redoRound(room, gone) {
  const g = room.game, r = g.round;
  clearTimer(room);
  for (const id of r.options) if (id != null && id !== r.card) room.pile.push(id);
  if (!gone) g.psyIdx[g.mode === 'coop' ? 0 : r.team]++;        // if they left the room, the next in line already sits in their slot
  setUpRound(room, r.team, true);
}
function pickCard(room, i) {
  const g = room.game, r = g.round, id = r.options[i];
  if (id == null) return;
  for (const other of r.options) if (other != null && other !== id) room.pile.push(other);   // the cards not chosen go to the bottom of the pile
  r.card = id; r.options = [id]; room.used.push(id);   // the rest are back in the pile, so a skip or redo can't put them in twice
  r.target = round1(Rules.TARGET_MIN + crypto.randomInt((Rules.TARGET_MAX - Rules.TARGET_MIN) * 10 + 1) / 10);
  r.dial = Rules.DIAL_START;
  g.phase = 'clue';
  fx(room, 'picked');
}
function giveClue(room, text, spoken) {
  const g = room.game, r = g.round;
  r.clue = text; r.spoken = !text && !!spoken;
  g.phase = 'guess';
  fx(room, 'clue');
}
function dialLocked(room) {
  const g = room.game, r = g.round;
  r.lockAt = 0;
  if (g.mode === 'coop' || isSolo(room, g)) return reveal(room);
  g.phase = 'lr';
  fx(room, 'locked');
  changed(room);
}
function reveal(room) {
  const g = room.game, r = g.round, coop = g.mode === 'coop';
  clearTimer(room);
  r.lockAt = 0; r.lrLockAt = 0;
  let pts = Rules.points(r.dial, r.target);
  const bull = pts === 4, psychic = room.players.get(r.psychic);
  const res = { target: r.target, dial: r.dial, off: round1(Math.abs(r.dial - r.target)), bull, pts: 0, lr: '', lrOk: false, bonus: false, next: 'turn' };
  if (coop) {
    if (bull) { pts = 3; g.coop.cards++; res.bonus = true; }   // dead centre is worth 3, plus one more card to play
    g.coop.score += pts; g.coop.played++;
    res.next = g.coop.played >= g.coop.cards ? 'over' : 'turn';
  } else {
    const other = otherTeam(r.team);
    g.scores[r.team] += pts;
    res.lr = r.lr;
    res.lrOk = !!r.lr && !bull && r.lr === Rules.side(r.dial, r.target);   // a perfect guess shuts the other team out
    if (res.lrOk) { g.scores[other]++; g.lrPts[other]++; }
    const a = g.scores[r.team], b = g.scores[other];
    if (g.sudden) {
      g.sudden.left--;
      if (g.sudden.left > 0) res.next = 'turn';
      else if (a !== b) res.next = 'over';
      else { g.sudden.left = 2; g.sudden.n++; res.next = 'sudden'; }
    } else if (Math.max(a, b) >= g.target) {
      if (a !== b) res.next = 'over';
      else { g.sudden = { left: 2, n: 1 }; res.next = 'sudden'; }
    } else if (bull && a < b) res.next = 'again';              // the catch-up rule
  }
  res.pts = pts;
  r.result = res; r.revealedAt = Date.now();
  if (psychic && psychic.stats) { psychic.stats.pts += pts; psychic.stats.turns++; if (bull) psychic.stats.bulls++; }
  const card = Deck.BY_ID.get(r.card);
  g.history.push({
    n: g.n, team: r.team, who: psychic ? psychic.name : '', left: card.left, right: card.right, clue: r.clue, spoken: r.spoken,
    target: r.target, dial: r.dial, off: res.off, pts, bull, lr: res.lr, lrOk: res.lrOk
  });
  g.phase = 'reveal';
  fx(room, 'reveal', { pts, bull, lrOk: res.lrOk, lr: res.lr });
  changed(room);
}
function nextRound(room) {
  const g = room.game, r = g.round, next = r.result ? r.result.next : 'turn';
  if (next === 'over') { finish(room); return; }
  g.psyIdx[g.mode === 'coop' ? 0 : r.team]++;
  setUpRound(room, g.mode === 'coop' ? 0 : next === 'again' ? r.team : otherTeam(r.team));
  fx(room, 'round');
}
// Skip a round without scoring it (the host's way out of a stuck round).
function skipRound(room) {
  const g = room.game, r = g.round;
  clearTimer(room);
  for (const id of r.options) if (id != null && id !== r.card) room.pile.push(id);
  g.psyIdx[g.mode === 'coop' ? 0 : r.team]++;
  setUpRound(room, g.mode === 'coop' ? 0 : otherTeam(r.team), true);
  fx(room, 'round');
}
function finish(room) {
  const g = room.game;
  clearTimer(room);
  g.phase = 'over';
  if (g.mode === 'coop') {
    g.verdict = Object.assign({ score: g.coop.score, cards: g.coop.played }, Rules.rating(g.coop.score, room.settings.cards));
    g.winners = [];
  } else {
    const top = Math.max(g.scores[0], g.scores[1]);
    g.winners = [0, 1].filter(id => g.scores[id] === top);
  }
  setAwards(room);
  fx(room, 'over', { won: g.mode === 'coop' ? g.verdict.won : true });
  reportProfiles(room);
}
// Save the game to the stats of players who played as their Game Night profile. In teams, the top
// team wins (a tie is a win for both). In co-op the table wins or loses together.
function reportProfiles(room) {
  const g = room.game;
  if (!g || g.reported) return;
  g.reported = true;
  const coop = g.mode === 'coop', ps = [...room.players.values()].filter(p => p.stats);
  const teamName = id => ((room.teams || []).find(t => t.id === id) || {}).name || String(id);
  Profiles.report({
    game: 'frequency', room: room.code, kind: coop ? 'coop' : 'versus', bots: false, humans: ps.length, meta: { mode: g.mode },
    players: ps.map(p => {
      const out = { gnp: p.gnp, stats: { points: p.stats.pts, turns: p.stats.turns, bullseyes: p.stats.bulls } };
      if (coop) { out.won = !!g.verdict.won; out.score = g.coop.score; out.stats.coop = g.coop.score; }
      else {
        out.won = g.winners.includes(p.team); out.team = teamName(p.team); out.score = g.scores[p.team];
        out.place = g.scores[p.team] >= Math.max(g.scores[0], g.scores[1]) ? 1 : 2;
      }
      return out;
    })
  });
}
function setAwards(room) {
  const g = room.game, awards = [], H = g.history;
  const players = [...room.players.values()].filter(p => p.stats && p.stats.turns);
  const clueOf = h => h.clue ? '“' + h.clue + '”' : 'A spoken clue';
  if (players.length > 1) {
    const top = players.slice().sort((a, b) => b.stats.pts - a.stats.pts || a.stats.turns - b.stats.turns)[0];
    if (top.stats.pts > 0) awards.push({ title: 'Clearest Signal', who: top.name, detail: top.stats.pts + (top.stats.pts === 1 ? ' point' : ' points') + ' from ' + top.stats.turns + (top.stats.turns === 1 ? ' clue' : ' clues') });
  }
  if (H.length > 1) {
    const best = H.slice().sort((a, b) => a.off - b.off)[0], worst = H.slice().sort((a, b) => b.off - a.off)[0];
    if (best.pts > 0) awards.push({ title: 'Dead Center', who: best.who, detail: clueOf(best) + ' landed ' + (best.off < 0.05 ? 'exactly on it' : best.off + '° away') });
    if (worst !== best && worst.pts === 0) awards.push({ title: 'Lost in the Static', who: worst.who, detail: clueOf(worst) + ' landed ' + worst.off + '° away' });
  }
  if (g.mode === 'teams') {
    const t = g.lrPts[0] === g.lrPts[1] ? -1 : g.lrPts[0] > g.lrPts[1] ? 0 : 1;
    if (t >= 0) awards.push({ title: 'Best Eavesdroppers', who: room.teams[t].name, detail: g.lrPts[t] + ' left-or-right ' + (g.lrPts[t] === 1 ? 'call' : 'calls') + ' right' });
  }
  g.awards = awards;
}

/* ------------------------------------------------------------- snapshots */

function publicState(room) {
  const g = room.game, mode = g ? g.mode : room.settings.mode;
  const pub = p => ({ id: p.id, name: p.name, on: p.connected, team: p.team });
  const teams = room.teams.map(t => ({ id: t.id, name: t.name, score: g && g.mode === 'teams' ? g.scores[t.id] : 0, players: teamPlayers(room, t.id).map(pub) }));
  const s = {
    t: 'state', now: Date.now(), speed: SPEED, code: room.code, phase: g ? g.phase : 'lobby', mode, settings: room.settings, hostKind: room.hostKind,
    tvOn: Ended.screens(room.tvs) > 0, teams, everyone: everyone(room).map(pub), captainId: room.captainId, startError: g ? '' : canStart(room), count: room.players.size
  };
  if (g) {
    const r = g.round, psychic = r && room.players.get(r.psychic);
    s.game = { n: g.n, target: g.target, rating: g.rating, order: g.order, sudden: g.sudden ? g.sudden.n : 0, coop: g.coop };
    s.history = g.history;
    if (r) {
      s.round = {
        team: r.team, solo: isSolo(room, g), psychic: r.psychic, psychicName: psychic ? psychic.name : '', psychicOn: !!(psychic && psychic.connected),
        card: r.card != null ? cardOut(r.card) : null, clue: r.clue, spoken: r.spoken, dial: r.dial,
        lockAt: r.lockAt, lockBy: r.lockBy, lr: r.lr, lrBy: r.lrBy, lrLockAt: r.lrLockAt,
        result: g.phase === 'reveal' || g.phase === 'over' ? r.result : null,
        canNextAt: g.phase === 'reveal' ? r.revealedAt + ms(REVEAL_MIN_MS) : 0
      };
    }
    if (g.phase === 'over') { s.winners = g.winners; s.awards = g.awards; s.verdict = g.verdict; }
  }
  return s;
}
function pushState(room) {
  const s = publicState(room), g = room.game;
  for (const ws of room.tvs) if (ws.readyState === 1) ws.send(JSON.stringify(Object.assign({}, s, { you: null, tv: true, tvAdmin: !!ws.admin })));
  for (const p of room.players.values()) {
    if (!p.ws || p.ws.readyState !== 1) continue;
    const mine = Object.assign({}, s, { you: { id: p.id, name: p.name, team: p.team, captain: p.id === room.captainId, admin: !!p.admin, role: g ? roleOf(room, g, p) : '' } });
    if (p.admin) { mine.blocked = room.blocked; mine.adminReady = true; }
    // The secret parts of a round go to the Psychic's phone and nowhere else.
    if (g && g.round && g.round.psychic === p.id) {
      if (g.phase === 'pick') mine.options = g.round.options.map(cardOut);
      if (g.phase === 'clue' || g.phase === 'guess' || g.phase === 'lr') mine.secret = g.round.target;
    }
    p.ws.send(JSON.stringify(mine));
  }
}
function scheduleBackup(room) {
  if (!room.backupTimer) room.backupTimer = setTimeout(() => { room.backupTimer = null; sendBackup(room); }, BACKUP_DELAY_MS);
}
function changed(room) {
  room.touched = Date.now();
  pickCaptain(room);
  pushState(room);
  scheduleBackup(room);
}

/* ------------------------------------------------ surviving a restart */

function packRoom(room) {
  const data = {
    v: 1, at: Date.now(), code: room.code, adminToken: room.adminToken, hostKind: room.hostKind, settings: room.settings, teams: room.teams,
    captainId: room.captainId, used: room.used, pile: room.pile, blocked: room.blocked, game: room.game,
    players: [...room.players.values()].map(p => ({ id: p.id, token: p.token, name: p.name, team: p.team, joinedAt: p.joinedAt, stats: p.stats || null, admin: !!p.admin, gnp: p.gnp || '' }))
  };
  const plain = zlib.deflateRawSync(Buffer.from(JSON.stringify(data)));
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', BACKUP_KEY, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
// The sealed copy of the room goes to the TV that started it and to every phone, because there may be no TV.
function sendBackup(room) {
  if (!rooms.has(room.code)) return;
  let blob;
  try { blob = packRoom(room); } catch (e) { return console.error('backup error', e); }
  if (blob.length > BACKUP_MAX) return;
  const msg = { t: 'backup', code: room.code, blob };
  for (const ws of room.tvs) if (ws.admin) send(ws, msg);
  for (const p of room.players.values()) send(p.ws, msg);
}
function unseal(blob) {
  try {
    const raw = Buffer.from(blob, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', BACKUP_KEY, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(zlib.inflateRawSync(Buffer.concat([d.update(raw.subarray(28)), d.final()])).toString());
  } catch (e) { return null; }
}
// Bring a room back from a sealed copy. `proof` says who is asking: the TV's token, or a phone's own seat.
function restoreRoom(blob, code, proof) {
  const data = unseal(blob);
  if (!data || data.v !== 1 || data.code !== code || rooms.has(code)) return null;
  const okTv = proof && proof.token && data.adminToken === proof.token;
  const okPhone = proof && proof.id && data.players.some(p => p.id === proof.id && p.token === proof.seat);
  if (!okTv && !okPhone) return null;
  const room = {
    code, adminToken: data.adminToken, hostKind: data.hostKind || 'tv', touched: Date.now(), settings: Object.assign({}, Rules.DEFAULTS, data.settings),
    teams: data.teams, players: new Map(), captainId: data.captainId, game: data.game, used: data.used || [], pile: data.pile || [],
    blocked: data.blocked || [], pinFails: [], tvs: new Set(), timer: null, backupTimer: null
  };
  for (const p of data.players) room.players.set(p.id, Object.assign({ ws: null, connected: false, offAt: Date.now() }, p));
  const g = room.game;
  if (g && g.round) {
    // A countdown that was running when the server stopped is simply called off; the team locks in again.
    g.round.lockAt = 0; g.round.lockBy = ''; g.round.lrLockAt = 0;
    if (g.phase === 'reveal') g.round.revealedAt = Date.now() - ms(REVEAL_MIN_MS);
  }
  rooms.set(code, room);
  console.log('restored room ' + code + ' (' + room.players.size + ' players, ' + (g ? g.phase : 'lobby') + ')');
  return room;
}

/* -------------------------------------------------------------- messages */

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 * 1024 });

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (Ended.refuse(ws, m)) return;
    if (!m || typeof m.t !== 'string') return;
    try { handle(ws, m); } catch (e) { console.error('message error', m.t, e); }
  });
  ws.on('close', () => {
    const room = ws.room && rooms.get(ws.room);
    if (!room) return;
    if (ws.tv) { room.tvs.delete(ws); return changed(room); }
    const p = room.players.get(ws.pid);
    if (p && p.ws === ws) {
      p.ws = null; p.connected = false; p.offAt = Date.now();
      changed(room);
      // If the host does not come back, the job passes to someone who is here.
      if (p.id === room.captainId) setTimeout(() => { if (rooms.get(room.code) === room && !p.connected) changed(room); }, ms(CAPTAIN_GRACE_MS) + 30).unref();
    }
  });
});

function seat(ws, room, p) {
  if (p.ws && p.ws !== ws) { send(p.ws, { t: 'bumped' }); try { p.ws.close(); } catch (e) { /* gone */ } }
  p.ws = ws; p.connected = true; ws.room = room.code; ws.pid = p.id; ws.tv = false;
  send(ws, { t: 'seated', code: room.code, id: p.id, token: p.token, name: p.name });
  changed(room);
}
function newPlayer(room, name) {
  const p = { id: rid(6), token: rid(18), name, team: smallestTeam(room), joinedAt: Date.now(), ws: null, connected: false, stats: room.game ? freshStats() : null };
  room.players.set(p.id, p);
  return p;
}

function handle(ws, m) {
  if (m.t === 'ping') return send(ws, { t: 'pong' });

  /* ---- the TV: start a room, come back to one, or show a room that a phone started ---- */
  if (m.t === 'tv') {
    if (m.watch) {
      const room = rooms.get(clean(m.watch, 4).toUpperCase());
      if (!room) return send(ws, { t: 'nope', why: 'noroom', msg: 'No game with that code right now.' });
      ws.room = room.code; ws.tv = true; ws.admin = false; room.tvs.add(ws);
      send(ws, { t: 'watching', code: room.code });
      return changed(room);
    }
    const code = clean(m.code, 4).toUpperCase();
    let room = code ? rooms.get(code) : null;
    if (room && room.adminToken !== m.token) room = null;
    if (!room && code && typeof m.blob === 'string' && m.blob.length <= BACKUP_MAX) room = restoreRoom(m.blob, code, { token: String(m.token || '') });
    if (!room) room = newRoom('tv');
    ws.room = room.code; ws.tv = true; ws.admin = true; room.tvs.add(ws);
    send(ws, { t: 'hosting', code: room.code, token: room.adminToken });
    return changed(room);
  }

  /* ---- a phone handing a room back after the server restarted ---- */
  if (m.t === 'restore') {
    const code = clean(m.code, 4).toUpperCase();
    if (!rooms.has(code) && typeof m.blob === 'string' && m.blob.length <= BACKUP_MAX) restoreRoom(m.blob, code, { id: String(m.id || ''), seat: String(m.token || '') });
    return send(ws, { t: 'restored', ok: rooms.has(code) });
  }

  /* ---- a phone starting a phones-only room ---- */
  if (m.t === 'host') {
    const name = clean(m.name, 14);
    if (!name) return send(ws, { t: 'nope', why: 'name', msg: 'Type a name first.' });
    const room = newRoom('phone'), p = newPlayer(room, name);
    p.gnp = Profiles.token(m.gnp);
    room.captainId = p.id;
    return seat(ws, room, p);
  }

  /* ---- phones getting a seat ---- */
  if (m.t === 'rejoin' || m.t === 'join') {
    const code = clean(m.code, 4).toUpperCase(), room = rooms.get(code);
    if (!room) return send(ws, { t: 'nope', why: 'noroom', msg: m.t === 'rejoin' ? '' : 'No game with that code. Check the code and try again.' });
    if (m.t === 'rejoin') {
      const p = room.players.get(String(m.id));
      if (!p || p.token !== m.token) return send(ws, { t: 'nope', why: 'noseat' });
      if (Profiles.token(m.gnp)) p.gnp = Profiles.token(m.gnp);
      return seat(ws, room, p);
    }
    const name = clean(m.name, 14);
    if (!name) return send(ws, { t: 'nope', why: 'name', msg: 'Type a name first.' });
    if (room.blocked.includes(name.toLowerCase())) return send(ws, { t: 'nope', why: 'blocked', msg: 'You can’t join this game.' });
    const same = [...room.players.values()].find(p => p.name.toLowerCase() === name.toLowerCase());
    if (same) {
      if (same.connected) return send(ws, { t: 'nope', why: 'taken', msg: 'Someone is already playing as ' + same.name + '.' });
      same.gnp = Profiles.token(m.gnp) || same.gnp || '';
      return seat(ws, room, same);                                   // came back on a fresh browser: same name takes the seat
    }
    if (room.players.size >= Rules.MAX_PLAYERS) return send(ws, { t: 'nope', why: 'full', msg: 'This game is full.' });
    const p = newPlayer(room, name);
    p.gnp = Profiles.token(m.gnp);
    fx(room, 'join');
    return seat(ws, room, p);
  }

  const room = ws.room && rooms.get(ws.room);
  if (!room) return;
  const me = ws.tv ? null : room.players.get(ws.pid);
  if (!ws.tv && !me) return;
  if (ws.tv && !ws.admin) return;                                    // a TV that is only showing a phone's game has no controls
  const admin = ws.tv || !!(me && me.admin);
  const boss = admin || (me && me.id === room.captainId);
  const g = room.game;

  /* ---- unlocking admin controls with the PIN ---- */
  if (m.t === 'adminPin' && me) {
    const now = Date.now();
    room.pinFails = room.pinFails.filter(t => now - t < ROOM_PIN_LOCK_MS);
    if (!ADMIN_PIN_HASH) return send(ws, { t: 'adminNo', msg: 'Admin controls aren’t set up on this server yet.' });
    if (me.pinLockUntil && now < me.pinLockUntil) return send(ws, { t: 'adminNo', msg: 'Too many wrong tries. Wait a minute.' });
    if (room.pinFails.length >= ROOM_PIN_TRIES) return send(ws, { t: 'adminNo', msg: 'Too many wrong tries in this game. Wait ten minutes.' });
    if (!pinMatches(m.pin)) {
      room.pinFails.push(now); me.pinFails = (me.pinFails || 0) + 1;
      if (me.pinFails >= PIN_TRIES) { me.pinFails = 0; me.pinLockUntil = now + PIN_LOCK_MS; }
      return send(ws, { t: 'adminNo', msg: 'Wrong PIN.' });
    }
    me.admin = true; me.pinFails = 0;
    changed(room);                         // the phone gets its admin state first, then the go-ahead
    return send(ws, { t: 'adminOk' });
  }
  if (m.t === 'adminOff' && me) { me.admin = false; return changed(room); }
  if (admin && m.t.startsWith('a_')) return adminAction(ws, room, me, m);

  if (m.t === 'leave' && me) {
    removePlayer(room, me, false, 'left');
    return changed(room);
  }

  /* ---- the lobby ---- */
  if (!g) {
    if (m.t === 'team' && me) {
      const id = Number(m.team);
      if (!room.teams.some(t => t.id === id)) return;
      me.team = id; me.joinedAt = Date.now();
      return changed(room);
    }
    if (m.t === 'rename' && (boss || (me && me.team === Number(m.team)))) {
      const team = room.teams[Number(m.team)], name = clean(m.name, 18);
      if (team && name) { team.name = name; changed(room); }
      return;
    }
    if (!boss) return;
    if (m.t === 'set') {
      const key = String(m.key);
      if (!Rules.okSetting(key, m.value)) return;   // "Play to" takes any whole number in range; the rest are fixed choices
      room.settings[key] = m.value;
      return changed(room);
    }
    if (m.t === 'shuffle') {
      const ps = shuffle([...room.players.values()]);
      ps.forEach((p, i) => { p.team = i % 2; p.joinedAt = Date.now() + i; });
      fx(room, 'shuffle');
      return changed(room);
    }
    if (m.t === 'kick') {
      const p = room.players.get(String(m.id));
      if (p) { removePlayer(room, p, false); changed(room); }
      return;
    }
    if (m.t === 'start') {
      const err = canStart(room);
      if (err) return send(ws, { t: 'nope', why: 'start', msg: err });
      startGame(room);
      return changed(room);
    }
    return;
  }

  /* ---- in a game ---- */
  const r = g.round, role = me ? roleOf(room, g, me) : '';
  if (m.t === 'pick' && g.phase === 'pick' && role === 'psychic') {
    const i = Number(m.i);
    if (!Number.isInteger(i) || i < 0 || i >= r.options.length) return;
    pickCard(room, i);
    return changed(room);
  }
  if (m.t === 'clue' && g.phase === 'clue' && role === 'psychic') {
    const text = clean(m.text, Rules.CLUE_MAX);
    if (!text && !m.spoken) return send(ws, { t: 'nope', why: 'clue', msg: 'Type your clue, or tap “I said it out loud”.' });
    giveClue(room, text, m.spoken);
    return changed(room);
  }
  if (g.phase === 'guess' && role === 'guesser') {
    if (m.t === 'dial') {
      r.dial = Rules.clampDial(m.v);
      room.touched = Date.now();
      const out = JSON.stringify({ t: 'dial', v: r.dial, by: me.id });
      for (const tv of room.tvs) if (tv.readyState === 1) tv.send(out);
      for (const p of room.players.values()) if (p.ws && p.ws !== ws && p.ws.readyState === 1) p.ws.send(out);
      if (r.lockAt) { r.lockAt = 0; r.lockBy = ''; clearTimer(room); fx(room, 'unlock'); return changed(room); }   // moving the dial calls off the countdown
      if (m.end) scheduleBackup(room);
      return;
    }
    if (m.t === 'lock' && !r.lockAt) {
      if (m.v != null) r.dial = Rules.clampDial(m.v);
      r.lockAt = Date.now() + ms(LOCK_MS); r.lockBy = me.name;
      arm(room, ms(LOCK_MS), () => dialLocked(room));
      fx(room, 'lock');
      return changed(room);
    }
    if (m.t === 'unlock' && r.lockAt) { r.lockAt = 0; r.lockBy = ''; clearTimer(room); fx(room, 'unlock'); return changed(room); }
  }
  if (g.phase === 'lr' && role === 'caller') {
    if (m.t === 'side' && (m.v === 'L' || m.v === 'R')) {
      r.lr = m.v; r.lrBy = me.name;
      if (r.lrLockAt) { r.lrLockAt = 0; clearTimer(room); }
      fx(room, 'side');
      return changed(room);
    }
    if (m.t === 'lock' && r.lr && !r.lrLockAt) {
      r.lrLockAt = Date.now() + ms(LOCK_MS); r.lrBy = me.name;
      arm(room, ms(LOCK_MS), () => reveal(room));
      fx(room, 'lock');
      return changed(room);
    }
    if (m.t === 'unlock' && r.lrLockAt) { r.lrLockAt = 0; clearTimer(room); fx(room, 'unlock'); return changed(room); }
  }
  // Once the reveal has played out, anyone can move the game along.
  if (m.t === 'next' && g.phase === 'reveal') {
    if (Date.now() < r.revealedAt + ms(REVEAL_MIN_MS) - 30) return;
    nextRound(room);
    return changed(room);
  }
  if (!boss) return;
  if (m.t === 'pass' && (g.phase === 'pick' || g.phase === 'clue')) { redoRound(room); return changed(room); }   // the Psychic stepped away
  if (m.t === 'nocall' && g.phase === 'lr') { r.lr = ''; return reveal(room); }                                  // nobody on the other team to call it
  if (m.t === 'skip' && g.phase !== 'reveal' && g.phase !== 'over') { skipRound(room); return changed(room); }
  if (m.t === 'again' && g.phase === 'over') { clearTimer(room); room.game = null; return changed(room); }
  if (m.t === 'end') { clearTimer(room); room.game = null; fx(room, 'ended'); return changed(room); }
}

/* --------------------------------------------------------- admin controls */

// Everything the admin panel on a phone can do. The TV that started the room may do these too.
function adminAction(ws, room, me, m) {
  const g = room.game, say = msg => send(ws, { t: 'nope', why: 'admin', msg });
  const target = m.id != null ? room.players.get(String(m.id)) : null;
  const midRound = g && g.phase !== 'over' && g.phase !== 'reveal';

  if (m.t === 'a_kick') {
    if (!target) return;
    removePlayer(room, target, !!m.block);
    fx(room, 'kicked');
    return changed(room);
  }
  if (m.t === 'a_move') {
    if (!target) return;
    const team = Number(m.team);
    if (!room.teams.some(t => t.id === team) || target.team === team) return;
    if (g && g.mode === 'teams' && midRound && g.round.psychic === target.id) return say('Wait until ' + target.name + '’s round is over.');
    target.team = team; target.joinedAt = Date.now();
    return changed(room);
  }
  if (m.t === 'a_host') {
    if (!target) return;
    room.captainId = target.id;
    return changed(room);
  }
  if (m.t === 'a_rename') {
    if (!target) return;
    const name = clean(m.name, 14);
    if (!name) return;
    if ([...room.players.values()].some(p => p !== target && p.name.toLowerCase() === name.toLowerCase())) return say('Someone is already called ' + name + '.');
    target.name = name;
    return changed(room);
  }
  if (m.t === 'a_unblock') {
    const name = String(m.name || '').toLowerCase();
    room.blocked = m.all ? [] : room.blocked.filter(n => n !== name);
    return changed(room);
  }
  if (!g) return;
  if (m.t === 'a_score') {
    const delta = Math.max(-5, Math.min(5, Math.trunc(Number(m.delta)) || 0));
    if (!delta) return;
    if (g.mode === 'coop') {
      g.coop.score = Math.max(0, g.coop.score + delta);
      if (g.phase === 'over') g.verdict = Object.assign({ score: g.coop.score, cards: g.coop.played }, Rules.rating(g.coop.score, room.settings.cards));
    } else {
      const team = Number(m.team);
      if (team !== 0 && team !== 1) return;
      g.scores[team] += delta;
      if (g.phase === 'over') { const top = Math.max(g.scores[0], g.scores[1]); g.winners = [0, 1].filter(id => g.scores[id] === top); }
    }
    return changed(room);
  }
  if (m.t === 'a_pass' && midRound) { redoRound(room); return changed(room); }      // same team, next Psychic, fresh cards
  if (m.t === 'a_skip' && midRound) { skipRound(room); return changed(room); }      // no points, on to the next round
  if (m.t === 'a_reveal' && (g.phase === 'guess' || g.phase === 'lr')) return reveal(room);   // lock everything where it is
}

// Take a player out of the room, mid-game or not. A blocked name can't join this room again.
function removePlayer(room, p, block, why) {
  const g = room.game;
  const wasPsychic = g && g.round && g.round.psychic === p.id && g.phase !== 'over' && g.phase !== 'reveal';
  room.players.delete(p.id);
  if (wasPsychic) redoRound(room, true);
  if (block && !room.blocked.includes(p.name.toLowerCase())) room.blocked.push(p.name.toLowerCase());
  if (p.ws) { send(p.ws, { t: 'left', why: why || 'kicked' }); p.ws.pid = null; p.ws.room = null; }
}

/* ------------------------------------------------------------ housekeeping */

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (now - room.touched > ROOM_IDLE_MS) { clearTimer(room); clearTimeout(room.backupTimer); rooms.delete(code); }
  }
}, 10 * 60 * 1000).unref();

if (require.main === module) server.listen(PORT, () => console.log('Friend Frequency is up on port ' + PORT + ' (build ' + BUILD + ')'));

module.exports = { server, rooms, packRoom, restoreRoom, LOCK_MS, REVEAL_MIN_MS };
