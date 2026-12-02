/**
 * ODPT API クライアント + localStorage 時刻表キャッシュ
 * 仕様書.md v2.4 §4.3, §5.4 / 実装計画.md Phase 4
 *
 * 責務:
 *   1. アクセストークンの保管・取得（localStorage。ハードコードしない）
 *   2. odpt:StationTimetable の取得（XMLHttpRequest）
 *   3. 取得結果を { up: ["HH:MM", ...], down: [...] } へ正規化
 *   4. 当日分の localStorage キャッシュ（同一駅・同一日・同一カレンダー）
 *
 * エラーは callback(err, result) の err に文字列で渡す。
 * 呼び出し側（index.js）は err があれば STATUS_API_NG(3) を Pebble へ送る。
 */

'use strict';

/* global module, require, localStorage, XMLHttpRequest */

var cfg = require('./odptConfig');

/* ================================================================
 * 1. アクセストークン管理
 * ================================================================ */

var TOKEN_KEY_PREFIX = 'odptToken:';

/**
 * 保存済みアクセストークンを返す。未設定なら null。
 * @param {string} [name] トークン名称（既定: cfg.TOKEN_NAME）
 * @returns {string|null}
 */
function getToken(name) {
  var n = name || cfg.TOKEN_NAME;
  try {
    var v = localStorage.getItem(TOKEN_KEY_PREFIX + n);
    if (v && v.length > 0) { return v; }
  } catch (e) {
    console.error('[odptApi] localStorage read failed: ' + e);
  }
  return null;
}

/**
 * アクセストークンを保存する（設定画面から呼ぶ）
 * @param {string} value
 * @param {string} [name]
 */
function setToken(value, name) {
  var n = name || cfg.TOKEN_NAME;
  try {
    localStorage.setItem(TOKEN_KEY_PREFIX + n, value || '');
    console.log('[odptApi] token saved for ' + n +
                ' (len=' + (value || '').length + ')');
    return true;
  } catch (e) {
    console.error('[odptApi] localStorage write failed: ' + e);
    return false;
  }
}

/** トークンが設定済みか */
function hasToken(name) {
  return !!getToken(name);
}

/* ================================================================
 * 2. HTTP (XMLHttpRequest)
 * ================================================================ */

/**
 * URL から acl:consumerKey の値を伏せ字にする
 *
 * 【注意】以前は `url.replace(token, '***')` としていたが、これは
 * 「最初に一致した部分文字列」を置換するため、短いトークン（例: "t"）だと
 * `h***tps://...consumerKey=t` のように**別の箇所が潰れてトークンが生で残る**。
 * （2026-10-02 テストで検出）
 * パラメータ名を基準に置換することで確実に伏せる。
 *
 * @param {string} url
 * @returns {string}
 */
function redactUrl(url) {
  return String(url).replace(/(acl%3AconsumerKey|acl:consumerKey)=[^&]*/gi,
                             '$1=***');
}

/**
 * ODPT API を GET する
 * @param {string}   endpoint  例 'odpt:StationTimetable'
 * @param {Object}   params    クエリ（acl:consumerKey は自動付与）
 * @param {Function} callback  (err, parsedJson)
 * @param {Object}   [opts]    { tokenName, timeoutMs }
 */
function apiGet(endpoint, params, callback, opts) {
  var o         = opts || {};
  var tokenName = o.tokenName || cfg.TOKEN_NAME;
  var token     = getToken(tokenName);
  if (!token) {
    callback('NO_TOKEN');
    return;
  }

  var base = cfg.API_BASE[tokenName];
  var qs   = [];
  for (var k in params) {
    if (Object.prototype.hasOwnProperty.call(params, k)) {
      qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k]));
    }
  }
  qs.push('acl:consumerKey=' + encodeURIComponent(token));

  var url = base + '/' + endpoint + '?' + qs.join('&');
  /* ログにトークンを残さない */
  console.log('[odptApi] GET ' + redactUrl(url));

  var xhr    = new XMLHttpRequest();
  var done   = false;
  var finish = function(err, data) {
    if (done) { return; }
    done = true;
    callback(err, data);
  };

  xhr.open('GET', url, true);
  xhr.timeout = o.timeoutMs || cfg.HTTP_TIMEOUT_MS;

  xhr.onload = function() {
    if (xhr.status !== 200) {
      console.error('[odptApi] HTTP ' + xhr.status + ': ' +
                    String(xhr.responseText).substring(0, 200));
      finish('HTTP_' + xhr.status);
      return;
    }
    var parsed;
    try {
      parsed = JSON.parse(xhr.responseText);
    } catch (e) {
      console.error('[odptApi] JSON parse error: ' + e);
      finish('PARSE_ERROR');
      return;
    }
    finish(null, parsed);
  };
  xhr.onerror   = function() { console.error('[odptApi] network error'); finish('NETWORK'); };
  xhr.ontimeout = function() { console.error('[odptApi] timeout');       finish('TIMEOUT'); };

  try {
    xhr.send();
  } catch (e) {
    console.error('[odptApi] send failed: ' + e);
    finish('SEND_FAILED');
  }
}

