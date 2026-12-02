/**
 * ユーザー設定（localStorage 永続化）
 * 仕様書 v2.6 §4, §7 / 差分仕様書 v2.9 3.1・3.2
 *
 * 現在の項目:
 *   setting:showAfterNext  "1"=「その次」の電車を表示（既定） / "0"=非表示
 *   setting:refreshMin     更新間隔（分）"10" / "15" / "30"（既定） / "60"（v2.9）
 *   setting:gpsFallback    "1"（既定）=GPS が取れないとき前回の位置を使う / "0"=使わない（GPS NG）（v3.2）
 *   setting:alertOn        "1"=発車が近い便を赤で表示 / "0"=しない（既定）（v2.9）
 *   setting:alertMin       赤にする残り分数 1〜30（既定 5）（v2.9）
 *   setting:lang           "auto"（既定） / "ja" / "en"（v3.0）。不正・無いときは "auto"
 *   setting:dirName        "1"（既定）=時計に方面名を出す / "0"=出さない（v3.3）
 */

'use strict';

/* global module, localStorage */

var KEY_SHOW_AFTER_NEXT = 'setting:showAfterNext';
var DEFAULT_SHOW_AFTER_NEXT = true;

var KEY_REFRESH_MIN     = 'setting:refreshMin';
var REFRESH_CHOICES     = [10, 15, 30, 60];
var DEFAULT_REFRESH_MIN = 30;

var KEY_GPS_FALLBACK    = 'setting:gpsFallback';
var KEY_ALERT_ON        = 'setting:alertOn';
var DEFAULT_ALERT_ON    = false;
var KEY_ALERT_MIN       = 'setting:alertMin';
var ALERT_MIN_LO        = 1;
var ALERT_MIN_HI        = 30;
var DEFAULT_ALERT_MIN   = 5;

var KEY_DIR_NAME        = 'setting:dirName';

var KEY_LANG            = 'setting:lang';
var LANG_CHOICES        = ['auto', 'ja', 'en'];
var DEFAULT_LANG        = 'auto';

function readRaw(key) {
  try {
    var v = localStorage.getItem(key);
    return (v === null || v === undefined || v === '') ? null : v;
  } catch (e) {
    console.error('[userSettings] read failed: ' + e);
    return null;
  }
}

function writeRaw(key, v) {
  try {
    localStorage.setItem(key, v);
    return true;
  } catch (e) {
    console.error('[userSettings] write failed: ' + e);
    return false;
  }
}

/**
 * 整数への補正: 数値でない・空 → def、小数 → 四捨五入、範囲外 → 端の値
 * @returns {number}
 */
function clampInt(v, lo, hi, def) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') { return def; }
  var n = Number(v);
  if (!isFinite(n)) { return def; }
  n = Math.round(n);
  if (n < lo) { return lo; }
  if (n > hi) { return hi; }
  return n;
}

/** 更新間隔の補正: 選択肢（10/15/30/60）以外は既定の 30 */
function normRefreshMin(v) {
  var n = Number(v);
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') { return DEFAULT_REFRESH_MIN; }
  return REFRESH_CHOICES.indexOf(n) >= 0 ? n : DEFAULT_REFRESH_MIN;
}

/** 赤にする残り分数の補正: 1〜30 の整数（不正は 5） */
function normAlertMin(v) {
  return clampInt(v, ALERT_MIN_LO, ALERT_MIN_HI, DEFAULT_ALERT_MIN);
}

/** 言語設定の補正: 'auto' / 'ja' / 'en' 以外は 'auto'（v3.0） */
function normLang(v) {
  return (typeof v === 'string' && LANG_CHOICES.indexOf(v) >= 0) ? v : DEFAULT_LANG;
}

/* ---------- 言語（v3.0） ---------- */

/** @returns {string} 'auto' | 'ja' | 'en' */
function lang() { return normLang(readRaw(KEY_LANG)); }

/** @returns {boolean} */
function setLang(v) { return writeRaw(KEY_LANG, normLang(v)); }

/* ---------- 「その次」 ---------- */

/** @returns {boolean} */
function showAfterNext() {
  var v = readRaw(KEY_SHOW_AFTER_NEXT);
  if (v === null) { return DEFAULT_SHOW_AFTER_NEXT; }
  return v === '1' || v === 'true';
}

