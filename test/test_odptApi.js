/**
 * odptApi.js 単体テスト（Node.js で実行。Pebble実機不要）
 * 実装計画.md Phase 4
 *
 * 実行: node test/test_odptApi.js
 *
 * PebbleKit JS のグローバル（localStorage / XMLHttpRequest / console.warn）を
 * スタブして、正規化・キャッシュ・方向判定ロジックを検証する。
 */

'use strict';

/* ---------- PebbleKit JS 環境のスタブ ---------- */
var _store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(_store, k) ? _store[k] : null; },
  setItem: function(k, v) { _store[k] = String(v); },
  removeItem: function(k) { delete _store[k]; },
  key: function(i) { return Object.keys(_store)[i] || null; },
  get length() { return Object.keys(_store).length; },
};
if (!console.warn) { console.warn = console.log; }

var odptApi = require('../src/pkjs/odptApi');
var SID = 'odpt.Station:Example.Line.StationA';   /* テスト用の駅ID（実在する必要はない） */
var cfg     = require('../src/pkjs/odptConfig');

/* ---------- ミニテストランナー ---------- */
var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function eq(a, b, msg) {
  var sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) { throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa); }
}
function ok(v, msg) { if (!v) { throw new Error(msg || 'expected truthy'); } }

/* ================================================================ */
console.log('--- classifyDirection ---');

t('Inbound → up', function() {
  eq(odptApi.classifyDirection('odpt.RailDirection:Inbound'), 'up');
});
t('Outbound → down', function() {
  eq(odptApi.classifyDirection('odpt.RailDirection:Outbound'), 'down');
});
t('事業者プレフィクス付き Inbound → up (末尾一致フォールバック)', function() {
  eq(odptApi.classifyDirection('odpt.RailDirection:Odakyu.Inbound'), 'up');
});
t('事業者プレフィクス付き Outbound → down', function() {
  eq(odptApi.classifyDirection('odpt.RailDirection:Odakyu.Outbound'), 'down');
});
t('未知の方向 → null', function() {
  eq(odptApi.classifyDirection('odpt.RailDirection:Unknown'), null);
});
t('undefined → null', function() {
  eq(odptApi.classifyDirection(undefined), null);
});

/* ================================================================ */
console.log('--- normalizeTimetables ---');

function tbl(dir, cal, times) {
  return {
    '@type': 'odpt:StationTimetable',
    'owl:sameAs': 'odpt.StationTimetable:Example.Line.StationA.' + dir + '.' + cal,
    'odpt:railDirection': 'odpt.RailDirection:' + dir,
    'odpt:calendar': 'odpt.Calendar:' + cal,
    'odpt:stationTimetableObject': times.map(function(x) {
      return { 'odpt:departureTime': x };
    }),
  };
}

t('上り/下りに振り分けられる', function() {
  var r = odptApi.normalizeTimetables([
    tbl('Inbound',  'Weekday', ['06:00', '06:10']),
    tbl('Outbound', 'Weekday', ['06:03', '06:13']),
  ], 'odpt.Calendar:Weekday');
  eq(r.up,   ['06:00', '06:10']);
  eq(r.down, ['06:03', '06:13']);
});

t('カレンダー不一致のテーブルは除外される', function() {
  var r = odptApi.normalizeTimetables([
    tbl('Inbound', 'Weekday',          ['06:00']),
    tbl('Inbound', 'SaturdayHoliday',  ['07:00']),
  ], 'odpt.Calendar:Weekday');
  eq(r.up, ['06:00']);
});

t('カレンダー指定なしなら全テーブルを結合', function() {
  var r = odptApi.normalizeTimetables([
    tbl('Inbound', 'Weekday',         ['06:00']),
    tbl('Inbound', 'SaturdayHoliday', ['07:00']),
  ], null);
  eq(r.up, ['06:00', '07:00']);
});

