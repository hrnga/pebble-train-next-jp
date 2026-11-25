/**
 * 方面（上段・下段）の割り当て（v2.7）
 * 差分仕様書 5 章（Q6 / Q8）
 *
 * 画面は 2 段（上段 = row 0、下段 = row 1）。駅ごとに、どの方面をどの段に出すかを持つ。
 *
 * マーカー（UP_MARK / DOWN_MARK の値）:
 *   0 = ⬆  1 = ⬇  2 = ↺ 内回り  3 = ↻ 外回り
 *
 * 規則:
 *   - 内回り/外回り（InnerLoop/OuterLoop）はマーカーが方面に固定される（段を入れ替えても ↺/↻ のまま）
 *   - それ以外は段に追従する（上段 = ⬆、下段 = ⬇）
 *   - 既定の段: Inbound → 上段、Outbound → 下段、InnerLoop → 上段、OuterLoop → 下段。
 *     これで決まらない ID は、見つかった順に上段・下段とする。
 *   - 2 方面を超える駅は、登録時に 2 つ選ぶ（needsChoice）
 *   - 1 方面だけの駅は、もう一方の段が null（画面は灰色「なし」）
 */

'use strict';

/* global module, require */

var cfg = require('./odptConfig');

var MARK_UP    = 0;
var MARK_DOWN  = 1;
var MARK_INNER = 2;
var MARK_OUTER = 3;

function endsWith(s, tail) {
  s = String(s);
  return s.length >= tail.length && s.substring(s.length - tail.length).toLowerCase() === tail.toLowerCase();
}

/** 方面 ID の種別: 'in' | 'out' | 'inner' | 'outer' | null */
function kindOf(id) {
  if (!id) { return null; }
  if (id === cfg.DIRECTION_UP         || endsWith(id, 'Inbound'))   { return 'in'; }
  if (id === cfg.DIRECTION_DOWN       || endsWith(id, 'Outbound'))  { return 'out'; }
  if (id === cfg.DIRECTION_INNER_LOOP || endsWith(id, 'InnerLoop')) { return 'inner'; }
  if (id === cfg.DIRECTION_OUTER_LOOP || endsWith(id, 'OuterLoop')) { return 'outer'; }
  return null;
}

/** 方面 ID と段（0/1）からマーカーを決める */
function markFor(id, row) {
  var k = kindOf(id);
  if (k === 'inner') { return MARK_INNER; }
  if (k === 'outer') { return MARK_OUTER; }
  return row === 1 ? MARK_DOWN : MARK_UP;
}

/** 段の希望: 0 = 上段、1 = 下段、null = 指定なし */
function preferredRow(id) {
  var k = kindOf(id);
  if (k === 'in' || k === 'inner')  { return 0; }
  if (k === 'out' || k === 'outer') { return 1; }
  return null;
}

/**
 * 方面 ID の一覧から、2 段への既定の割り当てを作る。
 * @param {string[]} ids 時刻表で見つかった方面 ID（重複なし）
 * @returns {{dirs:Array, needsChoice:boolean, candidates:string[]}}
 *   dirs = [row0, row1]。各要素は {id, mark} か null
 */
function assign(ids) {
  var list = [];
  for (var i = 0; i < ids.length; i++) {
    if (ids[i] && list.indexOf(ids[i]) < 0) { list.push(ids[i]); }
  }
  var needsChoice = list.length > 2;
  var pick = list.slice(0, 2);
  var rows = [null, null];

  /* 希望の段がある方面を先に置く */
  var rest = [];
  for (var a = 0; a < pick.length; a++) {
    var pr = preferredRow(pick[a]);
    if (pr !== null && rows[pr] === null) { rows[pr] = pick[a]; } else { rest.push(pick[a]); }
  }
  /* 残りは空いている段へ、見つかった順に */
  for (var b = 0; b < rest.length; b++) {
    var r = (rows[0] === null) ? 0 : 1;
    if (rows[r] !== null) { r = 1 - r; }
    rows[r] = rest[b];
  }

  var dirs = [null, null];
  for (var r2 = 0; r2 < 2; r2++) {
    if (rows[r2]) { dirs[r2] = { id: rows[r2], mark: markFor(rows[r2], r2) }; }
  }
  return { dirs: dirs, needsChoice: needsChoice, candidates: list };
}

/** 2 段の入れ替え（マーカーを再計算する） */
function swap(dirs) {
  var a = dirs && dirs[1] ? { id: dirs[1].id, mark: markFor(dirs[1].id, 0) } : null;
  var b = dirs && dirs[0] ? { id: dirs[0].id, mark: markFor(dirs[0].id, 1) } : null;
  return [a, b];
}

/** 選んだ 2 方面（順序 = 上段・下段）から dirs を作る（2 方面を超える駅の選択用） */
function fromChoice(idRow0, idRow1) {
  return [
    idRow0 ? { id: idRow0, mark: markFor(idRow0, 0) } : null,
    idRow1 ? { id: idRow1, mark: markFor(idRow1, 1) } : null,
  ];
}

module.exports = {
  MARK_UP: MARK_UP, MARK_DOWN: MARK_DOWN, MARK_INNER: MARK_INNER, MARK_OUTER: MARK_OUTER,
  kindOf: kindOf, markFor: markFor, assign: assign, swap: swap, fromChoice: fromChoice,
};
