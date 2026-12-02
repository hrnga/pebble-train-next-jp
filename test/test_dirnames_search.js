/**
 * v3.3 のテスト: 上下入れ替えと「元に戻す」（o・移行）、方面名（自動作成・送信・表示）、
 * 地図の縮尺、部分一致検索（駅索引の保存と削除）、TIPS、「時計に方面名を出す」。
 * jsdom が無い環境では、画面の操作テストをスキップする。
 *   例: NODE_PATH=/path/to/node_modules node test/test_dirnames_search.js
 * 駅・時刻表は偽の ODPT 応答（実在する必要のないテスト用データ）を使う。公開物の例は新宿。
 */
'use strict';

var Module = require('module');
var origLoad = Module._load;
Module._load = function(req) { if (req === 'message_keys') { return {}; } return origLoad.apply(this, arguments); };

var store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function(k, v) { store[k] = String(v); },
  removeItem: function(k) { delete store[k]; },
  key: function(i) { return Object.keys(store)[i] || null; },
  get length() { return Object.keys(store).length; },
};
var handlers = {}, sent = [], watchInfo = { language: 'ja_JP' };
global.Pebble = {
  addEventListener: function(n, f) { handlers[n] = f; },
  sendAppMessage: function(p, ok) { sent.push(p); if (ok) { ok(); } },
  openURL: function() {},
  getActiveWatchInfo: function() { return watchInfo; },
};
var gps = { lat: 35.69, lon: 139.70 };
Object.defineProperty(global, 'navigator', { configurable: true, value: { language: 'ja-JP', geolocation: { getCurrentPosition: function(ok) { ok({ coords: { latitude: gps.lat, longitude: gps.lon } }); } } } });

var cfg          = require('../src/pkjs/odptConfig');
var dirs         = require('../src/pkjs/directions');
var stations     = require('../src/pkjs/stations');
var odptApi      = require('../src/pkjs/odptApi');
var nextdep      = require('../src/pkjs/nextdep');
var userSettings = require('../src/pkjs/userSettings');
var configPage   = require('../src/pkjs/configPage');
var geoText      = require('../src/pkjs/geoText');
var i18n         = require('../src/pkjs/i18n');
require('../src/pkjs/index');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error((m || '') + ' expected ' + y + ' got ' + x); } }

var I = 'odpt.RailDirection:Inbound', O = 'odpt.RailDirection:Outbound';
var IN = 'odpt.RailDirection:InnerLoop', OU = 'odpt.RailDirection:OuterLoop';
var NB = 'odpt.RailDirection:Northbound', SB = 'odpt.RailDirection:Southbound';
function mk(id, lat, lon, d, extra) {
  var s = { id: id, nameJa: 'T' + id.split('.').pop(), railwayId: 'odpt.Railway:Fake.Line1', railwayJa: '一号線', operatorId: 'odpt.Operator:Fake',
            tokenName: 'DefaultApplication', lat: lat, lon: lon, coordSource: 'api', dirs: d };
  for (var k in (extra || {})) { s[k] = extra[k]; }
  return s;
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/* ================= 4 章: 入れ替え・元に戻す・o ================= */
console.log('--- 4 章: 入れ替え（通常路線は矢印が段に固定、方面名が入れ替わる） ---');
var A = dirs.assign([O, I]).dirs;
A[0].dn = '新宿'; A[1].dn = '高尾';
t('登録時に o（登録時の段）を記録する', function() { eq([A[0].o, A[1].o], [0, 1]); });
var B = dirs.swap(A);
t('通常路線: 方面 ID と方面名が入れ替わり、矢印は上段 ⬆・下段 ⬇ のまま', function() {
  eq([B[0].id, B[0].dn, B[0].mark], [O, '高尾', 0]); eq([B[1].id, B[1].dn, B[1].mark], [I, '新宿', 1]); });
t('o は方面と一緒に動く', function() { eq([B[0].o, B[1].o], [1, 0]); });
t('2 回で元に戻る', function() { eq(dirs.swap(B), A); });
t('入れ替え前は既定、入れ替え後は既定でない', function() { ok(dirs.isDefault(A)); ok(!dirs.isDefault(B)); });
t('「元に戻す」: o の順に戻り、矢印も既定（方面名はそのまま）', function() { eq(dirs.defaultOf(B), A); });
t('swap は元の配列を書き換えない', function() { eq(A[0].id, I); });
var L = dirs.assign([OU, IN]).dirs, LS = dirs.swap(L);
t('環状線: ↺・↻ が方面に付いて動く（v0.3.2 と同じ）', function() { eq([LS[0].mark, LS[1].mark], [3, 2]); eq(dirs.defaultOf(LS), L); });
t('1 方面の駅: 入れ替えると「なし」の段も動き、元に戻せる', function() {
  var one = dirs.assign([I]).dirs, s1 = dirs.swap(one);
  eq(s1[0], null); eq([s1[1].id, s1[1].mark, s1[1].o], [I, 1, 0]); ok(!dirs.isDefault(s1)); eq(dirs.defaultOf(s1), one); });
t('3 方面以上から選んだ駅: 選んだ並びが登録時の並び', function() {
  var c = dirs.fromChoice(SB, NB); eq([c[0].o, c[1].o], [0, 1]); ok(dirs.isDefault(c)); ok(!dirs.isDefault(dirs.swap(c))); });

console.log('--- 4.3 移行（o のない v0.3.2 以前の駅） ---');
t('上り／下りの駅（v0.3.2 で入れ替え済み）: assign の規則で o を付け、元に戻すと上りが上段', function() {
  var st = { dirs: [{ id: O, mark: 0 }, { id: I, mark: 1 }] };
  ok(dirs.migrateDirs(st)); eq([st.dirs[0].o, st.dirs[1].o], [1, 0]); eq(dirs.defaultOf(st.dirs)[0].id, I); });
t('上り／下りの駅（既定のまま）: 既定と判定', function() {
  var st = { dirs: [{ id: I, mark: 0 }, { id: O, mark: 1 }] }; dirs.migrateDirs(st); ok(dirs.isDefault(st.dirs)); });
t('北行・南行など: 今の並びを登録時の並びとみなす', function() {
  var st = { dirs: [{ id: SB, mark: 0 }, { id: NB, mark: 1 }] }; dirs.migrateDirs(st); eq([st.dirs[0].o, st.dirs[1].o], [0, 1]); });
t('環状線（入れ替え済み）: 内回りが上段に戻る', function() {
  var st = { dirs: [{ id: OU, mark: 3 }, { id: IN, mark: 2 }] }; dirs.migrateDirs(st); eq(dirs.defaultOf(st.dirs)[0].id, IN); });
t('1 方面の駅: 下りだけなら o=1', function() { var st = { dirs: [{ id: O, mark: 0 }, null] }; dirs.migrateDirs(st); eq(st.dirs[0].o, 1); });
t('移行は 1 回だけ（o がある駅は何もしない）', function() { var st = { dirs: clone(A) }; ok(!dirs.migrateDirs(st)); });
t('o は必須: o のない駅・同じ o が 2 つは検査で不正', function() {
  ok(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, [{ id: I, mark: 0 }, { id: O, mark: 1 }])).length > 0);
  ok(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, [{ id: I, mark: 0, o: 0 }, { id: O, mark: 1, o: 0 }])).length > 0);
  eq(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, clone(A))), []); });
