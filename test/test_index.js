/**
 * index.js（メインフロー）のテスト（v2.7）
 * Pebble / navigator / message_keys をスタブして、登録駅 → 最寄り判定 → 送信までを通す。
 * 実行: node test/test_index.js
 */
'use strict';
var Module = require('module');
var origLoad = Module._load;
Module._load = function(req) {
  if (req === 'message_keys') { return {}; }
  return origLoad.apply(this, arguments);
};

var store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function(k, v) { store[k] = String(v); },
  removeItem: function(k) { delete store[k]; },
  key: function(i) { return Object.keys(store)[i] || null; },
  get length() { return Object.keys(store).length; },
};
var handlers = {}, sent = [];
global.Pebble = {
  addEventListener: function(n, f) { handlers[n] = f; },
  sendAppMessage: function(p, ok) { sent.push(p); if (ok) { ok(); } },
  openURL: function() {},
};
var gps = { lat: 35.0, lon: 139.0 };
var gpsFail = false;   /* true のとき位置の取得に失敗する（v3.2） */
Object.defineProperty(global, 'navigator', { value: { geolocation: { getCurrentPosition: function(ok, ng) { if (gpsFail) { ng({ code: 2, message: 'unavailable' }); } else { ok({ coords: { latitude: gps.lat, longitude: gps.lon } }); } } } }, configurable: true, writable: true });

var cfg      = require('../src/pkjs/odptConfig');
var stations = require('../src/pkjs/stations');
var odptApi  = require('../src/pkjs/odptApi');
var nextdep  = require('../src/pkjs/nextdep');
require('../src/pkjs/index');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error('expected ' + y + ' got ' + x); } }

var I = 'odpt.RailDirection:Inbound', O = 'odpt.RailDirection:Outbound';
function mk(id, lat, lon, dirs) {
  return { id: id, nameJa: 'T' + id.split('.').pop(), railwayId: 'odpt.Railway:X.Y', railwayJa: 'Y線', operatorId: 'odpt.Operator:X',
           tokenName: 'DefaultApplication', lat: lat, lon: lon, coordSource: 'api', dirs: dirs };
}
function run() { sent.length = 0; handlers.ready(); }
function lastData() { for (var i = sent.length - 1; i >= 0; i--) { if (sent[i].UP_DEPS !== undefined) { return sent[i]; } } return null; }

/* 運行日キャッシュを事前に積む（API を叩かない） */
function seedCache(st, tt) {
  var now = new Date();
  var cal = require('../src/pkjs/calendarJp').determineCalendar(nextdep.serviceDate(now));
  localStorage.setItem(cfg.CACHE_PREFIX + st.id + ':' + odptApi.dateKey(nextdep.serviceDate(now)) + ':' + cal, JSON.stringify(tt));
}
function hhmmFromNow(addMin) {
  var d = new Date(Date.now() + addMin * 60000);
  var h = d.getHours(); if (h < cfg.SERVICE_DAY_START_HOUR) { h += 24; }
  return ('0' + h).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
}

console.log('--- 登録 0 件 ---');
t('登録駅が 0 件 → STATUS=5（駅が未登録）。GPS も時刻表も使わない', function() {
  store = {}; run();
  eq(sent.length, 1); eq(sent[0].STATUS, 5);
});

console.log('--- 移行処理 ---');
t('v2.7 初回起動で廃止した dev:useDummyFallback を 1 回だけ消す', function() {
  store = { 'dev:useDummyFallback': '1' }; run();
  eq(store['dev:useDummyFallback'], undefined); eq(store['migrated:v27'], '1');
  store['dev:useDummyFallback'] = '1'; run();   // 2 回目は触らない
  eq(store['dev:useDummyFallback'], '1');
});

console.log('--- 送信内容 ---');
var S1 = mk('odpt.Station:F.L.One', 35.0, 139.0, [{ id: I, mark: 0 }, { id: O, mark: 1 }]);
var S2 = mk('odpt.Station:F.L.Two', 36.0, 139.0, [{ id: 'odpt.RailDirection:InnerLoop', mark: 2 }, { id: 'odpt.RailDirection:OuterLoop', mark: 3 }]);
var S3 = mk('odpt.Station:F.L.Three', 37.0, 139.0, [{ id: I, mark: 0 }, null]);

