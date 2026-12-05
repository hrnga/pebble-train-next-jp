/**
 * v3.4 のテスト: 公共とチャレンジの両方に同じ駅 ID があるときの候補の作り方（F6）と、
 * 登録時の接続先の切り替え（F7）、駅名は代表の接続先の値を使うこと（Q71）。
 * 応答の順（公共が先・チャレンジが先）を両方試す。
 * jsdom が必要: NODE_PATH=/path/to/node_modules node test/test_two_tokens.js
 * 駅・座標・時刻表は手書きの偽データ（実データの写しではない）。駅名は中立の「新宿」。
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
global.Pebble = { addEventListener: function() {}, sendAppMessage: function() {}, openURL: function() {},
                  getActiveWatchInfo: function() { return { language: 'ja_JP' }; } };
Object.defineProperty(global, 'navigator', { configurable: true, value: { language: 'ja-JP' } });

var odptApi    = require('../src/pkjs/odptApi');
var configPage = require('../src/pkjs/configPage');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error((m || '') + ' expected ' + y + ' got ' + x); } }

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) {
  console.log('SKIP: jsdom が見つかりません（このテストは画面の操作が中心）');
  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(0);
}

var PUB = 'DefaultApplication', CHA = 'Challenge2026DefaultApplication';
var I = 'odpt.RailDirection:Inbound', O = 'odpt.RailDirection:Outbound';

/* ---------- 偽の ODPT（接続先ごとに別のデータ） ----------
 * Loop : 両方に ID。座標と時刻表はチャレンジだけ（山手線型）
 * Sub  : 両方に ID。座標と時刻表は公共だけ（都営型）
 * Bare : 両方に ID。座標はどちらにも無い。時刻表はチャレンジだけ
 * Split: 両方に ID。座標は公共だけ、時刻表はチャレンジだけ（Q69）
 * Name : 両方に ID。英語名が接続先で違う。座標と時刻表はチャレンジだけ（Q71）
 * Err  : 両方に ID。座標はチャレンジだけ。公共の時刻表は通信エラー、チャレンジは時刻表あり
 * None : 両方に ID。座標はチャレンジだけ。時刻表はどちらにも無い
 * ErrNone: 両方に ID。座標はチャレンジだけ。公共は通信エラー、チャレンジは 0 件
 * Solo : 公共だけに ID（座標・時刻表あり）
 */
function st(key, lat, lon, en) {
  var d = { 'owl:sameAs': 'odpt.Station:Fake.' + key + '.Shinjuku', 'dc:title': '新宿',
            'odpt:stationTitle': { ja: '新宿', en: en || 'Shinjuku' },
            'odpt:railway': 'odpt.Railway:Fake.' + key, 'odpt:operator': 'odpt.Operator:Fake' };
  if (lat !== null) { d['geo:lat'] = lat; d['geo:long'] = lon; }
  return d;
}
var DATA = {};
DATA[PUB] = [st('Loop', null), st('Sub', 35.701, 139.701), st('Bare', null), st('Split', 35.702, 139.702),
             st('Name', null, null, 'Shinjuku-pub'), st('Err', null), st('None', null), st('ErrNone', null),
             st('Solo', 35.703, 139.703)];
DATA[CHA] = [st('Loop', 35.704, 139.704), st('Sub', null), st('Bare', null), st('Split', null),
             st('Name', 35.705, 139.705, 'Shinjuku'), st('Err', 35.706, 139.706), st('None', 35.707, 139.707),
             st('ErrNone', 35.708, 139.708)];
var TT_OK = [{ 'odpt:railDirection': I, 'odpt:calendar': 'odpt.Calendar:Weekday', 'odpt:stationTimetableObject': [] },
             { 'odpt:railDirection': O, 'odpt:calendar': 'odpt.Calendar:Weekday', 'odpt:stationTimetableObject': [] },
             { 'odpt:railDirection': I, 'odpt:calendar': 'odpt.Calendar:SaturdayHoliday', 'odpt:stationTimetableObject': [] },
             { 'odpt:railDirection': O, 'odpt:calendar': 'odpt.Calendar:SaturdayHoliday', 'odpt:stationTimetableObject': [] }];
var TT = {};   /* TT[接続先][路線キー] = 'ok' | 'err'（無ければ 0 件） */
TT[PUB] = { Sub: 'ok', Err: 'err', ErrNone: 'err', Solo: 'ok' };
TT[CHA] = { Loop: 'ok', Bare: 'ok', Split: 'ok', Name: 'ok', Err: 'ok' };

