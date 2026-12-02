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
 *
 * v3.3（差分仕様書 v3.3 4 章・5 章）:
 *   - dirs の各要素は {id, mark, o, dn?, dnEn?, dnSet?}。o = 登録時の段（0/1。必須）。
 *     入れ替えても o は方面と一緒に動く。「元に戻す」は o の順に並べ直す（defaultOf）。
 *   - o のない駅（v0.3.2 以前）は migrateDirs で 1 回だけ o を付ける。
 *   - 方面名 dn / dnEn は「方面」を除いた名前。dnSet = 利用者が書き換えた。
 *
 * ⚠️ ここの関数は configPage.js が String(fn) で設定ページ（WebView）へ前置きする。
 *    外部変数に依存しない（定数 MARK_* と cfg・kindOf などの前置き済みの関数だけを使う）。ES5 のみ。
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
    if (rows[r2]) { dirs[r2] = { id: rows[r2], mark: markFor(rows[r2], r2), o: r2 }; }
  }
  return { dirs: dirs, needsChoice: needsChoice, candidates: list };
}

/** 方面の要素を段 row に置いた写し（id・o・方面名はそのまま、マーカーだけ段から計算し直す） */
function placeDir(d, row) {
  if (!d) { return null; }
  var c = {};
  for (var k in d) { if (Object.prototype.hasOwnProperty.call(d, k)) { c[k] = d[k]; } }
  c.mark = markFor(d.id, row);
  return c;
}

/** 2 段の入れ替え（マーカーを再計算する。o・方面名は方面と一緒に動く） */
function swap(dirs) {
  return [placeDir(dirs && dirs[1], 0), placeDir(dirs && dirs[0], 1)];
}

/** 選んだ 2 方面（順序 = 上段・下段）から dirs を作る（2 方面を超える駅の選択用。選んだ並びが登録時の並び） */
function fromChoice(idRow0, idRow1) {
  return [
    idRow0 ? { id: idRow0, mark: markFor(idRow0, 0), o: 0 } : null,
    idRow1 ? { id: idRow1, mark: markFor(idRow1, 1), o: 1 } : null,
  ];
}

/** 登録時の並び（o の順）に戻した dirs。「元に戻す」（v3.3） */
function defaultOf(dirs) {
  var out = [null, null];
  for (var i = 0; i < 2; i++) {
    var d = dirs && dirs[i];
    if (!d) { continue; }
    var r = (d.o === 0 || d.o === 1) ? d.o : i;
    if (out[r]) { r = 1 - r; }   /* 壊れたデータでも方面を落とさない */
    out[r] = placeDir(d, r);
  }
  return out;
}

/** 登録時の並びのままか（「元に戻す」を押せないとき true） */
function isDefault(dirs) {
  for (var i = 0; i < 2; i++) {
    var d = dirs && dirs[i];
    if (d && d.o !== i) { return false; }
  }
  return true;
}

/**
 * o のない駅（v0.3.2 以前）に o を付ける（v3.3 4.3）。付けたら true。
 * 上り／下り／内回り／外回りだけの駅は登録時の規則（assign）で、それ以外は今の並びを登録時の並びとみなす。
 */
function migrateDirs(st) {
  if (!st || !st.dirs || st.dirs.length !== 2) { return false; }
  var need = false, ids = [], known = true;
  for (var i = 0; i < 2; i++) {
    var d = st.dirs[i];
    if (!d) { continue; }
    if (d.o !== 0 && d.o !== 1) { need = true; }
    ids.push(d.id);
    if (kindOf(d.id) === null) { known = false; }
  }
  if (!need) { return false; }
  var rowOf = {};
  if (known && ids.length > 0) {
    var a = assign(ids).dirs;
    for (var r = 0; r < 2; r++) { if (a[r]) { rowOf[a[r].id] = r; } }
  }
  for (var j = 0; j < 2; j++) {
    var e = st.dirs[j];
    if (e) { e.o = (rowOf[e.id] === 0 || rowOf[e.id] === 1) ? rowOf[e.id] : j; }
  }
  if (st.dirs[0] && st.dirs[1] && st.dirs[0].o === st.dirs[1].o) { st.dirs[0].o = 0; st.dirs[1].o = 1; }
  return true;
}

/* ================================================================
 * 方面名（v3.3 5 章）
 * ================================================================ */

/** 方面 ID の一般名（第 3 候補。「方面」は付けない）。知らない ID は null */
function genericDirName(id, lang) {
  var t = String(id || '').split(':').pop().split('.').pop();
  var ja = { Inbound: '上り', Outbound: '下り', Northbound: '北行', Southbound: '南行',
             Eastbound: '東行', Westbound: '西行', InnerLoop: '内回り', OuterLoop: '外回り' };
  if (!ja[t]) { return null; }
  return lang === 'en' ? t.replace(/Loop$/, '') : ja[t];
}