/* ================================================================
 * 2.1 トークン有効性確認
 * ================================================================ */

/**
 * エラーコードを日本語の原因説明に変換する
 * @param {string} err apiGet が返すエラー文字列
 * @param {string} tokenName
 * @returns {string}
 */
function describeVerifyError(err, tokenName) {
  if (err === 'NO_TOKEN')    { return 'トークンが未入力です'; }
  if (err === 'HTTP_403')    {
    return '認証失敗(403)。トークンが誤り・失効、または' +
           '「' + tokenName + '」と異なる種類のトークンを貼っていませんか？';
  }
  if (err === 'HTTP_401')    { return '認証失敗(401)。トークンを確認してください'; }
  if (err === 'HTTP_429')    { return 'レート制限(429)。しばらく待って再試行してください'; }
  if (err === 'TIMEOUT')     { return 'タイムアウト。電波・通信状態を確認してください'; }
  if (err === 'NETWORK')     { return 'ネットワークエラー。オフラインではありませんか？'; }
  if (err === 'PARSE_ERROR') { return '応答を解釈できませんでした'; }
  if (err && err.indexOf('HTTP_') === 0) {
    return 'HTTPエラー(' + err.substring(5) + ')';
  }
  return 'エラー: ' + err;
}

/**
 * トークンの有効性を実際に ODPT へ問い合わせて確認する
 * 仕様書.md §5.4.1
 *
 * 軽量な `odpt:Operator` を 1件取得し、対象事業者が読めるかを見る。
 * 「トークンの種類違い」も 403 として検出される。
 *
 * @param {string}   tokenName 'Challenge2026DefaultApplication' 等
 * @param {string}   [override] 保存前の入力値を検証する場合に渡す
 * @param {Function} callback  (result) result = {ok, tokenName, label, message, code}
 */
function verifyToken(tokenName, override, callback) {
  var name  = tokenName || cfg.TOKEN_NAME;
  var probe = cfg.VERIFY_PROBE[name];
  if (!probe) {
    callback({ ok: false, tokenName: name, message: '検証定義がありません: ' + name });
    return;
  }

  /* 入力欄の値を「保存せずに」検証するための一時退避 */
  var saved   = null;
  var swapped = false;
  if (override && override.length > 0 && override !== getToken(name)) {
    saved = getToken(name);
    setToken(override, name);
    swapped = true;
  }

  var restore = function() {
    if (!swapped) { return; }
    if (saved === null) {
      try { localStorage.removeItem(TOKEN_KEY_PREFIX + name); } catch (e) { /* noop */ }
    } else {
      setToken(saved, name);
    }
  };

  var startMs = Date.now();
  console.log('[odptApi] verifyToken start: ' + name);

  apiGet(probe.endpoint, probe.params, function(err, data) {
    restore();
    var tookMs = Date.now() - startMs;

    if (err) {
      var msg = describeVerifyError(err, name);
      console.error('[odptApi] verifyToken NG (' + name + '): ' + err);
      callback({ ok: false, tokenName: name, label: probe.label,
                 code: err, message: msg, tookMs: tookMs });
      return;
    }

    /* 200 だが中身が空 = そのライセンスでは対象事業者を読めない */
    if (!data || data.length === 0) {
      console.error('[odptApi] verifyToken EMPTY (' + name + ')');
      callback({ ok: false, tokenName: name, label: probe.label,
                 code: 'EMPTY',
                 message: '接続はできましたが「' + probe.label +
                          '」のデータを取得できません。' +
                          'ライセンス種別を確認してください',
                 tookMs: tookMs });
      return;
    }

    var title = data[0]['dc:title'] || probe.label;
    console.log('[odptApi] verifyToken OK (' + name + '): ' + title +
                ' in ' + tookMs + 'ms');
    callback({ ok: true, tokenName: name, label: probe.label,
               title: title, tookMs: tookMs,
               message: '有効です。「' + title + '」を取得できました (' +
                        tookMs + 'ms)' });
  }, { tokenName: name, timeoutMs: cfg.VERIFY_TIMEOUT_MS });
}

