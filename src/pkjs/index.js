/**
 * Pebble Train Next - PebbleKit JS メインエントリ
 * 仕様書.md v2.4 §5, §6 / 実装計画.md Phase 4
 *
 * 起動フロー:
 *   ready → 登録駅の読み込み（0件なら「未登録」を通知して終了）→ GPS取得 → 最寄り駅判定
 *        → 時刻表取得（キャッシュ→ODPT API）
 *        → 送信リスト計算（30分以内の全便＋最低2本、LAST/END/NODIR付き）→ AppMessage送信
 *
 * 更新は時計からのプルのみ（v2.6 §6）: 起動時(ready)と、時計からの REQ_REFRESH（30秒に1回まで）。
 * v2.9: 時計は「便が 1 本以下」に加え「前回の取得から REFRESH_MIN 分」でも REQ_REFRESH を送る。
 * JSからの定期プッシュは行わない（スマホの電池消費のため）。
 *
 * 時刻表ソース:
 *   1. localStorage キャッシュ（当日・同一駅・同一カレンダー）
 *   2. ODPT API（odpt:StationTimetable。トークン設定済みの場合）
 *   取得に失敗したときはエラー状態（STATUS）を時計へ送る（ダミーへのフォールバックは v2.7 で廃止）。
 *
 * AppMessage キー（仕様書.md §6.2 / package.json messageKeys インデックス順）:
 *   UP_DEPS         cstring  上り: 発車残り分数リスト "3,8,15,22"（空="" = 運行日の残り便なし）
 *   DOWN_DEPS       cstring  下り: 同上
 *   STATUS          int8     0=正常 1=取得中 2=GPS NG 3=API失敗 4=KEY未設定 5=駅が未登録
 *   FETCHED_AGO_SEC int32    データ取得完了時点からの経過秒数
 *   STATION_NAME    cstring  表示用駅名。路線名を出す駅は「駅名\n路線名」（v2.8）
 *   UP_FLAGS / DOWN_FLAGS  int8  bit0=LAST（リスト末尾が運行日の最終便）、bit1=END（残り便0本）、
 *                                bit2=NODIR（この段に方面がない）。毎回必ず送る
 *   UP_MARK / DOWN_MARK    int8  方面マーカー 0=⬆ 1=⬇ 2=↺内回り 3=↻外回り（v2.7）
 *   SHOW_AFTER_NEXT int8     1=「その次」表示 / 0=非表示
 *   REQ_REFRESH     int8     （時計→JS）更新要求。30秒に1回まで受け付ける
 *   REFRESH_MIN     int8     更新間隔（分）10/15/30/60。時計は前回取得からこの分数で REQ_REFRESH を送る（v2.9）
 *   ALERT_MIN       int8     0=赤表示オフ / 1〜30=残りこの分数以下の便を赤（v2.9）
 *   LANG            int8     0=日本語 / 1=English（v3.0）。STATUS のみの送信にも付ける
 *   UP_DIR_NAME / DOWN_DIR_NAME  cstring  方面名「長い表記\n短い表記」（各 40 バイト以内）。
 *                                名前がない段・「時計に方面名を出す」がオフのときは空文字（v3.3）
 */

'use strict';

var calendarJp     = require('./calendarJp');
var stationSelect  = require('./stationSelect');
var nextdep        = require('./nextdep');
var stations       = require('./stations');
var directions     = require('./directions');
var odptApi        = require('./odptApi');
var configPage     = require('./configPage');
var userSettings   = require('./userSettings');
var i18n           = require('./i18n');
var cfg            = require('./odptConfig');
var MK             = require('message_keys');

/* ----------------------------------------------------------------
 * STATUS コード定数（仕様書.md §6.2 / C側と共通）
 * ---------------------------------------------------------------- */
var STATUS_OK       = 0;
var STATUS_FETCH    = 1;
var STATUS_GPS_NG   = 2;
var STATUS_API_NG   = 3;
var STATUS_NO_TOKEN = 4;
var STATUS_NO_STATIONS = 5;   // 登録駅が 0 件（v2.7）

/**
 * v2.7 の初回起動で 1 度だけ、廃止した開発用設定（ダミー時刻表フォールバック）の保存値を消す。
 */