t('読み込み時に移行して書き戻す（2 回目は書き換えない）', function() {
  store = {};
  store[stations.KEY] = JSON.stringify([mk('odpt.Station:Fake.Line1.Old', 35.69, 139.7, [{ id: O, mark: 0 }, { id: I, mark: 1 }])]);
  var l = stations.load(); eq(l.length, 1); eq([l[0].dirs[0].o, l[0].dirs[1].o], [1, 0]);
  var saved = JSON.parse(store[stations.KEY]); eq(saved[0].dirs[0].o, 1, '書き戻し');
  var before = store[stations.KEY]; stations.load(); eq(store[stations.KEY], before); });
t('書き出しデータ（v0.3.2 形式）の読み込みでも o を付ける', function() {
  var r = stations.parseImport(JSON.stringify({ stations: [mk('odpt.Station:Fake.Line1.Old', 35.69, 139.7, [{ id: I, mark: 0 }, { id: O, mark: 1 }])] }), 20, 150);
  ok(r.ok); eq(r.list[0].dirs[1].o, 1); });

console.log('--- 5.2 方面名の保存データ ---');
t('dn・dnEn・dnSet は任意。長すぎる・型違いは検査で不正', function() {
  var d = clone(A); d[0].dnEn = 'Shinjuku'; d[0].dnSet = true;
  eq(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, d)), []);
  var d2 = clone(A); d2[0].dn = new Array(20).join('あ');   /* 57 バイト */
  ok(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, d2)).length > 0);
  var d3 = clone(A); d3[0].dnSet = 'yes'; ok(stations.validateStation(mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, d3)).length > 0); });
t('読み込み（parseImport）は長すぎる方面名を捨てて駅は残す', function() {
  var d = clone(A); d[0].dn = new Array(20).join('あ');
  var r = stations.parseImport(JSON.stringify({ stations: [mk('odpt.Station:Fake.Line1.X', 35.69, 139.7, d)] }), 20, 150);
  ok(r.ok); eq(r.list[0].dirs[0].dn, undefined); eq(r.list[0].dirs[1].dn, '高尾'); });
t('検査の英語訳がある', function() { eq(i18n.trErr(i18n.STR, i18n.ERR_EN, 'en', '方面名が不正です'), 'Invalid direction name'); });

console.log('--- 5.1 方面名の決め方 ---');
var RW = { 'odpt:ascendingRailDirection': O, 'odpt:descendingRailDirection': I,
  'odpt:stationOrder': [
    { 'odpt:index': 2, 'odpt:station': 'odpt.Station:Fake.Line1.B', 'odpt:stationTitle': { ja: '中駅', en: 'Naka' } },
    { 'odpt:index': 1, 'odpt:station': 'odpt.Station:Fake.Line1.A', 'odpt:stationTitle': { ja: '起点', en: 'Kiten' } },
    { 'odpt:index': 3, 'odpt:station': 'odpt.Station:Fake.Line1.C', 'odpt:stationTitle': { ja: '終点', en: 'Shuten' } }] };
t('終点: 順方向は最後の駅、逆方向は最初の駅（並びは index 順）', function() {
  eq(dirs.terminalOf(RW, O, 'odpt.Station:Fake.Line1.B'), { ja: '終点', en: 'Shuten' });
  eq(dirs.terminalOf(RW, I, 'odpt.Station:Fake.Line1.B'), { ja: '起点', en: 'Kiten' }); });
t('自駅が終点・並びなし・方面が合わない → null', function() {
  eq(dirs.terminalOf(RW, O, 'odpt.Station:Fake.Line1.C'), null);
  eq(dirs.terminalOf({ 'odpt:stationOrder': [] }, O, 'x'), null); eq(dirs.terminalOf(RW, NB, 'x'), null); });
function ttd(dir, dests) {
  return { 'odpt:railDirection': dir, 'odpt:stationTimetableObject': dests.map(function(d) { return { 'odpt:destinationStation': [d] }; }) };
}
t('行先: 同じ路線内で最も多い行先（自駅・他路線は除く）', function() {
  var tb = [ttd(O, ['odpt.Station:Fake.Line1.C', 'odpt.Station:Fake.Line1.D', 'odpt.Station:Fake.Line1.D', 'odpt.Station:Other.L.Z', 'odpt.Station:Other.L.Z', 'odpt.Station:Other.L.Z']),
            ttd(I, ['odpt.Station:Fake.Line1.A'])];
  eq(dirs.topDestination(tb, O, 'odpt.Railway:Fake.Line1', 'odpt.Station:Fake.Line1.B'), 'odpt.Station:Fake.Line1.D');
  eq(dirs.topDestination(tb, I, 'odpt.Railway:Fake.Line1', 'odpt.Station:Fake.Line1.A'), null); });
