/**
 * v2.6 の JS 側ロジックの単体テスト（Node.js。Pebble実機不要）
 *   - 運行日の区切り（4時）
 *   - 送信リスト（30分以内の全便＋最低2本、最大8便）と LAST / END
 *   - 方向ごとの判定
 *   - 「その次」表示設定の保存・設定画面の応答処理
 *
 * 実行: node test/test_nextdep.js
 */

'use strict';

var _store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(_store, k) ? _store[k] : null; },
  setItem: function(k, v) { _store[k] = String(v); },
  removeItem: function(k) { delete _store[k]; },
  key: function(i) { return Object.keys(_store)[i] || null; },
  get length() { return Object.keys(_store).length; },
};

var nextdep      = require('../src/pkjs/nextdep');
var odptApi      = require('../src/pkjs/odptApi');
var cfg          = require('../src/pkjs/odptConfig');
var userSettings = require('../src/pkjs/userSettings');
var configPage   = require('../src/pkjs/configPage');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  var sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) { throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa); }
}

/** 実時刻 h:m → 運行日分 */
function svc(h, m) { return nextdep.dateToServiceMinutes(new Date(2026, 9, 9, h, m)); }

console.log('--- 運行日の区切り（3時: v2.7） ---');

t('定数は 3', function() { eq(cfg.SERVICE_DAY_START_HOUR, 3); });
t('02:59 は前日の続き（26:59 = 1619分）', function() { eq(svc(2, 59), 26 * 60 + 59); });
t('03:00 は当日（180分）', function() { eq(svc(3, 0), 180); });
t('00:20 は 1460分', function() { eq(svc(0, 20), 1460); });
t('現在時刻と時刻表の基準が一致（境界 02:59 / 03:00）', function() {
  eq(odptApi.toServiceHhmm('02:59'), '26:59');
  eq(odptApi.toServiceHhmm('03:00'), '03:00');
  eq(nextdep.hhmmToMinutes(odptApi.toServiceHhmm('02:59')), svc(2, 59));
  eq(nextdep.hhmmToMinutes(odptApi.toServiceHhmm('03:00')), svc(3, 0));
});

console.log('--- 運行日のカレンダー判定（深夜は前日） ---');

var calendarJp = require('../src/pkjs/calendarJp');
function cal(y, mo, d, h, mi) { return calendarJp.determineCalendar(nextdep.serviceDate(new Date(y, mo - 1, d, h, mi))); }

t('金曜 23:59 → 平日 / 土曜 00:20 → 金曜の運行日＝平日', function() {
  eq(cal(2026, 10, 9, 23, 59), 'weekday');   /* 2026-10-09 は金曜 */
  eq(cal(2026, 10, 10, 0, 20), 'weekday');
});
t('土曜 02:59 → まだ金曜の運行日（平日） / 03:00 → 土曜', function() {
  eq(cal(2026, 10, 10, 2, 59), 'weekday');
  eq(cal(2026, 10, 10, 3, 0), 'saturday');
});
t('日曜 00:20 → 土曜の運行日 / 月曜(祝日)00:20 → 日曜の運行日（休日）/ 火曜 03:00 → 平日', function() {
  eq(cal(2026, 10, 11, 0, 20), 'saturday');
  eq(cal(2026, 10, 12, 0, 20), 'holiday');
  eq(cal(2026, 10, 13, 3, 0), 'weekday');
});
t('土曜 00:20 を実日付で判定すると土曜になる（運行日で見ると金曜＝平日。運行日で判定する理由）', function() {
  eq(calendarJp.determineCalendar(new Date(2026, 9, 10, 0, 20)), 'saturday');
});
t('年末年始境界: 1/4 00:20 は 1/3 の運行日（休日扱い）', function() {
  eq(cal(2027, 1, 4, 0, 20), 'holiday');
});
t('運行日の日付キー（キャッシュ）: 土曜 00:20 → 金曜の日付', function() {
  eq(odptApi.dateKey(nextdep.serviceDate(new Date(2026, 9, 10, 0, 20))), '2026-10-09');
  eq(odptApi.dateKey(nextdep.serviceDate(new Date(2026, 9, 10, 3, 0))),  '2026-10-10');
});

console.log('--- buildSendList: 基本 ---');

t('30分以内の全便が入る', function() {
  var r = nextdep.buildSendList(['12:05', '12:15', '12:25', '12:35', '13:00'], svc(12, 0));
  eq(r, { deps: [5, 15, 25], last: false, end: false });
});
t('ちょうど30分後は含む／31分後は含まない（ただし最低2本は満たす）', function() {
  var r = nextdep.buildSendList(['12:10', '12:20', '12:30', '12:31'], svc(12, 0));
  eq(r.deps, [10, 20, 30]);
});
t('入力がソートされていなくてもよい', function() {
  var r = nextdep.buildSendList(['12:25', '12:05', '12:15'], svc(12, 0));
  eq(r.deps, [5, 15, 25]);
});
t('0分（まもなく）は含む、過ぎた便は含まない', function() {
  var r = nextdep.buildSendList(['11:59', '12:00', '12:10'], svc(12, 0));
  eq(r.deps, [0, 10]);
});
t('最大8便', function() {
  var tt = [];
  for (var i = 1; i <= 15; i++) { tt.push('12:' + (i < 10 ? '0' + i : i)); }
  var r = nextdep.buildSendList(tt, svc(12, 0));
  eq(r.deps.length, 8);
  eq(r.last, false);
});

console.log('--- buildSendList: 間隔の空いたダイヤ（最低2本） ---');

