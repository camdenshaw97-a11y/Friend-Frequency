/* Friend Frequency — the rules both the server and the screens need to agree on. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Rules = make();
})(this, function () {
  'use strict';

  // The dial runs from 0 (all the way left) to 180 (all the way right), in degrees.
  // The target is five slices side by side: 2, 3, 4, 3, 2. Each slice is 8 degrees wide.
  var ZONES = [{ pts: 4, half: 4 }, { pts: 3, half: 12 }, { pts: 2, half: 20 }];
  var DIAL_MIN = 0, DIAL_MAX = 180, DIAL_START = 90;
  var TARGET_MIN = 6, TARGET_MAX = 174;       // the middle slice is always fully on the dial

  function clampDial(v) {
    v = Number(v);
    if (!isFinite(v)) return DIAL_START;
    return Math.round(Math.max(DIAL_MIN, Math.min(DIAL_MAX, v)) * 10) / 10;
  }
  // Points for where the needle stopped. On the line between two slices you get the better one.
  function points(dial, target) {
    var d = Math.abs(dial - target);
    for (var i = 0; i < ZONES.length; i++) if (d <= ZONES[i].half + 1e-9) return ZONES[i].pts;
    return 0;
  }
  // Which side of the needle the middle of the target is on: 'L', 'R', or '' when the needle is dead on it.
  function side(dial, target) { return target < dial ? 'L' : target > dial ? 'R' : ''; }

  var TEAMS = [
    { id: 0, name: 'Team AM', color: '#2FD9A6', ink: '#06281E' },
    { id: 1, name: 'Team FM', color: '#5B76FF', ink: '#FFFFFF' }
  ];
  var CREW = { id: 0, name: 'The Crew', color: '#FFC93C', ink: '#2B1E00' };

  var CHOICES = {
    mode: ['teams', 'coop'],
    rating: ['family', 'dark'],
    target: [7, 10, 15],
    cards: [5, 7, 10]
  };
  var LABELS = {
    mode: { teams: 'Two teams', coop: 'All together' },
    rating: { family: 'Family-friendly', dark: 'After Dark' },
    target: function (v) { return 'First to ' + v; },
    cards: function (v) { return v + ' cards'; }
  };
  var TITLES = { mode: 'Game', rating: 'Cards', target: 'Play to', cards: 'Length' };
  var DEFAULTS = { mode: 'teams', rating: 'family', target: 10, cards: 7 };
  // "Play to" can also be any whole number in this range, typed in by the host.
  var PLAY_TO_MIN = 2, PLAY_TO_MAX = 99;
  function okSetting(key, v) {
    if (!Object.prototype.hasOwnProperty.call(CHOICES, key)) return false;
    if (key === 'target') return typeof v === 'number' && v % 1 === 0 && v >= PLAY_TO_MIN && v <= PLAY_TO_MAX;
    return CHOICES[key].indexOf(v) >= 0;
  }
  function label(key, v) { var l = LABELS[key]; return typeof l === 'function' ? l(v) : (l[v] || String(v)); }

  // How an all-together game went. The scale is set for a 7-card game and stretches for 5 or 10.
  var RATINGS = [
    [0, 'Dead air'], [4, 'Mostly static'], [7, 'Picking up a signal'], [10, 'A local station'],
    [13, 'Coming in clear'], [16, 'On the same frequency'], [19, 'Crystal clear'],
    [22, 'Mind readers'], [25, 'One brain, many bodies']
  ];
  var WIN_AT = 16;
  function rating(score, cards) {
    var s = score * 7 / (cards || 7), out = RATINGS[0][1];
    for (var i = 0; i < RATINGS.length; i++) if (s >= RATINGS[i][0]) out = RATINGS[i][1];
    return { title: out, won: s >= WIN_AT };
  }

  return {
    ZONES: ZONES, DIAL_MIN: DIAL_MIN, DIAL_MAX: DIAL_MAX, DIAL_START: DIAL_START, TARGET_MIN: TARGET_MIN, TARGET_MAX: TARGET_MAX,
    clampDial: clampDial, points: points, side: side,
    TEAMS: TEAMS, CREW: CREW, CHOICES: CHOICES, DEFAULTS: DEFAULTS, PLAY_TO_MIN: PLAY_TO_MIN, PLAY_TO_MAX: PLAY_TO_MAX, okSetting: okSetting, TITLES: TITLES, label: label,
    RATINGS: RATINGS, rating: rating,
    MAX_PLAYERS: 20, MIN_TEAM: 1, MIN_COOP: 2, CLUE_MAX: 60
  };
});
