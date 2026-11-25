/**
 * 平日 / 土曜 / 休日の判定（v2.7）
 * 差分仕様書 4.8（Q7）
 *
 * 戻り値:
 *   'weekday'  : 平日
 *   'saturday' : 土曜（祝日でない土曜）
 *   'holiday'  : 日曜、祝日（振替休日・国民の休日を含む）、12/30〜1/3
 *
 * 祝日は内部計算。**2026 年以降のみ**対応する（過去へは遡らない。cfg.HOLIDAY_FIRST_YEAR）。
 * 2026 年より前の日付は祝日判定をせず、日曜と 12/30〜1/3 だけを休日とする。
 * 上限は 2099 年（春分・秋分の近似式の有効範囲）。
 *
 * 渡す日付は「運行日」（nextdep.serviceDate）であること。
 */

'use strict';

/* global module, require */

var cfg = require('./odptConfig');

/** y 年 m 月の第 n 月曜日の日 */
function nthMonday(y, m, n) {
  var first = new Date(y, m - 1, 1).getDay();            // 0=日
  var firstMonday = 1 + ((8 - first) % 7);               // 最初の月曜日
  return firstMonday + (n - 1) * 7;
}

/** 春分の日（3月）: 1980〜2099 年の近似式 */
function vernalEquinoxDay(y) {
  return Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

/** 秋分の日（9月）: 1980〜2099 年の近似式 */
function autumnalEquinoxDay(y) {
  return Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

var s_cache = {};   // year -> { 'M-D': true }

/**
 * y 年の祝日（振替休日・国民の休日を含む）の集合を返す。
 * @param {number} y 2026〜2099
 * @returns {Object} キーは "M-D"
 */
function holidaysOfYear(y) {
  if (s_cache[y]) { return s_cache[y]; }

  var set = {};
  function add(m, d) { set[m + '-' + d] = true; }

  add(1, 1);                          // 元日
  add(1, nthMonday(y, 1, 2));         // 成人の日
  add(2, 11);                         // 建国記念の日
  add(2, 23);                         // 天皇誕生日
  add(3, vernalEquinoxDay(y));        // 春分の日
  add(4, 29);                         // 昭和の日
  add(5, 3);                          // 憲法記念日
  add(5, 4);                          // みどりの日
  add(5, 5);                          // こどもの日
  add(7, nthMonday(y, 7, 3));         // 海の日
  add(8, 11);                         // 山の日
  add(9, nthMonday(y, 9, 3));         // 敬老の日
  add(9, autumnalEquinoxDay(y));      // 秋分の日
  add(10, nthMonday(y, 10, 2));       // スポーツの日
  add(11, 3);                         // 文化の日
  add(11, 23);                        // 勤労感謝の日

  /* 国民の休日: 前後を祝日に挟まれた、日曜でも祝日でもない日（敬老の日と秋分の日の間など） */
  var d = new Date(y, 0, 2);
  while (d.getFullYear() === y) {
    var m = d.getMonth() + 1, day = d.getDate();
    if (!set[m + '-' + day] && d.getDay() !== 0) {
      var prev = new Date(y, d.getMonth(), day - 1);
      var next = new Date(y, d.getMonth(), day + 1);
      if (set[(prev.getMonth() + 1) + '-' + prev.getDate()] &&
          set[(next.getMonth() + 1) + '-' + next.getDate()]) {
        set[m + '-' + day] = true;
      }
    }
    d = new Date(y, d.getMonth(), day + 1);
  }

  /* 振替休日: 祝日が日曜なら、その後の最初の「祝日でない日」が休日 */
  var base = Object.keys(set);
  for (var i = 0; i < base.length; i++) {
    var parts = base[i].split('-');
    var hm = parseInt(parts[0], 10), hd = parseInt(parts[1], 10);
    if (new Date(y, hm - 1, hd).getDay() === 0) {
      var k = 1;
      for (;;) {
        var c = new Date(y, hm - 1, hd + k);
        var ck = (c.getMonth() + 1) + '-' + c.getDate();
        if (c.getFullYear() !== y) { break; }
        if (!set[ck]) { set[ck] = true; break; }
        k++;
      }
    }
  }

  s_cache[y] = set;
  return set;
}

/**
 * 祝日か（対象年外は常に false）
 * @param {Date} d
 * @returns {boolean}
 */
function isNationalHoliday(d) {
  var y = d.getFullYear();
  if (y < cfg.HOLIDAY_FIRST_YEAR || y > cfg.HOLIDAY_LAST_YEAR) { return false; }
  return !!holidaysOfYear(y)[(d.getMonth() + 1) + '-' + d.getDate()];
}

/**
 * 12/30〜1/3 を休日ダイヤ扱い
 * @param {Date} d
 * @returns {boolean}
 */
function isYearEndNewYear(d) {
  var m   = d.getMonth() + 1; // 1-12
  var day = d.getDate();
  if (m === 12 && day >= 30) { return true; }
  if (m === 1  && day <= 3)  { return true; }
  return false;
}

/**
 * @param {Date} d 運行日の日付
 * @returns {'weekday'|'saturday'|'holiday'}
 */
function determineCalendar(d) {
  if (isYearEndNewYear(d))   { return 'holiday'; }
  if (d.getDay() === 0)      { return 'holiday'; }
  if (isNationalHoliday(d))  { return 'holiday'; }
  if (d.getDay() === 6)      { return 'saturday'; }
  return 'weekday';
}

module.exports = {
  determineCalendar:  determineCalendar,
  isNationalHoliday:  isNationalHoliday,
  holidaysOfYear:     holidaysOfYear,
};