t('最寄り駅の駅名・マーカー ⬆⬇ が送られる', function() {
  store = {}; stations.save([S1, S2, S3]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S1, { up: [hhmmFromNow(5)], down: [hhmmFromNow(8)] });
  gps = { lat: 35.0, lon: 139.0 }; run();
  var d = lastData(); ok(d, 'データ未送信');
  eq(d.STATION_NAME, 'TOne'); eq(d.UP_MARK, 0); eq(d.DOWN_MARK, 1); eq(d.STATUS, 0);
  eq(d.UP_FLAGS & 4, 0); eq(d.DOWN_FLAGS & 4, 0);
});
t('山手線型: ↺(2) ↻(3) が送られる', function() {
  store = {}; stations.save([S1, S2, S3]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S2, { up: [hhmmFromNow(3)], down: [hhmmFromNow(4)] });
  gps = { lat: 36.0, lon: 139.0 }; run();
  var d = lastData(); eq(d.UP_MARK, 2); eq(d.DOWN_MARK, 3); eq(d.STATION_NAME, 'TTwo');
});
t('1 方面のみ: 方面のない段は NODIR(4)・便なし', function() {
  store = {}; stations.save([S1, S2, S3]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S3, { up: [hhmmFromNow(6)], down: [] });
  gps = { lat: 37.0, lon: 139.0 }; run();
  var d = lastData(); eq(d.DOWN_FLAGS, 4); eq(d.DOWN_DEPS, ''); eq(d.UP_FLAGS & 4, 0); ok(d.UP_DEPS.length > 0);
});
t('トークン未設定・キャッシュなし → STATUS=4（KEY未設定）', function() {
  store = {}; stations.save([S1]); gps = { lat: 35.0, lon: 139.0 }; run();
  eq(sent[sent.length - 1].STATUS, 4);
});

console.log('--- 設定画面を閉じたとき ---');
t('登録駅を保存して閉じると、再取得（再送信）される', function() {
  store = {}; stations.save([S1]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S1, { up: [hhmmFromNow(5)], down: [hhmmFromNow(8)] });
  gps = { lat: 35.0, lon: 139.0 }; sent.length = 0;
  handlers.webviewclosed({ response: JSON.stringify({ action: 'save', showAfterNext: true, stations: [S1, S3] }) });
  eq(stations.load().length, 2);
  ok(lastData(), '再取得されていない');
});
t('キャンセルでは再取得しない', function() {
  sent.length = 0; handlers.webviewclosed({ response: JSON.stringify({ action: 'cancel' }) });
  eq(sent.length, 0);
});

console.log('--- v2.8: STATION_NAME に路線名 ---');
t('showLine=true の駅は「駅名\\n路線名」（事業者名を除く）で送る', function() {
  var S = mk('odpt.Station:F.L.Line', 35.0, 139.0, [{ id: I, mark: 0 }, { id: O, mark: 1 }]);
  S.showLine = true; S.railwayJa = '小田急小田原線'; S.operatorId = 'odpt.Operator:Odakyu';
  store = {}; stations.save([S]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S, { up: [hhmmFromNow(5)], down: [hhmmFromNow(8)] });
  gps = { lat: 35.0, lon: 139.0 }; run();
  eq(lastData().STATION_NAME, 'TLine\n小田原線');
});
t('showLine 無し（v2.7 の登録駅）は駅名のみ。キーは v2.9 の 2 つ・v3.3 の 2 つ（方面名）だけ増える', function() {
  store = {}; stations.save([S1]); odptApi.setToken('x', 'DefaultApplication');
  seedCache(S1, { up: [hhmmFromNow(5)], down: [hhmmFromNow(8)] });
  gps = { lat: 35.0, lon: 139.0 }; run();
  var d = lastData(); eq(d.STATION_NAME, 'TOne');
  eq(Object.keys(d).sort(), ['ALERT_MIN','DOWN_DEPS','DOWN_DIR_NAME','DOWN_FLAGS','DOWN_MARK','FETCHED_AGO_SEC','LANG','REFRESH_MIN','SHOW_AFTER_NEXT','STATION_NAME','STATUS','UP_DEPS','UP_DIR_NAME','UP_FLAGS','UP_MARK']);
  eq(d.REFRESH_MIN, 30); eq(d.ALERT_MIN, 0);   // v2.9: 新キー 2 つ。未設定は 30 分・赤表示オフ
  ok(d.LANG === 0 || d.LANG === 1);              // v3.0: LANG（0=日本語 1=English）
});

