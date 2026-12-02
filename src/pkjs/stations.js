/**
 * 登録駅（v2.8）
 * 差分仕様書 4.2〜4.4 / 設定画面仕様書 3.2
 *
 * 保存先: localStorage `stations:v1`（スマホ側のみ。時計へは送らない）
 *   JSON 配列。並び順 = 優先順位。0〜20 件。**既定の駅は持たない**（初回は 0 件）。
 *
 * レコード:
 *   { id, nameJa, railwayId, railwayJa, operatorId, tokenName, lat, lon, coordSource, dirs,
 *     lat0?, lon0?, showLine? }
 *     id          : ODPT 駅 ID（時刻表キャッシュのキーにも使う）
 *     coordSource : 'api' | 'manual'
 *     dirs        : [上段, 下段]。各要素は {id, mark, o, dn?, dnEn?, dnSet?} か null（少なくとも 1 つは非 null）
 *                   o = 登録時の段（0/1。v3.3 で必須）。dn / dnEn = 方面名（「方面」を除く。各 48 バイト以内）、
 *                   dnSet = 利用者が書き換えた（v3.3）
 *     lat0 / lon0 : （任意・v2.8）基準座標 = 登録時の ODPT API の座標。無い駅は現在の lat/lon を基準とみなす
 *     showLine    : （任意・v2.8）時計に路線名を出すか。無い場合は false
 *
 * 注意: haversineMeters / findBlocker / findShadowed / validateStation / validateList / parseImport は
 *       設定ページ（WebView）にも埋め込まれる。**外部変数に依存しない純粋関数**として書くこと
 *       （定数は引数で受け取る）。
 */

'use strict';

/* global module, require, localStorage */

var cfg = require('./odptConfig');
var directions = require('./directions');
/* 設定ページでは directions.js の同名の関数が前置きされる */
var migrateDirs  = directions.migrateDirs;
var validDirName = directions.validDirName;

var KEY        = 'stations:v1';
var KEY_BROKEN = 'stations:v1:broken';