t('実際のODPTテーブルID体系で正しく絞り込める（2026-09-30 実データ確認済み）', function() {
  /* 1駅に対し Inbound/Outbound × Weekday/SaturdayHoliday の4テーブルが返る */
  var all = [
    tbl('Inbound',  'Weekday',         ['06:00', '06:10']),
    tbl('Inbound',  'SaturdayHoliday', ['07:00']),
    tbl('Outbound', 'Weekday',         ['06:03', '06:13']),
    tbl('Outbound', 'SaturdayHoliday', ['07:03']),
  ];
  var wd = odptApi.normalizeTimetables(all, 'odpt.Calendar:Weekday');
  eq(wd.up,   ['06:00', '06:10']);
  eq(wd.down, ['06:03', '06:13']);

  var hd = odptApi.normalizeTimetables(all, 'odpt.Calendar:SaturdayHoliday');
  eq(hd.up,   ['07:00']);
  eq(hd.down, ['07:03']);
});

t('odptConfig のカレンダーID候補（休日区分ごと）', function() {
  eq(cfg.CALENDAR_IDS.weekday,  ['odpt.Calendar:Weekday']);
  eq(cfg.CALENDAR_IDS.saturday, ['odpt.Calendar:Saturday', 'odpt.Calendar:SaturdayHoliday']);
  eq(cfg.CALENDAR_IDS.holiday,  ['odpt.Calendar:Holiday', 'odpt.Calendar:SaturdayHoliday']);
});

t('配列指定: Saturday が無ければ SaturdayHoliday を使う（Weekday/SaturdayHoliday だけの事業者）', function() {
  var all = [
    tbl('Inbound', 'Weekday',         ['06:00']),
    tbl('Inbound', 'SaturdayHoliday', ['07:00']),
  ];
  eq(odptApi.normalizeTimetables(all, cfg.CALENDAR_IDS.saturday).up, ['07:00']);
  eq(odptApi.normalizeTimetables(all, cfg.CALENDAR_IDS.holiday).up,  ['07:00']);
  eq(odptApi.normalizeTimetables(all, cfg.CALENDAR_IDS.weekday).up,  ['06:00']);
});

t('配列指定: Saturday があればそちらを優先する', function() {
  var all = [
    tbl('Inbound', 'Saturday',        ['08:00']),
    tbl('Inbound', 'SaturdayHoliday', ['09:00']),
    tbl('Inbound', 'Holiday',         ['10:00']),
  ];
  eq(odptApi.normalizeTimetables(all, cfg.CALENDAR_IDS.saturday).up, ['08:00']);
  eq(odptApi.normalizeTimetables(all, cfg.CALENDAR_IDS.holiday).up,  ['10:00']);
});

t('配列指定: 候補がどれも無ければ空', function() {
  var r = odptApi.normalizeTimetables([tbl('Inbound', 'Weekday', ['06:00'])], cfg.CALENDAR_IDS.holiday);
  eq(r, { up: [], down: [] });
});

t('登録駅の方面（dirs）で上段/下段に振り分ける（山手線の内回り/外回り）', function() {
  var yam = function(dir, times) {
    return { 'odpt:railDirection': 'odpt.RailDirection:' + dir, 'odpt:calendar': 'odpt.Calendar:Weekday',
             'odpt:stationTimetableObject': times.map(function(x) { return { 'odpt:departureTime': x }; }) };
  };
  var dirs = [{ id: 'odpt.RailDirection:InnerLoop', mark: 2 }, { id: 'odpt.RailDirection:OuterLoop', mark: 3 }];
  var r = odptApi.normalizeTimetables([yam('OuterLoop', ['06:01']), yam('InnerLoop', ['06:02'])], 'odpt.Calendar:Weekday', dirs);
  eq(r.up, ['06:02']);
  eq(r.down, ['06:01']);
});