/* ================================================================
 * 3. レスポンス正規化
 * ================================================================ */

/**
 * railDirection ID が上り/下りどちらか判定する
 * 仕様書.md §4.6。事業者プレフィクス付きIDにも末尾一致で対応。
 * @returns {'up'|'down'|null}
 */
function classifyDirection(railDirection) {
  if (!railDirection) { return null; }
  if (railDirection === cfg.DIRECTION_UP)   { return 'up'; }
  if (railDirection === cfg.DIRECTION_DOWN) { return 'down'; }
  /* フォールバック: "...:Odakyu.Inbound" のような形式 */
  var s = String(railDirection);
  if (/Inbound$/i.test(s))  { return 'up'; }
  if (/Outbound$/i.test(s)) { return 'down'; }
  return null;
}

/**
 * サービス日の開始時（時）。これより前の時刻は「前日ダイヤの続き」と見なす。
 * nextdep.js の dateToServiceMinutes() と同じ閾値にすることで、
 * 「現在時刻の分換算」と「時刻表の分換算」の基準を揃える。
 * 値は odptConfig.SERVICE_DAY_START_HOUR（v2.7 で 4 → 3）。
 */
var SERVICE_DAY_START_HOUR = cfg.SERVICE_DAY_START_HOUR;

/**
 * ODPT の "HH:MM" をサービス日表記に正規化する
 * ----------------------------------------------------------------
 * 【重要】ODPT実データは終電（深夜）を **`00:27` のように0時台表記**で返す。
 * 一方 `nextdep.js` は `dateToServiceMinutes()` で深夜を 24時以降の分数に変換して
 * 比較する（サービス日方式）。このままでは終電 `00:27`（27分）が
 * 現在時刻 00:20（1460分）より小さくなり、**終電前なのに「終電後」と誘導される**。
 *
 * 対策: 0〜2時台の時刻を `24:xx`〜`26:xx` に変換してから渡す（境界は SERVICE_DAY_START_HOUR）。
 *
 * @param {string} hhmm "00:27" など
 * @returns {string} "24:27" など（深夜でなければそのまま）
 */
function toServiceHhmm(hhmm) {
  var parts = hhmm.split(':');
  var h     = parseInt(parts[0], 10);
  if (h < SERVICE_DAY_START_HOUR) {
    return (h + 24) + ':' + parts[1];
  }
  return hhmm;
}

/**
 * 使う Calendar ID を決める。
 * calendar が配列なら、先頭から順に「時刻表に実在するもの」を採用する
 * （例 ['Saturday','SaturdayHoliday'] → 小田急は Saturday が無いので SaturdayHoliday）。
 * 文字列ならそのまま、null なら絞り込まない。
 * @returns {string|null|undefined} undefined = 候補のどれも実在しない
 */
function pickCalendarId(tables, calendar) {
  if (!calendar) { return null; }
  if (typeof calendar === 'string') { return calendar; }
  for (var i = 0; i < calendar.length; i++) {
    for (var j = 0; j < tables.length; j++) {
      if (tables[j]['odpt:calendar'] === calendar[i]) { return calendar[i]; }
    }
  }
  return undefined;
}

