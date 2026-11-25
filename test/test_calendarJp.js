/**
 * calendarJp.js 単体テスト（v2.7）
 * 祝日は 2026 年以降のみ（過去へは遡らない）。
 * 実行: node test/test_calendarJp.js
 */
'use strict';
var calendarJp = require('../src/pkjs/calendarJp');
var nextdep    = require('../src/pkjs/nextdep');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error('expected ' + y + ' got ' + x); } }
function cal(y, m, d) { return calendarJp.determineCalendar(new Date(y, m - 1, d)); }

console.log('--- 基本 ---');
t('平日 / 土曜 / 日曜', function() {
  eq(cal(2026, 10, 15), 'weekday');   // 木
  eq(cal(2026, 10, 17), 'saturday');
  eq(cal(2026, 10, 18), 'holiday');
});

console.log('--- 祝日（2026年）: 全件 ---');
t('2026 年の祝日一覧（振替休日・国民の休日を含む）', function() {
  var got = Object.keys(calendarJp.holidaysOfYear(2026)).sort(function(a, b) {
    var pa = a.split('-'), pb = b.split('-');
    return (pa[0] * 100 + +pa[1]) - (pb[0] * 100 + +pb[1]);
  });
  eq(got, ['1-1', '1-12', '2-11', '2-23', '3-20', '4-29', '5-3', '5-4', '5-5', '5-6',
           '7-20', '8-11', '9-21', '9-22', '9-23', '10-12', '11-3', '11-23']);
});
t('アンカー: 2026-05-06（振替）/ 2026-09-22（国民の休日）/ 2026-10-12（スポーツの日）', function() {
  eq(cal(2026, 5, 6), 'holiday');
  eq(cal(2026, 9, 22), 'holiday');
  eq(cal(2026, 10, 12), 'holiday');
});
t('2027 年: 春分 3/21（日）→ 3/22 が振替', function() {
  eq(cal(2027, 3, 21), 'holiday');
  eq(cal(2027, 3, 22), 'holiday');
  eq(cal(2027, 3, 23), 'weekday');
});
t('祝日が土曜のとき holiday（saturday ではない）', function() {
  eq(cal(2027, 5, 1), 'saturday');       // 祝日でない土曜
  eq(cal(2028, 1, 1), 'holiday');        // 土曜の元日
});
t('2099 年まで計算できる（秋分 2099-09-23）', function() {
  eq(cal(2099, 9, 23), 'holiday');
});

console.log('--- 年末年始 ---');
t('12/30〜1/3 は holiday（平日でも）', function() {
  eq(cal(2026, 12, 30), 'holiday');
  eq(cal(2026, 12, 31), 'holiday');
  eq(cal(2027, 1, 1), 'holiday');
  eq(cal(2027, 1, 4), 'weekday');
});

console.log('--- 2026 年より前は遡らない ---');
t('2025-10-13（スポーツの日）は祝日判定しない = 平日', function() {
  eq(cal(2025, 10, 13), 'weekday');
});
t('2025 年でも日曜・年末年始は休日', function() {
  eq(cal(2025, 10, 12), 'holiday');
  eq(cal(2025, 12, 31), 'holiday');
});
t('isNationalHoliday は対象年外で false', function() {
  eq(calendarJp.isNationalHoliday(new Date(2025, 0, 1)), false);
  eq(calendarJp.isNationalHoliday(new Date(2100, 0, 1)), false);
  eq(calendarJp.isNationalHoliday(new Date(2026, 0, 1)), true);
});

console.log('--- 運行日（境界 3:00）との組み合わせ ---');
t('祝日(月) 02:59 は前日(日)の運行日 = holiday、火曜 02:59 は祝日(月)の運行日 = holiday', function() {
  var c = function(y, m, d, h, mi) { return calendarJp.determineCalendar(nextdep.serviceDate(new Date(y, m - 1, d, h, mi))); };
  eq(c(2026, 10, 12, 2, 59), 'holiday');   // 日曜の続き
  eq(c(2026, 10, 13, 2, 59), 'holiday');   // 祝日(月)の続き
  eq(c(2026, 10, 13, 3, 0), 'weekday');    // 火曜
});

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail === 0 ? 0 : 1);