function migrateV27() {
  try {
    if (localStorage.getItem('migrated:v27') === '1') { return; }
    localStorage.removeItem('dev:useDummyFallback');
    localStorage.setItem('migrated:v27', '1');
  } catch (e) {
    console.error('[JS] migrateV27 failed: ' + e);
  }
}

/* ----------------------------------------------------------------
 * 言語（v3.0）
 * ---------------------------------------------------------------- */

/** 時計の言語（例 ja_JP）。取れなければ空文字 */
function watchLanguage() {
  try {
    var w = (typeof Pebble.getActiveWatchInfo === 'function') ? Pebble.getActiveWatchInfo() : null;
    return (w && typeof w.language === 'string') ? w.language : '';
  } catch (e) { return ''; }
}

/** スマホの言語（例 ja-JP）。取れなければ空文字 */
function phoneLanguage() {
  try { return (typeof navigator !== 'undefined' && typeof navigator.language === 'string') ? navigator.language : ''; }
  catch (e) { return ''; }
}

/** 今使う言語 'ja' | 'en'（設定が自動のときは時計の言語、取れなければスマホの言語、それも無ければ日本語） */
function currentLang() {
  return i18n.resolveLang(userSettings.lang(), watchLanguage(), phoneLanguage());
}

/** 時計へ送る LANG の値（0=日本語 1=English） */
function langForWatch() { return currentLang() === 'en' ? 1 : 0; }

/* ----------------------------------------------------------------
 * AppMessage 送信ユーティリティ
 * ---------------------------------------------------------------- */

/**
 * ステータスのみ送信（エラー通知用）
 * @param {number}  status
 * @param {boolean} [silent] true=時計からの更新要求への応答。表示中のデータを消さないよう送らない
 */
function sendStatus(status, silent) {
  if (silent) {
    console.log('[JS] sendStatus suppressed (silent refresh): ' + status);
    return;
  }
  Pebble.sendAppMessage(
    { 'STATUS': status, 'LANG': langForWatch() },
    function() { console.log('[JS] sendStatus OK: ' + status); },
    function(e) { console.error('[JS] sendStatus FAIL: ' + JSON.stringify(e)); }
  );
}

/**
 * 送信リストを Pebble へ送信
 * @param {{deps:number[], last:boolean, end:boolean}} up
 * @param {{deps:number[], last:boolean, end:boolean}} down
 * @param {string}   stationNameJa
 * @param {number}   fetchedAgoSec
 * @param {number}   upMark   上段のマーカー（0〜3）
 * @param {number}   downMark 下段のマーカー（0〜3）
 */
function sendDepartures(up, down, stationNameJa, fetchedAgoSec, upMark, downMark, upName, downName) {
  var upStr   = up.deps.join(',');
  var downStr = down.deps.join(',');
  var upFlags   = nextdep.flagsOf(up);
  var downFlags = nextdep.flagsOf(down);

  console.log('[JS] sendDepartures: up=[' + upStr + '] flags=' + upFlags +
              ' down=[' + downStr + '] flags=' + downFlags +
              ' marks=' + upMark + '/' + downMark +
              ' station=' + stationNameJa + ' agoSec=' + fetchedAgoSec +
              ' refreshMin=' + userSettings.refreshMin() + ' alertMin=' + userSettings.alertMinForWatch());

  Pebble.sendAppMessage(
    {
      'UP_DEPS': upStr,
      'DOWN_DEPS': downStr,
      'UP_FLAGS': upFlags,
      'DOWN_FLAGS': downFlags,
      'UP_MARK': upMark,
      'DOWN_MARK': downMark,
      'SHOW_AFTER_NEXT': userSettings.showAfterNext() ? 1 : 0,
      'STATUS': STATUS_OK,
      'FETCHED_AGO_SEC': fetchedAgoSec,
      'STATION_NAME': stationNameJa,
      'REFRESH_MIN': userSettings.refreshMin(),
      'ALERT_MIN': userSettings.alertMinForWatch(),
      'LANG': langForWatch(),
      'UP_DIR_NAME': upName || '',
      'DOWN_DIR_NAME': downName || '',
    },
    function() { console.log('[JS] sendDepartures OK'); },
    function(e) { console.error('[JS] sendDepartures FAIL: ' + JSON.stringify(e)); }
  );
}

/* ----------------------------------------------------------------
 * 時刻表取得 → 計算 → 送信
 * ---------------------------------------------------------------- */