t('一般名: 上り・北行など（「方面」は付けない）。English は Inbound など', function() {
  eq(dirs.genericDirName('odpt.RailDirection:Tokyu.Inbound', 'ja'), '上り'); eq(dirs.genericDirName(NB, 'ja'), '北行');
  eq(dirs.genericDirName(I, 'en'), 'Inbound'); eq(dirs.genericDirName('odpt.RailDirection:X', 'ja'), null);
  eq(dirs.dirLabel({ dn: '上り' }, 'ja'), { long: '上り', short: '上り' }); });
t('表記: 「新宿方面」「新宿」、English は「for Shinjuku」（英語名がなければ日本語名）', function() {
  eq(dirs.dirLabel({ dn: '新宿', dnEn: 'Shinjuku' }, 'ja'), { long: '新宿方面', short: '新宿' });
  eq(dirs.dirLabel({ dn: '新宿', dnEn: 'Shinjuku' }, 'en'), { long: 'for Shinjuku', short: 'Shinjuku' });
  eq(dirs.dirLabel({ dn: '新宿' }, 'en'), { long: 'for 新宿', short: '新宿' }); eq(dirs.dirLabel({}, 'ja'), null); });
t('送信文字列: 「長い\\n短い」・各 40 バイト以内・UTF-8 の途中で切らない', function() {
  eq(dirs.watchDirName({ dn: '新宿' }, 'ja'), '新宿方面\n新宿'); eq(dirs.watchDirName(null, 'ja'), '');
  var long = new Array(15).join('あ');   /* 14 文字 = 42 バイト */
  var w = dirs.watchDirName({ dn: long }, 'ja').split('\n');
  ok(dirs.utf8Len(w[0]) <= 40 && dirs.utf8Len(w[1]) <= 40, w.join('|')); eq(w[1], new Array(14).join('あ'));
  eq(dirs.cutUtf8('あい', 4), 'あ'); });

/* 偽の ODPT（resolveDirNames 用） */
function fakeGet(log, opt) {
  opt = opt || {};
  return function(ep, params, cb) {
    log.push(ep);
    if (opt.fail) { setTimeout(function() { cb('NETWORK'); }, 0); return; }
    var body = [];
    if (ep === 'odpt:Railway') { body = opt.noOrder ? [{ 'odpt:stationOrder': [] }] : [RW]; }
    else if (ep === 'odpt:StationTimetable') { body = [ttd(O, ['odpt.Station:Fake.Line1.D', 'odpt.Station:Fake.Line1.D']), ttd(I, [])]; }
    else if (ep === 'odpt:Station') { body = [{ 'dc:title': '行先駅', 'odpt:stationTitle': { ja: '行先駅', en: 'Yukisaki' } }]; }
    setTimeout(function() { cb(null, body); }, 0);
  };
}
function resolve(get, st, d) { return new Promise(function(r) { dirs.resolveDirNames(get, st, d, null, function(res, failed) { r({ res: res, failed: failed }); }); }); }