t('次が45分先・その次が90分先 → 2本送る。「終了」にならない', function() {
  var r = nextdep.buildSendList(['12:45', '13:30', '14:00'], svc(12, 0));
  eq(r, { deps: [45, 90], last: false, end: false });
});
t('30分以内が1本だけ → 2本目を追加', function() {
  var r = nextdep.buildSendList(['12:10', '13:00', '14:00'], svc(12, 0));
  eq(r.deps, [10, 60]);
});
t('45分先の1本だけ残り → その1本を送り LAST', function() {
  var r = nextdep.buildSendList(['12:45'], svc(12, 0));
  eq(r, { deps: [45], last: true, end: false });
});

console.log('--- LAST / END（終電 00:27） ---');

var UP = ['23:50', '24:05', '24:16', '24:27'];

t('00:20 → 「7分」＋ LAST=1（右セルは終了になる）', function() {
  var r = nextdep.buildSendList(UP, svc(0, 20));
  eq(r, { deps: [7], last: true, end: false });
});
t('00:27 ちょうど → まもなく(0) ＋ LAST', function() {
  var r = nextdep.buildSendList(UP, svc(0, 27));
  eq(r, { deps: [0], last: true, end: false });
});
t('00:28 → 空 ＋ END=1', function() {
  var r = nextdep.buildSendList(UP, svc(0, 28));
  eq(r, { deps: [], last: false, end: true });
});
t('02:59 でも終電後は END（3時前は前日運行日）', function() {
  eq(nextdep.buildSendList(UP, svc(2, 59)).end, true);
});
t('03:00 以降は当日の始発ダイヤの対象', function() {
  /* 03:00 = 180分。実際の timetable は当日分の 05:05 〜 24:27 を持つので、03:00 時点では 05:05 が次の便になる。 */
  var tt = ['05:05', '05:20', '24:27'];
  var r = nextdep.buildSendList(tt, svc(3, 0));
  eq(r.deps, [125, 140]);
  eq(r.end, false);
});
t('末尾が最終便でない場合 LAST=0', function() {
  var r = nextdep.buildSendList(['12:05', '12:15', '12:25', '13:00'], svc(12, 0));
  eq(r.last, false);
});
t('時刻表が空 → END', function() {
  eq(nextdep.buildSendList([], svc(12, 0)), { deps: [], last: false, end: true });
  eq(nextdep.buildSendList(undefined, svc(12, 0)).end, true);
});

console.log('--- フラグ値 ---');

t('flagsOf: bit0=LAST, bit1=END', function() {
  eq(nextdep.flagsOf({ deps: [1], last: false, end: false }), 0);
  eq(nextdep.flagsOf({ deps: [1], last: true,  end: false }), 1);
  eq(nextdep.flagsOf({ deps: [],  last: false, end: true  }), 2);
});
t('flagsOf: NODIR（方面がない段）は bit2 のみ', function() {
  eq(nextdep.flagsOf(nextdep.noDirList()), 4);
  eq(nextdep.noDirList().deps, []);
});

console.log('--- 方向ごとの判定（上りと下りで終電が違う） ---');

t('上り終電 00:27 / 下り終電 00:45 → 00:30 は上り END、下り LAST', function() {
  var up   = nextdep.buildSendList(['24:16', '24:27'], svc(0, 30));
  var down = nextdep.buildSendList(['24:30', '24:45'], svc(0, 30));
  eq(nextdep.flagsOf(up), 2);
  eq(down.deps, [0, 15]);
  eq(nextdep.flagsOf(down), 1);
});

console.log('--- 「その次」表示設定（userSettings / configPage） ---');

t('既定はオン', function() {
  _store = {};
  eq(userSettings.showAfterNext(), true);
});
t('オフに保存 → 読み出し', function() {
  userSettings.setShowAfterNext(false);
  eq(_store['setting:showAfterNext'], '0');
  eq(userSettings.showAfterNext(), false);
});
t('save 応答でオン／オフが反映され、変更フラグが立つ', function() {
  _store = {};
  var r = configPage.applyConfigResponse(JSON.stringify({ action: 'save', showAfterNext: false }));
  eq(r.showAfterNext, false);
  eq(r.showAfterNextChanged, true);
  eq(_store['setting:showAfterNext'], '0');
  var r2 = configPage.applyConfigResponse(JSON.stringify({ action: 'save', showAfterNext: false }));
  eq(r2.showAfterNextChanged, false);
  var r3 = configPage.applyConfigResponse(encodeURIComponent(JSON.stringify({ action: 'save', showAfterNext: true })));
  eq(r3.showAfterNextChanged, true);
  eq(_store['setting:showAfterNext'], '1');
});
t('cancel では反映しない', function() {
  _store = { 'setting:showAfterNext': '1' };
  var r = configPage.applyConfigResponse(JSON.stringify({ action: 'cancel', showAfterNext: false }));
  eq(r.showAfterNextChanged, false);
  eq(_store['setting:showAfterNext'], '1');
});
t('設定画面HTMLに「その次」トグルがあり、保存時に送られる', function() {
  _store = {};
  var url = configPage.buildConfigUrl();
  var html = Buffer.from(url.split('base64,')[1], 'base64').toString('utf8');
  if (html.indexOf('id="after"') < 0) { throw new Error('toggle missing'); }
  if (html.indexOf('showAfterNext: S.showAfterNext') < 0) { throw new Error('not sent'); }
  if (html.indexOf('"showAfterNext":true') < 0) { throw new Error('default should be ON'); }
});

console.log('');
console.log('=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail === 0 ? 0 : 1);