/**
 * 時刻表から残り分数リストを計算して Pebble へ送る
 * @param {{up:string[],down:string[]}} timetable
 * @param {Object} station
 * @param {Date}   now
 * @param {number} elapsedSec 取得開始からの経過秒（鮮度の起点）
 */
function computeAndSend(timetable, station, now, elapsedSec) {
  var currentMin = nextdep.dateToServiceMinutes(now);
  console.log('[JS] currentMin=' + currentMin +
              ' (' + now.getHours() + ':' + ('0' + now.getMinutes()).slice(-2) + ')');

  /* 方面がない段（1 方面だけの駅）は NODIR。画面は灰色「なし」 */
  var dirs = station.dirs || [null, null];
  var up   = dirs[0] ? nextdep.buildSendList(timetable.up,   currentMin) : nextdep.noDirList();
  var down = dirs[1] ? nextdep.buildSendList(timetable.down, currentMin) : nextdep.noDirList();
  console.log('[JS] up='   + JSON.stringify(up));
  console.log('[JS] down=' + JSON.stringify(down));

  /* 方面名（v3.3）。オフのときは空文字 */
  var lang = currentLang(), showDn = userSettings.dirName();
  sendDepartures(up, down, stations.watchStationName(station, lang), elapsedSec,
                 dirs[0] ? dirs[0].mark : 0, dirs[1] ? dirs[1].mark : 1,
                 showDn ? directions.watchDirName(dirs[0], lang) : '',
                 showDn ? directions.watchDirName(dirs[1], lang) : '');
}

/**
 * 時刻表を取得する（キャッシュ → ODPT）
 * @param {Object}   station  登録駅（stations.js のレコード）
 * @param {string}   calendar 'weekday' | 'saturday' | 'holiday'
 * @param {Date}     now      実際の現在時刻（残り分数の計算用）
 * @param {Date}     svcDate  運行日の日付（キャッシュキー用。0〜2時台は前日）
 * @param {number}   elapsedSec
 * @param {boolean}  silent  時計からの更新要求への応答か（エラーを時計へ送らない）
 */
function loadTimetableAndSend(station, calendar, now, svcDate, elapsedSec, silent) {
  odptApi.fetchTimetable(station, calendar, svcDate,
    function(err, timetable, fromCache) {
      if (!err) {
        console.log('[JS] timetable OK (' + (fromCache ? 'cache' : 'ODPT API') +
                    '): up=' + timetable.up.length +
                    ' down=' + timetable.down.length);
        computeAndSend(timetable, station, now, elapsedSec);
        return;
      }

      console.error('[JS] ODPT fetch failed: ' + err);

      /* 仕様書.md §4.5: トークン未設定とAPI失敗を区別して表示する */
      sendStatus(err === 'NO_TOKEN' ? STATUS_NO_TOKEN : STATUS_API_NG, silent);
    });
}

/**
 * 言語が English で、駅に英語名（nameEn）が無いとき、ODPT から取って登録駅に書き戻す（v3.0）。
 * 失敗・非対応のときは何もしない（日本語名で表示）。取れない駅は 24 時間は再試行しない。
 * @param {Object}   station 選ばれた駅（list の要素。その場で nameEn / railwayEn を書き足す）
 * @param {Array}    list    登録駅の一覧（書き戻し用）
 * @param {Function} done    完了時に必ず 1 回呼ぶ
 */
function ensureEnglishName(station, list, done) {
  if (currentLang() !== 'en' || station.nameEn || odptApi.enTriedRecently(station.id, Date.now())) { done(); return; }
  odptApi.markEnTried(station.id, Date.now());
  odptApi.fetchEnglishNames(station, function(err, en) {
    if (en && (en.nameEn || en.railwayEn)) {
      if (en.nameEn) { station.nameEn = en.nameEn; }
      if (en.railwayEn) { station.railwayEn = en.railwayEn; }
      var sv = stations.save(list);
      console.log('[JS] english names ' + (sv.ok ? 'saved' : 'not saved') + ' for ' + station.id);
    } else {
      console.log('[JS] english names not available (' + (err || 'empty') + ')');
    }
    done();
  });
}

