/**
 * ODPT 接続設定（アクセストークン以外の定数）
 * 仕様書.md v2.4 §5.4 / 実装計画.md Phase 1, Phase 4
 *
 * ⚠️ アクセストークンはこのファイルに書かない。
 *    トークンは Clay 設定画面（Configuration Page）経由で localStorage に保存する。
 *    → odptApi.getToken() / setToken() を参照。
 *
 * トークン名称（プロジェクトルート odpt_tokens.json のキーと対応）:
 *   DefaultApplication              : ODPTセンター用（標準ライセンス）
 *   Challenge2026DefaultApplication : チャレンジ2026専用
 *
 * 事業者ごとにライセンス（トークン名称）が異なる。駅ごとに tokenName を持ち、
 * 登録時にどちらのトークンで取得できたかを記録する（stations.js）。
 */

'use strict';

/* global module */

/** トークン名称 → APIベースURL */
var API_BASE = {
  DefaultApplication:              'https://api.odpt.org/api/v4',
  Challenge2026DefaultApplication: 'https://api-challenge.odpt.org/api/v4',
};

/** 既定のトークン名称（トークン名称を省略した API 呼び出し用。駅ごとの tokenName が優先される） */
var TOKEN_NAME = 'Challenge2026DefaultApplication';

/**
 * RailDirection ID（汎用 ID）
 * 駅の方面割り当て（directions.js）が、末尾一致でも判定する。
 */
var DIRECTION_UP         = 'odpt.RailDirection:Inbound';    // 上り
var DIRECTION_DOWN       = 'odpt.RailDirection:Outbound';   // 下り
var DIRECTION_INNER_LOOP = 'odpt.RailDirection:InnerLoop';  // 内回り（山手線など。実在は要確認 P2）
var DIRECTION_OUTER_LOOP = 'odpt.RailDirection:OuterLoop';  // 外回り（同上）

/**
 * 休日区分 → 使う ODPT Calendar ID の候補（先頭から順に、時刻表に存在するものを採用）
 * 例: 小田急は Weekday / SaturdayHoliday のみ → saturday も holiday も SaturdayHoliday を使う。
 */
var CALENDAR_IDS = {
  weekday:  ['odpt.Calendar:Weekday'],
  saturday: ['odpt.Calendar:Saturday', 'odpt.Calendar:SaturdayHoliday'],
  holiday:  ['odpt.Calendar:Holiday',  'odpt.Calendar:SaturdayHoliday'],
};

/** HTTP タイムアウト（ms）。仕様書.md §4.5「API停止中(❗)」の判定に使う */
var HTTP_TIMEOUT_MS = 20000;

/**
 * トークン有効性確認（設定画面の「接続テスト」）用のプローブ設定
 * 仕様書.md §5.4.1
 *
 * 軽量な `odpt:Operator` を 1件だけ取得して検証する（約300バイト）。
 * 単なる文字列チェックではなく、**そのライセンスで実際に対象事業者を
 * 読めるか**を確かめるのが狙い。トークン名称とベースURLの組み合わせが
 * 違うと ODPT は 403 `Invalid acl:consumerKey.` を返すため、
 * 「トークンの貼り間違え」をその場で検出できる（2026-10-02 実測確認）。
 */
var VERIFY_PROBE = {
  Challenge2026DefaultApplication: {
    endpoint: 'odpt:Operator',
    params:   { 'owl:sameAs': 'odpt.Operator:Odakyu' },
    label:    '小田急電鉄',
  },
  DefaultApplication: {
    endpoint: 'odpt:Operator',
    params:   { 'owl:sameAs': 'odpt.Operator:TokyoMetro' },
    label:    '東京メトロ',
  },
};

/** 検証リクエストのタイムアウト（ms）。本編より短くしてUIを待たせすぎない */
var VERIFY_TIMEOUT_MS = 10000;

/**
 * GPS が取れないとき（地下など）に使う「前回取得できた位置」の保存キーと有効期間（v3.2。差分仕様書 3.4）。
 * 有効期間（3 時間）を過ぎた位置は使わない。位置はスマホの中（localStorage）にだけ保存する。
 */