/**
 * @param {boolean} enabled
 * @returns {boolean} 保存できたか
 */
function setShowAfterNext(enabled) {
  return writeRaw(KEY_SHOW_AFTER_NEXT, enabled ? '1' : '0');
}

/* ---------- 更新間隔（v2.9） ---------- */

/** @returns {number} 10 / 15 / 30 / 60 */
function refreshMin() { return normRefreshMin(readRaw(KEY_REFRESH_MIN)); }

/** @returns {boolean} */
function setRefreshMin(n) { return writeRaw(KEY_REFRESH_MIN, String(normRefreshMin(n))); }

/* ---------- GPS が取れないとき前回の位置を使う（v3.2） ---------- */

/** @returns {boolean} 既定は true（使う） */
function gpsFallback() {
  var v = readRaw(KEY_GPS_FALLBACK);
  if (v === null) { return true; }
  return !(v === '0' || v === 'false');
}

/** @returns {boolean} */
function setGpsFallback(enabled) { return writeRaw(KEY_GPS_FALLBACK, enabled ? '1' : '0'); }

/* ---------- 時計に方面名を出す（v3.3） ---------- */

/** @returns {boolean} 既定は true（出す） */
function dirName() {
  var v = readRaw(KEY_DIR_NAME);
  if (v === null) { return true; }
  return !(v === '0' || v === 'false');
}

/** @returns {boolean} */
function setDirName(enabled) { return writeRaw(KEY_DIR_NAME, enabled ? '1' : '0'); }

/* ---------- 発車が近い便を赤で表示（v2.9） ---------- */

/** @returns {boolean} */
function alertOn() {
  var v = readRaw(KEY_ALERT_ON);
  if (v === null) { return DEFAULT_ALERT_ON; }
  return v === '1' || v === 'true';
}

/** @returns {boolean} */
function setAlertOn(enabled) { return writeRaw(KEY_ALERT_ON, enabled ? '1' : '0'); }

/** @returns {number} 1〜30 */
function alertMin() { return normAlertMin(readRaw(KEY_ALERT_MIN)); }

/** @returns {boolean} */
function setAlertMin(n) { return writeRaw(KEY_ALERT_MIN, String(normAlertMin(n))); }

/** 時計へ送る ALERT_MIN の値: オフなら 0、オンなら 1〜30 */
function alertMinForWatch() { return alertOn() ? alertMin() : 0; }

module.exports = {
  KEY_SHOW_AFTER_NEXT:     KEY_SHOW_AFTER_NEXT,
  DEFAULT_SHOW_AFTER_NEXT: DEFAULT_SHOW_AFTER_NEXT,
  KEY_REFRESH_MIN:         KEY_REFRESH_MIN,
  REFRESH_CHOICES:         REFRESH_CHOICES,
  DEFAULT_REFRESH_MIN:     DEFAULT_REFRESH_MIN,
  KEY_LANG:                KEY_LANG,
  LANG_CHOICES:            LANG_CHOICES,
  DEFAULT_LANG:            DEFAULT_LANG,
  normLang:                normLang,
  lang:                    lang,
  setLang:                 setLang,
  KEY_GPS_FALLBACK:        KEY_GPS_FALLBACK,
  gpsFallback:             gpsFallback,
  setGpsFallback:          setGpsFallback,
  KEY_DIR_NAME:            KEY_DIR_NAME,
  dirName:                 dirName,
  setDirName:              setDirName,
  KEY_ALERT_ON:            KEY_ALERT_ON,
  DEFAULT_ALERT_ON:        DEFAULT_ALERT_ON,
  KEY_ALERT_MIN:           KEY_ALERT_MIN,
  ALERT_MIN_LO:            ALERT_MIN_LO,
  ALERT_MIN_HI:            ALERT_MIN_HI,
  DEFAULT_ALERT_MIN:       DEFAULT_ALERT_MIN,
  clampInt:                clampInt,
  normRefreshMin:          normRefreshMin,
  normAlertMin:            normAlertMin,
  showAfterNext:           showAfterNext,
  setShowAfterNext:        setShowAfterNext,
  refreshMin:              refreshMin,
  setRefreshMin:           setRefreshMin,
  alertOn:                 alertOn,
  setAlertOn:              setAlertOn,
  alertMin:                alertMin,
  setAlertMin:             setAlertMin,
  alertMinForWatch:        alertMinForWatch,
};