/** Haversine 公式で 2 点間の距離（メートル） */
function haversineMeters(lat1, lon1, lat2, lon2) {
  var R    = 6371000;
  var phi1 = lat1 * Math.PI / 180;
  var phi2 = lat2 * Math.PI / 180;
  var dphi = (lat2 - lat1) * Math.PI / 180;
  var dlam = (lon2 - lon1) * Math.PI / 180;
  var a = Math.sin(dphi / 2) * Math.sin(dphi / 2)
        + Math.cos(phi1) * Math.cos(phi2) * Math.sin(dlam / 2) * Math.sin(dlam / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * 新しい駅 cand を一覧の末尾に足すとき、上位の登録駅が radiusM 以内にあって「使われない」ことになるか。
 * 既存の駅はすべて cand より上位になる。
 * @returns {{station:Object, distanceM:number}|null} 該当する上位の駅（最も近いもの）
 */
function findBlocker(list, cand, radiusM) {
  var best = null;
  for (var i = 0; i < list.length; i++) {
    var d = haversineMeters(list[i].lat, list[i].lon, cand.lat, cand.lon);
    if (d <= radiusM && (best === null || d < best.distanceM)) {
      best = { station: list[i], distanceM: d };
    }
  }
  return best;
}

/**
 * 並べ替えなどで「上位の駅が radiusM 以内にあるため選ばれない」状態になっている行を返す。
 * @returns {Array<{index:number, byIndex:number, distanceM:number}>}
 */
function findShadowed(list, radiusM) {
  var out = [];
  for (var i = 1; i < list.length; i++) {
    for (var j = 0; j < i; j++) {
      var d = haversineMeters(list[j].lat, list[j].lon, list[i].lat, list[i].lon);
      if (d <= radiusM) { out.push({ index: i, byIndex: j, distanceM: d }); break; }
    }
  }
  return out;
}

function isNum(v) { return typeof v === 'number' && isFinite(v); }

/** 1 駅の検査。問題がなければ空配列 */
function validateStation(s) {
  var e = [];
  if (!s || typeof s !== 'object') { return ['駅データがありません']; }
  if (typeof s.id !== 'string' || s.id.length === 0)         { e.push('駅IDがありません'); }
  if (typeof s.nameJa !== 'string' || s.nameJa.length === 0) { e.push('駅名がありません'); }
  if (typeof s.tokenName !== 'string' || s.tokenName.length === 0) { e.push('トークン名称がありません'); }
  if (!isNum(s.lat) || s.lat < 20 || s.lat > 46)    { e.push('緯度が日本の範囲外です'); }
  if (!isNum(s.lon) || s.lon < 122 || s.lon > 154)  { e.push('経度が日本の範囲外です'); }
  if (s.coordSource !== 'api' && s.coordSource !== 'manual') { e.push('座標の出所が不正です'); }
  /* v2.8 の任意項目 */
  if (s.lat0 !== undefined || s.lon0 !== undefined) {
    if (!isNum(s.lat0) || s.lat0 < 20 || s.lat0 > 46)   { e.push('基準の緯度が日本の範囲外です'); }
    if (!isNum(s.lon0) || s.lon0 < 122 || s.lon0 > 154) { e.push('基準の経度が日本の範囲外です'); }
  }
  if (s.showLine !== undefined && typeof s.showLine !== 'boolean') { e.push('路線名の表示指定が不正です'); }
  /* v3.0: 英語名は任意。あれば文字列（長さ 1〜48）。無い（undefined / 空文字）は日本語名で代用する */
  var enKeys = ['nameEn', 'railwayEn'];
  for (var q = 0; q < enKeys.length; q++) {
    var ev = s[enKeys[q]];
    if (ev !== undefined && ev !== '' && (typeof ev !== 'string' || ev.length > 48)) { e.push('英語名が不正です'); break; }
  }
  if (!s.dirs || s.dirs.length !== 2) {
    e.push('方面が不正です');
  } else {
    var n = 0, os = {};
    for (var i = 0; i < 2; i++) {
      var d = s.dirs[i];
      if (d === null) { continue; }
      if (!d || typeof d.id !== 'string' || !isNum(d.mark) || d.mark < 0 || d.mark > 3 ||
          (d.o !== 0 && d.o !== 1) || os[d.o]) {
        e.push('方面の指定が不正です');
      } else {
        n++; os[d.o] = true;
        /* v3.3: 方面名（任意） */
        if ((d.dn !== undefined && !validDirName(d.dn)) || (d.dnEn !== undefined && !validDirName(d.dnEn)) ||
            (d.dnSet !== undefined && typeof d.dnSet !== 'boolean')) { e.push('方面名が不正です'); }
      }
    }
    if (n === 0) { e.push('方面が 1 つもありません'); }
  }
  return e;
}

/** 一覧の検査（件数・各駅・ID 重複）。maxN は上限件数 */
function validateList(list, maxN) {
  var errors = [];
  if (!Array.isArray(list)) { return ['登録駅の形式が不正です']; }
  if (list.length > maxN)   { errors.push('登録できるのは最大 ' + maxN + ' 駅です'); }
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var es = validateStation(list[i]);
    for (var k = 0; k < es.length; k++) { errors.push((i + 1) + ' 件目: ' + es[k]); }
    if (list[i] && typeof list[i].id === 'string') {
      if (seen[list[i].id]) { errors.push((i + 1) + ' 件目: 同じ駅が重複しています'); }
      seen[list[i].id] = true;
    }
  }
  return errors;
}

/**
 * エクスポート文字列（JSON）を読み込む。トークンは含まれない。
 * Q10 の規則（上位が radiusM 以内なら登録しない）を順に適用し、はじかれた件数を返す。
 * @returns {{ok:boolean, list:Array, skipped:number, error:string}}
 */
/**
 * 読み込んだ駅を今の形にそろえる（v3.3）: o のない駅に o を付け、不正・長すぎる方面名は捨てる。
 * 形が大きく壊れている駅はそのまま返す（検査で落とす）。
 */
function normalizeStation(s) {
  if (!s || typeof s !== 'object' || !s.dirs || s.dirs.length !== 2) { return s; }
  migrateDirs(s);
  for (var i = 0; i < 2; i++) {
    var d = s.dirs[i];
    if (!d || typeof d !== 'object') { continue; }
    if (d.dn !== undefined && !validDirName(d.dn)) { delete d.dn; }
    if (d.dnEn !== undefined && !validDirName(d.dnEn)) { delete d.dnEn; }
    if (d.dnSet !== undefined && typeof d.dnSet !== 'boolean') { delete d.dnSet; }
  }
  return s;
}

function parseImport(text, maxN, radiusM) {
  var data;
  try { data = JSON.parse(text); } catch (e) { return { ok: false, list: [], skipped: 0, error: 'JSON として読み取れません' }; }
  var arr = (data && Array.isArray(data.stations)) ? data.stations : (Array.isArray(data) ? data : null);
  if (!arr) { return { ok: false, list: [], skipped: 0, error: '登録駅のデータが見つかりません' }; }
  var out = [], skipped = 0;
  for (var i = 0; i < arr.length; i++) {
    var s = normalizeStation(arr[i]);
    if (validateStation(s).length > 0) { skipped++; continue; }
    if (out.length >= maxN) { skipped++; continue; }
    var dup = false;
    for (var j = 0; j < out.length; j++) { if (out[j].id === s.id) { dup = true; break; } }
    if (dup || findBlocker(out, s, radiusM)) { skipped++; continue; }
    out.push(s);
  }
  if (out.length === 0 && arr.length > 0) { return { ok: false, list: [], skipped: skipped, error: '読み込める駅がありませんでした' }; }
  return { ok: true, list: out, skipped: skipped, error: '' };
}

/** エクスポート用の文字列（トークンを含めない） */
function exportJson(list) {
  return JSON.stringify({ app: 'pebble-train-next', v: 1, stations: list });
}

/* ================================================================
 * 時計に送る駅名・路線名（v2.8）
 * ================================================================ */

/** ODPT 事業者 ID の末尾 → 路線名の先頭から除く事業者名（長い名称が先）。表に無い事業者は短縮しない */
var OPERATOR_PREFIX = {
  'Odakyu':     ['小田急電鉄', '小田急'],
  'Keio':       ['京王電鉄', '京王'],
  'Keikyu':     ['京浜急行', '京急'],
  'Tokyu':      ['東京急行', '東急'],
  'Seibu':      ['西武鉄道', '西武'],
  'Tobu':       ['東武鉄道', '東武'],
  'Keisei':     ['京成電鉄', '京成'],
  'Sotetsu':    ['相模鉄道', '相鉄'],
  'TokyoMetro': ['東京メトロ', '東京地下鉄'],
  'Toei':       ['東京都交通局', '都営地下鉄', '都営']
};

/**
 * 路線名（railwayJa）の先頭の事業者名を除く。例: 「小田急小田原線」→「小田原線」。
 * 事業者が表に無い・先頭が一致しない・除くと 2 文字未満（「京王線」→「線」など）のときは元のまま。
 */
function shortLineName(railwayJa, operatorId) {
  var name = (typeof railwayJa === 'string') ? railwayJa : '';
  if (!name || typeof operatorId !== 'string') { return name; }
  var list = OPERATOR_PREFIX[operatorId.split(':').pop()];
  if (!list) { return name; }
  for (var i = 0; i < list.length; i++) {
    if (name.indexOf(list[i]) === 0 && name.length - list[i].length >= 2) {
      return name.substring(list[i].length);
    }
  }
  return name;
}

/**
 * 時計へ送る STATION_NAME。路線名を出す駅（showLine が true で路線名がある）は「駅名\n路線名」、
 * それ以外は駅名のみ（v2.7 と同じ）。
 */
function watchStationName(st, lang) {
  if (!st) { return ''; }
  var en = (lang === 'en');
  var name = (en && typeof st.nameEn === 'string' && st.nameEn) ? st.nameEn : st.nameJa;
  if (st.showLine === true) {
    var ln = (en && typeof st.railwayEn === 'string' && st.railwayEn) ? st.railwayEn
                                                                    : shortLineName(st.railwayJa, st.operatorId);
    if (ln) { return name + '\n' + ln; }
  }
  return name;
}

/* ================================================================
 * localStorage 入出力
 * ================================================================ */

/**
 * 登録駅を読む。未保存なら空配列。壊れていれば退避して空配列。
 * @returns {Array}
 */
function load() {
  var raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { return []; }
  if (raw === null || raw === undefined || raw === '') { return []; }
  try {
    var v = JSON.parse(raw);
    if (Array.isArray(v)) {
      /* v3.3: o のない駅（v0.3.2 以前）は 1 回だけ o を付けて書き戻す */
      var migrated = false;
      for (var i = 0; i < v.length; i++) {
        if (v[i] && v[i].dirs && v[i].dirs.length === 2) {
          var hadO = true;
          for (var r = 0; r < 2; r++) { if (v[i].dirs[r] && v[i].dirs[r].o !== 0 && v[i].dirs[r].o !== 1) { hadO = false; } }
          normalizeStation(v[i]);
          if (!hadO) { migrated = true; }
        }
      }
      if (validateList(v, cfg.STATIONS_MAX).length === 0) {
        if (migrated) {
          try { localStorage.setItem(KEY, JSON.stringify(v)); console.log('[stations] migrated to v3.3 (o added)'); }
          catch (eW) { /* 書き戻せなくても読み込みは続ける（次回また移行する） */ }
        }
        return v;
      }
    }
  } catch (e2) { /* 下で退避 */ }
  try {
    localStorage.setItem(KEY_BROKEN, raw);   // 消失防止のため退避
    console.error('[stations] stored data invalid; backed up to ' + KEY_BROKEN);
  } catch (e3) { /* noop */ }
  return [];
}

/**
 * 登録駅を保存する。検査に通らなければ保存しない。
 * @returns {{ok:boolean, errors:string[]}}
 */
function save(list) {
  /* v3.3: o のない駅は登録時の規則で o を付けてから保存する */
  if (Array.isArray(list)) { for (var i = 0; i < list.length; i++) { normalizeStation(list[i]); } }
  var errors = validateList(list, cfg.STATIONS_MAX);
  if (errors.length > 0) { return { ok: false, errors: errors }; }
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return { ok: true, errors: [] };
  } catch (e) {
    return { ok: false, errors: ['保存に失敗しました: ' + e] };
  }
}

module.exports = {
  KEY: KEY, KEY_BROKEN: KEY_BROKEN,
  haversineMeters: haversineMeters,
  findBlocker:     findBlocker,
  findShadowed:    findShadowed,
  validateStation: validateStation,
  validateList:    validateList,
  parseImport:     parseImport,
  normalizeStation: normalizeStation,
  shortLineName:   shortLineName,
  watchStationName: watchStationName,
  OPERATOR_PREFIX: OPERATOR_PREFIX,
  exportJson:      exportJson,
  load:            load,
  save:            save,
};