/**
 * 方面名のない登録駅（v0.3.2 以前に登録した駅など）に、ODPT から方面名を補って登録駅に書き戻す（v3.3 5.2）。
 * 1 駅につき 1 回（通信に失敗したときは 24 時間後に再試行）。時刻の表示を待たせないよう、送信の後に裏で行い、
 * 名前が入ったら表示中のデータを保ったまま送り直す（時計からの更新要求と同じ扱い）。
 */
function ensureDirNames(station, list) {
  try {
    if (directions.dirNameRows(station.dirs).length === 0 || odptApi.dnTriedRecently(station.id, Date.now())) { return; }
    odptApi.markDnTried(station.id, Date.now());
    odptApi.fetchDirNames(station, function(changed, failed) {
      if (!changed) { console.log('[JS] direction names not available' + (failed ? ' (request failed)' : '')); return; }
      var sv = stations.save(list);
      console.log('[JS] direction names ' + (sv.ok ? 'saved' : 'not saved') + ' for ' + station.id);
      if (sv.ok) { runUpdate(true); }
    });
  } catch (e) {
    console.error('[JS] ensureDirNames failed: ' + e);
  }
}

/* ----------------------------------------------------------------
 * メインフロー
 * ---------------------------------------------------------------- */
/**
 * @param {boolean} [silent] true=時計からの更新要求（REQ_REFRESH）への応答。
 *   「取得中」やエラーを時計へ送らず、表示中のデータを保つ。失敗しても時計側が
 *   便の尽きた時点で「データなし 要更新」に倒す（仕様書 v2.6 §6）。
 */
/** 直近の更新開始時刻（ms）。REQ_REFRESH の間隔制限に使う */
var s_lastRunMs = 0;

function runUpdate(silent) {
  var list = stations.load();
  console.log('[JS] runUpdate start (stations=' + list.length + ')');

  s_lastRunMs = Date.now();

  /* 登録駅が 0 件: 判定せず「駅が未登録」を通知する（時計からの更新要求でも送る） */
  if (list.length === 0) {
    sendStatus(STATUS_NO_STATIONS, false);
    return;
  }

  /* Pebble に「取得中」を通知（時計からの更新要求への応答では送らない） */
  sendStatus(STATUS_FETCH, silent);

  var startMs = Date.now();

  navigator.geolocation.getCurrentPosition(
    /* 成功コールバック */
    function(pos) {
      var lat = pos.coords.latitude;
      var lon = pos.coords.longitude;
      console.log('[JS] GPS OK (took ' + Math.round((Date.now() - startMs) / 1000) + 's)');
      saveLastPos(lat, lon);
      proceedWithPosition(lat, lon, list, startMs, silent);
    },

    /* エラーコールバック */
    function(err) {
      console.error('[JS] GPS error: code=' + err.code + ' msg=' + err.message);
      /* 地下など GPS が取れないとき、設定がオンなら前回取得できた位置（3 時間以内）で続行する（v3.2。時計の表示は通常と同じ） */
      var last = userSettings.gpsFallback() ? loadLastPos(Date.now()) : null;
      if (last) {
        console.log('[JS] GPS NG → using last position (age ' + Math.round((Date.now() - last.t) / 60000) + ' min)');
        proceedWithPosition(last.lat, last.lon, list, startMs, silent);
        return;
      }
      sendStatus(STATUS_GPS_NG, silent);
    },

    /* GPS オプション（仕様書.md §5.2） */
    {
      enableHighAccuracy: false,  // バッテリー優先
      timeout:            15000,  // 15秒でタイムアウト
      maximumAge:         60000,  // 1分以内のキャッシュ位置を許容
    }
  );
}

/** 取得できた現在地をスマホの中に保存する（座標はログに出さない）。失敗しても処理は止めない（v3.2） */
function saveLastPos(lat, lon) {
  try {
    localStorage.setItem(cfg.LAST_POS_KEY, JSON.stringify({ lat: lat, lon: lon, t: Date.now() }));
  } catch (e) { /* 保存できなくても続行 */ }
}

/** 前回の位置。無い・壊れている・有効期間（3 時間）を過ぎている・時計が戻っているときは null（v3.2） */
function loadLastPos(nowMs) {
  try {
    var raw = localStorage.getItem(cfg.LAST_POS_KEY);
    if (!raw) { return null; }
    var p = JSON.parse(raw);
    if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number' || typeof p.t !== 'number' ||
        !isFinite(p.lat) || !isFinite(p.lon)) { return null; }
    var age = nowMs - p.t;
    if (age < 0 || age > cfg.LAST_POS_MAX_MS) { return null; }
    return p;
  } catch (e) { return null; }
}

