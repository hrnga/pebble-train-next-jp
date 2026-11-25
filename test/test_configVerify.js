/**
 * 設定画面の新機能テスト（2026-10-02 追加分）
 *   1. トークン有効性確認（odptApi.verifyToken）
 *   2. 設定画面HTMLの生成と応答処理（configPage。v2.7 でダミー設定は廃止）
 *
 * 実行: node test/test_configVerify.js
 *   - 既定はモックXHR（ネット接続不要）
 *   - 実APIで確認する場合:
 *       ODPT_TOKEN=xxxxx node test/test_configVerify.js --live
 */

'use strict';

var assert = require('assert');
var path   = require('path');

/* ---------- localStorage / XMLHttpRequest のモック ---------- */
var store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem: function(k, v) { store[k] = String(v); },
  removeItem: function(k) { delete store[k]; },
  key: function(i) { return Object.keys(store)[i]; },
  get length() { return Object.keys(store).length; },
};

var xhrPlan = [];   // 次に返す応答を積む
var xhrLog  = [];

function MockXHR() { this._h = {}; }
MockXHR.prototype.open = function(m, u) { this.method = m; this.url = u; };
MockXHR.prototype.send = function() {
  var self = this;
  var plan = xhrPlan.shift() || { status: 200, body: '[]' };
  xhrLog.push({ url: this.url, plan: plan });
  setTimeout(function() {
    if (plan.event === 'timeout') { self.ontimeout && self.ontimeout(); return; }
    if (plan.event === 'error')   { self.onerror   && self.onerror();   return; }
    self.status       = plan.status;
    self.responseText = plan.body;
    self.onload && self.onload();
  }, 0);
};
global.XMLHttpRequest = MockXHR;

var SRC = path.join(__dirname, '..', 'src', 'pkjs');
var cfg         = require(path.join(SRC, 'odptConfig'));
var odptApi     = require(path.join(SRC, 'odptApi'));
var configPage  = require(path.join(SRC, 'configPage'));

function pageHtml() {
  var url = configPage.buildConfigUrl();
  return Buffer.from(url.split('base64,')[1], 'base64').toString('utf8');
}

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('  ✓ ' + name); pass++; }
  catch (e) { console.log('  ✗ ' + name + '\n      ' + e.message); fail++; }
}
function tAsync(name, fn, done) {
  fn(function(err) {
    if (err) { console.log('  ✗ ' + name + '\n      ' + err.message); fail++; }
    else { console.log('  ✓ ' + name); pass++; }
    done();
  });
}

console.log('\n=== configPage: 設定画面HTML ===');

t('接続テストボタンが両トークン分ある', function() {
  store = {};
  var html = pageHtml();
  assert.ok(html.indexOf('id="test-Challenge2026DefaultApplication"') >= 0, 'challenge2026 のテストボタンが無い');
  assert.ok(html.indexOf('id="test-DefaultApplication"') >= 0, 'DefaultApplication のテストボタンが無い');
  assert.ok(html.indexOf('接続テスト') >= 0, 'ボタンラベルが無い');
});

t('開発用ダミー設定の表示が無い（v2.7 で廃止）', function() {
  store = {};
  var html = pageHtml();
  assert.ok(html.indexOf('ダミー') < 0, 'ダミー関連の文言が残っている');
  assert.ok(html.indexOf('id="dummy"') < 0, 'ダミーのトグルが残っている');
});

t('メニューは 4 つ（登録駅 / 表示 / 接続(API) / メンテナンス）', function() {
  var html = pageHtml();
  ['go-stations', 'go-display', 'go-api', 'go-maint'].forEach(function(id) {
    assert.ok(html.indexOf('id="' + id + '"') >= 0, id + ' が無い');
  });
  assert.ok(html.indexOf('接続(API)') >= 0, '「接続(API)」の表記が無い');
});

t('検証用プローブ設定がページに渡る', function() {
  var html = pageHtml();
  assert.ok(html.indexOf('api-challenge.odpt.org') >= 0, 'チャレンジAPIのbaseが無い');
  assert.ok(html.indexOf('odpt.Operator:Odakyu') >= 0, '小田急プローブが無い');
  assert.ok(html.indexOf('odpt.Operator:TokyoMetro') >= 0, 'メトロプローブが無い');
});

t('トークンは画面に表示されない（マスク表示のみ）。ページ内のデータにだけ渡る', function() {
  store = {};
  var secret = 'zzzsupersecrettoken1234567890abcdef';
  odptApi.setToken(secret, 'Challenge2026DefaultApplication');
  var html = pageHtml();
  assert.ok(html.indexOf('zzzs…cdef') >= 0, 'マスク表示が出ていない');
  /* 駅検索のためにページ内スクリプトのデータには渡す（Q5）。表示用の HTML 部分には出さない */
  var body = html.substring(0, html.indexOf('<script>'));
  assert.ok(body.indexOf(secret) < 0, '表示部分にトークンが平文で出ている');
});