var delay = {}, reqLog = [];
function tnOf(u) { return u.indexOf('api-challenge.') >= 0 ? CHA : PUB; }
function installXhr(win) {
  win.XMLHttpRequest = function() {};
  win.XMLHttpRequest.prototype.open = function(m, u) { this.url = u; };
  win.XMLHttpRequest.prototype.send = function() {
    var self = this, u = decodeURIComponent(this.url), tn = tnOf(u), status = 200, body = [];
    var q = function(key) { var m = new RegExp('[?&]' + key.replace(/[:.]/g, '\\$&') + '=([^&]*)').exec(u); return m ? m[1] : null; };
    reqLog.push(tn.slice(0, 3) + ' ' + u.replace(/acl:consumerKey=[^&]*/, 'K').split('/').pop());
    if (!(tn in delay)) { status = 500; }
    else if (u.indexOf('/odpt:Station.json?') > 0) { body = DATA[tn]; }
    else if (u.indexOf('/odpt:Station?') > 0) {
      var id = q('owl:sameAs'), ttl = q('dc:title');
      body = DATA[tn].filter(function(d) { return d['owl:sameAs'] === id || d['dc:title'] === ttl; });
    }
    else if (u.indexOf('/odpt:Railway?') > 0) { var r = q('owl:sameAs'); body = [{ 'dc:title': r.split('.').pop(), 'odpt:railwayTitle': { ja: r.split('.').pop(), en: r.split('.').pop() } }]; }
    else if (u.indexOf('/odpt:StationTimetable?') > 0) {
      var k = String(q('odpt:station')).split('.')[2], v = TT[tn][k];
      if (v === 'err') { status = 500; } else if (v === 'ok') { body = TT_OK; }
    }
    win.setTimeout(function() { self.status = status; self.responseText = JSON.stringify(body); self.onload(); }, delay[tn] || 0);
  };
}
function openPage(cb) {
  var html = Buffer.from(configPage.buildConfigUrl({ watchLang: 'ja_JP' }).split('base64,')[1], 'base64').toString('utf8');
  var closed = [];
  var dom = new JSDOM(html, {
    url: 'https://config.test/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse: function(win) {
      installXhr(win);
      win.PTN_CLOSE = function(o) { closed.push(o); };
      win.confirm = function() { throw new Error('confirm() は使わない'); };
      win.alert = function() { throw new Error('alert() は使わない'); };
      win.scrollTo = function() {};
    }
  });
  return cb(dom.window, closed);
}
function $(w, id) { return w.document.getElementById(id); }
function click(w, el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function picks(w) { return Array.prototype.slice.call(w.document.getElementsByClassName('pick')); }
function pickOf(w, key) {
  var ps = picks(w).filter(function(p) { return p.querySelector('.t').textContent.split('　')[1] === key; });
  return ps.length === 1 ? ps[0] : null;
}
function msg(w) { return $(w, 'add-msg').textContent; }

function setTokens(names) {
  store = {};
  [PUB, CHA].forEach(function(n) { odptApi.setToken(names.indexOf(n) >= 0 ? 'tok-' + n.slice(0, 3) + '-1234567890' : '', n); });
  delay = {};
}
/** 検索して key の候補を選び、時刻表の確認まで待つ。登録できれば保存結果の駅を返す */
async function searchPick(q, key, opt) {
  opt = opt || {};
  var res = {};
  await openPage(async function(w, closed) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    $(w, 'add-q').value = q; click(w, $(w, 'add-go'));
    await wait(300);
    res.cards = picks(w).map(function(p) { return p.textContent; });
    var p = pickOf(w, key);
    res.card = p ? p.textContent : null;
    res.ids = picks(w).length;
    if (!p) { return; }
    click(w, p); await wait(300);
    res.msg = msg(w);
    if (!$(w, 'cadd') || $(w, 'add-detail').style.display === 'none') { return; }
    res.clat = $(w, 'clat').value;
    if (opt.manual) { $(w, 'clat').value = '35.71'; $(w, 'clon').value = '139.71'; }
    click(w, $(w, 'cadd'));
    click(w, $(w, 'save'));
    var sv = closed[closed.length - 1];
    res.saved = sv && sv.stations.filter(function(s) { return s.id === 'odpt.Station:Fake.' + key + '.Shinjuku'; })[0];
    res.log = reqLog.slice();
  });
  return res;
}