/**
 * odpt:StationTimetable の配列を { up: [...], down: [...] } に正規化する
 * （up = 上段の方面、down = 下段の方面。名前は v2.6 のまま）
 *
 * - odpt:departureTime を優先。無い場合は odpt:arrivalTime（終着便）を使う
 * - "HH:MM" 形式のみ採用（不正値は捨てる）
 * - **0〜2時台は `24:xx`〜`26:xx` に変換**する（toServiceHhmm 参照）
 * - サービス日基準の時刻昇順にソートする
 *
 * @param {Object[]} tables    APIレスポンス（StationTimetable の配列）
 * @param {string|string[]|null} calendar カレンダーID（文字列）／候補 ID の配列／null（絞り込まない）
 * @param {Array}    [dirs]    登録駅の方面 [上段, 下段]（各 {id,mark} か null）。
 *                             省略時は Inbound=上段 / Outbound=下段（v2.6 互換）
 * @returns {{up: string[], down: string[]}}
 */
function normalizeTimetables(tables, calendar, dirs) {
  var out = { up: [], down: [] };
  if (!tables || tables.length === 0) { return out; }

  var calendarId = pickCalendarId(tables, calendar);
  if (calendarId === undefined) { return out; }

  for (var i = 0; i < tables.length; i++) {
    var t = tables[i];

    if (calendarId && t['odpt:calendar'] && t['odpt:calendar'] !== calendarId) {
      continue;
    }

    var key = null;
    if (dirs) {
      for (var r = 0; r < 2; r++) {
        if (dirs[r] && dirs[r].id === t['odpt:railDirection']) { key = (r === 0) ? 'up' : 'down'; }
      }
    } else {
      key = classifyDirection(t['odpt:railDirection']);
    }
    if (!key) {
      continue;   /* 登録していない方面（または不明な方面）は使わない */
    }

    var objs = t['odpt:stationTimetableObject'] || [];
    for (var j = 0; j < objs.length; j++) {
      var hhmm = objs[j]['odpt:departureTime'] || objs[j]['odpt:arrivalTime'];
      if (typeof hhmm === 'string' && /^\d{1,2}:\d{2}$/.test(hhmm)) {
        out[key].push(toServiceHhmm(hhmm));
      }
    }
  }

  var byTime = function(a, b) {
    var pa = a.split(':'), pb = b.split(':');
    return (parseInt(pa[0], 10) * 60 + parseInt(pa[1], 10))
         - (parseInt(pb[0], 10) * 60 + parseInt(pb[1], 10));
  };
  out.up.sort(byTime);
  out.down.sort(byTime);
  return out;
}

/* ================================================================
 * 4. localStorage キャッシュ
 * ================================================================ */

/** Date → "YYYY-MM-DD" */
function dateKey(d) {
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + '-' +
         (m < 10 ? '0' + m : m) + '-' +
         (day < 10 ? '0' + day : day);
}

function cacheKey(stationId, calendar, d) {
  return cfg.CACHE_PREFIX + stationId + ':' + dateKey(d) + ':' + calendar;
}

/**
 * キャッシュから時刻表を読む
 * @returns {{up:string[],down:string[]}|null}
 */
function cacheGet(stationId, calendar, d) {
  try {
    var raw = localStorage.getItem(cacheKey(stationId, calendar, d));
    if (!raw) { return null; }
    var v = JSON.parse(raw);
    if (v && v.up && v.down) {
      console.log('[odptApi] cache HIT ' + stationId + '/' + calendar +
                  ' (up=' + v.up.length + ' down=' + v.down.length + ')');
      return v;
    }
  } catch (e) {
    console.error('[odptApi] cacheGet failed: ' + e);
  }
  return null;
}

/** キャッシュへ時刻表を書く */
function cacheSet(stationId, calendar, d, timetable) {
  try {
    localStorage.setItem(cacheKey(stationId, calendar, d),
                         JSON.stringify(timetable));
    console.log('[odptApi] cache SET ' + stationId + '/' + calendar);
  } catch (e) {
    /* 容量超過時は古いキャッシュを掃除して1回だけ再試行 */
    console.warn('[odptApi] cacheSet failed (' + e + '), pruning...');
    pruneCache(d);
    try {
      localStorage.setItem(cacheKey(stationId, calendar, d),
                           JSON.stringify(timetable));
    } catch (e2) {
      console.error('[odptApi] cacheSet retry failed: ' + e2);
    }
  }
}

/**
 * 当日から CACHE_MAX_DAYS 日以内でないキャッシュを削除する
 * @param {Date} now
 */
