/**
 * v3.2 のテスト: 地図タイル・英語検索の整形・GPS の代替の設定・トークンの取り方（リンク・入力案内）
 * jsdom が無い環境では、画面の操作テストをスキップする（辞書・設定・駅・送信のテストは実行する）。
 *   例: NODE_PATH=/path/to/node_modules node test/test_geo_search.js
 * 駅・時刻表は偽の ODPT 応答（実在する必要のないテスト用データ）を使う。
 */
'use strict';

var fs = require('fs'), path = require('path');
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
var gps = { lat: 35.0, lon: 139.0 };
Object.defineProperty(global, 'navigator', { configurable: true, value: { language: 'en-US', geolocation: { getCurrentPosition: function(ok) { ok({ coords: { latitude: gps.lat, longitude: gps.lon } }); } } } });

var SRC = path.join(__dirname, '..', 'src', 'pkjs');
var i18n         = require(SRC + '/i18n');
var userSettings = require(SRC + '/userSettings');
var stations     = require(SRC + '/stations');
var odptApi      = require(SRC + '/odptApi');
var nextdep      = require(SRC + '/nextdep');
var cfg          = require(SRC + '/odptConfig');
var configPage   = require(SRC + '/configPage');
require(SRC + '/index');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error('expected ' + y + ' got ' + x); } }
var CJK = /[぀-ヿ㐀-鿿＀-￯]/;

/* ================= 画面（jsdom） ================= */
var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) {
  console.log('SKIP: jsdom が見つかりません（画面の操作テストは任意）');
  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail === 0 ? 0 : 1);
}