t('dirs に無い方面は使わない / 上下を入れ替えた登録も反映される', function() {
  var all = [tbl('Inbound', 'Weekday', ['06:00']), tbl('Outbound', 'Weekday', ['06:03'])];
  var swapped = [{ id: 'odpt.RailDirection:Outbound', mark: 0 }, { id: 'odpt.RailDirection:Inbound', mark: 1 }];
  var r = odptApi.normalizeTimetables(all, 'odpt.Calendar:Weekday', swapped);
  eq(r.up, ['06:03']); eq(r.down, ['06:00']);
  var only = [{ id: 'odpt.RailDirection:Inbound', mark: 0 }, null];
  var r2 = odptApi.normalizeTimetables(all, 'odpt.Calendar:Weekday', only);
  eq(r2.up, ['06:00']); eq(r2.down, []);
});

t('odptConfig の方向IDがODPT実値と一致している', function() {
  /* 2026-09-30 実データ: 事業者プレフィクスなしの汎用IDだった */
  eq(cfg.DIRECTION_UP,   'odpt.RailDirection:Inbound');
  eq(cfg.DIRECTION_DOWN, 'odpt.RailDirection:Outbound');
});

t('時刻昇順にソートされる（24:xx含む）', function() {
  var r = odptApi.normalizeTimetables([
    tbl('Inbound', 'Weekday', ['24:15', '06:00', '23:50', '24:00']),
  ], 'odpt.Calendar:Weekday');
  eq(r.up, ['06:00', '23:50', '24:00', '24:15']);
});

/* ---------------------------------------------------------------
 * 【回帰テスト】ODPT実データの深夜表記（2026-09-30 発見）
 * ODPTは終電を "00:27" のように0時台で返す（"24:27" ではない）。
 * nextdep.js はサービス日方式（24時以降の分数）で比較するので、
 * 正規化時に 24:xx へ変換しないと「終電前なのに終電後」と誘導される。
 * --------------------------------------------------------------- */
console.log('--- toServiceHhmm (ODPTの00:xx表記対策) ---');

t('0〜2時台は24時以降に変換される（v2.7: 運行日の区切りは3時）', function() {
  eq(odptApi.toServiceHhmm('00:00'), '24:00');
  eq(odptApi.toServiceHhmm('00:27'), '24:27');
  eq(odptApi.toServiceHhmm('01:05'), '25:05');
  eq(odptApi.toServiceHhmm('02:59'), '26:59');
});

t('3時以降はそのまま（03:00 が境界）', function() {
  eq(odptApi.toServiceHhmm('03:00'), '03:00');
  eq(odptApi.toServiceHhmm('04:00'), '04:00');
  eq(odptApi.toServiceHhmm('04:59'), '04:59');
  eq(odptApi.toServiceHhmm('05:00'), '05:00');
  eq(odptApi.toServiceHhmm('05:05'), '05:05');
  eq(odptApi.toServiceHhmm('12:34'), '12:34');
  eq(odptApi.toServiceHhmm('23:59'), '23:59');
});

t('既に24:xx表記なら二重変換しない', function() {
  eq(odptApi.toServiceHhmm('24:27'), '24:27');
});

t('ODPT実データ相当の終電が正しく末尾に来る（上り平日相当）', function() {
  /* 2026-09-30 実取得データの始発・終電付近を再現 */
  var r = odptApi.normalizeTimetables([
    tbl('Inbound', 'Weekday', ['05:05', '23:59', '00:16', '00:27']),
  ], 'odpt.Calendar:Weekday');
  eq(r.up, ['05:05', '23:59', '24:16', '24:27']);
});

t('深夜00:20時点で終電00:27が「7分後」と計算できる（本番のバグ回帰）', function() {
  var nextdep = require('../src/pkjs/nextdep');
  var r = odptApi.normalizeTimetables([
    tbl('Inbound', 'Weekday', ['23:59', '00:16', '00:27']),
  ], 'odpt.Calendar:Weekday');
  /* 00:20 のサービス日分数 = (0+24)*60+20 = 1460 */
  var cur = nextdep.dateToServiceMinutes(new Date(2026, 8, 30, 0, 20));
  eq(cur, 1460);
  var res = nextdep.nextDepartureForDirection(r.up, cur);
  eq(res.status, 'ok');
  eq(res.departureHhmm, '24:27');
  eq(res.minutesUntil, 7);
});