t('ページ生成時にトークンをログへ出さない', function() {
  store = {};
  var secret = 'logleaktoken9999888877776666';
  odptApi.setToken(secret, 'Challenge2026DefaultApplication');
  var logged = [], o1 = console.log, o2 = console.error, o3 = console.warn;
  console.log = console.error = console.warn = function(m) { logged.push(String(m)); };
  try { configPage.buildConfigUrl(); } finally { console.log = o1; console.error = o2; console.warn = o3; }
  assert.strictEqual(logged.filter(function(l) { return l.indexOf(secret) >= 0; }).length, 0, 'ログにトークンが出た');
});

t('base64 / percent の両方式でページを生成できる', function() {
  store = {};
  var u1 = configPage.buildConfigUrl();
  assert.ok(u1.indexOf('data:text/html;charset=utf-8;base64,') === 0);
  cfg.CONFIG_URL_ENCODING = 'percent';
  var u2 = configPage.buildConfigUrl();
  cfg.CONFIG_URL_ENCODING = 'base64';
  assert.ok(u2.indexOf('data:text/html;charset=utf-8,') === 0);
  assert.strictEqual(decodeURIComponent(u2.replace('data:text/html;charset=utf-8,', '')),
                     Buffer.from(u1.split('base64,')[1], 'base64').toString('utf8'));
});

t('base64Utf8 は Buffer と一致する（日本語・絵文字・記号）', function() {
  ['', 'a', 'ab', 'abc', 'abcd', '日本語ABC', '⬆⬇↺↻', '𠮷野家😀', '<>&"\''].forEach(function(s) {
    assert.strictEqual(configPage.base64Utf8(s), Buffer.from(s, 'utf8').toString('base64'), s);
  });
});