(async function main() {
  var log = [];
  var st = { id: 'odpt.Station:Fake.Line1.B', railwayId: 'odpt.Railway:Fake.Line1' };
  var r1 = await resolve(fakeGet(log), st, dirs.assign([I, O]).dirs);
  t('第 1 候補: 路線の終点（1 回の問い合わせ）', function() { eq(r1.res, [{ ja: '起点', en: 'Kiten' }, { ja: '終点', en: 'Shuten' }]); eq(log, ['odpt:Railway']); });
  log = [];
  var r2 = await resolve(fakeGet(log, { noOrder: true }), st, dirs.assign([I, O]).dirs);
  t('第 2 候補: 並びがない路線は行先、第 3 候補: それも無ければ一般名', function() {
    eq(r2.res, [{ ja: '上り', en: 'Inbound' }, { ja: '行先駅', en: 'Yukisaki' }]); eq(log, ['odpt:Railway', 'odpt:StationTimetable', 'odpt:Station']); });
  log = [];
  var r3 = await resolve(fakeGet(log, { fail: true }), st, dirs.assign([I, O]).dirs);
  t('通信に失敗したときは一般名で埋めない（failed）', function() { eq(r3.res, [null, null]); ok(r3.failed); });
  log = [];
  var r4 = await resolve(fakeGet(log), st, dirs.assign([IN, OU]).dirs);
  t('環状線は自動の方面名を作らない（問い合わせもしない）', function() { eq(r4.res, [null, null]); eq(log, []); });
  t('書き換えた名前（dnSet）は自動で上書きしない', function() {
    var d = dirs.assign([I, O]).dirs; d[0].dn = '自分'; d[0].dnSet = true;
    dirs.applyDirNames(d, [{ ja: '起点', en: 'Kiten' }, { ja: '終点', en: 'Shuten' }]);
    eq([d[0].dn, d[0].dnEn, d[1].dn, d[1].dnEn], ['自分', undefined, '終点', 'Shuten']);
    eq(dirs.dirNameRows(d), []); });

  /* ================= index.js: 送信 ================= */
  console.log('--- 5.3 時計への送信 ---');
  function seedCache(s, tt) {
    var now = new Date();
    var cal = require('../src/pkjs/calendarJp').determineCalendar(nextdep.serviceDate(now));
    localStorage.setItem(cfg.CACHE_PREFIX + s.id + ':' + odptApi.dateKey(nextdep.serviceDate(now)) + ':' + cal, JSON.stringify(tt));
  }
  function hhmm(add) {
    var d = new Date(Date.now() + add * 60000); var h = d.getHours(); if (h < cfg.SERVICE_DAY_START_HOUR) { h += 24; }
    return ('0' + h).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function lastData() { for (var i = sent.length - 1; i >= 0; i--) { if (sent[i].UP_DEPS !== undefined) { return sent[i]; } } return null; }
  var xhrLog = [];
  global.XMLHttpRequest = function() {};
  global.XMLHttpRequest.prototype.open = function(m, u) { this.url = u; };
  global.XMLHttpRequest.prototype.send = function() {
    var self = this, u = decodeURIComponent(this.url), body = [];
    xhrLog.push(u.split('?')[0].split('/').pop());
    if (u.indexOf('/odpt:Railway?') > 0) { body = [RW]; }
    setTimeout(function() { self.status = 200; self.responseText = JSON.stringify(body); self.onload(); }, 0);
  };
  function run() { sent.length = 0; handlers.ready(); }
  var named = clone(A);
  var SN = mk('odpt.Station:Fake.Line1.B', 35.69, 139.70, named);
  store = {}; stations.save([SN]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SN, { up: [hhmm(5)], down: [hhmm(8)] });
  run(); await new Promise(function(r) { setTimeout(r, 30); });
  t('UP_DIR_NAME・DOWN_DIR_NAME に「長い\\n短い」を送る', function() {
    var d = lastData(); eq([d.UP_DIR_NAME, d.DOWN_DIR_NAME], ['新宿方面\n新宿', '高尾方面\n高尾']); eq([d.UP_MARK, d.DOWN_MARK], [0, 1]); });
  t('方面名がある駅は補完の問い合わせをしない', function() { eq(xhrLog, []); });
  store = {}; var SW = mk('odpt.Station:Fake.Line1.B', 35.69, 139.70, dirs.swap(clone(A)));
  stations.save([SW]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SW, { up: [hhmm(5)], down: [hhmm(8)] });
  run(); await new Promise(function(r) { setTimeout(r, 30); });
  t('入れ替え後も UP_MARK=0・DOWN_MARK=1、方面名は方面どおりの段', function() {
    var d = lastData(); eq([d.UP_MARK, d.DOWN_MARK], [0, 1]); eq([d.UP_DIR_NAME, d.DOWN_DIR_NAME], ['高尾方面\n高尾', '新宿方面\n新宿']); });
  store = {}; var SL = mk('odpt.Station:Fake.Line1.B', 35.69, 139.70, dirs.swap(dirs.assign([IN, OU]).dirs));
  stations.save([SL]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SL, { up: [hhmm(5)], down: [hhmm(8)] });
  run(); await new Promise(function(r) { setTimeout(r, 30); });
  t('環状線は入れ替え後に UP_MARK=3・DOWN_MARK=2、方面名は空（時計は内回り/外回り）', function() {
    var d = lastData(); eq([d.UP_MARK, d.DOWN_MARK], [3, 2]); eq([d.UP_DIR_NAME, d.DOWN_DIR_NAME], ['', '']); });
  store = {}; stations.save([SN]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SN, { up: [hhmm(5)], down: [hhmm(8)] });
  userSettings.setDirName(false); run(); await new Promise(function(r) { setTimeout(r, 30); });
  t('「時計に方面名を出す」オフ → 空文字を送る', function() { var d = lastData(); eq([d.UP_DIR_NAME, d.DOWN_DIR_NAME], ['', '']); });
  userSettings.setDirName(true);
  t('English: 「for X」', function() {
    watchInfo = { language: 'en_US' }; var d0 = clone(A); d0[0].dnEn = 'Shinjuku';
    store = {}; var SE = mk('odpt.Station:Fake.Line1.B', 35.69, 139.70, d0, { nameEn: 'B', railwayEn: 'L1' });
    stations.save([SE]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SE, { up: [hhmm(5)], down: [hhmm(8)] }); run();
    eq(lastData().UP_DIR_NAME, 'for Shinjuku\nShinjuku'); watchInfo = { language: 'ja_JP' }; });
  /* 補完: 方面名のない駅は送信の後に裏で補い、送り直す */
  store = {}; xhrLog = []; var SO = mk('odpt.Station:Fake.Line1.B', 35.69, 139.70, [{ id: I, mark: 0 }, { id: O, mark: 1 }]);
  stations.save([SO]); odptApi.setToken('x', 'DefaultApplication'); seedCache(SO, { up: [hhmm(5)], down: [hhmm(8)] });
  run(); var first = lastData(); await new Promise(function(r) { setTimeout(r, 60); });
  t('補完: 最初の送信は待たずに方面名なし', function() { eq([first.UP_DIR_NAME, first.DOWN_DIR_NAME], ['', '']); });
  t('補完: 路線の終点から方面名を作って保存し、送り直す', function() {
    eq(stations.load()[0].dirs[0].dn, '起点'); eq(lastData().UP_DIR_NAME, '起点方面\n起点'); eq(xhrLog, ['odpt:Railway']); });
  xhrLog = []; run(); await new Promise(function(r) { setTimeout(r, 30); });
  t('補完は 1 駅 1 回（2 回目は問い合わせない）', function() { eq(xhrLog, []); });
  t('データを消す（メンテナンス）で補完の記録も消す', function() {
    store[odptApi.DN_TRIED_KEY] = '{"x":1}';
    configPage.applyConfigResponse(JSON.stringify({ action: 'save', clearCache: true }));
    eq(store[odptApi.DN_TRIED_KEY], undefined); });

  console.log('--- 設定: 時計に方面名を出す ---');
  t('既定はオン、保存できる、変わったら送り直す', function() {
    store = {}; eq(userSettings.dirName(), true);
    var r = configPage.applyConfigResponse(JSON.stringify({ action: 'save', dirName: false }));
    eq(userSettings.dirName(), false); ok(r.displayChanged);
    r = configPage.applyConfigResponse(JSON.stringify({ action: 'save', dirName: 'no' })); eq(userSettings.dirName(), false); ok(!r.displayChanged);
    userSettings.setDirName(true); });

  /* ================= 3 章: 部分一致 ================= */
  console.log('--- 3 章: 表記の揺れ・部分一致 ---');
  var IDX = geoText.buildStationIndex([
    { 'owl:sameAs': 'odpt.Station:TokyoMetro.Chiyoda.ShinOchanomizu', 'dc:title': '新御茶ノ水', 'odpt:stationTitle': { ja: '新御茶ノ水', en: 'Shin-ochanomizu' }, 'odpt:railway': 'odpt.Railway:TokyoMetro.Chiyoda', 'odpt:operator': 'odpt.Operator:TokyoMetro', 'geo:lat': 35.6 },
    { 'owl:sameAs': 'odpt.Station:JR-East.ChuoSobuLocal.Ochanomizu', 'dc:title': '御茶ノ水', 'odpt:stationTitle': { ja: '御茶ノ水', en: 'Ochanomizu' }, 'odpt:railway': 'odpt.Railway:JR-East.ChuoSobuLocal', 'odpt:operator': 'odpt.Operator:JR-East' },
    { 'owl:sameAs': 'odpt.Station:TokyoMetro.Marunouchi.Shinjuku', 'dc:title': '新宿', 'odpt:stationTitle': { ja: '新宿', en: 'Shinjuku' }, 'odpt:railway': 'odpt.Railway:TokyoMetro.Marunouchi' },
    { 'owl:sameAs': 'odpt.Station:TokyoMetro.Marunouchi.ShinjukuSanchome', 'dc:title': '新宿三丁目', 'odpt:stationTitle': { ja: '新宿三丁目', en: 'Shinjuku-sanchome' }, 'odpt:railway': 'odpt.Railway:TokyoMetro.Marunouchi' },
    { 'owl:sameAs': 'odpt.Station:Toei.Shinjuku.NishiShinjukuGochome', 'dc:title': '西新宿五丁目', 'odpt:stationTitle': { ja: '西新宿五丁目', en: 'Nishi-shinjuku-gochome' }, 'odpt:railway': 'odpt.Railway:Toei.Oedo' },
    { 'owl:sameAs': 'odpt.Station:TokyoMetro.Chiyoda.Kasumigaseki', 'dc:title': '霞ケ関', 'odpt:stationTitle': { ja: '霞ケ関', en: 'Kasumigaseki' } },
    { 'dc:title': 'IDなし' }]);
  function names(q, en) { return geoText.matchIndex(IDX, q, en).map(function(h) { return h.e[en ? 2 : 1] + ':' + h.rank; }); }
  t('索引は 駅ID・日本語名・英語名・路線・事業者 だけ（座標は持たない。ID なしは捨てる）', function() {
    eq(IDX.length, 6); eq(IDX[0], ['odpt.Station:TokyoMetro.Chiyoda.ShinOchanomizu', '新御茶ノ水', 'Shin-ochanomizu', 'odpt.Railway:TokyoMetro.Chiyoda', 'odpt.Operator:TokyoMetro']); });
  t('「御茶の水」で「御茶ノ水」（の／ノ）と「新御茶ノ水」（後方一致）が出る', function() { eq(names('御茶の水'), ['御茶ノ水:0', '新御茶ノ水:2']); });
  t('順位: 完全一致 → 前方 → 後方 → 途中', function() { eq(names('新宿'), ['新宿:0', '新宿三丁目:1', '西新宿五丁目:3']); });
  t('ヶ／ケ、末尾の「駅」、ひらがな→カタカナ、全角英数', function() {
    eq(names('霞ヶ関駅'), ['霞ケ関:0']); eq(names('みぞのくち'), []);   /* 読み（かな）は対象外: 漢字の駅名には当たらない */
    eq(geoText.normJa('ａｂｃ　の・之'), 'abcノノ'); });
  t('英語: 小文字・ハイフン・空白を無視（ochanomizu で Shin-ochanomizu も）', function() {
    eq(names('ochanomizu', true), ['Ochanomizu:0', 'Shin-ochanomizu:2']); eq(names('shinjuku sanchome', true), ['Shinjuku-sanchome:0']); });
  t('英語 1〜2 文字は完全一致のみ、日本語は 1 文字から部分一致', function() { eq(names('sh', true), []); ok(names('茶').length === 2); });
  t('geoText にも日本語の文字列リテラルを置かない（\\u で書く）', function() {
    var src = require('fs').readFileSync(__dirname + '/../src/pkjs/geoText.js', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    var lits = src.match(/'[^'\n]*'/g) || []; ok(lits.every(function(x) { return !/[぀-ヿ一-鿿]/.test(x); }), lits.join(',')); });

  /* ================= 画面（jsdom） ================= */
  var JSDOM;
  try { JSDOM = require('jsdom').JSDOM; } catch (e) {
    console.log('SKIP: jsdom が見つかりません（画面の操作テストは任意）');
    console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
    process.exit(fail === 0 ? 0 : 1);
  }
  var DUMP = [
    { 'owl:sameAs': 'odpt.Station:Fake.Line1.ShinOcha', 'dc:title': '新御茶ノ水', 'odpt:stationTitle': { ja: '新御茶ノ水', en: 'Shin-ochanomizu' }, 'odpt:railway': 'odpt.Railway:Fake.Line1', 'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.60, 'geo:long': 139.61 },
    { 'owl:sameAs': 'odpt.Station:Fake.Line2.Ocha', 'dc:title': '御茶ノ水', 'odpt:stationTitle': { ja: '御茶ノ水', en: 'Ochanomizu' }, 'odpt:railway': 'odpt.Railway:Fake.Line2', 'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.80, 'geo:long': 139.61 }];
  var FT = {
    'odpt.Station:Fake.Line1.ShinOcha': [{ 'odpt:railDirection': I, 'odpt:calendar': 'odpt.Calendar:Weekday', 'odpt:stationTimetableObject': [] },
      { 'odpt:railDirection': O, 'odpt:calendar': 'odpt.Calendar:Weekday', 'odpt:stationTimetableObject': [] },
      { 'odpt:railDirection': I, 'odpt:calendar': 'odpt.Calendar:SaturdayHoliday', 'odpt:stationTimetableObject': [] },
      { 'odpt:railDirection': O, 'odpt:calendar': 'odpt.Calendar:SaturdayHoliday', 'odpt:stationTimetableObject': [] }] };
  var RW1 = { 'dc:title': '一号線', 'odpt:railwayTitle': { ja: '一号線', en: 'Line One' }, 'odpt:ascendingRailDirection': O, 'odpt:descendingRailDirection': I,
    'odpt:stationOrder': [{ 'odpt:index': 1, 'odpt:station': 'odpt.Station:Fake.Line1.Tokyo', 'odpt:stationTitle': { ja: '東京', en: 'Tokyo' } },
                          { 'odpt:index': 2, 'odpt:station': 'odpt.Station:Fake.Line1.ShinOcha', 'odpt:stationTitle': { ja: '新御茶ノ水', en: 'Shin-ochanomizu' } },
                          { 'odpt:index': 3, 'odpt:station': 'odpt.Station:Fake.Line1.Takao', 'odpt:stationTitle': { ja: '高尾', en: 'Takao' } }] };
  var reqLog = [], dumpFail = false;
  function installXhr(win) {
    win.XMLHttpRequest = function() {};
    win.XMLHttpRequest.prototype.open = function(m, u) { this.url = u; };
    win.XMLHttpRequest.prototype.send = function() {
      var self = this, u = decodeURIComponent(this.url), body = [];
      var q = function(key) { var m = new RegExp('[?&]' + key.replace(/[:.]/g, '\\$&') + '=([^&]*)').exec(u); return m ? m[1] : null; };
      reqLog.push(u.replace(/acl:consumerKey=[^&]*/, 'K').split('/').pop());
      if (u.indexOf('/odpt:Station.json?') > 0) {
        if (dumpFail) { win.setTimeout(function() { self.status = 500; self.responseText = ''; self.onload(); }, 0); return; }
        body = DUMP;
      }
      else if (u.indexOf('/odpt:Station?') > 0) {
        var id = q('owl:sameAs'), ttl = q('dc:title');
        body = DUMP.filter(function(d) { return d['owl:sameAs'] === id || d['dc:title'] === ttl; });
      }
      else if (u.indexOf('/odpt:Railway?') > 0) { body = q('owl:sameAs') === 'odpt.Railway:Fake.Line1' ? [RW1] : [{ 'dc:title': '二号線' }]; }
      else if (u.indexOf('/odpt:StationTimetable?') > 0) { body = FT[q('odpt:station')] || []; }
      win.setTimeout(function() { self.status = 200; self.responseText = JSON.stringify(body); self.onload(); }, 0);
    };
  }
  /* jsdom の localStorage は画面ごとに別なので、開く前に seed の内容を入れておく */
  function openPage(cb, url, seed) {
    var html = Buffer.from(configPage.buildConfigUrl({ watchLang: 'ja_JP' }).split('base64,')[1], 'base64').toString('utf8');
    var closed = [];
    var dom = new JSDOM(html, {
      url: url || 'https://config.test/', runScripts: 'dangerously', pretendToBeVisual: true,
      beforeParse: function(win) {
        try { for (var k in (seed || {})) { win.localStorage.setItem(k, seed[k]); } } catch (eS) { /* about:blank では使えない */ }
        installXhr(win);
        win.PTN_CLOSE = function(o) { closed.push(o); };
        win.confirm = function() { throw new Error('confirm() は使わない'); };
        win.alert = function() { throw new Error('alert() は使わない'); };
        win.scrollTo = function() {};
        win.navigator.geolocation = { getCurrentPosition: function(ok) { ok({ coords: { latitude: 35.60, longitude: 139.61 } }); } };
      }
    });
    return cb(dom.window, closed);
  }
  function $(w, id) { return w.document.getElementById(id); }
  function click(w, el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
  function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
  function btn(w, a, i) { return w.document.querySelector('button[data-a="' + a + '"][data-i="' + i + '"]'); }
  function dl(w, i) { return $(w, 'dl' + i).textContent; }

  console.log('--- 画面: 登録駅（2 行の方面・入れ替え・元に戻す・方面名の編集） ---');
  store = {}; userSettings.setDirName(true);
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');
  var named2 = clone(A); named2[0].dn = '東京'; named2[1].dn = '高尾';
  stations.save([mk('odpt.Station:Fake.Line1.ShinOcha', 35.60, 139.61, named2),
                 mk('odpt.Station:Fake.Line1.Loop', 36.0, 139.0, dirs.assign([IN, OU]).dirs)]);
  await openPage(async function(w, closed) {
    click(w, $(w, 'go-stations'));
    t('方面を 2 行で出す（矢印と方面名）', function() { eq(dl(w, 0), '上段 ⬆ 東京方面下段 ⬇ 高尾方面'); });
    t('既定のときは「元に戻す」を押せない', function() { ok(btn(w, 'restore', 0).disabled); });
    t('TIPS 2 の 1 行を登録駅の画面に出す', function() { ok($(w, 'v-stations').textContent.indexOf('150m 以上（目安 200m）') >= 0); });
    click(w, btn(w, 'swap', 0));
    t('入れ替え後: 矢印は ⬆⬇ のまま、方面名が入れ替わり「（入れ替え中）」', function() { eq(dl(w, 0), '上段 ⬆ 高尾方面（入れ替え中）下段 ⬇ 東京方面'); ok(!btn(w, 'restore', 0).disabled); });
    click(w, btn(w, 'swap', 1));
    t('環状線の入れ替え: ↻ 外回りが上段に（入れ替え中）', function() { eq(dl(w, 1), '上段 ↻ 外回り（入れ替え中）下段 ↺ 内回り'); });
    click(w, btn(w, 'restore', 1));
    t('「元に戻す」で既定に戻る', function() { eq(dl(w, 1), '上段 ↺ 内回り下段 ↻ 外回り'); ok(btn(w, 'restore', 1).disabled); });
    click(w, btn(w, 'dnedit', 0));
    t('方面名を編集: 上段・下段の入力欄（最大 10 文字）', function() { eq($(w, 'dn0_0').getAttribute('maxlength'), '10'); ok($(w, 'dn0_1')); });
    $(w, 'dn0_0').value = '四ツ谷方面'; $(w, 'dn0_1').value = '';
    click(w, btn(w, 'dnok', 0));
    t('書き換え: 「方面」は除いて保存、入れ替え中の段の名前が変わる', function() { eq(dl(w, 0), '上段 ⬆ 四ツ谷方面（入れ替え中）下段 ⬇ 東京方面'); });
    click(w, $(w, 'save'));
    var sv = closed[closed.length - 1];
    t('保存データ: 入れ替えの状態・o・書き換えた名前（dnSet）が残る', function() {
      var d = sv.stations[0].dirs;
      eq([d[0].id, d[0].o, d[0].dn, d[0].dnSet, d[0].mark], [O, 1, '四ツ谷', true, 0]); eq([d[1].id, d[1].o], [I, 0]);
      eq(sv.stations[0].dnTried, undefined); });
    t('保存 → 開き直しで入れ替えの状態が残る', function() {
      var r = configPage.applyConfigResponse(JSON.stringify(sv)); ok(r.stationsChanged);
      eq(stations.load()[0].dirs[0].dn, '四ツ谷'); ok(!dirs.isDefault(stations.load()[0].dirs)); });
  });
  await openPage(async function(w) {
    click(w, $(w, 'go-stations'));
    t('開き直し: 「（入れ替え中）」と「元に戻す」が有効', function() { ok(dl(w, 0).indexOf('（入れ替え中）') >= 0); ok(!btn(w, 'restore', 0).disabled); });
    click(w, btn(w, 'restore', 0));
    t('元に戻す: 書き換えた名前はそのまま、並びと矢印だけ戻る', function() { eq(dl(w, 0), '上段 ⬆ 東京方面下段 ⬇ 四ツ谷方面'); });
  });

  console.log('--- 画面: 方面名の補完（方面名のない登録駅） ---');
  store = {}; reqLog = [];
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');
  stations.save([mk('odpt.Station:Fake.Line1.ShinOcha', 35.60, 139.61, [{ id: I, mark: 0 }, { id: O, mark: 1 }])]);
  await openPage(async function(w, closed) {
    click(w, $(w, 'go-stations'));
    click(w, btn(w, 'map', 0));
    await wait(50);
    t('開いたときに路線の終点から方面名を補う（東京方面・高尾方面）', function() { eq(dl(w, 0), '上段 ⬆ 東京方面下段 ⬇ 高尾方面'); });
    t('補った後も開いている地図は閉じない', function() { ok($(w, 'osm0')); eq($(w, 'mb0').style.display, 'block'); });
    click(w, $(w, 'save'));
    t('保存すると方面名も保存される', function() { eq(closed[0].stations[0].dirs[0].dn, '東京'); eq(closed[0].stations[0].dirs[0].dnEn, 'Tokyo'); });
  });

  console.log('--- 画面: 地図の縮尺（z17・z16・z15） ---');
  await openPage(async function(w) {
    click(w, $(w, 'go-stations')); click(w, btn(w, 'map', 0)); await wait(10);
    function z() { return $(w, 'osm0').getElementsByTagName('img')[0].src.split('/std/')[1].split('/')[0]; }
    function zb(d) { return $(w, 'osm0').querySelector('button.mz[data-z="' + d + '"]'); }
    t('開いたときは z17・「＋」は押せない・縮尺 1/3', function() { eq(z(), '17'); ok(zb(1).disabled); ok(!zb(-1).disabled); ok($(w, 'osm0').textContent.indexOf('縮尺 1/3') >= 0); });
    click(w, zb(-1));
    t('「−」で z16（その場で 3×3 を組み直す）', function() { eq(z(), '16'); eq($(w, 'osm0').getElementsByTagName('img').length, 9); ok($(w, 'osm0').textContent.indexOf('縮尺 2/3') >= 0); });
    click(w, zb(-1));
    t('z15 で「−」は押せない', function() { eq(z(), '15'); ok(zb(-1).disabled); ok(!zb(1).disabled); });
    click(w, w.document.querySelector('button.pd[data-d="N"][data-i="0"]')); await wait(500);
    t('十字ボタンで動かしても縮尺はそのまま', function() { eq(z(), '15'); });
    t('ピンは中央のまま（タイル計算は z を使う）', function() {
      var st = stations.load()[0];
      var L2 = geoText.tileLayout(35.60 + 50 / 111320, 139.61, 15, 340, 220), im = $(w, 'osm0').getElementsByTagName('img')[4];
      ok(Math.abs(parseInt(im.style.top, 10) - L2.tiles[4].top) <= 1, im.style.top + ' vs ' + L2.tiles[4].top); ok(st); });
  });

  console.log('--- 画面: 部分一致の検索・駅索引 ---');
  store = {}; reqLog = [];
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');
  await openPage(async function(w, closed) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    t('設定画面を開いただけでは駅一覧を取得しない', function() { ok(reqLog.every(function(u) { return u.indexOf('Station.json') < 0; })); });
    $(w, 'add-q').value = '御茶の水'; click(w, $(w, 'add-go'));
    await wait(80);
    var picks = w.document.getElementsByClassName('pick');
    t('「御茶の水」で「御茶ノ水」（の／ノの表記違い）と「新御茶ノ水」が出る', function() {
      eq(picks.length, 2); ok(picks[0].textContent.indexOf('御茶ノ水') === 0, picks[0].textContent); ok(picks[1].textContent.indexOf('新御茶ノ水') === 0); });
    t('駅一覧は 1 回だけ取得し、縮めた索引を保存（21 日）', function() {
      eq(reqLog.filter(function(u) { return u.indexOf('Station.json') >= 0; }).length, 1);
      var raw = w.localStorage.getItem('idx:v1:public'); ok(raw); var v = JSON.parse(raw);
      eq(v.d[0].length, 5); ok(raw.indexOf('geo:lat') < 0, '座標などの生データを保存しない'); ok(Date.now() - v.t < 60000); });
    reqLog = [];
    $(w, 'add-q').value = '茶'; click(w, $(w, 'add-go')); await wait(50);
    t('2 回目の検索は駅一覧を取り直さない', function() { ok(reqLog.every(function(u) { return u.indexOf('Station.json') < 0; })); });
    click(w, w.document.getElementsByClassName('pick')[1]);   /* 新御茶ノ水（索引からの候補。座標なし） */
    await wait(80);
    t('索引から選んだ駅は、その駅だけ座標を取ってから時刻表を確認する', function() {
      ok(reqLog.some(function(u) { return u.indexOf('odpt:Station?owl:sameAs=odpt.Station:Fake.Line1.ShinOcha') >= 0; }), reqLog.join('\n'));
      eq($(w, 'clat').value, '35.6'); });
    t('駅を追加する画面も 2 行の方面と方面名（終点）', function() { var tx = $(w, 'add-detail').textContent; ok(tx.indexOf('上段 ⬆ 東京方面') >= 0, tx); ok(tx.indexOf('下段 ⬇ 高尾方面') >= 0); });
    click(w, $(w, 'cadd'));
    click(w, $(w, 'save'));
    t('追加した駅は o と方面名つきで保存される', function() {
      var d = closed[closed.length - 1].stations[0].dirs; eq([d[0].o, d[0].dn, d[1].o, d[1].dn], [0, '東京', 1, '高尾']); });
    click(w, $(w, 'go-api'));
    t('API 画面: 検索用の駅データの容量と取得日を表示', function() { ok($(w, 'idx-state').textContent.indexOf('公共: ') === 0, $(w, 'idx-state').textContent); ok(!$(w, 'idx-del').disabled); });
    click(w, $(w, 'idx-del'));
    t('「検索用の駅データを削除」ですぐに削除', function() { eq(w.localStorage.getItem('idx:v1:public'), null); ok($(w, 'idx-del').disabled); });
  });
  await openPage(async function(w, closed) {
    t('古い版のキーの索引は開いたときに消す', function() { eq(w.localStorage.getItem('idx:v0:public'), null); ok(w.localStorage.getItem('idx:v1:public')); });
    click(w, $(w, 'go-api'));
    var inp = $(w, 't-DefaultApplication'); inp.value = 'new-token-0987654321'; inp.dispatchEvent(new w.Event('input', { bubbles: true }));
    click(w, $(w, 'save'));
    t('トークンを変えて保存すると、その接続先の索引を消す', function() { eq(w.localStorage.getItem('idx:v1:public'), null); });
  }, null, { 'idx:v1:public': JSON.stringify({ t: Date.now(), d: [] }), 'idx:v0:public': 'old' });
  reqLog = [];
  await openPage(async function(w) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    $(w, 'add-q').value = '茶'; click(w, $(w, 'add-go')); await wait(60);
    t('取得から 21 日を過ぎた索引は取り直す', function() {
      eq(reqLog.filter(function(u) { return u.indexOf('Station.json') >= 0; }).length, 1);
      ok(Date.now() - JSON.parse(w.localStorage.getItem('idx:v1:public')).t < 60000); });
  }, null, { 'idx:v1:public': JSON.stringify({ t: Date.now() - 22 * 86400000, d: [] }) });
  dumpFail = true;
  await openPage(async function(w) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    $(w, 'add-q').value = '御茶ノ水'; click(w, $(w, 'add-go')); await wait(60);
    t('駅一覧が取れなくても完全一致の検索は使え、その旨を小さく表示', function() {
      eq(w.document.getElementsByClassName('pick').length, 1); ok($(w, 'add-msg').textContent.indexOf('部分一致の検索は使えませんでした') >= 0); });
  }, 'https://config.test/fail');
  dumpFail = false;
  await openPage(async function(w) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    $(w, 'add-q').value = '茶'; click(w, $(w, 'add-go')); await wait(60);
    t('localStorage が使えない画面でも、画面の中だけで部分一致を使える', function() { eq(w.document.getElementsByClassName('pick').length, 2); });
  }, 'about:blank');

  console.log('--- 画面: TIPS・表示・登録できないときの案内 ---');
  await openPage(async function(w, closed) {
    t('トップに TIPS（折りたたみ・既定は閉じる）と 2 つの TIPS', function() {
      var d = $(w, 'tips'); ok(d && !d.open); ok(d.textContent.indexOf('ボタンの長押しですぐに起動') >= 0); ok(d.textContent.indexOf('同じ駅で 2 路線以上を使うとき') >= 0);
      ok(d.textContent.indexOf('クイック起動（Quick Launch）') >= 0); });
    click(w, $(w, 'go-display'));
    t('表示: 「時計に方面名を出す」スイッチ（既定オン）', function() { ok($(w, 'dirname').checked); ok($(w, 'v-display').textContent.indexOf('時計に方面名を出す') >= 0); });
    $(w, 'dirname').checked = false; $(w, 'dirname').dispatchEvent(new w.Event('change', { bubbles: true }));
    click(w, $(w, 'save'));
    t('オフにして保存すると dirName=false を返す', function() { eq(closed[closed.length - 1].dirName, false); });
  });
  t('150m で登録できないときの案内に、位置を離す方法を追加（既存の削除の案内も残す）', function() {
    var s = i18n.t('ja', 'blockTie', { up: 'A', line: 'B', m: 10 });
    ok(s.indexOf('ホームのある側へ 150m 以上離すと登録できます') >= 0); ok(s.indexOf('既存の駅を削除してから') >= 0);
    ok(i18n.t('en', 'blockTie', { up: 'A', line: 'B', m: 10 }).indexOf('at least 150 m toward its platform side') >= 0); });
  t('English の TIPS・方面名の文言がある', function() {
    ['tip1Title', 'tip1Body', 'tip2Title', 'tip2Body', 'tip2Line', 'dnTitle', 'dnSub', 'restore', 'swapped', 'mapScale', 'idxDel'].forEach(function(k) {
      ok(i18n.STR.en[k] && i18n.STR.ja[k], k); }); });
  t('版数 0.3.3', function() { ok(configPage.buildClientData().version === '0.3.3'); });

  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail === 0 ? 0 : 1);
})();