/** UTF-8 のバイト数 */
function utf8Len(s) {
  var n = 0;
  s = String(s);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) { n += 1; }
    else if (c < 0x800) { n += 2; }
    else if (c >= 0xD800 && c <= 0xDBFF) { n += 4; i++; }
    else { n += 3; }
  }
  return n;
}

/** UTF-8 で max バイト以内に切る（文字の途中では切らない） */
function cutUtf8(s, max) {
  s = String(s);
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    var c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { ch += s.charAt(i + 1); i++; }
    if (utf8Len(out + ch) > max) { break; }
    out += ch;
  }
  return out;
}

/**
 * 方面名の表記 {long, short}。名前がなければ null。
 * 日本語: 「新宿方面」「新宿」。English: 「for Shinjuku」「Shinjuku」（英語名がなければ日本語名）。
 * 一般名（上り・北行など）は「方面」「for」を付けない。
 */
function dirLabel(d, lang) {
  if (!d) { return null; }
  var en = (lang === 'en');
  var name = (en && d.dnEn) ? d.dnEn : (d.dn || '');
  if (!name) { return null; }
  var gj = { '上り': 1, '下り': 1, '北行': 1, '南行': 1, '東行': 1, '西行': 1, '内回り': 1, '外回り': 1,
             Inbound: 1, Outbound: 1, Northbound: 1, Southbound: 1, Eastbound: 1, Westbound: 1, Inner: 1, Outer: 1 };
  if (gj[name] === 1) { return { long: name, short: name }; }
  return { long: en ? 'for ' + name : name + '方面', short: name };
}

/** 時計へ送る UP_DIR_NAME / DOWN_DIR_NAME（「長い表記\n短い表記」。各 40 バイト以内。なければ空文字） */
function watchDirName(d, lang) {
  var l = dirLabel(d, lang);
  if (!l) { return ''; }
  var sh = cutUtf8(l.short, 40);
  var lo = utf8Len(l.long) <= 40 ? l.long : sh;
  return lo + '\n' + sh;
}

/** 方面名の検査: 文字列で 1〜48 バイト。dnSet は真偽値 */
function validDirName(v) { return typeof v === 'string' && v.length > 0 && utf8Len(v) <= 48; }

/**
 * 路線データ（odpt:Railway の 1 件）から、方面 dirId の終点の駅名 {ja, en} を返す（第 1 候補）。
 * 順方向（ascendingRailDirection）= 最後の駅、逆方向 = 最初の駅。駅の並びがない・自駅が終点なら null。
 */
function terminalOf(railway, dirId, selfId) {
  if (!railway || !dirId) { return null; }
  var order = railway['odpt:stationOrder'];
  if (!order || !order.length) { return null; }
  var asc = railway['odpt:ascendingRailDirection'], desc = railway['odpt:descendingRailDirection'];
  var sorted = order.slice().sort(function(a, b) { return (a['odpt:index'] || 0) - (b['odpt:index'] || 0); });
  var st;
  if (dirId === asc) { st = sorted[sorted.length - 1]; }
  else if (dirId === desc) { st = sorted[0]; }
  else { return null; }
  if (!st || st['odpt:station'] === selfId) { return null; }
  var t = st['odpt:stationTitle'] || {};
  var ja = (typeof t.ja === 'string' && t.ja) ? t.ja : '';
  if (!ja) { return null; }
  return { ja: ja, en: (typeof t.en === 'string') ? t.en : '' };
}

/**
 * 駅時刻表（odpt:StationTimetable の配列）から、方面 dirId で同じ路線内の最も多い行先の駅 ID を返す（第 2 候補）。
 * 自駅は除く。なければ null。
 */
function topDestination(tables, dirId, railwayId, selfId) {
  var pre = 'odpt.Station:' + String(railwayId || '').split(':').pop() + '.';
  var cnt = {}, best = null;
  for (var i = 0; i < (tables || []).length; i++) {
    var tb = tables[i];
    if (!tb || tb['odpt:railDirection'] !== dirId) { continue; }
    var objs = tb['odpt:stationTimetableObject'] || [];
    for (var j = 0; j < objs.length; j++) {
      var ds = objs[j]['odpt:destinationStation'] || [];
      for (var k = 0; k < ds.length; k++) {
        var id = ds[k];
        if (typeof id !== 'string' || id === selfId || id.indexOf(pre) !== 0) { continue; }
        cnt[id] = (cnt[id] || 0) + 1;
        if (best === null || cnt[id] > cnt[best]) { best = id; }
      }
    }
  }
  return best;
}

