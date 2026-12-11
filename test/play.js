'use strict';
/* Friend Frequency — plays whole games against the real server with pretend phones. Run with: npm test */
process.env.SPEED_UP = '40';
process.env.ADMIN_PIN = '424242';   // a stand-in PIN for the tests; the real one only lives on Render
const WebSocket = require('ws');
const { server, rooms, packRoom } = require('../server');
const Deck = require('../deck');
const Rules = require('../rules');

let pass = 0, fail = 0;
function ok(cond, label) { if (cond) { pass++; } else { fail++; console.log('  FAIL  ' + label); } }
const sleep = n => new Promise(r => setTimeout(r, n));
const all = [];

function client(port) {
  const ws = new WebSocket('ws://localhost:' + port + '/ws');
  const c = { ws, state: null, msgs: [], seat: null, host: null, blob: null, dials: [] };
  ws.on('message', raw => {
    const m = JSON.parse(raw); c.msgs.push(m);
    if (m.t === 'state') c.state = m;
    if (m.t === 'seated') c.seat = m;
    if (m.t === 'hosting') c.host = m;
    if (m.t === 'backup') c.blob = m.blob;
    if (m.t === 'dial') c.dials.push(m.v);
  });
  c.send = m => ws.send(JSON.stringify(m));
  c.open = new Promise(r => ws.on('open', r));
  c.close = () => new Promise(r => { ws.on('close', r); ws.close(); });
  c.last = t => [...c.msgs].reverse().find(m => m.t === t);
  c.count = t => c.msgs.filter(m => m.t === t).length;
  all.push(c);
  return c;
}
async function until(fn, label, max = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < max) { if (fn()) return true; await sleep(8); }
  ok(false, 'timed out waiting for: ' + label); return false;
}
const phase = (c, p) => c.state && c.state.phase === p;

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  async function phone(code, name) { const c = client(port); await c.open; c.send({ t: 'join', code, name }); await until(() => c.seat && c.state, name + ' joins'); return c; }

  /* ---- the rules ---- */
  ok(Rules.points(90, 90) === 4 && Rules.points(94, 90) === 4, 'the middle slice is worth 4, edge included');
  ok(Rules.points(94.1, 90) === 3 && Rules.points(78, 90) === 3, 'the next slices are worth 3');
  ok(Rules.points(77.9, 90) === 2 && Rules.points(110, 90) === 2, 'the outer slices are worth 2');
  ok(Rules.points(110.1, 90) === 0 && Rules.points(0, 180) === 0, 'outside the target is worth nothing');
  ok(Rules.side(100, 60) === 'L' && Rules.side(100, 140) === 'R' && Rules.side(50, 50) === '', 'left and right of the needle');
  ok(Rules.clampDial(-5) === 0 && Rules.clampDial(999) === 180 && Rules.clampDial('x') === 90 && Rules.clampDial(33.333) === 33.3, 'the dial stays on the scale');
  ok(Rules.rating(16, 7).won && !Rules.rating(15, 7).won && Rules.rating(0, 7).title === 'Dead air', 'all-together ratings');
  ok(Rules.rating(23, 10).won && !Rules.rating(22, 10).won, 'ratings stretch for a longer game');

  /* ---- the deck ---- */
  ok(Deck.family.length >= 200, 'family deck has 200+ cards (' + Deck.family.length + ')');
  ok(Deck.afterDark.length >= 60, 'after dark deck has 60+ cards (' + Deck.afterDark.length + ')');
  ok(Deck.family.every(c => c.rating === 'family') && Deck.afterDark.every(c => c.rating === 'dark'), 'cards carry the right rating');
  ok(new Set(Deck.ALL.map(c => c.id)).size === Deck.ALL.length, 'card ids are unique');
  ok(Deck.ALL.every(c => c.left && c.right && c.left !== c.right && c.left.length <= Deck.MAX_END && c.right.length <= Deck.MAX_END), 'every card has two short, different ends');

  /* ---- http ---- */
  const get = p => new Promise(r => require('http').get('http://localhost:' + port + p, res => { let d = ''; res.on('data', x => d += x); res.on('end', () => r({ code: res.statusCode, body: d })); }));
  ok((await get('/health')).body === 'ok', '/health');
  ok(/^[0-9a-f]{12}$/.test((await get('/version')).body), '/version');
  ok((await get('/uptime')).body.startsWith('started'), '/uptime');
  ok((await get('/qr.svg?u=hello')).body.includes('<svg'), '/qr.svg');
  ok((await get('/')).body.includes('data-build='), 'phone page is served');
  ok((await get('/tv')).body.includes('Friend Frequency'), 'tv page is served');
  ok((await get('/?code=ABCD')).code === 200, 'phone page takes a code');
  ok((await get('/deck.js')).code === 404, 'the deck is not downloadable');
  ok((await get('/server.js')).code === 404, 'server code is not downloadable');
  for (const f of ['common.js', 'rules.js', 'style.css', 'icon.svg', 'righteous.woff2', 'outfit-400.woff2', 'outfit-800.woff2']) ok((await get('/' + f)).code === 200, f + ' is served');

  /* ================================================= TV + phones, two teams */
  const tv = client(port); await tv.open; tv.send({ t: 'tv' });
  await until(() => tv.host && tv.state, 'tv gets a room');
  const code = tv.host.code;
  ok(/^[A-Z]{4}$/.test(code), 'room code is four letters');
  ok(tv.state.hostKind === 'tv' && tv.state.tvOn && tv.state.tvAdmin, 'the room knows a TV started it');
  const ph = [];
  for (const n of ['Ana', 'Ben', 'Cam', 'Dee']) ph.push(await phone(code, n));
  const bad = client(port); await bad.open; bad.send({ t: 'join', code: 'QQQQ', name: 'Zed' });
  await until(() => bad.last('nope'), 'wrong code is refused'); ok(bad.last('nope').why === 'noroom', 'wrong code says no room');
  bad.send({ t: 'join', code, name: 'ana' }); await until(() => bad.count('nope') === 2, 'taken name refused');
  ok(bad.last('nope').why === 'taken', 'a name in use is refused');
  bad.send({ t: 'join', code, name: '   ' }); await until(() => bad.count('nope') === 3, 'empty name refused');

  const room = rooms.get(code);
  const byId = id => ph.find(c => c.seat && c.seat.id === id);
  const teamOf = c => room.players.get(c.seat.id).team;
  ok(ph.filter(c => teamOf(c) === 0).length === 2 && ph.filter(c => teamOf(c) === 1).length === 2, 'new players fill the smaller team');
  ok(ph[0].state.you.captain && !ph[1].state.you.captain, 'first in is the host');
  ok(ph[0].state.startError === '', 'two teams of two can start');

  // settings
  ph[1].send({ t: 'set', key: 'target', value: 7 }); await sleep(40);
  ok(room.settings.target === 10, 'only the host changes settings');
  for (const bad of [1, 100, 12.5, '20', -3]) ph[0].send({ t: 'set', key: 'target', value: bad });
  ph[0].send({ t: 'set', key: 'cards', value: 8 }); ph[0].send({ t: 'set', key: 'toString', value: 1 }); await sleep(40);
  ok(room.settings.target === 10 && room.settings.cards === 7, 'a made-up setting is refused');
  ph[0].send({ t: 'set', key: 'target', value: 42 }); await until(() => room.settings.target === 42, 'the host can play to any number');
  ok(ph[0].state.settings.target === 42 && Rules.label('target', 42) === 'First to 42', 'a custom target reaches every screen');
  ph[0].send({ t: 'set', key: 'target', value: 99 }); await until(() => room.settings.target === 99, 'play to 99 is allowed');
  tv.send({ t: 'set', key: 'target', value: 7 }); await until(() => room.settings.target === 7, 'tv changes a setting');
  ph[0].send({ t: 'set', key: 'target', value: 10 }); await until(() => room.settings.target === 10, 'host changes a setting');
  ph[2].send({ t: 'rename', team: teamOf(ph[2]), name: 'The Static' }); await until(() => room.teams[teamOf(ph[2])].name === 'The Static', 'a player renames their team');
  ph[3].send({ t: 'team', team: 0 }); await until(() => teamOf(ph[3]) === 0, 'a player switches team');
  ok(tv.state.startError === '', 'a team of one can start');
  ph[1].send({ t: 'start' }); await sleep(50);
  ok(!room.game, 'only the host starts');
  ph[3].send({ t: 'team', team: 1 }); await until(() => teamOf(ph[3]) === 1 && tv.state.startError === '', 'back to two and two');

  // a second TV that only shows the game
  const watcher = client(port); await watcher.open; watcher.send({ t: 'tv', watch: code });
  await until(() => watcher.state, 'a second screen shows the game by its code');
  ok(watcher.state.tv && !watcher.state.tvAdmin, 'the second screen has no controls');
  watcher.send({ t: 'start' }); await sleep(50); ok(!room.game, 'a screen that only shows the game cannot start it');
  const lost = client(port); await lost.open; lost.send({ t: 'tv', watch: 'QQQQ' });
  await until(() => lost.last('nope'), 'showing a game that does not exist is refused');
  ok(rooms.size === 1, 'looking for a missing game does not create a room');

  ph[0].send({ t: 'start' });
  await until(() => phase(tv, 'pick'), 'the game starts');
  const g = room.game;
  ok(g.mode === 'teams' && g.scores[g.order[0]] === 0 && g.scores[g.order[1]] === 1, 'the team that goes second starts one point up');
  ok(g.round.team === g.order[0] && g.n === 1, 'the first team is up');

  const psy = () => byId(room.game.round.psychic);
  const guessers = () => ph.filter(c => room.players.has(c.seat.id) && teamOf(c) === room.game.round.team && c.seat.id !== room.game.round.psychic);
  const callers = () => ph.filter(c => room.players.has(c.seat.id) && teamOf(c) !== room.game.round.team);

  // Play one round all the way to the reveal. Returns the result the screens were sent.
  async function playRound(o) {
    const r0 = room.game.round, P = psy(), G = guessers()[0], n = room.game.n;
    await until(() => phase(P, 'pick') && P.state.options, 'psychic sees two cards');
    P.send({ t: 'pick', i: o.pick || 0 });
    await until(() => phase(tv, 'clue') && P.state.secret != null, 'card picked');
    room.game.round.target = o.target;
    P.send({ t: 'clue', text: o.clue || 'clue ' + n });
    await until(() => phase(G, 'guess'), 'clue given');
    G.send({ t: 'dial', v: o.dial, end: true });
    await until(() => room.game.round.dial === Rules.clampDial(o.dial), 'dial moved');
    G.send({ t: 'lock' });
    if (room.game.mode === 'teams') {
      await until(() => phase(tv, 'lr'), 'dial locks after the countdown');
      const C = callers()[0];
      if (o.lr) { C.send({ t: 'side', v: o.lr }); await until(() => room.game.round.lr === o.lr, 'side called'); C.send({ t: 'lock' }); }
      else tv.send({ t: 'nocall' });
    }
    await until(() => phase(tv, 'reveal') && tv.state.game.n === n, 'reveal');
    await until(() => ph.every(c => !room.players.has(c.seat.id) || phase(c, 'reveal')), 'every phone sees the reveal');
    return { result: tv.state.round.result, round: r0 };
  }
  async function next(by) {
    const n = room.game.n;
    await sleep(140);                                              // the reveal has to play out first
    (by || tv).send({ t: 'next' });
    await until(() => !room.game || room.game.phase === 'over' || room.game.n !== n || room.game.round.result == null, 'on to the next round');
    await sleep(30);
  }

  /* -- round 1, step by step -- */
  const first = g.order[0], second = g.order[1];
  let P = psy(), G = guessers()[0], C = callers()[0];
  ok(P.state.you.role === 'psychic' && G.state.you.role === 'guesser' && C.state.you.role === 'caller', 'everyone knows their part');
  ok(P.state.options && P.state.options.length === 5 && P.state.options.every(c => c.left), 'the psychic is offered five cards');
  ok(new Set(P.state.options.map(c => c.id)).size === 5, 'the five cards are all different');
  P.send({ t: 'pick', i: 5 }); P.send({ t: 'pick', i: -1 }); P.send({ t: 'pick', i: 1.5 }); await sleep(50);
  ok(room.game.phase === 'pick', 'a pick outside the five is ignored');
  G.send({ t: 'pick', i: 0 }); C.send({ t: 'pick', i: 1 }); tv.send({ t: 'pick', i: 0 }); await sleep(50);
  ok(room.game.phase === 'pick', 'only the psychic picks the card');
  const offered = P.state.options.map(c => c.id);
  P.send({ t: 'pick', i: 1 });
  await until(() => phase(P, 'clue') && P.state.secret != null, 'psychic sees the target');
  ok(room.game.round.card === offered[1], 'the chosen card is in play');
  ok([0, 2, 3, 4].every(k => room.pile.slice(-4).includes(offered[k])), 'the other four cards go to the bottom of the pile');
  ok(P.state.secret >= Rules.TARGET_MIN && P.state.secret <= Rules.TARGET_MAX, 'the target is on the dial');
  ok(tv.state.round.card.left && tv.state.round.card.id === offered[1], 'everyone sees the card');
  P.send({ t: 'clue', text: '' }); await until(() => P.last('nope') && P.last('nope').why === 'clue', 'an empty clue is refused');
  G.send({ t: 'clue', text: 'not mine to give' }); await sleep(40); ok(room.game.phase === 'clue', 'only the psychic gives the clue');
  room.game.round.target = 60;
  P.send({ t: 'clue', text: '  A   warm <b>bath</b> ' + 'x'.repeat(80) });
  await until(() => phase(tv, 'guess'), 'the clue goes out');
  ok(tv.state.round.clue.length === Rules.CLUE_MAX && !/[<>]/.test(tv.state.round.clue) && tv.state.round.clue.startsWith('A warm b bath'), 'the clue is tidied and cut to length');
  // who may turn the dial
  P.send({ t: 'dial', v: 10 }); C.send({ t: 'dial', v: 10 }); tv.send({ t: 'dial', v: 10 }); await sleep(50);
  ok(room.game.round.dial === 90, 'only the guessing team turns the dial');
  const before = { tv: tv.dials.length, p: P.dials.length, c: C.dials.length, g: G.dials.length };
  G.send({ t: 'dial', v: 71.26 });
  await until(() => tv.dials.length > before.tv && P.dials.length > before.p && C.dials.length > before.c, 'the needle moves on every screen');
  ok(tv.dials[tv.dials.length - 1] === 71.3 && G.dials.length === before.g, 'the move is rounded and not echoed to the hand that made it');
  G.send({ t: 'dial', v: 4000 }); await until(() => room.game.round.dial === 180, 'the dial stops at the end');
  // locking in
  C.send({ t: 'lock' }); P.send({ t: 'lock' }); await sleep(40); ok(!room.game.round.lockAt, 'only a guesser locks the dial');
  G.send({ t: 'dial', v: 72 }); G.send({ t: 'lock' });
  await until(() => tv.state.round.lockAt > 0, 'the countdown starts');
  ok(tv.state.round.lockBy === G.seat.name, 'the screens say who is locking in');
  G.send({ t: 'dial', v: 70 });
  await until(() => tv.state.round.lockAt === 0, 'moving the dial calls off the countdown');
  await sleep(120); ok(room.game.phase === 'guess', 'a called-off countdown does not lock');
  G.send({ t: 'lock' }); await until(() => tv.state.round.lockAt > 0, 'countdown again');
  G.send({ t: 'unlock' }); await until(() => tv.state.round.lockAt === 0, 'a teammate can call it off');
  G.send({ t: 'lock' });
  await until(() => phase(tv, 'lr'), 'the dial locks');
  ok(room.game.round.dial === 70, 'the dial is where the team left it');
  G.send({ t: 'dial', v: 20 }); await sleep(40); ok(room.game.round.dial === 70, 'a locked dial does not move');
  // left or right
  G.send({ t: 'side', v: 'L' }); P.send({ t: 'side', v: 'L' }); await sleep(40); ok(room.game.round.lr === '', 'only the other team calls left or right');
  C.send({ t: 'lock' }); await sleep(40); ok(!room.game.round.lrLockAt, 'no locking before a side is called');
  C.send({ t: 'side', v: 'X' }); await sleep(30); ok(room.game.round.lr === '', 'only left or right');
  C.send({ t: 'side', v: 'R' }); await until(() => tv.state.round.lr === 'R', 'the call shows on every screen');
  C.send({ t: 'side', v: 'L' }); await until(() => tv.state.round.lr === 'L', 'the call can change');
  C.send({ t: 'lock' });
  await until(() => phase(tv, 'reveal'), 'the reveal');
  let res = tv.state.round.result;
  ok(res.target === 60 && res.dial === 70 && res.off === 10 && res.pts === 3 && !res.bull, 'ten degrees off scores 3');
  ok(res.lr === 'L' && res.lrOk, 'the target was left of the needle: the call was right');
  ok(room.game.scores[first] === 3 && room.game.scores[second] === 2, 'both teams scored');
  ok(res.next === 'turn', 'the other team is up next');
  ok(P.state.round.result.target === 60 && C.state.round.result.target === 60, 'now everyone sees the target');
  G.send({ t: 'next' }); await sleep(40); ok(room.game.n === 1, 'the reveal plays out before anyone can move on');
  await next(C);
  ok(room.game.n === 2 && room.game.round.team === second && room.game.phase === 'pick', 'any player can move on, and the turn passes');
  ok(room.game.round.psychic !== P.seat.id, 'a new psychic');

  /* -- a bullseye shuts the other team out; behind + bullseye = go again -- */
  // second team (2 points) is behind the first (3): a bullseye puts them at 6, ahead, so no extra turn
  let out = await playRound({ target: 100, dial: 103, lr: 'L' });
  ok(out.result.pts === 4 && out.result.bull && !out.result.lrOk, 'a bullseye scores 4 and the left/right call scores nothing');
  ok(room.game.scores[second] === 6 && room.game.scores[first] === 3 && out.result.next === 'turn', 'ahead after a bullseye: no extra turn');
  await next();
  ok(room.game.round.team === first, 'first team again');
  // first team (3) bullseyes to 7, now ahead: no extra turn
  out = await playRound({ target: 20, dial: 20, lr: 'R' });
  ok(out.result.off === 0 && out.result.pts === 4 && room.game.scores[first] === 7, 'dead on');
  await next();
  // second team (6) bullseyes... to 10 would end it. Miss instead, with a wrong call.
  out = await playRound({ target: 150, dial: 40, lr: 'L' });
  ok(out.result.pts === 0 && !out.result.lrOk && out.result.lr === 'L', 'a miss scores nothing, and a wrong call scores nothing');
  ok(room.game.scores[second] === 6 && room.game.scores[first] === 7, 'scores unchanged');
  await next();
  // first team misses, second team calls it right: 7 v 7
  out = await playRound({ target: 30, dial: 120, lr: 'L' });
  ok(out.result.pts === 0 && out.result.lrOk && room.game.scores[second] === 7, 'the call scores on a miss');
  await next();
  ok(room.game.round.team === second, 'second team is up');
  // make the second team trail, then bullseye: catch-up rule
  room.game.scores[second] = 1;
  const psyBefore = room.game.round.psychic;
  out = await playRound({ target: 90, dial: 90.5, lr: '' });
  ok(out.result.bull && room.game.scores[second] === 5 && out.result.next === 'again', 'a bullseye while still behind earns another turn');
  ok(out.result.lr === '' && !out.result.lrOk, 'no call, no point');
  await next();
  ok(room.game.round.team === second && room.game.round.psychic !== psyBefore, 'same team again, with a different psychic');

  /* -- history and secrecy so far -- */
  ok(tv.state.history.length === 6 && tv.state.history[0].clue.startsWith('A warm') && tv.state.history[0].pts === 3, 'the screens keep the story of the game');

  /* -- late joiner, leaving, and the psychic walking out -- */
  const late = await phone(code, 'Eve'); ph.push(late);
  ok(room.players.get(late.seat.id).stats && late.state.you.role, 'a late joiner is dealt in');
  const pid = room.game.round.psychic, PP = psy();
  PP.send({ t: 'leave' });
  await until(() => !room.players.has(pid), 'the psychic leaves mid-round');
  ok(room.game.phase === 'pick' && room.game.round.psychic && room.game.round.psychic !== pid && room.game.round.team === second, 'their team gets a new psychic and fresh cards');
  ok(PP.last('left'), 'the phone is told it left');
  const back = await phone(code, PP.seat.name); ph[ph.indexOf(PP)] = back;
  room.players.get(back.seat.id).team = second;
  await sleep(30);

  /* -- the host's tools -- */
  const pNow = room.game.round.psychic;
  guessers()[0].send({ t: 'pass' }); await sleep(40);
  if (room.captainId !== guessers()[0].seat.id) ok(room.game.round.psychic === pNow, 'only the host passes the psychic role');
  tv.send({ t: 'pass' }); await until(() => room.game.round.psychic !== pNow, 'the host passes the role to a teammate');
  ok(room.game.round.team === second && room.game.n === 7, 'same team, same round number');
  tv.send({ t: 'skip' }); await until(() => room.game.round.team === first, 'the host skips a stuck round');
  ok(room.game.n === 7 && room.game.history.length === 6, 'a skipped round scores nothing');

  /* -- admin PIN -- */
  const A = ph.find(c => room.players.has(c.seat.id) && c.seat.id !== room.captainId && c.seat.id !== room.game.round.psychic);
  A.send({ t: 'a_score', team: first, delta: 5 }); await sleep(40);
  ok(room.game.scores[first] === 7, 'admin actions need the PIN');
  A.send({ t: 'adminPin', pin: '0000' }); await until(() => A.last('adminNo'), 'wrong PIN refused');
  ok(!room.players.get(A.seat.id).admin, 'a wrong PIN unlocks nothing');
  A.send({ t: 'adminPin', pin: '424242' }); await until(() => A.last('adminOk'), 'right PIN accepted');
  ok(A.state.you.admin && A.state.adminReady, 'the admin phone is told');
  ok(ph.filter(c => c !== A).every(c => !c.state.you.admin), 'nobody else is');
  A.send({ t: 'a_score', team: first, delta: 1 }); await until(() => room.game.scores[first] === 8, 'admin adjusts a score');
  A.send({ t: 'a_score', team: first, delta: -1 }); await until(() => room.game.scores[first] === 7, 'and back');
  const victim = psy();
  A.send({ t: 'a_move', id: victim.seat.id, team: second }); await until(() => A.count('nope') > 0, 'the psychic cannot be moved mid-round');
  A.send({ t: 'a_kick', id: victim.seat.id, block: true });
  await until(() => !room.players.has(victim.seat.id), 'admin kicks the psychic');
  ok(room.game.round.psychic !== victim.seat.id && room.game.phase === 'pick', 'the round is re-dealt');
  const again = client(port); await again.open; again.send({ t: 'join', code, name: victim.seat.name });
  await until(() => again.last('nope'), 'a blocked name stays out'); ok(again.last('nope').why === 'blocked', 'blocked');
  A.send({ t: 'a_unblock', name: victim.seat.name.toLowerCase() }); await until(() => room.blocked.length === 0, 'unblock');
  const v2 = await phone(code, victim.seat.name); ph[ph.indexOf(victim)] = v2;
  room.players.get(v2.seat.id).team = first; await sleep(30);
  A.send({ t: 'adminOff' }); await until(() => !A.state.you.admin, 'admin locks again');

  /* -- restart: the TV hands the room back -- */
  await until(() => tv.blob, 'the tv holds a backup');
  await until(() => ph.every(c => !room.players.has(c.seat.id) || c.blob), 'every phone holds one too');
  const snap = { n: room.game.n, scores: JSON.stringify(room.game.scores), team: room.game.round.team, players: room.players.size };
  const blobNow = packRoom(room);
  rooms.delete(code);
  for (const c of [tv, watcher, ...ph]) c.ws.terminate();
  await sleep(60);
  const liar = client(port); await liar.open; liar.send({ t: 'tv', code, token: 'not-the-token', blob: blobNow });
  await until(() => liar.host, 'a stranger with the blob');
  ok(liar.host.code !== code && !rooms.has(code), 'a copied backup without the token restores nothing');
  const tv2 = client(port); await tv2.open; tv2.send({ t: 'tv', code, token: tv.host.token, blob: blobNow.slice(0, -6) + 'AAAAAA' });
  await until(() => tv2.host, 'a damaged blob'); ok(tv2.host.code !== code, 'a damaged backup is refused');
  const tv3 = client(port); await tv3.open; tv3.send({ t: 'tv', code, token: tv.host.token, blob: blobNow });
  await until(() => tv3.host && tv3.state, 'the tv restores the room');
  ok(tv3.host.code === code && rooms.has(code), 'same code after the restart');
  const room2 = rooms.get(code);
  ok(room2.game.n === snap.n && JSON.stringify(room2.game.scores) === snap.scores && room2.game.round.team === snap.team && room2.players.size === snap.players, 'the game is where it was');
  const seats = ph.filter(c => room2.players.has(c.seat.id)).map(c => c.seat);
  const ph2 = [];
  for (const s of seats) { const c = client(port); await c.open; c.send({ t: 'rejoin', code, id: s.id, token: s.token }); await until(() => c.seat && c.state, s.name + ' rejoins'); ph2.push(c); }
  ok(ph2.every(c => c.state.phase === room2.game.phase), 'every phone is back in');

  /* -- play it out: first to 10, a tie, and sudden death -- */
  {
    const R = room2, byId2 = id => ph2.find(c => c.seat.id === id);
    const t2 = c => R.players.get(c.seat.id).team;
    async function round(o) {
      const n = R.game.n, r = R.game.round, Pc = byId2(r.psychic), Gc = ph2.find(c => t2(c) === r.team && c.seat.id !== r.psychic), Cc = ph2.find(c => t2(c) !== r.team);
      await until(() => phase(Pc, 'pick') && Pc.state.options, 'psychic has cards');
      Pc.send({ t: 'pick', i: 0 }); await until(() => R.game.phase === 'clue', 'picked');
      R.game.round.target = o.target;
      Pc.send({ t: 'clue', spoken: true }); await until(() => phase(Gc, 'guess'), 'spoken clue');
      ok(tv3.state.round.spoken && tv3.state.round.clue === '', 'a spoken clue is marked as spoken');
      Gc.send({ t: 'lock', v: o.dial }); await until(() => R.game.phase === 'lr', 'locked');
      if (o.lr) { Cc.send({ t: 'side', v: o.lr }); await until(() => R.game.round.lr === o.lr, 'call'); Cc.send({ t: 'lock' }); } else tv3.send({ t: 'nocall' });
      await until(() => phase(tv3, 'reveal') && tv3.state.game.n === n, 'reveal');
      const result = tv3.state.round.result;
      await sleep(140); tv3.send({ t: 'next' });
      await until(() => R.game.phase === 'over' || R.game.n !== n, 'next');
      await sleep(30);
      return result;
    }
    const up = R.game.round.team, dn = up === 0 ? 1 : 0;
    R.game.scores[up] = 7; R.game.scores[dn] = 9;
    let r1 = await round({ target: 50, dial: 60, lr: 'L' });          // up: 7+3 = 10, dn: 9+1 = 10
    ok(R.game.scores[up] === 10 && R.game.scores[dn] === 10, 'ten all');
    ok(r1.next === 'sudden' && R.game.phase !== 'over' && tv3.state.game.sudden === 1, 'a tie at the finish goes to sudden death');
    ok(R.game.round.team === dn, 'each team takes a sudden-death turn');
    r1 = await round({ target: 50, dial: 70, lr: 'L' });               // dn: +2 = 12, up: +1 = 11
    ok(r1.next === 'turn' && R.game.phase !== 'over', 'the second team still gets its turn');
    r1 = await round({ target: 50, dial: 70, lr: 'R' });               // up: +2 = 13, dn: wrong call = 12
    ok(r1.next === 'over' && R.game.phase === 'over', 'sudden death is settled');
    ok(JSON.stringify(R.game.winners) === JSON.stringify([up]) && tv3.state.winners[0] === up, 'the higher score wins');
    ok(Array.isArray(tv3.state.awards) && tv3.state.awards.length >= 2 && tv3.state.awards.every(a => a.title && a.detail), 'awards are handed out');
    ok(tv3.state.history.length === 9, 'the whole game is on the scoresheet');
    ph2.find(c => c.seat.id !== R.captainId).send({ t: 'again' }); await sleep(40); ok(R.game, 'only the host starts over');
    tv3.send({ t: 'again' }); await until(() => !R.game && phase(tv3, 'lobby'), 'play again goes back to the lobby');
    ok(R.players.size === snap.players, 'play again keeps the table');

    /* -- a straight win, and After Dark cards -- */
    tv3.send({ t: 'set', key: 'rating', value: 'dark' }); tv3.send({ t: 'set', key: 'target', value: 7 });
    await until(() => R.settings.rating === 'dark' && R.settings.target === 7, 'after dark, first to 7');
    tv3.send({ t: 'start' }); await until(() => R.game && R.game.phase === 'pick', 'second game starts');
    const Pd = byId2(R.game.round.psychic);
    await until(() => Pd.state.options, 'options');
    const kinds = Pd.state.options.map(c => Deck.BY_ID.get(c.id).rating).sort().join();
    ok(kinds === 'dark,dark,dark,family,family', 'After Dark offers three spicy cards and two regular ones');
    const starter = R.game.round.team;
    R.game.scores[starter] = 4;
    r1 = await round({ target: 90, dial: 99, lr: 'R' });
    ok(r1.next === 'over' && R.game.phase === 'over' && R.game.winners[0] === starter, 'first to the target wins');
    tv3.send({ t: 'end' }); await until(() => !R.game, 'the host ends the game');
  }

  /* ================================================= one against one */
  {
    const h1 = client(port); await h1.open; h1.send({ t: 'host', name: 'Uno' });
    await until(() => h1.seat && h1.state, 'a one-on-one room');
    const RS = rooms.get(h1.seat.code);
    ok(h1.state.startError !== '', 'one player cannot start teams');
    const h2 = await phone(h1.seat.code, 'Dos');
    await until(() => h1.state.startError === '' && h1.state.count === 2, 'one per team can start');
    ok(RS.players.get(h1.seat.id).team !== RS.players.get(h2.seat.id).team, 'one player on each team');
    h1.send({ t: 'start' }); await until(() => RS.game && RS.game.phase === 'pick', 'one-on-one starts');
    const pair = [h1, h2], whoS = id => pair.find(c => c.seat.id === id);
    async function soloRound(dial, target) {
      const n = RS.game.n, Pc = whoS(RS.game.round.psychic), Oc = pair.find(c => c !== Pc), team = RS.game.round.team;
      await until(() => phase(Pc, 'pick') && Pc.state.options && phase(Oc, 'pick'), 'solo cards');
      ok(Pc.state.round.solo && Oc.state.round.solo, 'the screens know the psychic has no teammates');
      ok(Pc.state.you.role === 'psychic' && Oc.state.you.role === 'guesser', 'the other player turns the dial');
      Pc.send({ t: 'pick', i: 0 }); await until(() => RS.game.phase === 'clue', 'solo pick');
      ok(Pc.state.secret != null && Oc.state.secret == null, 'only the psychic sees the target');
      RS.game.round.target = target;
      Pc.send({ t: 'clue', text: 'solo clue' }); await until(() => phase(Oc, 'guess'), 'solo clue');
      Pc.send({ t: 'dial', v: 10 }); await sleep(40); ok(RS.game.round.dial === 90, 'the psychic cannot turn their own dial');
      Oc.send({ t: 'lock', v: dial });
      await until(() => phase(Oc, 'reveal') && Oc.state.game.n === n, 'no left or right call: straight to the reveal');
      const res = Oc.state.round.result;
      ok(res.lr === '' && !res.lrOk, 'nobody calls left or right');
      await sleep(140); Oc.send({ t: 'next' }); await until(() => RS.game.n !== n || RS.game.phase === 'over', 'solo next');
      await sleep(30);
      return { res, team };
    }
    const before = { 0: RS.game.scores[0], 1: RS.game.scores[1] };
    const s1 = await soloRound(100, 100);
    ok(s1.res.pts === 4 && RS.game.scores[s1.team] === before[s1.team] + 4, 'the points go to the psychic’s team');
    ok(RS.game.scores[s1.team === 0 ? 1 : 0] === before[s1.team === 0 ? 1 : 0], 'the team that turned the dial scores nothing');
    const s2 = await soloRound(30, 90);
    ok(s2.team !== s1.team && s2.res.pts === 0, 'then the other player is the psychic');
    h1.send({ t: 'end' }); await until(() => !RS.game, 'end one-on-one');
  }

  /* ================================================= phones only, all together */
  const h = client(port); await h.open; h.send({ t: 'host', name: '' });
  await until(() => h.last('nope'), 'hosting needs a name');
  h.send({ t: 'host', name: 'Hal' });
  await until(() => h.seat && h.state, 'a phone starts a room with no TV');
  const code2 = h.seat.code, R2 = rooms.get(code2);
  ok(code2 !== code && R2.hostKind === 'phone' && h.state.hostKind === 'phone' && !h.state.tvOn, 'a phones-only room');
  ok(h.state.you.captain, 'the phone that started it is the host');
  h.send({ t: 'set', key: 'mode', value: 'coop' }); await until(() => R2.settings.mode === 'coop', 'all together');
  ok(h.state.startError !== '', 'one player is not enough');
  const i = await phone(code2, 'Ida');
  await until(() => h.state.startError === '', 'two can play all together');
  h.send({ t: 'set', key: 'cards', value: 5 }); await until(() => R2.settings.cards === 5, 'five cards');
  h.send({ t: 'start' }); await until(() => phase(h, 'pick') && phase(i, 'pick'), 'co-op starts');
  ok(R2.game.mode === 'coop' && R2.game.coop.cards === 5, 'a five-card game');
  const two = [h, i], who = id => two.find(c => c.seat.id === id);
  async function coopRound(o) {
    const n = R2.game.n, Pc = who(R2.game.round.psychic), Gc = two.find(c => c !== Pc);
    await until(() => phase(Pc, 'pick') && Pc.state.options && phase(Gc, 'pick'), 'co-op cards');
    ok(Pc.state.you.role === 'psychic' && Gc.state.you.role === 'guesser', 'one psychic, everyone else guesses');
    Pc.send({ t: 'pick', i: 1 }); await until(() => R2.game.phase === 'clue', 'co-op pick');
    R2.game.round.target = o.target;
    Pc.send({ t: 'clue', text: 'co-op clue' }); await until(() => phase(Gc, 'guess'), 'co-op clue');
    Gc.send({ t: 'lock', v: o.dial });
    await until(() => phase(Gc, 'reveal') && Gc.state.game.n === n, 'co-op goes straight to the reveal');
    const result = Gc.state.round.result;
    await sleep(140); Pc.send({ t: 'next' });
    await until(() => R2.game.phase === 'over' || R2.game.n !== n, 'co-op next');
    await sleep(30);
    return { result, Pc };
  }
  let c1 = await coopRound({ target: 80, dial: 82 });
  ok(c1.result.pts === 3 && c1.result.bonus && R2.game.coop.cards === 6 && R2.game.coop.score === 3, 'dead centre is 3 points and a bonus card');
  ok(c1.result.lr === '' && !c1.result.lrOk, 'no left or right when playing together');
  let c2 = await coopRound({ target: 80, dial: 90 });
  ok(c2.result.pts === 3 && !c2.result.bonus && R2.game.coop.cards === 6, 'a 3 without the bonus');
  ok(c2.Pc !== c1.Pc, 'the psychic role goes around the table');

  /* -- restart with no TV: a phone hands the room back -- */
  await sleep(260);                                               // the sealed copy follows each change by a moment
  ok(h.blob && i.blob, 'both phones hold a backup');
  const snap2 = { n: R2.game.n, score: R2.game.coop.score, cards: R2.game.coop.cards };
  const blob2 = i.blob;
  rooms.delete(code2); h.ws.terminate(); i.ws.terminate(); await sleep(60);
  const stranger = client(port); await stranger.open;
  stranger.send({ t: 'restore', code: code2, id: 'nobody', token: 'nothing', blob: blob2 });
  await until(() => stranger.last('restored'), 'a stranger tries to restore');
  ok(!stranger.last('restored').ok && !rooms.has(code2), 'only someone with a seat can hand a room back');
  const i2 = client(port); await i2.open;
  i2.send({ t: 'rejoin', code: code2, id: i.seat.id, token: i.seat.token });
  await until(() => i2.last('nope') && i2.last('nope').why === 'noroom', 'the room is gone after a restart');
  i2.send({ t: 'restore', code: code2, id: i.seat.id, token: i.seat.token, blob: blob2 });
  await until(() => i2.last('restored'), 'a phone hands the room back');
  ok(i2.last('restored').ok && rooms.has(code2), 'the room is back');
  i2.send({ t: 'rejoin', code: code2, id: i.seat.id, token: i.seat.token }); await until(() => i2.seat && i2.state, 'that phone is seated');
  const h2 = client(port); await h2.open; h2.send({ t: 'rejoin', code: code2, id: h.seat.id, token: h.seat.token }); await until(() => h2.seat && h2.state, 'the other phone is seated');
  const R3 = rooms.get(code2);
  ok(R3.hostKind === 'phone' && R3.game.n === snap2.n && R3.game.coop.score === snap2.score && R3.game.coop.cards === snap2.cards, 'the co-op game is where it was');
  ok(R3.captainId === h.seat.id, 'the host is still the host');
  h2.ws.terminate(); await until(() => R3.captainId === i.seat.id, 'if the host stays away, the job passes on');
  const h3 = client(port); await h3.open; h3.send({ t: 'rejoin', code: code2, id: h.seat.id, token: h.seat.token }); await until(() => h3.seat && h3.state, 'the first host comes back as a player');
  // a TV can put the phones' game on the big screen
  const big = client(port); await big.open; big.send({ t: 'tv', watch: code2 });
  await until(() => big.state && h3.state.tvOn, 'a TV shows the phones’ game');
  ok(!big.blob && !big.state.tvAdmin, 'that TV only shows it');
  {
    const twoB = [h3, i2], whoB = id => twoB.find(c => c.seat.id === id);
    let played = R3.game.coop.played;
    while (R3.game.phase !== 'over') {
      const n = R3.game.n, Pc = whoB(R3.game.round.psychic), Gc = twoB.find(c => c !== Pc);
      await until(() => phase(Pc, 'pick') && Pc.state.options, 'cards');
      Pc.send({ t: 'pick', i: 0 }); await until(() => R3.game.phase === 'clue', 'pick');
      R3.game.round.target = 100;
      Pc.send({ t: 'clue', text: 'again' }); await until(() => phase(Gc, 'guess'), 'clue');
      Gc.send({ t: 'lock', v: 112 }); await until(() => phase(big, 'reveal') && big.state.game.n === n, 'reveal on the big screen');
      await sleep(140); Gc.send({ t: 'next' }); await until(() => R3.game.phase === 'over' || R3.game.n !== n, 'next');
      await sleep(30); played++;
      if (played > 12) break;
    }
    ok(R3.game.phase === 'over' && R3.game.coop.played === 6, 'the game ends after the last card, bonus card included');
    await until(() => phase(big, 'over') && big.state.verdict, 'the verdict is in');
    ok(big.state.verdict.score === R3.game.coop.score && big.state.verdict.title && typeof big.state.verdict.won === 'boolean', 'a rating for the night');
    ok(R3.game.coop.score === 3 + 3 + 4 * 3, 'the co-op score adds up');
    i2.send({ t: 'again' }); await until(() => !R3.game, 'the host goes back to the lobby');
  }

  /* ================================================= nobody but the psychic ever saw a target early */
  let leaks = 0, checked = 0;
  for (const c of all) {
    for (const m of c.msgs) {
      if (m.t !== 'state') continue;
      checked++;
      const psychic = m.you && m.round && m.round.psychic === m.you.id;
      if (!psychic && ('secret' in m || 'options' in m)) leaks++;
      if (m.tv && ('secret' in m || 'options' in m)) leaks++;
      if (m.round && 'target' in m.round) leaks++;
      if (m.round && 'options' in m.round) leaks++;
      if (m.round && m.round.result && m.phase !== 'reveal' && m.phase !== 'over') leaks++;
      if (m.phase === 'pick' && 'secret' in m) leaks++;
    }
  }
  ok(checked > 300 && leaks === 0, 'no screen was sent a target before the reveal (' + checked + ' snapshots checked, ' + leaks + ' leaks)');

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  server.close(); for (const c of all) try { c.ws.terminate(); } catch (e) { /* closed */ }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