console.log('--- v3.2: GPS が取れないとき前回の位置を使う ---');
function prep() { store = {}; stations.save([S1, S2, S3]); odptApi.setToken('x', 'DefaultApplication'); seedCache(S1, { up: [hhmmFromNow(5)], down: [hhmmFromNow(8)] }); }
t('位置が取れたら前回位置として保存する（lat・lon・t）', function() {
  prep(); gpsFail = false; gps = { lat: 35.0, lon: 139.0 }; run();
  var p = JSON.parse(store[cfg.LAST_POS_KEY]); eq(p.lat, 35.0); eq(p.lon, 139.0); ok(Math.abs(Date.now() - p.t) < 5000);
});
t('失敗 + 3 時間以内 + 設定オン（既定）→ 前回位置の最寄り駅の時刻表を送る。GPS NG は送らない', function() {
  prep(); store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 35.0, lon: 139.0, t: Date.now() - 2 * 3600 * 1000 });
  gpsFail = true; run(); gpsFail = false;
  var d = lastData(); ok(d, 'データ未送信'); eq(d.STATION_NAME, 'TOne'); eq(d.STATUS, 0);
  ok(!sent.some(function(m) { return m.STATUS === 2; }), 'GPS NG を送っている');
  eq(Object.keys(d).indexOf('GPS_STALE'), -1);   /* 時計へは通常と同じ内容（Q56） */
});
t('失敗 + 3 時間を過ぎている → GPS NG（STATUS=2）', function() {
  prep(); store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 35.0, lon: 139.0, t: Date.now() - 3 * 3600 * 1000 - 60000 });
  gpsFail = true; run(); gpsFail = false;
  eq(sent[sent.length - 1].STATUS, 2); eq(lastData(), null);
});
t('失敗 + 前回位置なし → GPS NG', function() {
  prep(); gpsFail = true; run(); gpsFail = false; eq(sent[sent.length - 1].STATUS, 2);
});
t('失敗 + 前回位置が壊れている／時刻が未来 → GPS NG', function() {
  prep(); store[cfg.LAST_POS_KEY] = '{oops'; gpsFail = true; run(); eq(sent[sent.length - 1].STATUS, 2);
  store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 35, lon: 139, t: Date.now() + 3600000 }); run(); eq(sent[sent.length - 1].STATUS, 2);
  store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 'x', lon: 139, t: Date.now() }); run(); eq(sent[sent.length - 1].STATUS, 2);
  gpsFail = false;
});
t('設定がオフなら、前回位置があっても GPS NG', function() {
  prep(); store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 35.0, lon: 139.0, t: Date.now() - 60000 });
  require('../src/pkjs/userSettings').setGpsFallback(false);
  gpsFail = true; run(); gpsFail = false;
  eq(sent[sent.length - 1].STATUS, 2); eq(lastData(), null);
  require('../src/pkjs/userSettings').setGpsFallback(true);
});
t('前回位置が保存されても、より近い駅は現在地ではなく前回位置で決まる（2 駅目）', function() {
  prep(); seedCache(S2, { up: [hhmmFromNow(3)], down: [hhmmFromNow(4)] });
  store[cfg.LAST_POS_KEY] = JSON.stringify({ lat: 36.0, lon: 139.0, t: Date.now() - 600000 });
  gpsFail = true; run(); gpsFail = false;
  eq(lastData().STATION_NAME, 'TTwo');
});

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail === 0 ? 0 : 1);