function pruneCache(now) {
  var keep = {};
  for (var i = 0; i < cfg.CACHE_MAX_DAYS; i++) {
    var d = new Date(now.getTime() - i * 86400000);
    keep[dateKey(d)] = true;
  }
  try {
    var doomed = [];
    for (var j = 0; j < localStorage.length; j++) {
      var k = localStorage.key(j);
      if (k && k.indexOf(cfg.CACHE_PREFIX) === 0) {
        var parts = k.split(':');           // tt:<stationId>:<date>:<calendar>
        var dk    = parts[parts.length - 2];
        if (!keep[dk]) { doomed.push(k); }
      }
    }
    for (var m = 0; m < doomed.length; m++) {
      localStorage.removeItem(doomed[m]);
    }
    if (doomed.length) {
      console.log('[odptApi] pruned ' + doomed.length + ' stale cache entries');
    }
  } catch (e) {
    console.error('[odptApi] pruneCache failed: ' + e);
  }
}

/* ================================================================
 * 5. 公開API: 時刻表取得（キャッシュ優先）
 * ================================================================ */

/**
 * 駅時刻表を取得する。当日分がキャッシュにあればAPIを叩かない。
 *
 * @param {Object}   station  登録駅（stations.js のレコード。id / tokenName / dirs を使う）
 * @param {string}   calendar 'weekday' | 'saturday' | 'holiday'（calendarJp の戻り値）
 * @param {Date}     now      運行日の日付（キャッシュ日付キー用）
 * @param {Function} callback (err, {up:string[],down:string[]}, fromCache:boolean)
 */
function fetchTimetable(station, calendar, now, callback) {
  if (!station || !station.id) {
    callback('UNKNOWN_STATION');
    return;
  }
  var stationId = station.id;
  var tokenName = station.tokenName || cfg.TOKEN_NAME;

  var cached = cacheGet(stationId, calendar, now);
  if (cached) {
    callback(null, cached, true);
    return;
  }

  if (!hasToken(tokenName)) {
    console.error('[odptApi] access token not configured: ' + tokenName);
    callback('NO_TOKEN');
    return;
  }

  var calendarIds = cfg.CALENDAR_IDS[calendar] || null;

  apiGet('odpt:StationTimetable',
         { 'odpt:station': stationId },
         function(err, data) {
    if (err) {
      callback(err);
      return;
    }
    var tt = normalizeTimetables(data, calendarIds, station.dirs);
    console.log('[odptApi] normalized: up=' + tt.up.length +
                ' down=' + tt.down.length + ' (calendar=' + calendar + ')');
    if (tt.up.length === 0 && tt.down.length === 0) {
      callback('EMPTY_TIMETABLE');
      return;
    }
    pruneCache(now);
    cacheSet(stationId, calendar, now, tt);
    callback(null, tt, false);
  }, { tokenName: tokenName });
}

/**
 * 駅の英語名・路線の英語名を ODPT から取る（v3.0）。駅 ID と路線 ID で引く（駅名の言語に依存しない）。
 * 取れた分だけ返す（無ければ空文字）。callback(err, {nameEn, railwayEn})。
 *   odpt:Station の odpt:stationTitle.en / odpt:Railway の odpt:railwayTitle.en
 * 英語名の対応は未確認（差分仕様書 5.1 の P20）。取れなければ空文字で、画面は日本語名に戻る。
 */
function fetchEnglishNames(station, callback) {
  var out = { nameEn: '', railwayEn: '' };
  if (!station || !station.id) { callback('UNKNOWN_STATION', out); return; }
  var tn = station.tokenName || cfg.TOKEN_NAME;
  if (!hasToken(tn)) { callback('NO_TOKEN', out); return; }
  var pick = function(rec, key) {
    var t = rec && rec[key];
    var en = (t && typeof t.en === 'string') ? t.en : '';
    return en.length > 0 && en.length <= 48 ? en : '';
  };
  apiGet('odpt:Station', { 'owl:sameAs': station.id }, function(err, data) {
    if (!err && data && data[0]) { out.nameEn = pick(data[0], 'odpt:stationTitle'); }
    if (!station.railwayId) { callback(err || null, out); return; }
    apiGet('odpt:Railway', { 'owl:sameAs': station.railwayId }, function(err2, data2) {
      if (!err2 && data2 && data2[0]) { out.railwayEn = pick(data2[0], 'odpt:railwayTitle'); }
      callback(err || err2 || null, out);
    }, { tokenName: tn });
  }, { tokenName: tn });
}