t('変換なしなら誤って「終電後」になることを確認（対策の必要性の証明）', function() {
  var nextdep = require('../src/pkjs/nextdep');
  var cur = nextdep.dateToServiceMinutes(new Date(2026, 8, 30, 0, 20));
  /* 生のODPT表記をそのまま渡した場合 */
  var res = nextdep.nextDepartureForDirection(['23:59', '00:16', '00:27'], cur);
  eq(res.status, 'last_train_passed');
});

t('departureTime が無い場合 arrivalTime を使う（終着便）', function() {
  var r = odptApi.normalizeTimetables([{
    'odpt:railDirection': 'odpt.RailDirection:Inbound',
    'odpt:calendar': 'odpt.Calendar:Weekday',
    'odpt:stationTimetableObject': [{ 'odpt:arrivalTime': '05:30' }],
  }], 'odpt.Calendar:Weekday');
  eq(r.up, ['05:30']);
});

t('不正な時刻文字列は捨てる', function() {
  var r = odptApi.normalizeTimetables([{
    'odpt:railDirection': 'odpt.RailDirection:Inbound',
    'odpt:stationTimetableObject': [
      { 'odpt:departureTime': '6:5' },
      { 'odpt:departureTime': 'abc' },
      { 'odpt:departureTime': '06:05' },
      { 'odpt:departureTime': null },
      {},
    ],
  }], null);
  eq(r.up, ['06:05']);
});

t('空配列 → 空の結果', function() {
  eq(odptApi.normalizeTimetables([], null), { up: [], down: [] });
  eq(odptApi.normalizeTimetables(null, null), { up: [], down: [] });
});

t('方向不明テーブルはスキップされ他に影響しない', function() {
  var r = odptApi.normalizeTimetables([
    { 'odpt:railDirection': 'odpt.RailDirection:Weird',
      'odpt:stationTimetableObject': [{ 'odpt:departureTime': '09:00' }] },
    tbl('Inbound', 'Weekday', ['06:00']),
  ], null);
  eq(r.up, ['06:00']);
  eq(r.down, []);
});

/* ================================================================ */
console.log('--- トークン管理 ---');

t('未設定なら getToken=null / hasToken=false', function() {
  eq(odptApi.getToken('Challenge2026DefaultApplication'), null);
  eq(odptApi.hasToken('Challenge2026DefaultApplication'), false);
});

t('setToken → getToken で取り出せる', function() {
  odptApi.setToken('abc123', 'Challenge2026DefaultApplication');
  eq(odptApi.getToken('Challenge2026DefaultApplication'), 'abc123');
  ok(odptApi.hasToken('Challenge2026DefaultApplication'));
});

t('名称省略時は小田急用(Challenge2026)が既定', function() {
  eq(cfg.TOKEN_NAME, 'Challenge2026DefaultApplication');
  eq(odptApi.getToken(), 'abc123');
});

t('2種類のトークンは独立して保存される', function() {
  odptApi.setToken('zzz999', 'DefaultApplication');
  eq(odptApi.getToken('DefaultApplication'), 'zzz999');
  eq(odptApi.getToken('Challenge2026DefaultApplication'), 'abc123');
});

/* ================================================================ */
console.log('--- dateKey / キャッシュ pruning ---');

t('dateKey はゼロ埋めされる', function() {
  eq(odptApi.dateKey(new Date(2026, 0, 5)), '2026-01-05');
  eq(odptApi.dateKey(new Date(2026, 11, 31)), '2026-12-31');
});