(async function main() {
  var orders = [['公共が先', 5, 40], ['チャレンジが先', 40, 5]];
  for (var oi = 0; oi < orders.length; oi++) {
    var label = orders[oi][0];
    console.log('--- 両方のトークン・' + label + ' ---');
    setTokens([PUB, CHA]); delay[PUB] = orders[oi][1]; delay[CHA] = orders[oi][2];

    var r = await searchPick('新宿', 'Loop');
    t(label + ': 同じ駅 ID は 1 件にまとめる（9 路線 → 9 件）', function() { eq(r.ids, 9, r.cards.join(' / ')); });
    t(label + ': 山手線型は座標ありで出る（「座標なし」ではない）', function() { ok(r.card && r.card.indexOf('座標なし') < 0, r.card); });
    t(label + ': 山手線型はチャレンジで登録され、座標は API', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat, r.saved.coordSource], [CHA, 35.704, 'api']); });

    r = await searchPick('新宿', 'Sub');
    t(label + ': 都営型は公共で登録され、座標は API', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat, r.saved.coordSource], [PUB, 35.701, 'api']); });

    r = await searchPick('新宿', 'Split');
    t(label + ': 座標は公共・時刻表はチャレンジの駅 → チャレンジで登録、座標は公共の値（Q69）', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat, r.saved.lat0, r.saved.coordSource], [CHA, 35.702, 35.702, 'api']); });

    r = await searchPick('新宿', 'Name');
    t(label + ': 英語名が接続先で違う駅は、代表（座標のある接続先）の名前で登録（Q71）', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.nameEn], [CHA, 'Shinjuku']); });

    r = await searchPick('新宿', 'Err');
    t(label + ': 代表の時刻表が通信エラーでも、別の接続先で取れれば登録できる', function() {
      ok(r.saved, r.msg); eq(r.saved.tokenName, CHA); });

    r = await searchPick('新宿', 'Bare', { manual: true });
    t(label + ': どこにも座標が無い駅は「座標なし」と出る', function() { ok(r.card && r.card.indexOf('座標なし') >= 0, r.card); });
    t(label + ': 座標なしの駅も時刻表のある接続先で、手入力の座標で登録できる', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat, r.saved.coordSource], [CHA, 35.71, 'manual']); });

    r = await searchPick('新宿', 'None');
    t(label + ': どの接続先にも時刻表が無い → 「時刻表データがありません」', function() {
      ok(!r.saved); ok(r.msg.indexOf('この駅の時刻表データがありません') >= 0, r.msg); });

    r = await searchPick('新宿', 'ErrNone');
    t(label + ': 通信エラーがあり、ほかは 0 件 → 「時刻表を取得できませんでした」', function() {
      ok(!r.saved); ok(r.msg.indexOf('時刻表を取得できませんでした') >= 0, r.msg); });

    r = await searchPick('宿', 'Loop');
    t(label + ': 部分一致（索引）から選んだ山手線型も、座標を取りチャレンジで登録', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat, r.saved.coordSource], [CHA, 35.704, 'api']); });
    r = await searchPick('宿', 'Sub');
    t(label + ': 部分一致（索引）から選んだ都営型は公共で登録', function() {
      ok(r.saved, r.msg); eq([r.saved.tokenName, r.saved.lat], [PUB, 35.701]); });
  }

  console.log('--- 片方のトークンだけ（v0.3.3 と同じ動き） ---');
  setTokens([PUB]); delay[PUB] = 5;
  reqLog = [];
  var r1 = await searchPick('新宿', 'Solo');
  t('公共だけ: 公共で登録できる', function() { ok(r1.saved, r1.msg); eq([r1.saved.tokenName, r1.saved.lat], [PUB, 35.703]); });
  t('公共だけ: チャレンジへは問い合わせない', function() { ok(r1.log.every(function(u) { return u.indexOf('Cha') !== 0; }), r1.log.join('\n')); });
  t('公共だけ: 時刻表の問い合わせは 1 回', function() { eq(r1.log.filter(function(u) { return u.indexOf('StationTimetable') >= 0; }).length, 1); });
  setTokens([CHA]); delay[CHA] = 5;
  var r2 = await searchPick('新宿', 'Loop');
  t('チャレンジだけ: チャレンジで登録できる', function() { ok(r2.saved, r2.msg); eq([r2.saved.tokenName, r2.saved.lat], [CHA, 35.704]); });

  t('版数 0.3.4', function() { eq(configPage.buildClientData().version, '0.3.4'); });

  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail === 0 ? 0 : 1);
})();
