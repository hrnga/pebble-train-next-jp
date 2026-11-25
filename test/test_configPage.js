/**
 * 設定ページ（WebView 内のコード）の画面操作テスト（v2.7）
 * jsdom が無い環境ではスキップする（`npm install jsdom` を別ディレクトリで行い NODE_PATH で渡す）。
 *   例: NODE_PATH=/path/to/node_modules node test/test_configPage.js
 * 駅・時刻表は偽の ODPT 応答（実在する必要のないテスト用データ）を使う。
 */
'use strict';

var JSDOM;
try { JSDOM = require('jsdom').JSDOM; } catch (e) {
  console.log('SKIP: jsdom が見つかりません（このテストは任意）');
  process.exit(0);
}

var store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function(k, v) { store[k] = String(v); },
  removeItem: function(k) { delete store[k]; },
  key: function(i) { return Object.keys(store)[i] || null; },
  get length() { return Object.keys(store).length; },
};
var configPage = require('../src/pkjs/configPage');
var odptApi    = require('../src/pkjs/odptApi');
var stations   = require('../src/pkjs/stations');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }
function eq(a, b) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error('expected ' + y + ' got ' + x); } }

/* ---------- 偽の ODPT ---------- */
function tt(dir, cal) {
  return { 'odpt:railDirection': 'odpt.RailDirection:' + dir, 'odpt:calendar': 'odpt.Calendar:' + cal,
           'odpt:stationTimetableObject': [{ 'odpt:departureTime': '06:00' }] };
}
var FAKE = {
  stations: {
    'テスト一': [
      { 'owl:sameAs': 'odpt.Station:Fake.Line1.TestOne', 'dc:title': 'テスト一', 'odpt:railway': 'odpt.Railway:Fake.Line1',
        'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.0, 'geo:long': 139.0 },
      { 'owl:sameAs': 'odpt.Station:Fake.Line2.TestOne', 'dc:title': 'テスト一', 'odpt:railway': 'odpt.Railway:Fake.Line2',
        'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 35.0005, 'geo:long': 139.0 }   // 約 55m 北（Line1 の 150m 以内）
    ],
    'テスト二': [
      { 'owl:sameAs': 'odpt.Station:Fake.Loop.TestTwo', 'dc:title': 'テスト二', 'odpt:railway': 'odpt.Railway:Fake.Loop',
        'odpt:operator': 'odpt.Operator:Fake', 'geo:lat': 36.0, 'geo:long': 140.0 }
    ],
    'テスト三': [
      { 'owl:sameAs': 'odpt.Station:Fake.Line1.TestThree', 'dc:title': 'テスト三', 'odpt:railway': 'odpt.Railway:Fake.Line1',
        'odpt:operator': 'odpt.Operator:Fake' }   // 座標なし
    ]
  },
  railways: { 'odpt.Railway:Fake.Line1': '一号線', 'odpt.Railway:Fake.Line2': '二号線', 'odpt.Railway:Fake.Loop': '環状線' },
  timetables: {
    'odpt.Station:Fake.Line1.TestOne':   [tt('Inbound', 'Weekday'), tt('Outbound', 'Weekday'), tt('Inbound', 'SaturdayHoliday'), tt('Outbound', 'SaturdayHoliday')],
    'odpt.Station:Fake.Line2.TestOne':   [tt('Inbound', 'Weekday'), tt('Outbound', 'Weekday'), tt('Inbound', 'SaturdayHoliday'), tt('Outbound', 'SaturdayHoliday')],
    'odpt.Station:Fake.Loop.TestTwo':    [tt('InnerLoop', 'Weekday'), tt('OuterLoop', 'Weekday'), tt('InnerLoop', 'Saturday'), tt('OuterLoop', 'Saturday'), tt('InnerLoop', 'Holiday'), tt('OuterLoop', 'Holiday')],
    'odpt.Station:Fake.Line1.TestThree': [tt('Inbound', 'Weekday'), tt('Inbound', 'SaturdayHoliday')]   // 1 方面のみ
  }
};

function installXhr(win) {
  win.XMLHttpRequest = function() {};
  win.XMLHttpRequest.prototype.open = function(m, u) { this.url = u; };
  win.XMLHttpRequest.prototype.send = function() {
    var self = this, u = decodeURIComponent(this.url), body = [];
    var q = function(key) { var m = new RegExp('[?&]' + key.replace(/[:.]/g, '\\$&') + '=([^&]*)').exec(u); return m ? m[1] : null; };
    if (u.indexOf('/odpt:Station?') > 0) { body = FAKE.stations[q('dc:title')] || []; }
    else if (u.indexOf('/odpt:Railway?') > 0) { var n = FAKE.railways[q('owl:sameAs')]; body = n ? [{ 'dc:title': n }] : []; }
    else if (u.indexOf('/odpt:StationTimetable?') > 0) { body = FAKE.timetables[q('odpt:station')] || []; }
    else if (u.indexOf('/odpt:Operator?') > 0) { body = [{ 'dc:title': 'テスト事業者' }]; }
    win.setTimeout(function() { self.status = 200; self.responseText = JSON.stringify(body); self.onload(); }, 0);
  };
}

var LANG_NAV = 'ja-JP';   /* v3.0: 自動の言語判定をスマホの言語（日本語）にそろえる。English の検証は test_v30.js */
function openPage(opts, cb) {
  var url = configPage.buildConfigUrl();
  var html = Buffer.from(url.split('base64,')[1], 'base64').toString('utf8');
  var closed = [];
  var dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse: function(win) {
      try { Object.defineProperty(win.navigator, 'language', { value: LANG_NAV, configurable: true }); } catch (e0) { /* noop */ }
      installXhr(win);
      win.PTN_CLOSE = function(o) { closed.push(o); };
      win.confirm = function() { throw new Error('confirm() は使わない（v2.9）'); };
      win.scrollTo = function() {};
      win.alert = function() { throw new Error('alert() は使わない（v2.9）'); };
    }
  });
  cb(dom.window, closed);
}
function $(w, id) { return w.document.getElementById(id); }
function click(w, el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function change(w, el, v) { el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); }
function wait(ms) { return new Promise(function(r) { setTimeout(r, ms); }); }
function text(w, id) { return $(w, id).textContent; }
function visible(w, id) { return $(w, id).style.display !== 'none'; }