var LAST_POS_KEY    = 'last:pos';
var LAST_POS_MAX_MS = 3 * 60 * 60 * 1000;

/**
 * 運行日の区切り（時）。これより前（0〜2時台）は前日の運行日として扱う（02:59 は前日、03:00 は当日）。
 * v2.7 で 4 → 3 に変更。nextdep.dateToServiceMinutes() と odptApi.toServiceHhmm() が参照する。
 * ⚠️ 事業者を追加する際は、始発時刻と深夜の時刻表記を確認すること。
 */
var SERVICE_DAY_START_HOUR = 3;

/** 送信リストの作り方（仕様書 v2.6 §5） */
var SEND_WINDOW_MINUTES = 30;   // 30分以内の便は全部送る
var SEND_MIN_DEPS       = 2;    // 30分以内が足りなくても最低この本数まで追加する
var SEND_MAX_DEPS       = 8;    // 最大便数（C側 MAX_DEPS と一致させる）

/** 時計からの更新要求（REQ_REFRESH）を受け付ける最短間隔（ms） */
var REFRESH_MIN_INTERVAL_MS = 30000;

/** localStorage キャッシュのキー接頭辞・保持日数 */
var CACHE_PREFIX   = 'tt:';   // tt:<stationId>:<YYYY-MM-DD>:<calendar>
var CACHE_MAX_DAYS = 2;       // 当日 + 前日のみ保持（それより古いものは掃除）

/** 登録駅（stations.js） */
var STATIONS_MAX   = 20;    // 登録できる駅の最大数
var TIE_RADIUS_M   = 150;   // 最短距離＋この範囲内の駅は同じ場所とみなし、一覧の上位を優先する

/** 祝日判定の対象年（過去へは遡らない。calendarJp.js） */
var HOLIDAY_FIRST_YEAR = 2026;
var HOLIDAY_LAST_YEAR  = 2099;

/** 設定ページ URL の符号化方式: 'base64'（短い。既定）| 'percent'（v2.6 と同じ。base64 で開けない場合の戻し先） */
var CONFIG_URL_ENCODING = 'base64';

module.exports = {
  API_BASE:        API_BASE,
  TOKEN_NAME:      TOKEN_NAME,
  DIRECTION_UP:    DIRECTION_UP,
  DIRECTION_DOWN:  DIRECTION_DOWN,
  DIRECTION_INNER_LOOP: DIRECTION_INNER_LOOP,
  DIRECTION_OUTER_LOOP: DIRECTION_OUTER_LOOP,
  CALENDAR_IDS:    CALENDAR_IDS,
  STATIONS_MAX:    STATIONS_MAX,
  TIE_RADIUS_M:    TIE_RADIUS_M,
  HOLIDAY_FIRST_YEAR: HOLIDAY_FIRST_YEAR,
  HOLIDAY_LAST_YEAR:  HOLIDAY_LAST_YEAR,
  CONFIG_URL_ENCODING: CONFIG_URL_ENCODING,
  HTTP_TIMEOUT_MS:   HTTP_TIMEOUT_MS,
  VERIFY_PROBE:      VERIFY_PROBE,
  VERIFY_TIMEOUT_MS: VERIFY_TIMEOUT_MS,
  LAST_POS_KEY:      LAST_POS_KEY,
  LAST_POS_MAX_MS:   LAST_POS_MAX_MS,
  SERVICE_DAY_START_HOUR:  SERVICE_DAY_START_HOUR,
  SEND_WINDOW_MINUTES:     SEND_WINDOW_MINUTES,
  SEND_MIN_DEPS:           SEND_MIN_DEPS,
  SEND_MAX_DEPS:           SEND_MAX_DEPS,
  REFRESH_MIN_INTERVAL_MS: REFRESH_MIN_INTERVAL_MS,
  CACHE_PREFIX:      CACHE_PREFIX,
  CACHE_MAX_DAYS:    CACHE_MAX_DAYS,
};
