/**
 * 設定画面（Configuration Page）v3.0
 * 設定画面仕様書 2〜3 章
 *
 * 外部ホスティング不要にするため `data:text/html` URI を使う。
 * 画面は 1 つの HTML 内でビューを切り替える（トップ / 登録駅 / 駅を追加 / 表示 / 言語 / 接続(API) / メンテナンス）。
 * v3.0: 画面の文字は辞書（i18n.js）から引く（日本語 / English）。固定の文言は data-i18n 属性で、言語を切り替えたときに差し替える。
 * 入力値は `pebblejs://close#<JSON>` で JS に返り、「保存して閉じる」で確定する。
 *
 * ページ内のコードは configClient.js の clientMain（文字列として埋め込む）。
 * トークンはこのページ内にだけ渡す（駅検索・接続テストで使う）。ログ・URL には出さない。
 *
 * 2 種類のトークン名称:
 *   - DefaultApplication              : ODPTセンター用（標準ライセンス）
 *   - Challenge2026DefaultApplication : チャレンジ2026専用
 */

'use strict';

/* global module, require, encodeURIComponent, localStorage */

var cfg          = require('./odptConfig');
var odptApi      = require('./odptApi');
var userSettings = require('./userSettings');
var stations     = require('./stations');
var directions   = require('./directions');
var client       = require('./configClient');
var i18n         = require('./i18n');
var geoText      = require('./geoText');

var APP_VERSION = '0.3.4';

/** トークンの取り方の案内先（ODPT 開発者サイト。会員登録に近いページ。差分仕様書 v3.2 3.5） */
var ODPT_DEV_URL = 'https://developer.odpt.org/';

/** HTML を組み立てるときの言語（buildConfigUrl が決める）。固定の文言の初期表示に使う */
var PAGE_LANG = 'ja';
function T(key, params) { return i18n.t(PAGE_LANG, key, params); }

/** 入力欄に現在値の「有無」だけを示すためのマスク表示 */
function mask(v) {
  if (!v) { return ''; }
  if (v.length <= 8) { return '********'; }
  return v.substring(0, 4) + '…' + v.substring(v.length - 4);
}

