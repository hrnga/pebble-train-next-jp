/**
 * 次発列車計算ロジック
 * nextdep.py の JavaScript 移植
 * 仕様書.md §4.3 / 実装計画.md Phase 4
 *
 * 受け取る「正規化済み時刻表」:
 *   { up: ["05:00", "05:15", ...], down: [...] }
 *   HH:MM 形式。24:xx, 25:xx も可（深夜帯）。
 */

'use strict';

var cfg = require('./odptConfig');

/**
 * "HH:MM"（24:xx 可）→ 0時起点の分数
 * @param {string} hhmm
 * @returns {number}
 */
function hhmmToMinutes(hhmm) {
  var parts = hhmm.split(':');
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
}

/**
 * 残り分数の丸め（0.5→切り上げ）
 * Python の nextdep.py と同じ方針。
 * @param {number} deltaMinFloat
 * @returns {number}
 */
function roundMinutes(deltaMinFloat) {
  return Math.floor(deltaMinFloat + 0.5);
}

/**
 * 1方向の次発を求める。
 * @param {string[]} departuresHhmm   - ソート不要（内部でソート）
 * @param {number}   currentMinutes   - 現在時刻（0時起点分数、24時以降は24*60超も可）
 * @returns {{ minutesUntil: number|null, departureHhmm: string|null, status: string }}
 *          status: "ok" | "last_train_passed" | "no_data"
 */
function nextDepartureForDirection(departuresHhmm, currentMinutes) {
  if (!departuresHhmm || departuresHhmm.length === 0) {
    return { minutesUntil: null, departureHhmm: null, status: 'no_data' };
  }

  // パースしてソート
  var deps = departuresHhmm.map(function(hhmm) {
    return { hhmm: hhmm, minutes: hhmmToMinutes(hhmm) };
  }).sort(function(a, b) { return a.minutes - b.minutes; });

  for (var i = 0; i < deps.length; i++) {
    if (deps[i].minutes >= currentMinutes) {
      var delta   = deps[i].minutes - currentMinutes;
      var rounded = roundMinutes(delta);
      return { minutesUntil: rounded, departureHhmm: deps[i].hhmm, status: 'ok' };
    }
  }

  return { minutesUntil: null, departureHhmm: null, status: 'last_train_passed' };
}

/**
 * 上り・下り両方向の次発を計算する。
 * @param {{ up: string[], down: string[] }} timetable
 * @param {number} currentMinutes
 * @returns {{ up: object, down: object }}
 */
function computeNextDepartures(timetable, currentMinutes) {
  return {
    up:   nextDepartureForDirection(timetable.up,   currentMinutes),
    down: nextDepartureForDirection(timetable.down, currentMinutes),
  };
}

/**
 * Date オブジェクトを「運行日基準の分数」に変換する。
 * SERVICE_DAY_START_HOUR（v2.7 で 3）より前の 0〜2時台は、前日の運行日の続きとして
 * hour+24 で計算する。実時刻 0:30 = 「前日24:30 = 1470分」。
 * @param {Date} d
 * @returns {number}
 */
function dateToServiceMinutes(d) {
  var h = d.getHours();
  var m = d.getMinutes();
  if (h < cfg.SERVICE_DAY_START_HOUR) {
    return (h + 24) * 60 + m;
  }
  return h * 60 + m;
}

/**
 * 運行日の日付（Date）。SERVICE_DAY_START_HOUR より前（0〜2時台）は前日を返す。
 * 平日/休日ダイヤの判定と、時刻表キャッシュの日付キーに使う。
 * 例: 土曜 00:20 → 金曜（金曜の終電ダイヤの続き）、土曜 03:00 → 土曜。
 * @param {Date} d
 * @returns {Date}
 */
function serviceDate(d) {
  return new Date(d.getTime() - cfg.SERVICE_DAY_START_HOUR * 3600 * 1000);
}

/**
 * 1方向分の送信リストを作る（仕様書 v2.6 §5）。
 *
 *  - 運行日の残り便（残り分数 >= 0）のうち、30分以内の便をすべて入れる（最大 maxDeps）
 *  - 30分以内が minDeps 本未満なら、残りの便から合計 minDeps 本になるまで追加する
 *    （間隔の空いたダイヤで「終了」と誤表示しないため）
 *  - last: 送信リストの末尾が運行日の最終便か
 *  - end : 運行日の残り便が 0 本か
 *
 * @param {string[]} departuresHhmm  時刻表（24:xx 可。ソート不要）
 * @param {number}   currentMinutes  運行日基準の現在分
 * @returns {{deps:number[], last:boolean, end:boolean}}
 */
function buildSendList(departuresHhmm, currentMinutes) {
  var windowMin = cfg.SEND_WINDOW_MINUTES;
  var minDeps   = cfg.SEND_MIN_DEPS;
  var maxDeps   = cfg.SEND_MAX_DEPS;

  var rems = (departuresHhmm || []).map(function(hhmm) {
    return hhmmToMinutes(hhmm) - currentMinutes;
  }).filter(function(r) {
    return r >= 0;
  }).sort(function(a, b) { return a - b; });

  if (rems.length === 0) {
    return { deps: [], last: false, end: true };
  }

  var n = 0;
  while (n < rems.length && n < maxDeps && rems[n] <= windowMin) { n++; }
  if (n < minDeps) { n = Math.min(minDeps, rems.length); }

  return {
    deps: rems.slice(0, n),
    last: n === rems.length,
    end:  false,
  };
}

/** UP_FLAGS / DOWN_FLAGS のビット（仕様書 v2.6 §6 / v2.7 で NODIR 追加） */
var FLAG_LAST  = 1;   // bit0
var FLAG_END   = 2;   // bit1
var FLAG_NODIR = 4;   // bit2: この段に表示する方面がない（1 方面だけの駅）。灰色「なし」

/** 方面がない段の送信リスト（NODIR） */
function noDirList() {
  return { deps: [], last: false, end: false, nodir: true };
}

/** buildSendList の結果 → フラグ値 */
function flagsOf(list) {
  if (list.nodir) { return FLAG_NODIR; }
  return (list.last ? FLAG_LAST : 0) | (list.end ? FLAG_END : 0);
}

module.exports = {
  computeNextDepartures:     computeNextDepartures,
  nextDepartureForDirection: nextDepartureForDirection,
  dateToServiceMinutes:      dateToServiceMinutes,
  serviceDate:               serviceDate,
  buildSendList:             buildSendList,
  flagsOf:                   flagsOf,
  FLAG_LAST:                 FLAG_LAST,
  FLAG_END:                  FLAG_END,
  FLAG_NODIR:                FLAG_NODIR,
  noDirList:                 noDirList,
  hhmmToMinutes:             hhmmToMinutes,
};