t('redactUrl: 短いトークンでも確実に伏せる（回帰）', function() {
  /* 旧実装 url.replace(token,'***') は token="t" で
     "h***tps://...consumerKey=t" となりトークンが生で残っていた */
  var u = 'https://api-challenge.odpt.org/api/v4/odpt:Operator?owl%3AsameAs=x&acl:consumerKey=t';
  var r = odptApi.redactUrl(u);
  assert.ok(r.indexOf('consumerKey=***') >= 0, '伏せ字になっていない: ' + r);
  assert.ok(/^https:\/\//.test(r), 'URLが潰れている: ' + r);
  assert.ok(!/consumerKey=t$/.test(r), 'トークンが残っている: ' + r);

  var enc = odptApi.redactUrl('https://x/y?acl%3AconsumerKey=abcdef&z=1');
  assert.ok(enc.indexOf('acl%3AconsumerKey=***') >= 0, 'エンコード形式を伏せていない: ' + enc);
  assert.ok(enc.indexOf('z=1') >= 0, '後続パラメータまで消えている: ' + enc);
});

console.log('\n=== configPage: 応答処理 ===');

t('save でトークンが保存され、キャッシュが破棄される', function() {
  store = {};
  store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday'] = '{"up":[],"down":[]}';
  var r = configPage.applyConfigResponse(JSON.stringify({
    action: 'save', challenge2026: 'newtoken-1234567890',
  }));
  assert.strictEqual(r.saved, true);
  assert.strictEqual(r.cacheCleared, true);
  assert.strictEqual(odptApi.getToken('Challenge2026DefaultApplication'), 'newtoken-1234567890');
  assert.ok(!store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday'], 'キャッシュが残っている');
});

t('clearCache フラグでキャッシュだけ削除される（トークンは変わらない）', function() {
  store = {};
  odptApi.setToken('keep-1234567890', 'Challenge2026DefaultApplication');
  store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday'] = '{}';
  var r = configPage.applyConfigResponse(JSON.stringify({ action: 'save', clearCache: true }));
  assert.strictEqual(r.cacheCleared, true);
  assert.strictEqual(r.saved, false);
  assert.strictEqual(odptApi.getToken('Challenge2026DefaultApplication'), 'keep-1234567890');
  assert.ok(!store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday']);
});

t('空欄トークンは既存値を消さない', function() {
  store = {};
  odptApi.setToken('keepme-token-value', 'Challenge2026DefaultApplication');
  configPage.applyConfigResponse(JSON.stringify({
    action: 'save', challenge2026: '', defaultApp: '',
  }));
  assert.strictEqual(odptApi.getToken('Challenge2026DefaultApplication'),
                     'keepme-token-value');
});

t('cancel では何も変わらない（駅・トークン・キャッシュ）', function() {
  store = {};
  odptApi.setToken('keep-1234567890', 'DefaultApplication');
  store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday'] = '{}';
  var r = configPage.applyConfigResponse(JSON.stringify({ action: 'cancel', challenge2026: 'x', clearCache: true, stations: [] }));
  assert.strictEqual(r.saved, false);
  assert.strictEqual(r.cacheCleared, false);
  assert.strictEqual(r.stationsChanged, false);
  assert.strictEqual(odptApi.getToken('DefaultApplication'), 'keep-1234567890');
  assert.ok(store[cfg.CACHE_PREFIX + 'foo:2026-10-02:weekday']);
});

console.log('\n=== odptApi.verifyToken: トークン有効性確認 ===');

var asyncTests = [
  function(done) {
    tAsync('未設定なら NO_TOKEN を返す', function(cb) {
      store = {};
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, false);
          assert.strictEqual(r.code, 'NO_TOKEN');
          assert.ok(r.message.indexOf('未入力') >= 0, 'message=' + r.message);
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('200 + データあり → 有効', function(cb) {
      store = {};
      odptApi.setToken('valid-token', 'Challenge2026DefaultApplication');
      xhrPlan = [{ status: 200, body: JSON.stringify([{ 'dc:title': '小田急電鉄' }]) }];
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, true);
          assert.strictEqual(r.title, '小田急電鉄');
          assert.ok(r.message.indexOf('有効') >= 0, 'message=' + r.message);
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('403 → 認証失敗（種類の取り違えを示唆）', function(cb) {
      store = {};
      odptApi.setToken('bad-token', 'Challenge2026DefaultApplication');
      xhrPlan = [{ status: 403, body: 'Invalid acl:consumerKey.' }];
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, false);
          assert.strictEqual(r.code, 'HTTP_403');
          assert.ok(r.message.indexOf('403') >= 0, 'message=' + r.message);
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('200 だが空配列 → ライセンス種別違いとして NG', function(cb) {
      store = {};
      odptApi.setToken('wrong-license', 'Challenge2026DefaultApplication');
      xhrPlan = [{ status: 200, body: '[]' }];
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, false);
          assert.strictEqual(r.code, 'EMPTY');
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('タイムアウトを検出する', function(cb) {
      store = {};
      odptApi.setToken('t', 'Challenge2026DefaultApplication');
      xhrPlan = [{ event: 'timeout' }];
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, false);
          assert.strictEqual(r.code, 'TIMEOUT');
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('override 検証後に保存済みトークンを壊さない', function(cb) {
      store = {};
      odptApi.setToken('original-token', 'Challenge2026DefaultApplication');
      xhrPlan = [{ status: 200, body: JSON.stringify([{ 'dc:title': '小田急電鉄' }]) }];
      odptApi.verifyToken('Challenge2026DefaultApplication', 'typed-token', function(r) {
        try {
          assert.strictEqual(r.ok, true);
          assert.ok(xhrLog[xhrLog.length - 1].url.indexOf('typed-token') >= 0,
                    '入力値で検証していない');
          assert.strictEqual(odptApi.getToken('Challenge2026DefaultApplication'),
                             'original-token', '保存済みトークンが上書きされた');
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('DefaultApplication はセンター用baseを使う', function(cb) {
      store = {};
      odptApi.setToken('center-token', 'DefaultApplication');
      xhrPlan = [{ status: 200, body: JSON.stringify([{ 'dc:title': '東京メトロ' }]) }];
      odptApi.verifyToken('DefaultApplication', null, function(r) {
        try {
          assert.strictEqual(r.ok, true);
          var u = xhrLog[xhrLog.length - 1].url;
          assert.ok(u.indexOf('https://api.odpt.org/') === 0,
                    'センター用baseでない: ' + u);
          assert.ok(u.indexOf('TokyoMetro') >= 0, 'メトロを問い合わせていない');
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },

  function(done) {
    tAsync('ログ用URLにトークンが出ない', function(cb) {
      store = {};
      var secret = 't';   /* 短いトークンでも漏れないことを確かめる */
      odptApi.setToken(secret, 'Challenge2026DefaultApplication');
      xhrPlan = [{ status: 200, body: JSON.stringify([{ 'dc:title': '小田急電鉄' }]) }];
      var logged = [];
      var orig = console.log;
      console.log = function(m) { logged.push(String(m)); };
      odptApi.verifyToken('Challenge2026DefaultApplication', null, function() {
        console.log = orig;
        try {
          var leak = logged.filter(function(l) {
            return /consumerKey=(?!\*\*\*)/.test(l);
          });
          assert.strictEqual(leak.length, 0, 'トークンがログに漏れている: ' + leak[0]);
          var broken = logged.filter(function(l) { return /h\*\*\*tps/.test(l); });
          assert.strictEqual(broken.length, 0, 'URLが潰れている: ' + broken[0]);
          cb();
        } catch (e) { cb(e); }
      });
    }, done);
  },
];

(function runAsync(i) {
  if (i >= asyncTests.length) {
    console.log('\n--------------------------------');
    console.log('pass=' + pass + ' fail=' + fail);
    process.exit(fail === 0 ? 0 : 1);
    return;
  }
  asyncTests[i](function() { runAsync(i + 1); });
})(0);