/** HTML として安全な形にエスケープする */
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** 文字列（UTF-16）→ UTF-8 バイト列 */
function utf8Bytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
      var c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xDC00 && c2 <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00); i++; }
    }
    if (c < 0x80)        { out.push(c); }
    else if (c < 0x800)  { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
    else if (c < 0x10000){ out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    else { out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return out;
}

/** UTF-8 の base64（btoa に依存しない） */
function base64Utf8(str) {
  var T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var b = utf8Bytes(str), out = '';
  for (var i = 0; i < b.length; i += 3) {
    var n = (b[i] << 16) | ((i + 1 < b.length ? b[i + 1] : 0) << 8) | (i + 2 < b.length ? b[i + 2] : 0);
    out += T.charAt((n >> 18) & 63) + T.charAt((n >> 12) & 63) +
           (i + 1 < b.length ? T.charAt((n >> 6) & 63) : '=') +
           (i + 2 < b.length ? T.charAt(n & 63) : '=');
  }
  return out;
}

/** HTML → data URI（符号化方式は cfg.CONFIG_URL_ENCODING） */
function toDataUrl(html) {
  if (cfg.CONFIG_URL_ENCODING === 'percent') {
    return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
  }
  return 'data:text/html;charset=utf-8;base64,' + base64Utf8(html);
}

/** JSON を <script> に安全に埋め込める形にする */
function safeJson(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * ページ内で動かすスクリプト全体を組み立てる。
 * ヘルパー関数は stations.js / directions.js の純粋関数を文字列化して前置きする。
 */
function buildClientScript(data) {
  var fns = [
    stations.haversineMeters, stations.findBlocker, stations.findShadowed,
    stations.validateStation, stations.validateList, stations.parseImport, stations.normalizeStation,
    directions.kindOf, directions.markFor, directions.assign, directions.swap, directions.fromChoice,
    /* v3.3 */
    directions.placeDir, directions.defaultOf, directions.isDefault, directions.migrateDirs,
    directions.genericDirName, directions.utf8Len, directions.cutUtf8, directions.dirLabel, directions.validDirName,
    directions.terminalOf, directions.topDestination, directions.dirNameRows, directions.resolveDirNames, directions.applyDirNames,
    geoText.tileLayout, geoText.normalizeEn, geoText.enVariants,
    geoText.normJa, geoText.normEnKey, geoText.buildStationIndex, geoText.matchIndex
  ];
  var helperNames = {
    isNum: 'function isNum(v) { return typeof v === \'number\' && isFinite(v); }',
    endsWith: 'function endsWith(s, tail) { s = String(s); return s.length >= tail.length && s.substring(s.length - tail.length).toLowerCase() === tail.toLowerCase(); }',
    preferredRow: 'function preferredRow(id) { var k = kindOf(id); if (k === \'in\' || k === \'inner\') { return 0; } if (k === \'out\' || k === \'outer\') { return 1; } return null; }'
  };
  var pre = 'var cfg=' + safeJson({
    DIRECTION_UP: cfg.DIRECTION_UP, DIRECTION_DOWN: cfg.DIRECTION_DOWN,
    DIRECTION_INNER_LOOP: cfg.DIRECTION_INNER_LOOP, DIRECTION_OUTER_LOOP: cfg.DIRECTION_OUTER_LOOP
  }) + ';' +
  'var MARK_UP=' + directions.MARK_UP + ',MARK_DOWN=' + directions.MARK_DOWN +
  ',MARK_INNER=' + directions.MARK_INNER + ',MARK_OUTER=' + directions.MARK_OUTER + ';';
  var src = pre + i18n.pageSource();
  for (var k in helperNames) { if (Object.prototype.hasOwnProperty.call(helperNames, k)) { src += helperNames[k] + '\n'; } }
  for (var i = 0; i < fns.length; i++) { src += String(fns[i]) + '\n'; }
  src += String(client.clientMain) + '\n';
  src += 'clientMain(' + safeJson(data) + ');';
  return src;
}

/** ページに渡すデータ（トークンを含む） */
function buildClientData(opts) {
  var probe2026 = cfg.VERIFY_PROBE.Challenge2026DefaultApplication;
  var probeDef  = cfg.VERIFY_PROBE.DefaultApplication;
  return {
    stations: stations.load(),
    showAfterNext: userSettings.showAfterNext(),
    refreshMin: userSettings.refreshMin(),
    alertOn: userSettings.alertOn(),
    gpsFallback: userSettings.gpsFallback(),
    dirName: userSettings.dirName(),
    alertMin: userSettings.alertMin(),
    langSetting: userSettings.lang(),
    watchLang: (opts && typeof opts.watchLang === 'string') ? opts.watchLang : '',
    tokens: {
      Challenge2026DefaultApplication: odptApi.getToken('Challenge2026DefaultApplication') || '',
      DefaultApplication: odptApi.getToken('DefaultApplication') || ''
    },
    cfg: {
      max: cfg.STATIONS_MAX,
      tie: cfg.TIE_RADIUS_M,
      base: cfg.API_BASE,
      calendarIds: cfg.CALENDAR_IDS,
      refreshChoices: userSettings.REFRESH_CHOICES,
      alertMinLo: userSettings.ALERT_MIN_LO,
      alertMinHi: userSettings.ALERT_MIN_HI,
      probe: {
        Challenge2026DefaultApplication: { endpoint: probe2026.endpoint, params: probe2026.params, label: probe2026.label },
        DefaultApplication: { endpoint: probeDef.endpoint, params: probeDef.params, label: probeDef.label }
      }
    },
    version: APP_VERSION
  };
}

var CSS =
'body{font-family:-apple-system,Roboto,sans-serif;margin:0;padding:16px;background:#f4f4f4;color:#222}' +
'h1{font-size:18px;margin:0 0 4px}h2{font-size:16px;margin:0 0 8px}p.sub{font-size:12px;color:#666;margin:0 0 16px}' +
'.card{background:#fff;border-radius:8px;padding:12px;margin:0 0 10px}' +
'.mapf{position:relative;overflow:hidden;height:220px;max-width:512px;background:#e4e4e4;outline:1px solid #ccc}.mapf img{position:absolute;width:256px;height:256px;max-width:none;border:0}' +
'.mappin{position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:#e00;border:3px solid #fff;box-shadow:0 0 3px #000;box-sizing:border-box}' +
'.mapfail{position:absolute;left:0;right:0;top:0;bottom:0;display:none;align-items:center;justify-content:center;text-align:center;padding:10px;font-size:12px;color:#a11;background:#fdeaea}' +
'.t{font-size:15px;font-weight:bold}.m{font-size:12px;color:#555;margin-top:4px;overflow-wrap:anywhere}.sel{user-select:all}' +
'.menu{display:block;width:100%;text-align:left;background:#fff;color:#222;border:none;border-radius:8px;padding:12px;margin:0 0 10px;font-size:15px;font-weight:bold}' +
'.menu span{display:block;font-size:11px;font-weight:normal;color:#666;margin-top:3px}' +
'label.l{display:block;font-size:12px;color:#555;margin:8px 0 4px}' +
'input[type=text],select,textarea{width:100%;box-sizing:border-box;padding:10px;font-size:14px;border:1px solid #ccc;border-radius:6px;font-family:monospace}' +
'textarea{height:110px}' +
'button{padding:12px;font-size:15px;font-weight:bold;border:none;border-radius:8px;background:#ff4700;color:#fff;margin-top:8px;width:100%}' +
'button.sec{background:#888}button.test{background:#0a6ebd;padding:10px;font-size:14px}' +
'button.sm{width:auto;padding:7px 10px;font-size:12px;margin:6px 6px 0 0;background:#556}button.del{background:#b33}' +
'button.back{background:#aaa;width:auto;padding:8px 14px;font-size:13px;margin:0 0 10px}' +
'button:disabled{opacity:.4}' +
'.warnbox{background:#fff6e0;border:1px solid #e0b24d;color:#8a5b00;border-radius:6px;padding:7px 9px;font-size:11.5px;margin-top:6px}' +
'.res{display:none;margin-top:8px;padding:9px 10px;border-radius:6px;font-size:12px;line-height:1.5;word-break:break-word}' +
'.res.show{display:block}.res.ok{background:#e8f6e8;border:1px solid #39a339;color:#1d6b1d}' +
'.res.ng{background:#fdeaea;border:1px solid #d33;color:#a11}.res.wait{background:#eef2f7;border:1px solid #adb9c7;color:#456}' +
'.row{display:flex;align-items:center;justify-content:space-between;gap:12px}.row .txt{flex:1}' +
/* .sw は <label> にすること（チェックボックス本体は非表示。<span> だとタップしても切り替わらない） */
'.sw{position:relative;display:inline-block;width:52px;height:30px;flex:none}' +
'.sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;z-index:2}' +
'.sl{position:absolute;cursor:pointer;top:0;left:0;right:0;bottom:0;background:#c6c6c6;transition:.2s;border-radius:30px}' +
'.sl:before{position:absolute;content:"";height:24px;width:24px;left:3px;bottom:3px;background:#fff;transition:.2s;border-radius:50%}' +
'.sw input:checked+.sl{background:#ff4700}.sw input:checked+.sl:before{transform:translateX(22px)}' +
'small{display:block;font-size:11px;color:#888;margin-top:4px}.cur{font-size:11px;color:#0a0}' +
/* v2.9: 表示設定の入力と、画面内の確認表示（confirm() の代わり） */
'.inl{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px;color:#333}' +
'.inl select{width:auto}.inl input[type=number]{width:64px;padding:10px;font-size:14px;border:1px solid #ccc;border-radius:6px;text-align:right;box-sizing:border-box}' +
'.inl input:disabled{background:#eee;color:#999}' +
'.askbox{background:#fdeaea;border:1px solid #d33;color:#8f1010;border-radius:6px;padding:10px;font-size:13px;line-height:1.6;margin-top:8px}' +
'.askbox small{color:#8f1010;font-size:12px}' +
'.askbox .bt{display:flex;gap:8px;margin-top:8px}' +
'.askbox button{flex:1;margin:0;padding:11px;font-size:14px;background:#b33}.askbox button.no{background:#888}' +
/* v3.0: ODPT の表示・言語の画面・「フォント」のカード */
'.notice{background:#eef0f3;border:1px solid #d5d9df}.notice .nt{font-size:12px;font-weight:bold;color:#555}.notice p{margin:4px 0 0;font-size:12px;color:#444;line-height:1.5}' +
'label.rad{display:block;padding:8px 0;font-size:15px}label.rad input{margin-right:8px}label.rad small{margin-left:26px}' +
'.fontcard h2{margin:0 0 6px}.fontcard p{margin:6px 0;font-size:13px;line-height:1.6;color:#333}.fontcard p b:first-child{font-size:14px}.fontcard .note{font-size:12px;color:#666;margin-top:8px}' +
'.bwnote{font-size:12px;color:#8a5b00;margin-top:8px}' +
'.howto summary{font-weight:bold;font-size:15px;cursor:pointer}.howto .own{margin:8px 0 4px;font-size:13px;font-weight:bold;color:#a02020}' +
'.howto ol{margin:6px 0 8px;padding-left:22px;font-size:13px;line-height:1.7;color:#333}' +
'.howto a.lnk{display:block;text-align:center;padding:11px;border-radius:6px;background:#2a6fdb;color:#fff;font-size:14px;text-decoration:none}' +
'.howto .url{margin-top:6px;font-size:12px;color:#555;word-break:break-all;text-align:center;user-select:all}' +
'.howto .warn{margin:8px 0 4px;font-size:12px;color:#8a5b00}' +
'p.enter{margin:2px 0 10px;font-size:13px;font-weight:bold;color:#333}p.enter.need{color:#c00}' +
/* v3.3: 地図の縮尺ボタン・方面の 2 行・方面名の編集・TIPS */
'.mapzoom{position:absolute;right:6px;top:6px;z-index:3;display:flex;flex-direction:column;gap:6px}' +
'.mapzoom button.mz{width:36px;height:36px;margin:0;padding:0;border-radius:6px;background:rgba(255,255,255,.85);color:#222;font-size:22px;line-height:36px;border:1px solid #999}' +
'.mapcr{display:flex;justify-content:space-between}.msc{color:#333}' +
'.m.dl{font-size:13px;color:#333}' +
'.dnbox{background:#f6f7f9;border:1px solid #d5d9df;border-radius:6px;padding:8px;margin-top:6px}.dnbox input.dnin{width:12em;display:inline-block;padding:7px;font-family:inherit}' +
'.tips summary{font-weight:bold;font-size:15px;cursor:pointer}.tips p{margin:8px 0 0;font-size:13px;line-height:1.6;color:#333}.tips p b{display:block}' +
'p.tipline{font-size:12px;color:#555;margin:0 0 10px}';

function tokenBlock(name, titleKey, noteKey, cur) {
  return '<div class="card"><h2 data-i18n="' + titleKey + '">' + T(titleKey) + '</h2>' +
    '<label class="l">' + name + '</label>' +
    '<input id="t-' + name + '" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" data-i18n-ph="' +
    (cur ? 'tokPhHas' : 'tokPhNone') + '" placeholder="' + esc(T(cur ? 'tokPhHas' : 'tokPhNone')) + '">' +
    '<small><span data-i18n="' + noteKey + '">' + T(noteKey) + '</span><br><span data-i18n="tokCurrent">' + T('tokCurrent') +
    '</span> <span class="cur">' + (cur ? esc(mask(cur)) : '<span data-i18n="tokNone">' + T('tokNone') + '</span>') + '</span></small>' +
    '<button class="test" id="test-' + name + '" data-i18n="tokTest">' + T('tokTest') + '</button><div class="res" id="res-' + name + '"></div></div>';
}

/** data-i18n 付きの要素の HTML（初期表示は現在の言語の文言） */
function i(tag, key, attrs) {
  return '<' + tag + (attrs ? ' ' + attrs : '') + ' data-i18n="' + key + '">' + T(key) + '</' + tag + '>';
}

/** トークンの取り方（折りたたみ。トークンが 1 つも未設定のときだけ開いて表示）。v3.0.1 */
function howtoHtml(open) {
  return '<details class="card howto" id="howto"' + (open ? ' open' : '') + '><summary data-i18n="howTitle">' + T('howTitle') + '</summary>' +
    i('p', 'howOwn', 'class="own"') +
    '<ol>' + i('li', 'howS1') + i('li', 'howS2') + i('li', 'howS3') + i('li', 'howS4') + i('li', 'howS5') + i('li', 'howS6') + '</ol>' +
    '<a class="lnk" id="howlink" href="' + ODPT_DEV_URL + '" target="_blank" rel="noopener" data-i18n="howOpen">' + T('howOpen') + '</a>' +
    '<div class="url" id="howurl">' + ODPT_DEV_URL + '</div>' +
    '<button class="sm" id="howcopy" data-i18n="howCopy">' + T('howCopy') + '</button> <span class="m" id="howcopied"></span>' +
    i('p', 'howWarn', 'class="warn"') + i('small', 'howNote') + '</details>';
}

/** ODPT の表示（トップと接続(API)画面）。2 文は固定文言（差分仕様書 3.4） */
function odptNoticeHtml() {
  return '<div class="card notice">' + i('div', 'odptNoticeTitle', 'class="nt"') +
    '<p><b>(1)</b> ' + i('span', 'odptNotice1') + '</p>' +
    '<p><b>(2)</b> ' + i('span', 'odptNotice2') + '</p></div>';
}

/**
 * 設定画面の URL（data URI）を組み立てる
 * @param {{watchLang:string}} [opts] watchLang = 時計の言語（例 ja_JP。取れなければ空）。自動の言語判定に使う
 * @returns {string}
 */
function buildConfigUrl(opts) {
  var data = buildClientData(opts);
  PAGE_LANG = i18n.resolveLang(data.langSetting, data.watchLang, '');
  var cur2026 = data.tokens.Challenge2026DefaultApplication;
  var curDef  = data.tokens.DefaultApplication;

  var opt = function(n) { return '<option value="' + n + '" data-i18n="refreshOpt" data-n="' + n + '">' + T('refreshOpt', { n: n }) + '</option>'; };
  var back = function(attrs) { return '<button class="back"' + (attrs ? ' ' + attrs : '') + ' data-i18n="back">' + T('back') + '</button>'; };
  var radio = function(v, key, subKey) {
    return '<label class="rad"><input type="radio" name="lang" value="' + v + '"> ' + i('b', key) +
           (subKey ? i('small', subKey) : '') + '</label>';
  };

  var html =
'<!DOCTYPE html><html lang="' + PAGE_LANG + '"><head><meta charset="utf-8">' +
'<meta name="viewport" content="width=device-width,initial-scale=1">' +
'<title>' + T('appTitle') + '</title><style>' + CSS + '</style></head><body>' +

/* ---------- トップ ---------- */
'<div id="v-top">' + i('h1', 'appTitle') +
i('p', 'topSub', 'class="sub"') +
odptNoticeHtml() +
'<button class="menu" id="go-stations">' + i('b', 'menuStations') + '<span id="sum-stations"></span></button>' +
'<button class="menu" id="go-display">' + i('b', 'menuDisplay') + '<span id="sum-display"></span></button>' +
'<button class="menu" id="go-lang">' + i('b', 'menuLang') + '<span id="sum-lang"></span></button>' +
'<button class="menu" id="go-api">' + i('b', 'menuApi') + '<span id="sum-api"></span></button>' +
'<button class="menu" id="go-maint">' + i('b', 'menuMaint') + '<span id="sum-maint"></span></button>' +
/* v3.3: TIPS（折りたたみ。既定は閉じる） */
'<details class="card tips" id="tips"><summary data-i18n="tipsTitle">' + T('tipsTitle') + '</summary>' +
'<p>' + i('b', 'tip1Title') + i('span', 'tip1Body') + '</p><p>' + i('b', 'tip2Title') + i('span', 'tip2Body') + '</p></details>' +
'<button id="save" data-i18n="save">' + T('save') + '</button><button class="sec" id="cancel" data-i18n="cancel">' + T('cancel') + '</button></div>' +

/* ---------- 登録駅 ---------- */
'<div id="v-stations" style="display:none">' + back() + i('h2', 'stTitle') +
'<p class="sub">' + i('span', 'stSub') + ' <span id="st-count"></span></p>' +
i('p', 'tip2Line', 'class="tipline"') +
'<div id="st-list"></div>' + i('button', 'stAdd', 'id="st-add"') + '</div>' +

/* ---------- 駅を追加 ---------- */
'<div id="v-add" style="display:none"><button class="back" id="add-back" data-i18n="addBack">' + T('addBack') + '</button>' + i('h2', 'addTitle') +
i('label', 'addLabel', 'class="l"') +
'<input id="add-q" type="text" data-i18n-ph="addPh" placeholder="' + esc(T('addPh')) + '">' + i('button', 'addGo', 'class="test" id="add-go"') +
'<div id="add-msg"></div><div id="add-results" style="margin-top:10px"></div><div id="add-detail" style="display:none"></div></div>' +

/* ---------- 表示 ---------- */
'<div id="v-display" style="display:none">' + back() + i('h2', 'dispTitle') +
'<div class="card"><div class="row"><div class="txt">' + i('b', 'afterTitle') + i('small', 'afterSub') + '</div>' +
'<label class="sw" for="after"><input type="checkbox" id="after"><span class="sl"></span></label></div></div>' +
'<div class="card"><div class="row"><div class="txt">' + i('b', 'dnTitle') + i('small', 'dnSub') + '</div>' +
'<label class="sw" for="dirname"><input type="checkbox" id="dirname"><span class="sl"></span></label></div></div>' +
'<div class="card">' + i('b', 'refreshTitle') +
'<div class="inl">' + i('label', 'refreshLabel', 'for="refresh"') + '<select id="refresh">' + opt(10) + opt(15) + opt(30) + opt(60) + '</select></div>' +
i('small', 'refreshNote') + '</div>' +
'<div class="card"><div class="row"><div class="txt">' + i('b', 'gpsTitle') + i('small', 'gpsSub') + '</div>' +
'<label class="sw" for="gpsfb"><input type="checkbox" id="gpsfb"><span class="sl"></span></label></div></div>' +
'<div class="card"><div class="row"><div class="txt">' + i('b', 'alertTitle') + '</div>' +
'<label class="sw" for="alert"><input type="checkbox" id="alert"><span class="sl"></span></label></div>' +
'<div class="inl">' + i('label', 'alertLabel', 'for="alertmin"') +
'<input id="alertmin" type="number" inputmode="numeric" min="1" max="30" step="1">' + i('span', 'alertUnit') + '</div>' +
i('small', 'alertNote') + i('div', 'bwNote', 'class="bwnote"') + '</div>' +
/* 一番下: フォント（時計側の設定の案内。差分仕様書 3.3） */
'<div class="card fontcard">' + i('h2', 'fontTitle') + '<p>' + i('b', 'fontHead') + '</p>' + i('p', 'fontBody') + i('p', 'fontSteps') +
i('div', 'fontNote', 'class="note"') + '</div></div>' +

/* ---------- 言語 ---------- */
'<div id="v-lang" style="display:none">' + back() + i('h2', 'langTitle') +
'<div class="card">' + radio('auto', 'langAuto', 'langAutoSub') + radio('ja', 'langJa') + radio('en', 'langEn') +
i('small', 'langNote') + '</div></div>' +

/* ---------- 接続(API) ---------- */
'<div id="v-api" style="display:none">' + back() + i('h2', 'apiTitle') +
odptNoticeHtml() +
i('p', 'apiSub', 'class="sub"') + howtoHtml(!cur2026 && !curDef) +
'<p class="enter' + ((!cur2026 && !curDef) ? ' need' : '') + '" data-i18n="howEnter">' + T('howEnter') + '</p>' +
tokenBlock('Challenge2026DefaultApplication', 'tok2026Title', 'tok2026Note', cur2026) +
tokenBlock('DefaultApplication', 'tokDefTitle', 'tokDefNote', curDef) +
'<div class="card">' + i('b', 'idxTitle') + i('small', 'idxNote') + '<div class="m" id="idx-state"></div>' +
i('button', 'idxDel', 'class="sec" id="idx-del"') + '<div class="m" id="idx-msg"></div></div></div>' +

/* ---------- メンテナンス ---------- */
'<div id="v-maint" style="display:none">' + back() + i('h2', 'maintTitle') +
'<div class="card">' + i('b', 'ccTitle') + '<small id="cc-state"></small>' + i('button', 'ccBtn', 'class="sec" id="cc"') + '</div>' +
'<div class="card">' + i('b', 'ioTitle') + i('small', 'ioNote') +
'<textarea id="io" spellcheck="false"></textarea>' +
i('button', 'ioEx', 'class="sec" id="ex"') + i('button', 'ioIm', 'class="sec" id="im"') + '<div id="io-msg"></div></div>' +
'<p class="sub" id="ver">' + T('version', { v: APP_VERSION }) + '</p></div>' +

'<script>' + buildClientScript(data) + '</script></body></html>';

  return toDataUrl(html);
}

/**
 * webviewclosed で返ってきた設定を適用する
 * @param {string} responseStr - e.response（URIエンコードされたJSON）
 * @returns {{saved:boolean, cacheCleared:boolean, stationsChanged:boolean, stationsError:string,
 *            showAfterNext:boolean, showAfterNextChanged:boolean, displayChanged:boolean, langChanged:boolean}}
 */
function applyConfigResponse(responseStr) {
  var result = {
    saved:                false,   // トークンを保存した
    cacheCleared:         false,
    stationsChanged:      false,
    stationsError:        '',
    showAfterNext:        userSettings.showAfterNext(),
    showAfterNextChanged: false,
    displayChanged:       false,   // 更新間隔・赤表示（v2.9）
    langChanged:          false,   // 言語（v3.0）。時計の LANG を送り直す
  };
  if (!responseStr || responseStr.length === 0) {
    console.log('[configPage] closed without response');
    return result;
  }

  var data;
  try {
    data = JSON.parse(decodeURIComponent(responseStr));
  } catch (e) {
    /* 一部環境では既にデコード済みで返る */
    try {
      data = JSON.parse(responseStr);
    } catch (e2) {
      console.error('[configPage] parse failed: ' + e2);
      return result;
    }
  }

  console.log('[configPage] action=' + data.action);
  if (data.action !== 'save') {
    return result;     // キャンセル（何も反映しない）
  }

  /* 「その次」表示 */
  if (typeof data.showAfterNext === 'boolean') {
    if (userSettings.showAfterNext() !== data.showAfterNext) {
      userSettings.setShowAfterNext(data.showAfterNext);
      result.showAfterNextChanged = true;
    }
    result.showAfterNext = data.showAfterNext;
  }

  /* 更新間隔・赤表示（v2.9）。型が違う・欠落は「変更しない」 */
  if (typeof data.refreshMin === 'number') {
    var rm = userSettings.normRefreshMin(data.refreshMin);
    if (rm !== userSettings.refreshMin()) { userSettings.setRefreshMin(rm); result.displayChanged = true; }
  }
  if (typeof data.gpsFallback === 'boolean' && data.gpsFallback !== userSettings.gpsFallback()) {
    userSettings.setGpsFallback(data.gpsFallback); result.displayChanged = true;
  }
  if (typeof data.alertOn === 'boolean' && data.alertOn !== userSettings.alertOn()) {
    userSettings.setAlertOn(data.alertOn); result.displayChanged = true;
  }
  if (typeof data.alertMin === 'number') {
    var am = userSettings.normAlertMin(data.alertMin);
    if (am !== userSettings.alertMin()) { userSettings.setAlertMin(am); result.displayChanged = true; }
  }

  /* 時計に方面名を出す（v3.3） */
  if (typeof data.dirName === 'boolean' && data.dirName !== userSettings.dirName()) {
    userSettings.setDirName(data.dirName); result.displayChanged = true;
  }

  /* 言語（v3.0）。'auto' / 'ja' / 'en' 以外・欠落は「変更しない」 */
  if (typeof data.lang === 'string' && userSettings.LANG_CHOICES.indexOf(data.lang) >= 0 &&
      data.lang !== userSettings.lang()) {
    userSettings.setLang(data.lang);
    result.langChanged = true;
  }

  /* トークン: 空欄は「変更しない」扱い（既存値を消さない） */
  if (data.challenge2026 && data.challenge2026.length > 0) {
    odptApi.setToken(data.challenge2026, 'Challenge2026DefaultApplication');
    result.saved = true;
  }
  if (data.defaultApp && data.defaultApp.length > 0) {
    odptApi.setToken(data.defaultApp, 'DefaultApplication');
    result.saved = true;
  }

  /* 登録駅 */
  if (Array.isArray(data.stations)) {
    for (var n = 0; n < data.stations.length; n++) { stations.normalizeStation(data.stations[n]); }   /* v3.3: o を付ける */
    var errors = stations.validateList(data.stations, cfg.STATIONS_MAX);
    if (errors.length > 0) {
      result.stationsError = errors.join(' / ');
      console.error('[configPage] stations rejected: ' + result.stationsError);
    } else {
      var before = stations.load();
      if (JSON.stringify(before) !== JSON.stringify(data.stations)) {
        var keep = {};
        for (var i = 0; i < data.stations.length; i++) { keep[data.stations[i].id] = true; }
        for (var j = 0; j < before.length; j++) {
          if (!keep[before[j].id]) { odptApi.clearStationCache(before[j].id); }   // 削除した駅のキャッシュも消す
        }
        var sv = stations.save(data.stations);
        if (sv.ok) { result.stationsChanged = true; }
        else { result.stationsError = sv.errors.join(' / '); }
      }
    }
  }

  /* キャッシュ: 明示の削除、またはトークン変更時（別ライセンスのデータ混在回避） */
  if (data.clearCache === true) {
    try { localStorage.removeItem(cfg.LAST_POS_KEY); } catch (eLp) { /* 無くてもよい */ }   /* 前回位置も消す（v3.2） */
    try { localStorage.removeItem(odptApi.DN_TRIED_KEY); } catch (eDn) { /* 無くてもよい */ }   /* 方面名の補完の記録も消す（v3.3） */
  }
  if (data.clearCache === true || result.saved) {
    clearTimetableCache();
    result.cacheCleared = true;
  }
  return result;
}

/** 時刻表キャッシュを全削除する */
function clearTimetableCache() {
  try {
    var doomed = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(cfg.CACHE_PREFIX) === 0) { doomed.push(k); }
    }
    for (var j = 0; j < doomed.length; j++) { localStorage.removeItem(doomed[j]); }
    console.log('[configPage] cleared ' + doomed.length + ' cache entries');
  } catch (e) {
    console.error('[configPage] clearTimetableCache failed: ' + e);
  }
}

module.exports = {
  buildConfigUrl:       buildConfigUrl,
  buildClientScript:    buildClientScript,
  buildClientData:      buildClientData,
  applyConfigResponse:  applyConfigResponse,
  clearTimetableCache:  clearTimetableCache,
  base64Utf8:           base64Utf8,
};