/** 位置（現在地または前回位置）から最寄り駅を決め、時刻表を取得して時計へ送る */
function proceedWithPosition(lat, lon, list, startMs, silent) {
  try {
    /* 最寄り駅判定 */
    var sel     = stationSelect.selectNearestStation(lat, lon, list);
    var station = sel.station;
    console.log('[JS] station: ' + station.nameJa +
                ' (' + Math.round(sel.distanceM) + 'm)');

    /* 英語のとき、選んだ駅に英語名が無ければ ODPT から補う（取れなくても日本語名で続行。v3.0） */
    var proceed = function() {
      /* 運行日のカレンダー区分。0〜2時台は前日の運行日（金曜 00:20 なら金曜＝平日ダイヤ） */
      var now      = new Date();
      var svcDate  = nextdep.serviceDate(now);
      var calendar = calendarJp.determineCalendar(svcDate);
      console.log('[JS] calendar: ' + calendar +
                  ' (service date ' + odptApi.dateKey(svcDate) + ')');

      /* 時刻表取得 → 計算 → 送信（非同期）。キャッシュキーも運行日の日付で引く */
      loadTimetableAndSend(station, calendar, now, svcDate,
                           Math.round((Date.now() - startMs) / 1000), silent);
    };
    ensureEnglishName(station, list, function() { proceed(); ensureDirNames(station, list); });
  } catch (ex) {
    console.error('[JS] EXCEPTION in position handler: ' + ex + ' stack=' + (ex && ex.stack));
  }
}

/* ----------------------------------------------------------------
 * イベント登録
 * ---------------------------------------------------------------- */

Pebble.addEventListener('ready', function() {
  console.log('[JS] ready - v3.0: registered stations + GPS + ODPT API');
  migrateV27();
  runUpdate(false);
});

/** 設定画面を開く（Pebbleモバイルアプリの歯車アイコン）: 仕様書.md §5.4 */
Pebble.addEventListener('showConfiguration', function() {
  console.log('[JS] showConfiguration');
  Pebble.openURL(configPage.buildConfigUrl({ watchLang: watchLanguage() }));
});

/** 設定画面が閉じた: 登録駅・トークン・表示設定を保存して即再取得する */
Pebble.addEventListener('webviewclosed', function(e) {
  var r = configPage.applyConfigResponse(e && e.response);
  console.log('[JS] webviewclosed: saved=' + r.saved +
              ' cacheCleared=' + r.cacheCleared +
              ' stationsChanged=' + r.stationsChanged +
              ' stationsError=' + (r.stationsError ? 'yes' : 'no') +
              ' showAfterNext=' + (r.showAfterNext ? 'ON' : 'OFF') +
              ' (changed=' + r.showAfterNextChanged + ')' +
              ' displayChanged=' + r.displayChanged +
              ' langChanged=' + r.langChanged);
  if (r.saved || r.cacheCleared || r.stationsChanged || r.showAfterNextChanged || r.displayChanged || r.langChanged) {
    /* 再取得すると SHOW_AFTER_NEXT・REFRESH_MIN・ALERT_MIN も一緒に時計へ送られる */
    runUpdate(false);
  }
});

/**
 * 時計 → JS: 更新要求（REQ_REFRESH）。仕様書 v2.6 §6
 * 30秒に1回まで。応答は「取得中」を出さず、表示中のデータを保ったまま差し替える。
 */
Pebble.addEventListener('appmessage', function(e) {
  console.log('[JS] appmessage received: ' + JSON.stringify(e.payload));
  var p = (e && e.payload) || {};
  var req = (p.REQ_REFRESH !== undefined) ? p.REQ_REFRESH : p[MK.REQ_REFRESH];
  if (req === undefined) { return; }

  var now = Date.now();
  if (now - s_lastRunMs < cfg.REFRESH_MIN_INTERVAL_MS) {
    console.log('[JS] REQ_REFRESH ignored (within ' +
                (cfg.REFRESH_MIN_INTERVAL_MS / 1000) + 's of last run)');
    return;
  }
  console.log('[JS] REQ_REFRESH accepted');
  runUpdate(true);
});