/** 英語名の取得を試した駅（id → 時刻 ms）。取れない駅を毎回問い合わせないため、24 時間は再試行しない */
var EN_TRIED_KEY = 'stations:enTried';
var EN_RETRY_MS = 24 * 3600 * 1000;
function enTriedRecently(id, nowMs) {
  try {
    var m = JSON.parse(localStorage.getItem(EN_TRIED_KEY) || '{}');
    return typeof m[id] === 'number' && nowMs - m[id] < EN_RETRY_MS;
  } catch (e) { return false; }
}
function markEnTried(id, nowMs) {
  try {
    var m = JSON.parse(localStorage.getItem(EN_TRIED_KEY) || '{}');
    m[id] = nowMs;
    localStorage.setItem(EN_TRIED_KEY, JSON.stringify(m));
  } catch (e) { /* 任意機能 */ }
}

/**
 * 登録駅の方面名を ODPT から求めて dirs に書き込む（v3.3 5.2「既存駅の補完」）。
 * callback(changed, failed)。changed = 名前を書き込んだ。
 */
function fetchDirNames(station, callback) {
  var directions = require('./directions');
  var tn = station.tokenName || cfg.TOKEN_NAME;
  if (!hasToken(tn)) { callback(false, true); return; }
  var get = function(endpoint, params, cb) { apiGet(endpoint, params, cb, { tokenName: tn }); };
  directions.resolveDirNames(get, station, station.dirs, null, function(res, failed) {
    callback(directions.applyDirNames(station.dirs, res), failed);
  });
}

/** 方面名の補完を試した駅（id → 時刻 ms）。失敗した駅は 24 時間は再試行しない（v3.3） */
var DN_TRIED_KEY = 'stations:dnTried';
function dnTriedRecently(id, nowMs) {
  try {
    var m = JSON.parse(localStorage.getItem(DN_TRIED_KEY) || '{}');
    return typeof m[id] === 'number' && nowMs - m[id] < EN_RETRY_MS;
  } catch (e) { return false; }
}
function markDnTried(id, nowMs) {
  try {
    var m = JSON.parse(localStorage.getItem(DN_TRIED_KEY) || '{}');
    m[id] = nowMs;
    localStorage.setItem(DN_TRIED_KEY, JSON.stringify(m));
  } catch (e) { /* 任意機能 */ }
}

/** 指定した駅の時刻表キャッシュを削除する（駅を削除したとき） */
function clearStationCache(stationId) {
  try {
    var prefix = cfg.CACHE_PREFIX + stationId + ':';
    var doomed = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(prefix) === 0) { doomed.push(k); }
    }
    for (var j = 0; j < doomed.length; j++) { localStorage.removeItem(doomed[j]); }
  } catch (e) {
    console.error('[odptApi] clearStationCache failed: ' + e);
  }
}

module.exports = {
  /* トークン */
  getToken:     getToken,
  setToken:     setToken,
  hasToken:     hasToken,
  verifyToken:  verifyToken,
  describeVerifyError: describeVerifyError,
  /* 取得 */
  fetchTimetable: fetchTimetable,
  clearStationCache: clearStationCache,
  fetchEnglishNames: fetchEnglishNames,
  enTriedRecently:   enTriedRecently,
  markEnTried:       markEnTried,
  fetchDirNames:     fetchDirNames,
  dnTriedRecently:   dnTriedRecently,
  markDnTried:       markDnTried,
  DN_TRIED_KEY:      DN_TRIED_KEY,
  EN_TRIED_KEY:      EN_TRIED_KEY,
  /* 内部（テスト用に公開） */
  apiGet:              apiGet,
  redactUrl:           redactUrl,
  normalizeTimetables: normalizeTimetables,
  classifyDirection:   classifyDirection,
  pickCalendarId:      pickCalendarId,
  toServiceHhmm:       toServiceHhmm,
  pruneCache:          pruneCache,
  dateKey:             dateKey,
};