t('pruneCache は当日/前日以外のキャッシュを削除する', function() {
  var now = new Date(2026, 8, 30);   // 2026-09-30
  var sid = SID;
  localStorage.setItem(cfg.CACHE_PREFIX + sid + ':2026-09-30:weekday', '{}'); // 当日 keep
  localStorage.setItem(cfg.CACHE_PREFIX + sid + ':2026-09-29:weekday', '{}'); // 前日 keep
  localStorage.setItem(cfg.CACHE_PREFIX + sid + ':2026-09-01:weekday', '{}'); // 古い delete
  localStorage.setItem('odptToken:DefaultApplication', 'zzz999');             // 非キャッシュ keep

  odptApi.pruneCache(now);

  ok(localStorage.getItem(cfg.CACHE_PREFIX + sid + ':2026-09-30:weekday') !== null, '当日が消えた');
  ok(localStorage.getItem(cfg.CACHE_PREFIX + sid + ':2026-09-29:weekday') !== null, '前日が消えた');
  eq(localStorage.getItem(cfg.CACHE_PREFIX + sid + ':2026-09-01:weekday'), null, '古いキャッシュが残った');
  eq(localStorage.getItem('odptToken:DefaultApplication'), 'zzz999', 'トークンが消えた');
});

/* ================================================================ */
console.log('--- fetchTimetable (トークン/キャッシュ分岐) ---');

var ST = { id: SID, nameJa: 'テスト駅A', tokenName: 'Challenge2026DefaultApplication',
           dirs: [{ id: 'odpt.RailDirection:Inbound', mark: 0 }, { id: 'odpt.RailDirection:Outbound', mark: 1 }] };

t('駅が無い → UNKNOWN_STATION', function() {
  var got = null;
  odptApi.fetchTimetable(null, 'weekday', new Date(), function(err) { got = err; });
  eq(got, 'UNKNOWN_STATION');
});

t('キャッシュがあればAPIを叩かずに返す', function() {
  var now = new Date(2026, 8, 30);
  localStorage.setItem(cfg.CACHE_PREFIX + SID + ':2026-09-30:weekday',
                       JSON.stringify({ up: ['06:00'], down: ['06:03'] }));
  var res = null, cacheFlag = null;
  odptApi.fetchTimetable(ST, 'weekday', now, function(err, tt, fromCache) {
    if (err) { throw new Error('unexpected err ' + err); }
    res = tt; cacheFlag = fromCache;
  });
  eq(res, { up: ['06:00'], down: ['06:03'] });
  eq(cacheFlag, true);
});

t('キャッシュ無し + トークン無し → NO_TOKEN（駅のトークン名称で判定する）', function() {
  _store = {};   /* 全消去（トークンも消える） */
  var got = 'none';
  odptApi.fetchTimetable(ST, 'weekday', new Date(2026, 8, 30), function(err) { got = err; });
  eq(got, 'NO_TOKEN');
  /* 別名称のトークンだけあっても、この駅のトークンが無ければ NO_TOKEN */
  odptApi.setToken('other', 'DefaultApplication');
  got = 'none';
  odptApi.fetchTimetable(ST, 'weekday', new Date(2026, 8, 30), function(err) { got = err; });
  eq(got, 'NO_TOKEN');
});

t('clearStationCache は指定駅のキャッシュだけを消す', function() {
  _store = {};
  localStorage.setItem(cfg.CACHE_PREFIX + SID + ':2026-09-30:weekday', '{}');
  localStorage.setItem(cfg.CACHE_PREFIX + 'odpt.Station:Example.Line.StationB:2026-09-30:weekday', '{}');
  odptApi.clearStationCache(SID);
  eq(localStorage.getItem(cfg.CACHE_PREFIX + SID + ':2026-09-30:weekday'), null);
  ok(localStorage.getItem(cfg.CACHE_PREFIX + 'odpt.Station:Example.Line.StationB:2026-09-30:weekday') !== null, '他の駅が消えた');
});

/* ================================================================ */
console.log('');
console.log('=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail === 0 ? 0 : 1);