async function search(w, q) {
  click(w, $(w, 'go-stations')); click(w, $(w, 'st-add'));
  $(w, 'add-q').value = q; click(w, $(w, 'add-go'));
  await wait(30);
}
async function pick(w, i) {
  click(w, w.document.getElementsByClassName('pick')[i]);
  await wait(30);
}
function stationsNow(closedList, w) { click(w, $(w, 'save')); return closedList[closedList.length - 1].stations; }

(async function main() {
  store = {};
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');

  /* 1. 初期表示 */
  await new Promise(function(res) { openPage(null, function(w) {
    t('初回は「未登録」と案内が出る（既定の駅なし）', function() { ok(text(w, 'sum-stations').indexOf('未登録') >= 0); });
    t('トップに 4 メニューとサマリ', function() { ok(text(w, 'sum-display').indexOf('ON') >= 0); ok(text(w, 'sum-api').indexOf('設定あり') >= 0); });
    res();
  }); });

  /* 2. 追加フロー */
  await new Promise(function(res) { openPage(null, async function(w, closed) {
    await search(w, 'テスト一駅');   // 末尾「駅」は取り除いて検索される
    t('同名の駅が全て候補に出る（路線名つき）', function() {
      var cards = w.document.getElementsByClassName('pick');
      eq(cards.length, 2);
      ok(cards[0].textContent.indexOf('一号線') >= 0 && cards[1].textContent.indexOf('二号線') >= 0, cards[0].textContent);
    });
    await pick(w, 0);
    t('候補を選ぶと方面（上段⬆/下段⬇）と座標フォームが出る', function() {
      ok(visible(w, 'add-detail')); ok(text(w, 'add-detail').indexOf('⬆') >= 0 && text(w, 'add-detail').indexOf('⬇') >= 0);
      eq($(w, 'clat').value, '35');
    });
    click(w, $(w, 'cadd'));
    t('追加すると登録駅一覧に 1 件', function() { eq(w.document.getElementsByClassName('card').length >= 1, true); ok(text(w, 'st-count').indexOf('1 / 20') >= 0, text(w, 'st-count')); });

    /* Q10: 同じ場所の別路線は登録を止め、理由を表示する */
    click(w, $(w, 'st-add')); $(w, 'add-q').value = 'テスト一'; click(w, $(w, 'add-go')); await wait(30);
    await pick(w, 1);
    t('Q10: 上位が 150m 以内 → 登録を止め、理由を表示（使われない旨と削除の案内）', function() {
      var m = text(w, 'cmsg');
      ok(m.indexOf('登録できません') >= 0, m); ok(m.indexOf('使われません') >= 0, m);
      ok(m.indexOf('一号線') >= 0, m); ok(m.indexOf('既存の駅を削除') >= 0, m);
    });
    click(w, $(w, 'cadd'));
    t('Q10: 追加ボタンを押しても登録されない', function() { ok(w.document.getElementById('v-add').style.display === 'block'); });
    click(w, $(w, 'add-back'));
    t('Q10: 一覧は 1 件のまま', function() { ok(text(w, 'st-count').indexOf('1 / 20') >= 0, text(w, 'st-count')); });

    /* 山手線型（内回り/外回り） */
    click(w, $(w, 'st-add')); $(w, 'add-q').value = 'テスト二'; click(w, $(w, 'add-go')); await wait(30);
    await pick(w, 0);
    t('山手線型: ↺内回り=上段 / ↻外回り=下段、3 区分のダイヤあり', function() {
      var d = text(w, 'add-detail'); ok(d.indexOf('↺') >= 0 && d.indexOf('↻') >= 0, d);
    });
    click(w, $(w, 'cadd'));

    /* 1 方面のみ + 座標なし */
    click(w, $(w, 'st-add')); $(w, 'add-q').value = 'テスト三'; click(w, $(w, 'add-go')); await wait(30);
    await pick(w, 0);
    t('座標なし → 手入力が必要（空欄）。1 方面のみは「なし」の案内', function() {
      eq($(w, 'clat').value, ''); ok(text(w, 'add-detail').indexOf('1 方面のみ') >= 0);
    });
    click(w, $(w, 'cadd'));
    t('座標未入力では追加できない', function() { ok(text(w, 'cmsg').length > 0); ok(w.document.getElementById('v-add').style.display === 'block'); });
    change(w, $(w, 'clat'), '37.5'); change(w, $(w, 'clon'), '138.5');
    click(w, $(w, 'cadd'));
    t('手入力の座標で追加でき、座標ソースは手動', function() { ok(text(w, 'st-list').indexOf('座標: 手動') >= 0); });

    /* 並べ替え・上下入替・削除 */
    click(w, w.document.querySelector('button[data-a="up"][data-i="2"]'));
    t('↑で並べ替えられる', function() { ok(w.document.getElementsByClassName('t')[1].textContent.indexOf('テスト三') >= 0); });
    click(w, w.document.querySelector('button[data-a="swap"][data-i="0"]'));
    click(w, w.document.querySelector('button[data-a="del"][data-i="0"]'));
    t('削除: 画面内に確認を出し、まだ消さない（v2.9）', function() {
      ok(text(w, 'st-list').indexOf('を登録駅から削除します。よろしいですか？') >= 0); ok(text(w, 'st-count').indexOf('3 / 20') >= 0); });
    click(w, w.document.querySelector('button[data-a="delok"][data-i="0"]'));
    t('削除で 2 件になる', function() { ok(text(w, 'st-count').indexOf('2 / 20') >= 0, text(w, 'st-count')); });

    /* 保存 */
    var saved = stationsNow(closed, w);
    t('保存データ: 件数・方面・座標ソース・トークン名', function() {
      eq(saved.length, 2);
      eq(stations.validateList(saved, 20), []);
      eq(saved[0].nameJa, 'テスト三'); eq(saved[0].coordSource, 'manual'); eq(saved[0].tokenName, 'DefaultApplication');
      eq(saved[1].dirs[0].mark, 2);   // 山手線型 ↺
    });
    var r = configPage.applyConfigResponse(JSON.stringify(closed[closed.length - 1]));
    t('ホスト側が保存し、localStorage に入る', function() { ok(r.stationsChanged); eq(stations.load().length, 2); });
    res();
  }); });

  /* 3. 既存データの表示・Q10 警告・削除確認・全件削除 */
  await new Promise(function(res) { openPage(null, async function(w, closed) {
    t('登録済みの駅がサマリに出る', function() { ok(text(w, 'sum-stations').indexOf('2 件') >= 0, text(w, 'sum-stations')); });
    click(w, $(w, 'go-stations'));
    click(w, w.document.querySelector('button[data-a="del"][data-i="0"]'));
    click(w, w.document.querySelector('button[data-a="delno"][data-i="0"]'));
    t('削除の確認で「やめる」と残り、確認表示も消える', function() {
      ok(text(w, 'st-count').indexOf('2 / 20') >= 0); eq(w.document.getElementsByClassName('askbox').length, 0); });
    res();
  }); });

  await new Promise(function(res) { openPage(null, async function(w, closed) {
    click(w, $(w, 'go-stations'));
    click(w, w.document.querySelector('button[data-a="del"][data-i="0"]'));
    click(w, w.document.querySelector('button[data-a="delok"][data-i="0"]'));
    click(w, w.document.querySelector('button[data-a="del"][data-i="0"]'));
    click(w, w.document.querySelector('button[data-a="delok"][data-i="0"]'));
    t('全件削除できる（0 件）', function() { ok(text(w, 'st-count').indexOf('0 / 20') >= 0); });
    click(w, $(w, 'save'));
    var r = configPage.applyConfigResponse(JSON.stringify(closed[closed.length - 1]));
    t('0 件で保存でき、駅の時刻表キャッシュも消える', function() { ok(r.stationsChanged); eq(stations.load(), []); });
    res();
  }); });

  /* 4. 並べ替えで shadowed になった行の警告 */
  store = {};
  odptApi.setToken('tok-default-1234567890', 'DefaultApplication');
  var A = { id: 'odpt.Station:Fake.Line1.TestOne', nameJa: 'テスト一', railwayId: 'odpt.Railway:Fake.Line1', railwayJa: '一号線', operatorId: 'o',
            tokenName: 'DefaultApplication', lat: 35.0, lon: 139.0, coordSource: 'api',
            dirs: [{ id: 'odpt.RailDirection:Inbound', mark: 0 }, { id: 'odpt.RailDirection:Outbound', mark: 1 }] };
  var B = JSON.parse(JSON.stringify(A)); B.id = 'odpt.Station:Fake.Line2.TestOne'; B.nameJa = 'テスト一(2)'; B.lat = 35.0005;
  stations.save([A, B]);
  await new Promise(function(res) { openPage(null, function(w) {
    click(w, $(w, 'go-stations'));
    t('上位が近い行に「選ばれません」の警告が出る', function() { ok(text(w, 'st-list').indexOf('選ばれません') >= 0); });
    res();
  }); });

  /* 5. メンテナンス: エクスポート / インポート / キャッシュ削除 */
  await new Promise(function(res) { openPage(null, function(w, closed) {
    click(w, $(w, 'go-maint'));
    click(w, $(w, 'ex'));
    var json = $(w, 'io').value;
    t('書き出し: JSON が入る（トークンを含まない）', function() { ok(json.indexOf('"stations"') >= 0); ok(json.indexOf('tok-default') < 0); });
    $(w, 'io').value = stations.exportJson([A]);
    click(w, $(w, 'im'));
    t('読み込み: 画面内に確認を出す（v2.9）', function() { ok(text(w, 'io-msg').indexOf('置き換えます') >= 0, text(w, 'io-msg')); ok($(w, 'imok')); });
    click(w, $(w, 'imok'));
    t('読み込み: 置き換えて保存できる', function() {
      click(w, $(w, 'save'));
      eq(closed[closed.length - 1].stations.length, 1);
    });
    click(w, $(w, 'go-maint')); click(w, $(w, 'cc'));
    click(w, $(w, 'save'));
    t('キャッシュ削除は「保存して閉じる」で実行される（フラグ）', function() { eq(closed[closed.length - 1].clearCache, true); });
    $(w, 'io').value = 'broken';
    click(w, $(w, 'im'));
    t('不正な読み込みはエラー表示で置き換えない', function() { ok(text(w, 'io-msg').indexOf('読み取れません') >= 0); });
    res();
  }); });

  /* 6. 接続テスト（保存済みトークンでも実行できる） */
  await new Promise(function(res) { openPage(null, async function(w, closed) {
    click(w, $(w, 'go-api'));
    click(w, $(w, 'test-DefaultApplication'));
    await wait(30);
    t('保存済みトークンで接続テストできる', function() { ok(text(w, 'res-DefaultApplication').indexOf('有効') >= 0, text(w, 'res-DefaultApplication')); });
    click(w, $(w, 'test-Challenge2026DefaultApplication'));
    t('未設定のトークンは「未入力」', function() { ok(text(w, 'res-Challenge2026DefaultApplication').indexOf('未入力') >= 0); });
    click(w, $(w, 'cancel'));
    t('キャンセルは action=cancel のみ', function() { eq(closed[closed.length - 1], { action: 'cancel' }); });
    res();
  }); });

  /* 7. トークン未設定では検索できない */
  store = {};
  await new Promise(function(res) { openPage(null, async function(w) {
    await search(w, 'テスト一');
    t('トークン未設定 → 検索せず案内を出す', function() { ok(text(w, 'add-msg').indexOf('トークンが未設定') >= 0); });
    res();
  }); });

  console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
  process.exit(fail === 0 ? 0 : 1);
})();