function tt(dir, cal) {
  return { 'odpt:railDirection': 'odpt.RailDirection:' + dir, 'odpt:calendar': 'odpt.Calendar:' + cal,
           'odpt:stationTimetableObject': [{ 'odpt:departureTime': '06:00' }] };
}
var FAKE = {
  byJa: { 'テスト': [{ 'owl:sameAs': 'odpt.Station:Fake.Line1.Test', 'dc:title': 'テスト', 'odpt:stationTitle': { ja: 'テスト', en: 'Test' },
    'odpt:railway': 'odpt.Railway:Fake.Line1', 'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.0, 'geo:long': 139.0 }] },
  byEn: { 'Shin Osaka': [{ 'owl:sameAs': 'odpt.Station:Fake.Line1.ShinOsaka', 'dc:title': '新大阪', 'odpt:stationTitle': { ja: '新大阪', en: 'Shin Osaka' },
    'odpt:railway': 'odpt.Railway:Fake.Line1', 'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 34.7, 'geo:long': 135.5 }],
    'Test': [{ 'owl:sameAs': 'odpt.Station:Fake.Line1.Test', 'dc:title': 'テスト', 'odpt:stationTitle': { ja: 'テスト', en: 'Test' },
    'odpt:railway': 'odpt.Railway:Fake.Line1', 'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.0, 'geo:long': 139.0 }] },
  byId: { 'odpt.Station:Fake.Line1.Old': [{ 'owl:sameAs': 'odpt.Station:Fake.Line1.Old', 'dc:title': '古い',
    'odpt:stationTitle': { ja: '古い', en: 'Old' }, 'odpt:railway': 'odpt.Railway:Fake.Line1' }] },
  railways: { 'odpt.Railway:Fake.Line1': { ja: '一号線', en: 'Line One' } },
  timetables: { 'odpt.Station:Fake.Line1.Test': [tt('Inbound', 'Weekday'), tt('Outbound', 'Weekday'), tt('Inbound', 'SaturdayHoliday'), tt('Outbound', 'SaturdayHoliday')] }
};
var reqLog = [];
function installXhr(win) {
  win.XMLHttpRequest = function() {};
  win.XMLHttpRequest.prototype.open = function(m, u) { this.url = u; };
  win.XMLHttpRequest.prototype.send = function() {
    var self = this, u = decodeURIComponent(this.url), body = [];
    var q = function(key) { var m = new RegExp('[?&]' + key.replace(/[:.]/g, '\\$&') + '=([^&]*)').exec(u); return m ? m[1] : null; };
    reqLog.push(u.replace(/acl:consumerKey=[^&]*/, 'acl:consumerKey=***'));
    if (u.indexOf('/odpt:Station?') > 0) {
      body = (q('dc:title') ? FAKE.byJa[q('dc:title')] : q('odpt:stationTitle.en') ? FAKE.byEn[q('odpt:stationTitle.en')] : FAKE.byId[q('owl:sameAs')]) || [];
    }
    else if (u.indexOf('/odpt:Railway?') > 0) { var r = FAKE.railways[q('owl:sameAs')]; body = r ? [{ 'dc:title': r.ja, 'odpt:railwayTitle': { ja: r.ja, en: r.en } }] : []; }
    else if (u.indexOf('/odpt:StationTimetable?') > 0) { body = FAKE.timetables[q('odpt:station')] || []; }
    win.setTimeout(function() { self.status = 200; self.responseText = JSON.stringify(body); self.onload(); }, 0);
  };
}
function openPage(opts, cb) {
  opts = opts || {};
  var url = configPage.buildConfigUrl({ watchLang: opts.watchLang });
  var html = Buffer.from(url.split('base64,')[1], 'base64').toString('utf8');
  var closed = [];
  var dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse: function(win) {
      try { Object.defineProperty(win.navigator, 'language', { value: opts.navLang || 'en-US', configurable: true }); } catch (e0) { /* noop */ }
      installXhr(win);
      win.PTN_CLOSE = function(o) { closed.push(o); };
      win.confirm = function() { throw new Error('confirm() は使わない'); };
      win.alert = function() { throw new Error('alert() は使わない'); };
      win.scrollTo = function() {};
    }
  });
  cb(dom.window, closed, html);
}
function $(w, id) { return w.document.getElementById(id); }
function click(w, el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function change(w, el, v) { if (v !== undefined) { el.value = v; } el.dispatchEvent(new w.Event('change', { bubbles: true })); }
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function viewText(w, id) { return $(w, id).textContent; }
function pickLang(w, v) { var r = w.document.querySelector('input[name="lang"][value="' + v + '"]'); r.checked = true; change(w, r); }


var geoText = require(SRC + '/geoText');
var M = 111320;

console.log('--- geoText: 英語検索の整形 ---');
t('normalizeEn: 小文字・大文字・混在 → 各単語の先頭だけ大文字', function() {
  eq(geoText.normalizeEn('tokyo'), 'Tokyo'); eq(geoText.normalizeEn('TOKYO'), 'Tokyo'); eq(geoText.normalizeEn('tOkYo'), 'Tokyo');
  eq(geoText.normalizeEn('shin-osaka'), 'Shin-Osaka'); eq(geoText.normalizeEn('kami  kitazawa'), 'Kami Kitazawa');
});
t('normalizeEn: 前後の空白・末尾の Station / Sta. / Stn・長音記号', function() {
  eq(geoText.normalizeEn('  tokyo station '), 'Tokyo'); eq(geoText.normalizeEn('Shinjuku Sta.'), 'Shinjuku'); eq(geoText.normalizeEn('ueno STN'), 'Ueno');
  eq(geoText.normalizeEn('ōsaka'), 'Osaka'); eq(geoText.normalizeEn('ŌSAKA'), 'Osaka');
});
t('normalizeEn: Station だけ・空・null でも落ちない', function() { eq(geoText.normalizeEn('Station'), 'Station'); eq(geoText.normalizeEn(''), ''); eq(geoText.normalizeEn(null), ''); });
t('enVariants: 重複なしで最大 4 つ（そのまま／先頭の単語だけ大文字／ハイフン⇔空白）', function() {
  eq(geoText.enVariants('Shin-Osaka'), ['Shin-Osaka', 'Shin-osaka', 'Shin Osaka', 'Shin osaka']);
  eq(geoText.enVariants('Shin Osaka'), ['Shin Osaka', 'Shin osaka', 'Shin-Osaka', 'Shin-osaka']);
  eq(geoText.enVariants('Tokyo'), ['Tokyo']);
});

console.log('--- geoText: 地図タイルの計算 ---');
t('tileLayout: 赤道・経度 0・z=1 は、タイル (1,1) の左上が枠の中央', function() {
  var L = geoText.tileLayout(0, 0, 1, 340, 220), c = L.tiles.filter(function(x) { return x.x === 1 && x.y === 1; })[0];
  ok(c, 'center tile'); eq(c.left, 170); eq(c.top, 110);
});
t('tileLayout: 中心は 3×3 の 5 番目。隣は ±256px', function() {
  var L = geoText.tileLayout(35.0, 139.0, 17, 340, 220); eq(L.tiles.length, 9);
  eq(L.tiles[5].left - L.tiles[4].left, 256); eq(L.tiles[7].top - L.tiles[4].top, 256);
  eq(L.tiles[4].x, Math.floor((139 + 180) / 360 * 131072));
});
t('tileLayout: 北へ 50m 動くと、タイルの位置が約 51px 下がる（z17・緯度 35 度で約 0.98m/px）', function() {
  var a = geoText.tileLayout(35.0, 139.0, 17, 340, 220).tiles[4], b = geoText.tileLayout(35.0 + 50 / M, 139.0, 17, 340, 220).tiles[4];
  eq(b.y, a.y); ok(Math.abs((b.top - a.top) - 51) <= 2, a.top + ' -> ' + b.top); eq(b.left, a.left);
});
t('tileLayout: 極に近い緯度・経度 180 度の折り返しでも範囲内。幅は 100〜512 に丸める', function() {
  var L = geoText.tileLayout(89.9, 180.0, 17, 1000, 220); ok(L.w === 512);
  L.tiles.forEach(function(x) { ok(x.x >= 0 && x.x < 131072 && x.y >= 0 && x.y < 131072); });
  eq(geoText.tileLayout(35, 139, 17, 10, 220).w, 100);
});

console.log('--- userSettings: GPS の代替 ---');
t('gpsFallback の既定は true。保存・不正値の補正', function() {
  store = {}; eq(userSettings.gpsFallback(), true); userSettings.setGpsFallback(false); eq(userSettings.gpsFallback(), false);
  userSettings.setGpsFallback(true); eq(userSettings.gpsFallback(), true); store['setting:gpsFallback'] = 'junk'; eq(userSettings.gpsFallback(), true);
});
t('設定の保存: gpsFallback（boolean）を反映。型違い・欠落は変更しない。clearCache で前回位置を消す', function() {
  store = {}; var r = configPage.applyConfigResponse(encodeURIComponent(JSON.stringify({ action: 'save', gpsFallback: false })));
  eq(userSettings.gpsFallback(), false); eq(r.displayChanged, true);
  configPage.applyConfigResponse(encodeURIComponent(JSON.stringify({ action: 'save', gpsFallback: 'x' }))); eq(userSettings.gpsFallback(), false);
  configPage.applyConfigResponse(encodeURIComponent(JSON.stringify({ action: 'save' }))); eq(userSettings.gpsFallback(), false);
  store[cfg.LAST_POS_KEY] = '{}'; configPage.applyConfigResponse(encodeURIComponent(JSON.stringify({ action: 'save', clearCache: true })));
  eq(store[cfg.LAST_POS_KEY], undefined);
});

(async function main() {
  store = {};
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');

  /* ---------- 表示画面: GPS が取れないとき ---------- */
  await new Promise(function(res) { openPage({ navLang: 'ja-JP' }, function(w, closed) {
    click(w, $(w, 'go-display'));
    t('表示画面に「GPS が取れないとき前回の位置を使う」（既定オン）と説明', function() {
      ok($(w, 'gpsfb').checked); ok(viewText(w, 'v-display').indexOf('3 時間以内の前回の位置') >= 0);
    });
    $(w, 'gpsfb').checked = false; change(w, $(w, 'gpsfb')); click(w, $(w, 'save'));
    t('オフにして保存すると gpsFallback=false が送られる', function() { eq(closed.slice(-1)[0].gpsFallback, false); });
    res();
  }); });
  await new Promise(function(res) { openPage({ navLang: 'en-US' }, function(w) {
    click(w, $(w, 'go-display'));
    t('English: GPS の代替の説明', function() { ok(viewText(w, 'v-display').indexOf('last known position') >= 0); });
    res();
  }); });

  /* ---------- 接続(API): リンク・入力の案内 ---------- */
  store = {};
  await new Promise(function(res) { openPage({ navLang: 'ja-JP' }, function(w) {
    click(w, $(w, 'go-api'));
    t('トークン未設定: 手順 6・リンクは開発者サイト 1 つだけ・ODPT ホームページのリンクはない', function() {
      var d = $(w, 'howto'); eq(d.querySelectorAll('ol li').length, 6);
      var links = [].map.call(w.document.querySelectorAll('#v-api a'), function(a) { return a.getAttribute('href'); });
      eq(links, ['https://developer.odpt.org/']);
      ok(!/www\.odpt\.org/.test(w.document.getElementById('v-api').innerHTML));
    });
    t('手順 5 は「下の欄に貼り付け」、手順 6 は「接続テスト → 保存」', function() {
      var li = $(w, 'howto').querySelectorAll('ol li'); ok(li[4].textContent.indexOf('下の欄') >= 0); ok(li[5].textContent.indexOf('接続テスト') >= 0 && li[5].textContent.indexOf('保存') >= 0);
    });
    t('トークン欄の直前に入力の案内。未設定のときは強調（need）', function() {
      var p = w.document.querySelector('#v-api p.enter'); ok(p); ok(p.className.indexOf('need') >= 0);
      ok(p.textContent.indexOf('下の欄に入力してください') >= 0);
      var kids = [].slice.call($(w, 'v-api').children); ok(kids.indexOf(p) > kids.indexOf($(w, 'howto')));
      ok(kids.indexOf(p) < kids.indexOf(w.document.getElementById('t-DefaultApplication').parentNode));
    });
    t('URL をコピーするボタン（押すと「コピーしました」。clipboard が無くても落ちない）', async function() {
      var wrote = null; Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: function(x) { wrote = x; return Promise.resolve(); } } });
      click(w, $(w, 'howcopy')); await wait(20);
      eq(wrote, 'https://developer.odpt.org/'); eq($(w, 'howcopied').textContent, 'コピーしました');
    });
    res();
  }); });
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');
  await new Promise(function(res) { openPage({ navLang: 'en-US' }, function(w) {
    click(w, $(w, 'go-api'));
    t('トークン設定済み: 入力の案内は強調しない。English でも 6 手順・案内文', function() {
      var p = w.document.querySelector('#v-api p.enter'); ok(p.className.indexOf('need') < 0);
      ok(p.textContent.indexOf('Enter the token you got in the field below') === 0); eq($(w, 'howto').querySelectorAll('ol li').length, 6);
      ok($(w, 'howcopy').textContent === 'Copy URL');
    });
    res();
  }); });

  /* ---------- 英語の駅検索: 大文字・小文字 ---------- */
  store = {}; odptApi.setToken('tok-default-1234567890', 'DefaultApplication'); userSettings.setLang('en');
  async function search(w, q) { reqLog.length = 0; $(w, 'add-q').value = q; click(w, $(w, 'add-go')); await wait(60); }
  function enQueries() { return reqLog.map(function(u) { var m = /odpt:stationTitle\.en=([^&]*)/.exec(u); return m ? m[1] : null; }).filter(Boolean); }
  await new Promise(function(res) { openPage({}, async function(w) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    for (var q of ['test', 'TEST', 'tEsT', 'Test', '  test station ']) {
      await search(w, q);
      t('英語検索: 「' + q + '」→ Test で検索し候補が出る', function() { eq(enQueries()[0], 'Test'); ok(viewText(w, 'add-results').indexOf('Test') >= 0, viewText(w, 'add-msg')); });
    }
    await search(w, 'shin-osaka');
    t('英語検索: shin-osaka → Shin-Osaka → Shin-osaka → Shin Osaka の順に再試行し、見つかったら止める', function() {
      eq(enQueries(), ['Shin-Osaka', 'Shin-osaka', 'Shin Osaka']); ok(viewText(w, 'add-results').indexOf('Shin Osaka') >= 0, viewText(w, 'add-msg'));
    });
    await search(w, 'nowhere');
    t('英語検索: 見つからない → 4 表記までは試さず（1 つしかない）案内。綴りの確認を促す', function() {
      eq(enQueries(), ['Nowhere']); ok(viewText(w, 'add-msg').indexOf('Check the spelling') >= 0, viewText(w, 'add-msg'));
    });
    await search(w, 'ab-cd');
    t('英語検索: 見つからないときの再試行は最大 4 回', function() { eq(enQueries().length, 4); });
    res();
  }); });
  store = {}; odptApi.setToken('tok-default-1234567890', 'DefaultApplication'); userSettings.setLang('ja');
  await new Promise(function(res) { openPage({ navLang: 'ja-JP' }, async function(w) {
    click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
    await search(w, 'テスト駅');
    t('日本語の検索は従来どおり（末尾の「駅」を除く。英語名の検索はしない）', function() {
      ok(reqLog.some(function(u) { return u.indexOf('dc:title=テスト') > 0; })); eq(enQueries(), []);
    });
    res();
  }); });

  /* ---------- 地図: タイル・ピン・出典・失敗の案内 ---------- */
  store = {}; odptApi.setToken('tok-default-1234567890', 'DefaultApplication'); userSettings.setLang('ja');
  stations.save([{ id: 'odpt.Station:Fake.Line1.Test', nameJa: 'テスト', nameEn: 'Test', railwayId: 'odpt.Railway:Fake.Line1', railwayJa: '一号線', operatorId: 'odpt.Operator:Fake',
                   tokenName: 'DefaultApplication', lat: 35.0, lon: 139.0, coordSource: 'api', dirs: [{ id: 'odpt.RailDirection:Inbound', mark: 0 }, { id: 'odpt.RailDirection:Outbound', mark: 1 }] }]);
  await new Promise(function(res) { openPage({ navLang: 'ja-JP' }, async function(w) {
    click(w, $(w, 'go-stations')); click(w, w.document.querySelector('[data-a="map"]'));
    var box = $(w, 'osm0');
    t('地図: タイル 9 枚・ピン・出典（日本語）。iframe・OpenStreetMap の URL はない', function() {
      eq(box.getElementsByTagName('img').length, 9); eq(box.getElementsByClassName('mappin').length, 1);
      ok($(w, 'mb0').textContent.indexOf('出典: 国土地理院') >= 0); eq($(w, 'mb0').getElementsByTagName('iframe').length, 0);
      ok(w.document.documentElement.innerHTML.indexOf('openstreetmap.org') < 0, 'OSM の URL が残っている');
    });
    t('地図: タイルの URL は国土地理院・z17。referrerpolicy=no-referrer、alt は空', function() {
      var im = box.getElementsByTagName('img'); for (var i = 0; i < im.length; i++) {
        ok(/^https:\/\/cyberjapandata\.gsi\.go\.jp\/xyz\/std\/17\/\d+\/\d+\.png$/.test(im[i].src), im[i].src); eq(im[i].getAttribute('referrerpolicy'), 'no-referrer'); eq(im[i].alt, '');
      }
    });
    t('地図: 全タイルの読み込みに失敗したときだけ案内（座標で登録できます）を出す', function() {
      var im = box.getElementsByTagName('img'), fail = box.getElementsByClassName('mapfail')[0];
      for (var i = 0; i < im.length - 1; i++) { im[i].dispatchEvent(new w.Event('error')); }
      eq(fail.style.display, ''); im[im.length - 1].dispatchEvent(new w.Event('error')); eq(fail.style.display, 'flex');
      ok(fail.textContent.indexOf('座標で登録できます') >= 0);
    });
    res();
  }); });
  userSettings.setLang('en');
  await new Promise(function(res) { openPage({}, function(w) {
    click(w, $(w, 'go-stations')); click(w, w.document.querySelector('[data-a="map"]'));
    t('地図: English の出典', function() { ok($(w, 'mb0').textContent.indexOf('Source: Geospatial Information Authority of Japan') >= 0); });
    res();
  }); });

  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail === 0 ? 0 : 1);
})();