/** 方面名を自動で作る対象の段（名前がなく、書き換えてもおらず、環状線でない） */
function dirNameRows(dirs) {
  var out = [];
  for (var r = 0; r < 2; r++) {
    var d = dirs && dirs[r];
    if (!d || d.dnSet || d.dn) { continue; }
    var k = kindOf(d.id);
    if (k === 'inner' || k === 'outer') { continue; }
    out.push(r);
  }
  return out;
}

/**
 * 方面名を ODPT から求める（v3.3 5.1）。get(endpoint, params, cb(err, data)) は呼ぶ側が渡す（スマホ側 JS と設定画面で共用）。
 * ①路線の終点 → ②時刻表で最も多い行先 → ③一般名（上り・北行など）。tables があれば②で使う（無ければ取りに行く）。
 * cb(res, failed): res = [上段, 下段]。各要素は {ja, en} か null。failed = 通信に失敗した（このとき③は使わない）。
 */
function resolveDirNames(get, st, dirs, tables, cb) {
  var need = dirNameRows(dirs);
  var res = [null, null], failed = false;
  if (need.length === 0) { cb(res, false); return; }
  var left = function() {
    var o = [];
    for (var i = 0; i < need.length; i++) { if (!res[need[i]]) { o.push(need[i]); } }
    return o;
  };
  var finish = function() {
    var o = left();
    for (var i = 0; i < o.length && !failed; i++) {
      var g = genericDirName(dirs[o[i]].id, 'ja');
      if (g) { res[o[i]] = { ja: g, en: genericDirName(dirs[o[i]].id, 'en') }; }
    }
    cb(res, failed);
  };
  var byDest = function(tb) {
    var o = left(), q = [];
    for (var i = 0; i < o.length; i++) {
      var id = topDestination(tb, dirs[o[i]].id, st.railwayId, st.id);
      if (id) { q.push({ r: o[i], id: id }); }
    }
    var n = 0;
    var next = function() {
      if (n >= q.length) { finish(); return; }
      var x = q[n++];
      get('odpt:Station', { 'owl:sameAs': x.id }, function(err, data) {
        if (err) { failed = true; }
        else if (data && data[0]) {
          var t = data[0]['odpt:stationTitle'] || {};
          var ja = data[0]['dc:title'] || t.ja;
          if (ja) { res[x.r] = { ja: ja, en: (typeof t.en === 'string') ? t.en : '' }; }
        }
        next();
      });
    };
    next();
  };
  var afterRail = function() {
    if (left().length === 0) { cb(res, failed); return; }
    if (tables) { byDest(tables); return; }
    get('odpt:StationTimetable', { 'odpt:station': st.id }, function(err, data) {
      if (err) { failed = true; }
      byDest(err ? [] : data);
    });
  };
  if (!st.railwayId) { afterRail(); return; }
  get('odpt:Railway', { 'owl:sameAs': st.railwayId }, function(err, data) {
    if (err) { failed = true; }
    else if (data && data[0]) {
      for (var i = 0; i < need.length; i++) { res[need[i]] = terminalOf(data[0], dirs[need[i]].id, st.id); }
    }
    afterRail();
  });
}

/** resolveDirNames の結果を dirs に書き込む（書き換え済みの段は触らない）。書いたら true */
function applyDirNames(dirs, res) {
  var changed = false;
  for (var r = 0; r < 2; r++) {
    var d = dirs && dirs[r], x = res && res[r];
    if (!d || !x || d.dnSet || !x.ja) { continue; }
    if (validDirName(x.ja)) { d.dn = x.ja; changed = true; }
    if (x.en && validDirName(x.en)) { d.dnEn = x.en; }
  }
  return changed;
}

module.exports = {
  MARK_UP: MARK_UP, MARK_DOWN: MARK_DOWN, MARK_INNER: MARK_INNER, MARK_OUTER: MARK_OUTER,
  kindOf: kindOf, markFor: markFor, assign: assign, swap: swap, fromChoice: fromChoice,
  placeDir: placeDir, defaultOf: defaultOf, isDefault: isDefault, migrateDirs: migrateDirs,
  genericDirName: genericDirName, utf8Len: utf8Len, cutUtf8: cutUtf8, dirLabel: dirLabel,
  watchDirName: watchDirName, validDirName: validDirName, terminalOf: terminalOf, topDestination: topDestination,
  dirNameRows: dirNameRows, resolveDirNames: resolveDirNames, applyDirNames: applyDirNames,
};
