#include <pebble.h>
/*
 * 【重要】newlib の <stdlib.h> / <string.h> 由来の関数（strtok, atoi, strtol, strftime 等）は
 * **絶対に使わないこと**。理由は prv_parse_deps() のコメント参照。
 * Pebble SDK が pebble.h 経由でジャンプテーブル提供する snprintf / strncpy /
 * time / localtime などだけを使う。
 */

/*
 * Pebble Train Next JP - watchapp v3.4（0.3.4）。v3.4 は時計側の変更なし（v3.3 で方面名の表示を追加）
 *
 * v3.0: 5 機種対応（aplite/basalt/diorite/flint=144x168、emery=200x228）、時計 5 段階、
 *       日本語/English 切替（LANG・persist 13・prv_t）、Train Next JP に改名
 *
 * 仕様書 v2.6（「その次」・文字色・LAST/END・時計と「HH:MM更新」・プル更新）
 *
 * 画面（200x228、emery）:
 *   見出し「次」「その次」 / 左セル（次）= 大きな数字 + 「分」 / 右セル（その次）
 *   縦の区切り線(x=124) / 矢印 ↑↓ / 駅名 / 「HH:MM更新」 / 時計
 *   「その次」オフ時は、右セルと区切り線と見出し「その次」を消し、
 *   「次」と左セルの内容を画面中央(x=100)に寄せる。
 *
 * AppMessage キー（package.json messageKeys）:
 *   UP_DEPS / DOWN_DEPS   cstring  "3,8,15,22"（空 = 運行日の残り便なし）
 *   UP_FLAGS / DOWN_FLAGS int8     bit0=LAST（リスト末尾が運行日の最終便）, bit1=END（残り便0本）, bit2=NODIR（その方向がない駅。灰色「なし」）
 *   STATUS                int8     0=正常 1=取得中 2=GPS NG 3=API NG 4=KEY未設定 5=駅が未登録（v2.7）
 *   UP_MARK / DOWN_MARK   int8     方面マーカー 0=⬆ 1=⬇ 2=↺内回り 3=↻外回り（v2.7。欠落時は 上=⬆ 下=⬇）
 *   FETCHED_AGO_SEC       int32    取得完了からの経過秒
 *   STATION_NAME          cstring  表示用駅名。路線名を出す駅は「駅名\n路線名」（v2.8。最初の \n で分割）
 *   SHOW_AFTER_NEXT       int8     1=「その次」を表示 0=非表示（時計側で永続化）
 *   REQ_REFRESH           int8     時計→JS 更新要求（値1）。30秒に1回まで
 *   REFRESH_MIN           int8     更新間隔（分）10/15/30/60（v2.9）。前回の取得からこの分数で REQ_REFRESH を送る。
 *                                  それ以外の値・未受信は 30
 *   LANG                  int8     0=日本語 1=English（v3.0）。範囲外・欠落は保存済みの値を維持
 *   ALERT_MIN             int8     0=赤表示オフ / 1〜30=残りこの分数以下の便の数字と「分」を赤（v2.9）。範囲外は 0
 *   UP_DIR_NAME / DOWN_DIR_NAME  cstring  方面名「長い表記\n短い表記」（v3.3。各 40 バイト以内。空 = 出さない）
 *
 * 方面名（v3.3 差分仕様書 5.4、D 案）:
 *   矢印の上に Gothic 14 で出す。長い表記 → 短い表記 → 出さない の順に、左セルの幅に入る最初のもの。
 *   環状線で方面名がないときは従来の「内回り」「外回り」。左セルの「分」は数字の右下（emery も v3.3 から）。
 *   小画面では上段の方面名が見出し「次」と重なるため、上段に方面名を出すときは「次」を消す。
 *
 * 表示の判定（方向ごと。仕様書 §3）:
 *   左セル : 便あり → 「◯分」（0なら「まもなく」） / 便なし＋(END|LAST) → 終了（赤）
 *            / 便なし＋それ以外 → データなし 要更新（オレンジ）
 *   右セル : その次あり → 「◯分」 / その次なし＋LAST → 終了（赤） / その次なし＋LAST=0 → 「--」（グレー）
 *            / 左が終了・データなし → 空
 *
 * フォント設定画面（SELECT長押し）は 8 項目（v2.7）: 見出し・「分」・矢印・左数字・右数字・駅名・更新時刻・時計。
 *   見出し/「分」は Gothic 14/18/24、矢印は同梱 TTF（DejaVu Sans Bold）28/36/44。
 *   収まらないときは 分 → 矢印 の順に表示だけ自動で小さくする（保存値は変えない）。
 * 「99+」は、数字は常に「99」とし、「+」は単位レイヤー（「+分」）に出す。数字フォントによらず表示できる。
 */

/* ----------------------------------------------------------------
 * Persist keys（0〜3 は旧フォント設定で使用していたので再利用しない）
 * ---------------------------------------------------------------- */
#define PKEY_SHOW_AFTER_NEXT 4
#define PKEY_FONT_LNUM  5   /* 左数字   */
#define PKEY_FONT_RNUM  6   /* 右数字   */
#define PKEY_FONT_STN   7   /* 駅名     */
#define PKEY_FONT_UPD   8   /* 更新時刻 */
#define PKEY_FONT_CLK   9   /* 時計     */
#define PKEY_FONT_HEAD  10  /* 見出し（次／その次）v2.7 */
#define PKEY_FONT_UNIT  11  /* 「分」（左右共通）  v2.7 */
#define PKEY_FONT_ARROW 12  /* 矢印マーカー        v2.7 */
#define PKEY_LANG       13  /* 言語 0=日本語 1=English（v3.0） */
#define FONT_ITEMS      8

/* ----------------------------------------------------------------
 * AppMessage バッファサイズ
 * UP_DEPS/DOWN_DEPS: 最大8便 × 最大3桁 + 7カンマ = ~31文字 × 2方向
 * + FLAGS/STATUS/SHOW/FETCHED_AGO_SEC/STATION_NAME + ヘッダ ~150B
 * ---------------------------------------------------------------- */
#define APPMSG_INBOX_SIZE  400   /* v3.3: 方面名 2 つ（最大約 94 バイト）を足して 320 → 400 */
#define APPMSG_OUTBOX_SIZE 64

/* STATUS 値（JS側と共通） */
#define STATUS_OK       0
#define STATUS_FETCH    1
#define STATUS_GPS_NG   2
#define STATUS_API_NG   3
#define STATUS_NO_TOKEN 4
#define STATUS_NO_STATIONS 5   /* 登録駅が 0 件（v2.7） */

/* FLAGS ビット（JS側 nextdep.FLAG_LAST / FLAG_END と共通） */
#define FLAG_LAST 1
#define FLAG_END  2
#define FLAG_NODIR 4   /* その方向がない（v2.7） */

#define MAX_DEPS 8                    /* 最大保持便数（JS側 SEND_MAX_DEPS と一致） */
#define REFRESH_MIN_INTERVAL_SEC 30   /* REQ_REFRESH の最短送信間隔 */
#define REFRESH_MIN_DEFAULT 30        /* 更新間隔（分）の既定値（v2.9） */
#define ALERT_MIN_MAX       30        /* 赤表示の指定分の上限（v2.9） */
#define MAX_MIN_DISPLAY 99            /* これ以上は「99+」 */

/* 方向 */
#define DIR_UP   0
#define DIR_DOWN 1

/* 画面レイアウト。emery（200x228）は 03_ui_images の画像から採寸した近似、
 * 小画面（aplite/basalt/diorite/flint = 144x168）は v3.0 で追加（エミュレータで調整） */
#if PBL_DISPLAY_WIDTH >= 200
#define SMALL_SCREEN    0
#define SCREEN_W        200
#define CENTER_X        100
#define LEFT_NUM_RIGHT  96    /* 左セル数字の右端（オン時） */
#define RIGHT_X         131   /* 右セルの左端 */
#define DIVIDER_X       124
#define DIVIDER_Y       12
#define DIVIDER_H       157
#define HEADING_Y       15
#define HEAD_NEXT_X     34    /* 見出し「次」の左端（オン時） */
#define ROW_CENTER_UP   76
#define ROW_CENTER_DOWN 147
#define ARROW_X         8     /* 矢印の左端 */
#define MSG_X           32    /* 左セルの文字の左端（オン時） */
#define MSG_EDGE        8     /* エラー・未登録の文字の左端 */
#define STN_X           10
#define STN_DY          0     /* 駅名・路線名の y の補正（emery を 0 とする） */
#define UPD_DY          0     /* 更新時刻の y の補正 */
#define STATION_W       112   /* 駅名の表示幅 */
#define LINE_W          112   /* 路線名の表示幅 */
#define CLK_RIGHT       192   /* 時計の右端 */
#define CLK_W           86    /* 時計のレイヤー幅（Gothic）。Narrow は +6 */
#define CFG_TOP         28
#define CFG_ROW_H       26
#define CFG_VISIBLE     6
#define CFG_HINT_H      30
#define CFG_TITLE_H     28
#else
#define SMALL_SCREEN    1
#define SCREEN_W        144
#define CENTER_X        72
#define LEFT_NUM_RIGHT  62
#define RIGHT_X         92
#define DIVIDER_X       88
#define DIVIDER_Y       6
#define DIVIDER_H       112
#define HEADING_Y       5
#define HEAD_NEXT_X     24
#define ROW_CENTER_UP   40
#define ROW_CENTER_DOWN 90
#define ARROW_X         3
#define MSG_X           24
#define MSG_EDGE        3
#define STN_X           4
#define STN_DY          (-63)
#define UPD_DY          (-60)
#define STATION_W       80
#define LINE_W          66
#define CLK_RIGHT       140
#define CLK_W           80
#define CFG_TOP         22
#define CFG_ROW_H       22
#define CFG_VISIBLE     5
#define CFG_HINT_H      34
#define CFG_TITLE_H     22
#endif
#define ARROW_GAP       2     /* 矢印と数字・文字の最小すき間 */

/* 色（赤=終了、オレンジ=データなし、グレー=補助、黒=通常）
 * ※ 赤とオレンジが実機で区別しづらい場合は COLOR_NODATA を GColorChromeYellow 等に変える */
#define COLOR_END     PBL_IF_COLOR_ELSE(GColorRed, GColorBlack)
#define COLOR_NODATA  PBL_IF_COLOR_ELSE(GColorOrange, GColorBlack)
#define COLOR_GRAY    PBL_IF_COLOR_ELSE(GColorDarkGray, GColorBlack)
#define COLOR_LINE    PBL_IF_COLOR_ELSE(GColorLightGray, GColorBlack)
#define COLOR_BLACK   GColorBlack
#define COLOR_SOON    PBL_IF_COLOR_ELSE(GColorRed, GColorBlack)   /* 発車が近い便（v2.9） */

/* ----------------------------------------------------------------
 * 状態
 * ---------------------------------------------------------------- */
typedef struct {
  int     deps[MAX_DEPS];   /* JS受信時点の残り分数 */
  int     count;
  uint8_t flags;            /* FLAG_LAST | FLAG_END。欠落時は 0（=データなし側に倒す） */
} DirData;

static DirData s_dir[2];
static uint8_t s_status        = STATUS_FETCH;
static bool    s_have_data     = false;   /* 一度でも DEPS を受信したか */
static time_t  s_fetched_time  = 0;       /* 取得時刻 = 受信時刻 - FETCHED_AGO_SEC */
static time_t  s_last_req_time = 0;       /* 直近の REQ_REFRESH 送信時刻（0=未送信） */
static int     s_show_after_next = 1;
static int     s_refresh_min   = REFRESH_MIN_DEFAULT;   /* 更新間隔（分）。JS から毎回届く（保存しない） */
static int     s_alert_min     = 0;                     /* 0=赤表示オフ。JS から毎回届く（保存しない） */
static time_t  s_last_periodic_req = 0;                 /* 間隔更新で直近に要求した時刻（0=未要求） */
#define STATION_BUF_SIZE 48           /* 駅名・路線名それぞれのバッファ（UTF-8 の途中で切らない） */
#define LANG_JA 0
#define LANG_EN 1
static int     s_lang = LANG_JA;      /* v3.0: 0=日本語 1=English。persist 13 / LANG で更新 */
static int     s_stn_w = 0;           /* 表示中の駅名の幅（時計との重なり判定用） */
static int     s_clk_eff = 0;         /* 自動縮小後の時計の段階（保存値 s_font_clk は変えない） */
static char    s_station_name_buf[STATION_BUF_SIZE] = "";
static char    s_station_disp_buf[STATION_BUF_SIZE + 4] = "";  /* 表示用（収まらないとき末尾「…」） */
static char    s_line_name_buf[STATION_BUF_SIZE]    = "";   /* 路線名（空 = 出さない） */
static char    s_dn[2][2][40];                               /* 方面名 [段][0=長い表記 1=短い表記]（空 = なし。v3.3） */
static char    s_line_disp_buf[STATION_BUF_SIZE + 4] = "";  /* 表示用（収まらないとき末尾「…」） */

/* フォント設定（0=既定＝仕様書 v2.6 §2 の指定） */
static int s_font_lnum = 0;
static int s_font_rnum = 0;
static int s_font_stn  = 0;
static int s_font_upd  = 0;
static int s_font_clk  = 0;
static int s_font_head  = 0;   /* 0=Gothic 14（v2.6相当） 1=Gothic 18 2=Gothic 24 */
static int s_font_unit  = 0;   /* 同上（「分」。左右共通） */
static int s_font_arrow = 0;   /* 0=28（v2.6相当） 1=36 2=44 */
static int s_mark[2]    = { 0, 1 };   /* 上段=⬆ 下段=⬇ が既定 */

/* 描画キャッシュ（変化があるときだけ再描画するため） */
static int s_shown_elapsed_min = -1;
static int s_shown_clock_min   = -1;

/* ----------------------------------------------------------------
 * レイヤー
 * ---------------------------------------------------------------- */
static Window    *s_window;
static Layer     *s_divider_layer;
static TextLayer *s_head_next_layer;
static TextLayer *s_head_after_layer;
static TextLayer *s_arrow_layer[2];
static TextLayer *s_arrow_sub_layer[2];   /* 「内回り/外回り」の小さな文字 */
static GFont      s_marker_font[3];       /* 同梱 TTF 28/36/44。使う段だけ読み込む（v3.0） */
static bool       s_marker_used[3];       /* 直近の描画で使った段 */
static GFont      s_clk_custom = NULL;    /* 時計用の同梱 TTF（Narrow 30/34）。使うときだけ読み込む */
static int        s_clk_custom_lv = -1;
static TextLayer *s_l_num_layer[2];    /* 左セルの大きな数字 */
static TextLayer *s_l_unit_layer[2];   /* 左セルの「分」 */
static TextLayer *s_l_msg_layer[2];    /* 左セルの文字（終了/データなし/まもなく/エラー） */
static TextLayer *s_l_sub_layer[2];    /* 左セルの「要更新」 */
static TextLayer *s_r_main_layer[2];   /* 右セルの分数/終了/-- */
static TextLayer *s_r_unit_layer[2];   /* 右セルの「分」 */
static TextLayer *s_station_layer;
static TextLayer *s_line_layer;      /* 路線名（駅名の下。灰色 Gothic 14）v2.8 */
static TextLayer *s_updated_layer;
static TextLayer *s_clock_layer;

/* ================================================================
 * cstring "3,8,15,22" → int 配列 パーサ
 * ================================================================ */
/**
 * deps_str: "3,8,15,22" or ""（運行日の残り便なし）
 * return:   書き込んだ件数
 *
 * ================================================================
 * 【クラッシュ再発防止メモ / 2026-10-02】
 * ================================================================
 * ここは以前 newlib の strtok() + atoi() で実装していたが、
 * **アプリが起動直後に落ちる原因**になっていたため自前パーサに置き換えた。
 *
 * 原因（Pebble のPIC（位置独立コード）ローダの制約）:
 *   - strtok() は内部で newlib のリエントラント構造体 `_impure_ptr` を参照する。
 *   - その参照は `.text` のリテラルプールに **R_ARM_ABS32** 再配置として残る。
 *   - Pebble SDK の `inject_metadata.py` が .pbw に埋め込む再配置テーブルは
 *     `.rel.data` と `.got` のエントリだけ。`.rel.text` の ABS32 は**含まれない**。
 *   - 結果、実機ではリンク時の絶対アドレスをそのまま読み、ゴミポインタを参照して
 *     即座にクラッシュ → アプリが閉じる。
 *
 * 検証コマンド（0 件であることを確認する）:
 *   arm-none-eabi-readelf -r build/emery/pebble-app.elf \
 *     | awk '/Relocation section .\.rel\.text/,/^$/' | grep ABS32
 * ================================================================
 */
static int prv_parse_deps(const char *deps_str, int *out_deps, int max_deps) {
  if (!deps_str || deps_str[0] == '\0') { return 0; }

  int count = 0;
  int i     = 0;

  while (deps_str[i] != '\0' && count < max_deps) {
    /* 区切り文字（カンマ・空白）を読み飛ばす */
    if (deps_str[i] == ',' || deps_str[i] == ' ') { i++; continue; }

    /* 数字以外のゴミは読み飛ばす（不正入力に対する防御） */
    if (deps_str[i] < '0' || deps_str[i] > '9') { i++; continue; }

    int v = 0;
    while (deps_str[i] >= '0' && deps_str[i] <= '9') {
      v = v * 10 + (deps_str[i] - '0');
      if (v > 9999) { v = 9999; }   /* オーバーフロー防御 */
      i++;
    }
    out_deps[count++] = v;
  }
  return count;
}

/* ================================================================
 * 設定の永続化（「その次」表示）
 * ================================================================ */
/** 時計のロケールが ja で始まれば日本語、それ以外は English（標準ライブラリを使わず 1 文字ずつ比べる） */
static int prv_locale_lang(void) {
  const char *loc = i18n_get_system_locale();
  if (loc && loc[0] == 'j' && loc[1] == 'a') { return LANG_JA; }
  return LANG_EN;
}

static void prv_load_settings(void) {
  if (persist_exists(PKEY_LANG)) {
    int v = (int)persist_read_int(PKEY_LANG);
    s_lang = (v == LANG_EN) ? LANG_EN : (v == LANG_JA) ? LANG_JA : prv_locale_lang();
  } else {
    s_lang = prv_locale_lang();
  }
  s_show_after_next = persist_exists(PKEY_SHOW_AFTER_NEXT)
                    ? (persist_read_int(PKEY_SHOW_AFTER_NEXT) != 0) : 1;
  /* 保存がないときの既定。小画面は左数字 Gothic 28 B・右数字 Gothic 18 B・時計 Gothic 24 B（v3.0） */
  s_font_lnum = persist_exists(PKEY_FONT_LNUM) ? persist_read_int(PKEY_FONT_LNUM) : (SMALL_SCREEN ? 1 : 0);
  s_font_rnum = persist_exists(PKEY_FONT_RNUM) ? persist_read_int(PKEY_FONT_RNUM) : (SMALL_SCREEN ? 1 : 0);
  s_font_stn  = persist_exists(PKEY_FONT_STN)  ? persist_read_int(PKEY_FONT_STN)  : 0;
  s_font_upd  = persist_exists(PKEY_FONT_UPD)  ? persist_read_int(PKEY_FONT_UPD)  : 0;
  s_font_clk  = persist_exists(PKEY_FONT_CLK)  ? persist_read_int(PKEY_FONT_CLK)  : (SMALL_SCREEN ? 1 : 0);
  s_font_head  = persist_exists(PKEY_FONT_HEAD)  ? persist_read_int(PKEY_FONT_HEAD)  : 0;
  s_font_unit  = persist_exists(PKEY_FONT_UNIT)  ? persist_read_int(PKEY_FONT_UNIT)  : 0;
  s_font_arrow = persist_exists(PKEY_FONT_ARROW) ? persist_read_int(PKEY_FONT_ARROW) : 0;
  /* 範囲外の値（壊れた保存値）は既定へ */
  if (s_font_head  < 0 || s_font_head  > 2) { s_font_head  = 0; }
  if (s_font_unit  < 0 || s_font_unit  > 2) { s_font_unit  = 0; }
  if (s_font_arrow < 0 || s_font_arrow > 2) { s_font_arrow = 0; }
  if (s_font_lnum < 0 || s_font_lnum > 2) { s_font_lnum = 0; }
  if (s_font_rnum < 0 || s_font_rnum > 2) { s_font_rnum = 0; }
  if (s_font_stn  < 0 || s_font_stn  > 2) { s_font_stn  = 0; }
  if (s_font_upd  < 0 || s_font_upd  > 1) { s_font_upd  = 0; }
  if (s_font_clk  < 0 || s_font_clk  > 4) { s_font_clk  = 0; }   /* 0〜2 は v2.9 のまま、3=Narrow 30、4=Narrow 34 */
}
static void prv_save_settings(void) {
  persist_write_int(PKEY_SHOW_AFTER_NEXT, s_show_after_next);
}
static void prv_save_fonts(void) {
  persist_write_int(PKEY_FONT_LNUM, s_font_lnum);
  persist_write_int(PKEY_FONT_RNUM, s_font_rnum);
  persist_write_int(PKEY_FONT_STN,  s_font_stn);
  persist_write_int(PKEY_FONT_UPD,  s_font_upd);
  persist_write_int(PKEY_FONT_CLK,  s_font_clk);
  persist_write_int(PKEY_FONT_HEAD,  s_font_head);
  persist_write_int(PKEY_FONT_UNIT,  s_font_unit);
  persist_write_int(PKEY_FONT_ARROW, s_font_arrow);
}

/* ================================================================
 * 文字列（v3.0: 日本語 / English）
 * 文字列ポインタの静的配列は使わず（再配置 ABS32 の原因）、switch で文字列リテラルを返す
 * ================================================================ */
enum {
  T_NEXT, T_THEN, T_MIN, T_PLUS_MIN, T_DUE, T_ENDED, T_NODATA, T_REFRESH, T_NONE,
  T_NOSTN, T_SETUP, T_NOKEY, T_NOKEY_S, T_LOADING,
  T_FONT_SET, T_ROW_HEAD, T_ROW_UNIT, T_ROW_ARROW, T_ROW_LNUM, T_ROW_RNUM, T_ROW_STN,
  T_ROW_UPD, T_ROW_CLK, T_HINT,
  T_OUTER_L, T_INNER_L, T_OUTER_S, T_INNER_S
};
static const char *prv_t(int id) {
  const bool en = (s_lang == LANG_EN);
  switch (id) {
    case T_NEXT:     return en ? "Next" : "次";
    case T_THEN:     return en ? "Then" : "その次";
    case T_MIN:      return en ? "min" : "分";
    case T_PLUS_MIN: return en ? "+min" : "+分";
    case T_DUE:      return en ? "Due" : "まもなく";
    case T_ENDED:    return en ? "Ended" : "終了";
#if SMALL_SCREEN
    /* 小画面は左セルの幅が約 64px しかなく、「データなし」は最小の段（Gothic 14 B）でも収まらないので短い語にする（v3.0） */
    case T_NODATA:   return en ? "No data" : "未取得";
#else
    case T_NODATA:   return en ? "No data" : "データなし";
#endif
    case T_REFRESH:  return en ? "Refresh" : "要更新";
    case T_NONE:     return en ? "None" : "なし";
    case T_NOSTN:    return en ? "No station set" : "駅が未登録です";
    case T_SETUP:    return en ? "Set up in the app" : "設定で登録";
    case T_NOKEY:    return en ? "No API key" : "KEY未設定";
    case T_NOKEY_S:  return en ? "No key" : "未設定";   /* 小画面で T_NOKEY が収まらないとき */
    case T_LOADING:  return en ? "Loading…" : "取得中…";
    case T_FONT_SET: return en ? "Font settings" : "フォント設定";
    case T_ROW_HEAD: return en ? "Heading" : "見出し";
    case T_ROW_UNIT: return en ? "Unit" : "分";
    case T_ROW_ARROW:return en ? "Arrow" : "矢印";
    case T_ROW_LNUM: return en ? "Left num" : "左数字";
    case T_ROW_RNUM: return en ? "Right num" : "右数字";
    case T_ROW_STN:  return en ? "Station" : "駅名";
    case T_ROW_UPD:  return en ? "Updated" : "更新時刻";
    case T_ROW_CLK:  return en ? "Clock" : "時計";
#if SMALL_SCREEN
    /* 小画面の機種のシステムフォントには「●」「←」がない（四角で出る）ので ASCII の表記にする */
    case T_HINT:     return en ? "UP/DN:select SEL:change BACK:save" : "UP/DN:選択 SEL:変更 BACK:保存";
#else
    case T_HINT:     return en ? "UP/DN:select ●:change ←:save" : "UP/DN:選択 ●:変更 ←:保存";
#endif
    case T_OUTER_L:  return en ? "Outer(CW)" : "外回り";
    case T_INNER_L:  return en ? "Inner(CCW)" : "内回り";
    case T_OUTER_S:  return en ? "Outer" : NULL;   /* 日本語は 1 段のみ（収まらなければ文字なし） */
    case T_INNER_S:  return en ? "Inner" : NULL;
    default:         return "";
  }
}

/* ================================================================
 * フォント表（フォントごとの描画オフセット）
 * dy: 行の中心(c)からレイヤー上端までの距離、h: レイヤーの高さ
 * ================================================================ */
typedef struct { const char *key; int dy; int h; } FontSpec;

/* 左数字: 0=Bitham 42 Bold（emery の既定） 1=Gothic 28 Bold（小画面の既定） 2=Gothic 24 Bold */
static FontSpec prv_lnum_spec(int lv) {
  switch (lv) {
    case 1:  return (FontSpec){ FONT_KEY_GOTHIC_28_BOLD, -20, 34 };
    case 2:  return (FontSpec){ FONT_KEY_GOTHIC_24_BOLD, -17, 30 };
    default: return (FontSpec){ FONT_KEY_BITHAM_42_BOLD, -26, 50 };
  }
}
/* 右数字: 0=Gothic 24 Bold（既定） 1=Gothic 18 Bold 2=Gothic 28 Bold。中心は c+6 */
static FontSpec prv_rnum_spec(void) {
  switch (s_font_rnum) {
    case 1:  return (FontSpec){ FONT_KEY_GOTHIC_18_BOLD, -5,  22 };
    case 2:  return (FontSpec){ FONT_KEY_GOTHIC_28_BOLD, -11, 34 };
    default: return (FontSpec){ FONT_KEY_GOTHIC_24_BOLD, -9,  28 };
  }
}
/* 駅名: 0=Gothic 18 Bold（既定） 1=Gothic 24 Bold 2=Gothic 14。dy は絶対Y（小画面は STN_DY で補正） */
static FontSpec prv_stn_spec(void) {
  switch (s_font_stn) {
    case 1:  return (FontSpec){ FONT_KEY_GOTHIC_24_BOLD, 182 + STN_DY, 30 };
    case 2:  return (FontSpec){ FONT_KEY_GOTHIC_14,      189 + STN_DY, 18 };
    default: return (FontSpec){ FONT_KEY_GOTHIC_18_BOLD, 185 + STN_DY, 24 };
  }
}
/* 更新時刻: 0=Gothic 14（既定） 1=Gothic 18。右下の時計の下（右寄せ） */
static FontSpec prv_upd_spec(void) {
  return (s_font_upd == 1) ? (FontSpec){ FONT_KEY_GOTHIC_18, 206 + UPD_DY, 22 }
                           : (FontSpec){ FONT_KEY_GOTHIC_14, 208 + UPD_DY, 18 };
}

/* 時計の段階（v3.0）: 0=Gothic 28 B 1=Gothic 24 B 2=Gothic 18 B（v2.9 と同じ意味） 3=Narrow 30 4=Narrow 34 */
static void prv_clk_geom(int lv, int *dy, int *h, int *w) {
  switch (lv) {
    case 1:  *dy = 179; *h = 30; *w = CLK_W;     break;
    case 2:  *dy = 183; *h = 24; *w = CLK_W;     break;
    case 3:  *dy = 172; *h = 36; *w = CLK_W + 6; break;
    case 4:  *dy = 168; *h = 40; *w = CLK_W + 6; break;
    default: *dy = 176; *h = 34; *w = CLK_W;     break;
  }
  *dy += UPD_DY;   /* 小画面は更新時刻と同じだけ上へ */
}
/* 設定画面（時計側）の SELECT で回す順: 28B → Narrow 30 → Narrow 34 → 24B → 18B → 28B */
static int prv_clk_next(int v) {
  switch (v) { case 0: return 3; case 3: return 4; case 4: return 1; case 1: return 2; default: return 0; }
}

/* 見出し・「分」: 0=Gothic 14 1=Gothic 18 2=Gothic 24（h は行の高さ） */
static GFont prv_lvl_font(int lv) {
  switch (lv) {
    case 1:  return fonts_get_system_font(FONT_KEY_GOTHIC_18);
    case 2:  return fonts_get_system_font(FONT_KEY_GOTHIC_24);
    default: return fonts_get_system_font(FONT_KEY_GOTHIC_14);
  }
}
/* 見出し「次」「その次」専用（v2.8: 全段 Bold）。「分」「+分」は prv_lvl_font のまま細字 */
static GFont prv_head_font(int lv) {
  switch (lv) {
    case 1:  return fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    case 2:  return fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
    default: return fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
  }
}
static int prv_lvl_h(int lv) { return (lv == 1) ? 22 : (lv == 2) ? 28 : 18; }

/* 矢印マーカー: 0=28 1=36 2=44（同梱 TTF）。h はレイヤーの高さ */
static GFont prv_marker_font(int lv) {
  if (lv < 0 || lv > 2) { lv = 0; }
  if (!s_marker_font[lv]) {   /* 使う段だけ読み込む（aplite の RAM 対策） */
    s_marker_font[lv] = fonts_load_custom_font(resource_get_handle(
        (lv == 0) ? RESOURCE_ID_MARKER_28 : (lv == 1) ? RESOURCE_ID_MARKER_36 : RESOURCE_ID_MARKER_44));
  }
  return s_marker_font[lv];
}
/** 描画の最後に、使わなかった段を解放する */
static void prv_marker_release_unused(void) {
  for (int i = 0; i < 3; i++) {
    if (s_marker_font[i] && !s_marker_used[i]) { fonts_unload_custom_font(s_marker_font[i]); s_marker_font[i] = NULL; }
  }
}
static int   prv_marker_h(int lv)    { return (lv == 1) ? 44 : (lv == 2) ? 54 : 34; }

static const char *prv_mark_glyph(int m) {
  switch (m) { case 1: return "⬇"; case 2: return "↺"; case 3: return "↻"; default: return "⬆"; }
}
/* 方向マーカーの小さな文字。step 0=長い表記 1=短い表記（日本語は step 0 のみ）。収まる最初のものを使う */
static const char *prv_mark_label(int m, int step) {
  if (m == 2) { return prv_t(step == 0 ? T_INNER_L : T_INNER_S); }
  if (m == 3) { return prv_t(step == 0 ? T_OUTER_L : T_OUTER_S); }
  return NULL;
}

/* ================================================================
 * 判定ロジック（描画と分離）
 * ================================================================ */

/** 受信から経過した分数（取得時刻基準） */
static int prv_elapsed_min(time_t now) {
  if (!s_have_data) { return 0; }
  long sec = (long)(now - s_fetched_time);
  if (sec < 0) { sec = 0; }
  return (int)(sec / 60);
}

/** 経過分数を引いて 0 以上の最初の便の添字。無ければ -1 */
static int prv_first_idx(const DirData *d, int elapsed_min) {
  for (int i = 0; i < d->count; i++) {
    if (d->deps[i] - elapsed_min >= 0) { return i; }
  }
  return -1;
}

/** 残り分の文字色（v2.9）: 赤表示オンで「残り分 ≦ 指定分」なら赤。太さ・フォントは変えない */
static GColor prv_rem_color(int rem) {
  return (s_alert_min > 0 && rem <= s_alert_min) ? COLOR_SOON : COLOR_BLACK;
}

/** まだ表示できる便の本数 */
static int prv_displayable(const DirData *d, int elapsed_min) {
  int idx = prv_first_idx(d, elapsed_min);
  return (idx < 0) ? 0 : (d->count - idx);
}

/* ================================================================
 * 描画ヘルパー
 * ================================================================ */
static void prv_hide(TextLayer *l, bool hidden) {
  layer_set_hidden(text_layer_get_layer(l), hidden);
}

static void prv_put(TextLayer *l, GRect frame, GFont font, GColor color,
                    GTextAlignment align, const char *text) {
  layer_set_frame(text_layer_get_layer(l), frame);
  text_layer_set_font(l, font);
  text_layer_set_text_color(l, color);
  text_layer_set_text_alignment(l, align);
  text_layer_set_text(l, text);
  prv_hide(l, false);
}

static int prv_text_w(const char *s, GFont f) {
  GSize sz = graphics_text_layout_get_content_size(
      s, f, GRect(0, 0, SCREEN_W, 80), GTextOverflowModeFill, GTextAlignmentLeft);
  return sz.w;
}

static void prv_new_text(TextLayer **out, Layer *root) {
  *out = text_layer_create(GRect(0, 0, 10, 10));
  text_layer_set_background_color(*out, GColorClear);
  text_layer_set_overflow_mode(*out, GTextOverflowModeFill);
  layer_set_hidden(text_layer_get_layer(*out), true);
  layer_add_child(root, text_layer_get_layer(*out));
}

/* ----------------------------------------------------------------
 * 左セル
 * ---------------------------------------------------------------- */

/**
 * 矢印（マーカー）を描く。limit = 矢印の右端が超えてはいけない x。
 * 収まらないときは設定値を保ったまま小さい段へ自動で落とす（最小28）。
 * 方面名（v3.3）・「内回り/外回り」の小さな文字は、矢印の上に、左セルの幅に収まるときだけ出す。
 * 長い表記 → 短い表記 → 出さない の順（English の環状線は Outer(CW)/Inner(CCW) → Outer/Inner）。
 */
static void prv_render_arrow(int dir, int c, int limit) {
  int m = s_mark[dir];
  const char *g = prv_mark_glyph(m);
  int lv = s_font_arrow;
  while (lv > 0 && ARROW_X + prv_text_w(g, prv_marker_font(lv)) + ARROW_GAP > limit) { lv--; }
  GFont f = prv_marker_font(lv);
  s_marker_used[lv] = true;
  int   h = prv_marker_h(lv);
  int   w = prv_text_w(g, f);
  prv_put(s_arrow_layer[dir], GRect(ARROW_X, c - 12 - h / 2, w + 4, h), f, COLOR_BLACK,
          GTextAlignmentLeft, g);

  GFont g14 = fonts_get_system_font(FONT_KEY_GOTHIC_14);
  const char *lab = NULL;
  /* 使える幅: 左セルの右端（「その次」オンなら区切り線の手前、オフなら画面の右端）。矢印の上の段なので数字とは重ならない */
  const int llim = s_show_after_next ? DIVIDER_X - 3 : SCREEN_W - ARROW_X;
  for (int step = 0; step < 2 && !lab; step++) {
    const char *cand = s_dn[dir][0][0] ? (s_dn[dir][step][0] ? s_dn[dir][step] : NULL) : prv_mark_label(m, step);
    if (cand && ARROW_X + prv_text_w(cand, g14) + ARROW_GAP <= llim) { lab = cand; }
  }
  if (lab) {
    prv_put(s_arrow_sub_layer[dir], GRect(ARROW_X, c - 12 - h / 2 - 8, prv_text_w(lab, g14) + 4, 16),
            g14, COLOR_GRAY, GTextAlignmentLeft, lab);
  } else {
    prv_hide(s_arrow_sub_layer[dir], true);
  }
}
static void prv_hide_arrow(int dir) {
  /* 解放されうる同梱フォントを参照したままにしない */
  text_layer_set_font(s_arrow_layer[dir], fonts_get_system_font(FONT_KEY_GOTHIC_14));
  prv_hide(s_arrow_layer[dir], true);
  prv_hide(s_arrow_sub_layer[dir], true);
}

/* 左セルの文字の段: 0=Gothic 28 B 1=Gothic 24 B 2=Gothic 18 B 3=Gothic 14 B */
static GFont prv_msg_font(int lv) {
  switch (lv) {
    case 0:  return fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD);
    case 1:  return fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
    case 2:  return fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
    default: return fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
  }
}
static int prv_msg_h(int lv) { return (lv == 0) ? 34 : (lv == 1) ? 28 : (lv == 2) ? 22 : 18; }
/** 左セルの文字を置ける幅（オン時は区切り線の手前まで） */
static int prv_left_avail(void) { return s_show_after_next ? (DIVIDER_X - MSG_X) : SCREEN_W; }

/** 左セルに文字（終了/データなし/まもなく/エラー）を出す共通処理。幅に収まらなければ段を下げる（v3.0） */
static void prv_left_msg(int dir, int c, int lv, int dy, GColor color, const char *text) {
  const int h0 = prv_msg_h(lv);
  while (lv < 3 && prv_text_w(text, prv_msg_font(lv)) > prv_left_avail()) { lv++; }
  const int h = prv_msg_h(lv);
  dy += (h0 - h) / 2;   /* 縮めたぶん、元の行の中心を保つ */
  GRect f = s_show_after_next ? GRect(MSG_X, c + dy, DIVIDER_X - MSG_X, h) : GRect(0, c + dy, SCREEN_W, h);
  prv_put(s_l_msg_layer[dir], f, prv_msg_font(lv), color,
          s_show_after_next ? GTextAlignmentLeft : GTextAlignmentCenter, text);
}

/** 左セルに「◯分」を出す */
static void prv_left_minutes(int dir, int c, int rem) {
  static char num_buf[2][8];

  /* 100分以上は数字を「99」にして、単位レイヤーに「+分」を出す。
     数字フォント（Bitham は数字専用）に依存せず、フォントの切替も要らない */
  bool over = (rem > MAX_MIN_DISPLAY);
  const int shown = over ? MAX_MIN_DISPLAY : ((rem < 0) ? 0 : rem);   /* 0〜99（書式の桁数をコンパイラにも分からせる） */
  snprintf(num_buf[dir], sizeof(num_buf[dir]), "%d", shown % 100);
  const char *unit = over ? prv_t(T_PLUS_MIN) : prv_t(T_MIN);

  int nl = s_font_lnum;                        /* 数字の段。矢印が入らないとき 1 段ずつ下げる（保存値は変えない） */
  FontSpec fs;
  GFont  num_font;
  int w_n, ul, w_u, edge;
  for (;;) {
    fs       = prv_lnum_spec(nl);
    num_font = fonts_get_system_font(fs.key);
    w_n      = prv_text_w(num_buf[dir], num_font);
    ul       = s_font_unit;                    /* 「分」の段。収まらなければ下げる（保存値は変えない） */
    w_u      = prv_text_w(unit, prv_lvl_font(ul));
    if (s_show_after_next) {
      const int limit = DIVIDER_X - 3;         /* 区切り線の手前 */
      edge = LEFT_NUM_RIGHT;
      while (ul > 0 && edge + 3 + w_u > limit) { ul--; w_u = prv_text_w(unit, prv_lvl_font(ul)); }
      if (edge + 3 + w_u > limit) { edge = limit - 3 - w_u; }   /* 最小段でも入らないときだけ左へ寄せる */
    } else {
      int group = w_n + 3 + w_u;        /* 数字と単位をひとまとまりで中央へ */
      edge = CENTER_X - group / 2 + w_n;
    }
    /* 最小の矢印（28）が数字の左に入らなければ、数字を 1 段下げる */
    if (nl < 2 &&
        ARROW_X + prv_text_w(prv_mark_glyph(s_mark[dir]), prv_marker_font(0)) + ARROW_GAP > edge - w_n) {
      nl++;
      continue;
    }
    break;
  }

  int uh = prv_lvl_h(ul);
  prv_put(s_l_num_layer[dir], GRect(edge - 70, c + fs.dy, 70, fs.h), num_font,
          prv_rem_color(rem), GTextAlignmentRight, num_buf[dir]);
  /* 単位の y: 数字の右下（ベースライン付近）。v3.3 から emery も右下（右上は矢印の上の方面名に使う） */
  const int uy = c + fs.dy + fs.h - uh - 6;
  prv_put(s_l_unit_layer[dir], GRect(edge + 3, uy, (w_u + 4 > 32) ? w_u + 4 : 32, uh),
          prv_lvl_font(ul), prv_rem_color(rem), GTextAlignmentLeft, unit);

  /* 矢印は数字の左端までに収める（分 → 矢印 の順に縮める） */
  prv_render_arrow(dir, c, edge - w_n);
}

/** 左セルの内容を方向ごとに更新。戻り値: 左セルに便を表示しているか */
static bool prv_render_left(int dir, int c, int elapsed_min) {
  const DirData *d = &s_dir[dir];

  prv_hide(s_l_num_layer[dir],  true);
  prv_hide(s_l_unit_layer[dir], true);
  prv_hide(s_l_msg_layer[dir],  true);
  prv_hide(s_l_sub_layer[dir],  true);
  prv_hide_arrow(dir);

  GFont g18b = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);

  /* --- 駅が未登録（上段にだけ案内を出す。矢印は出さない） --- */
  if (s_status == STATUS_NO_STATIONS) {
    if (dir == DIR_UP) {
      prv_put(s_l_msg_layer[dir], GRect(MSG_EDGE, c - 24, SCREEN_W - 2 * MSG_EDGE, 22), g18b, COLOR_BLACK,
              GTextAlignmentLeft, prv_t(T_NOSTN));
      prv_put(s_l_sub_layer[dir], GRect(MSG_EDGE, c + 1, SCREEN_W - 2 * MSG_EDGE, 16),
              fonts_get_system_font(FONT_KEY_GOTHIC_14), COLOR_GRAY,
              GTextAlignmentLeft, prv_t(T_SETUP));
    }
    return false;
  }

  /* --- エラー / 取得中 / 未受信（上段にだけ文字を出す） --- */
  if (s_status == STATUS_GPS_NG || s_status == STATUS_NO_TOKEN || s_status == STATUS_API_NG ||
      s_status == STATUS_FETCH  || !s_have_data) {
    if (dir == DIR_UP) {
      const char *txt;
      GColor col = COLOR_BLACK;
      if      (s_status == STATUS_GPS_NG)   { txt = "GPS NG"; }
      else if (s_status == STATUS_NO_TOKEN) {
        txt = prv_t(T_NOKEY);
        /* 小画面で最小の段にも収まらないときは短い表記（English: No key） */
        if (prv_text_w(txt, prv_msg_font(3)) > prv_left_avail()) { txt = prv_t(T_NOKEY_S); }
      }
      else if (s_status == STATUS_API_NG)   { txt = "API NG"; }
      else                                  { txt = "---"; col = COLOR_GRAY; }
      prv_left_msg(dir, c, 2, -12, col, txt);
    }
    prv_render_arrow(dir, c, MSG_X);
    return false;
  }

  /* --- その方向がない駅（片方向の終着駅など）: 灰色「なし」 --- */
  if (d->flags & FLAG_NODIR) {
    prv_left_msg(dir, c, 1, -16, COLOR_GRAY, prv_t(T_NONE));
    return false;
  }

  int idx = prv_first_idx(d, elapsed_min);
  if (idx >= 0) {
    int rem = d->deps[idx] - elapsed_min;
    if (rem == 0) {
      prv_render_arrow(dir, c, MSG_X);
      /* まもなく: オン時は幅が足りないので一段小さくする */
      if (s_show_after_next) {
        prv_left_msg(dir, c, 2, -12, prv_rem_color(0), prv_t(T_DUE));
      } else {
        prv_left_msg(dir, c, 1, -16, prv_rem_color(0), prv_t(T_DUE));
      }
    } else {
      prv_left_minutes(dir, c, rem);
    }
    return true;
  }

  prv_render_arrow(dir, c, MSG_X);
  if (d->flags & (FLAG_END | FLAG_LAST)) {
    prv_left_msg(dir, c, 0, -20, COLOR_END, prv_t(T_ENDED));   /* 終了 */
  } else {
    /* データなし 要更新 */
    prv_left_msg(dir, c, 2, -24, COLOR_NODATA, prv_t(T_NODATA));
    GRect f = s_show_after_next ? GRect(MSG_X, c + 1, DIVIDER_X - MSG_X, 16) : GRect(0, c + 1, SCREEN_W, 16);
    prv_put(s_l_sub_layer[dir], f, fonts_get_system_font(FONT_KEY_GOTHIC_14), COLOR_NODATA,
            s_show_after_next ? GTextAlignmentLeft : GTextAlignmentCenter,
            prv_t(T_REFRESH));
  }
  return false;
}

/* ----------------------------------------------------------------
 * 右セル（その次）。オフのときは常に非表示
 * ---------------------------------------------------------------- */
static void prv_render_right(int dir, int c, int elapsed_min, bool left_shown) {
  static char rnum_buf[2][8];
  const DirData *d = &s_dir[dir];

  prv_hide(s_r_main_layer[dir], true);
  prv_hide(s_r_unit_layer[dir], true);
  if (!s_show_after_next || !left_shown || (d->flags & FLAG_NODIR)) { return; }   /* 左が終了・データなし等 → 空 */

  FontSpec fs = prv_rnum_spec();
  GFont g24b = fonts_get_system_font(fs.key);
  GRect f    = GRect(RIGHT_X, c + fs.dy, SCREEN_W - RIGHT_X, fs.h);
  int idx    = prv_first_idx(d, elapsed_min);

  if (idx + 1 < d->count) {
    int rem = d->deps[idx + 1] - elapsed_min;
    if (rem < 0) { rem = 0; }
    bool over = (rem > MAX_MIN_DISPLAY);   /* 左セルと同じく「99」＋単位「+分」 */
    snprintf(rnum_buf[dir], sizeof(rnum_buf[dir]), "%d", (over ? MAX_MIN_DISPLAY : rem) % 100);
    prv_put(s_r_main_layer[dir], f, g24b, prv_rem_color(rem), GTextAlignmentLeft, rnum_buf[dir]);
    const char *unit = over ? prv_t(T_PLUS_MIN) : prv_t(T_MIN);
    int w_n = prv_text_w(rnum_buf[dir], g24b);
    int ul  = s_font_unit;                    /* 左セルと共通の段。収まらなければ下げる */
    int w_u = prv_text_w(unit, prv_lvl_font(ul));
    while (ul > 0 && RIGHT_X + w_n + 2 + w_u > SCREEN_W - 2) {
      ul--; w_u = prv_text_w(unit, prv_lvl_font(ul));
    }
    int uh = (ul == 0) ? 16 : prv_lvl_h(ul);   /* 段0は v2.6 と同じ位置（下端 c+15） */
    prv_put(s_r_unit_layer[dir],
            GRect(RIGHT_X + w_n + 2, c + 15 - uh, (w_u + 4 > 32) ? w_u + 4 : 32, uh),
            prv_lvl_font(ul), prv_rem_color(rem), GTextAlignmentLeft, unit);
  } else if (d->flags & FLAG_LAST) {
    /* 「終了」（English: Ended）。右セルに収まらなければ Gothic 18 B へ（v3.0） */
    const char *txt = prv_t(T_ENDED);
    GFont ef = g24b; GRect ef_f = f;
    if (RIGHT_X + prv_text_w(txt, ef) > SCREEN_W - 1) {
      FontSpec e18 = { FONT_KEY_GOTHIC_18_BOLD, -5, 22 };
      ef = fonts_get_system_font(e18.key);
      ef_f = GRect(RIGHT_X, c + e18.dy, SCREEN_W - RIGHT_X, e18.h);
    }
    prv_put(s_r_main_layer[dir], ef_f, ef, COLOR_END, GTextAlignmentLeft, txt);
  } else {
    prv_put(s_r_main_layer[dir], f, g24b, COLOR_GRAY, GTextAlignmentLeft, "--");
  }
}

/* ----------------------------------------------------------------
 * 見出し・フッター
 * ---------------------------------------------------------------- */
static void prv_render_headings(void) {
  int   lv = s_font_head;
  GFont f  = prv_head_font(lv);
  if (s_show_after_next) {
    prv_put(s_head_next_layer,  GRect(HEAD_NEXT_X, HEADING_Y, 80, prv_lvl_h(lv)), f, COLOR_GRAY,
            GTextAlignmentLeft, prv_t(T_NEXT));                     /* 次 */
    /* 「その次」: x=RIGHT_X、はみ出すなら 4px 左、それでも入らなければ一段小さくする */
    int hl = lv, x;
    for (;;) {
      int w = prv_text_w(prv_t(T_THEN), prv_head_font(hl));
      x = RIGHT_X;
      if (x + w > SCREEN_W) { x = RIGHT_X - 4; }
      if (x + w <= SCREEN_W || hl == 0) { break; }
      hl--;
    }
    prv_put(s_head_after_layer, GRect(x, HEADING_Y, SCREEN_W - x, prv_lvl_h(hl)),
            prv_head_font(hl), COLOR_GRAY, GTextAlignmentLeft, prv_t(T_THEN));   /* その次 */
  } else {
    prv_put(s_head_next_layer,  GRect(0, HEADING_Y, SCREEN_W, prv_lvl_h(lv)), f, COLOR_GRAY,
            GTextAlignmentCenter, prv_t(T_NEXT));
    prv_hide(s_head_after_layer, true);
  }
  layer_set_hidden(s_divider_layer, !s_show_after_next);
}

/** 「00:00」の幅。Narrow は試作（emery）での実測値（同梱フォントなので機種によらない） */
static int prv_clk_text_w(int lv) {
  switch (lv) {
    case 3:  return 61;
    case 4:  return 70;
    case 1:  return prv_text_w("00:00", fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD));
    case 2:  return prv_text_w("00:00", fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD));
    default: return prv_text_w("00:00", fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD));
  }
}

/** 時計の段階・位置・フォントを決める。駅名との間が 4px 未満なら、表示だけ 34 → 30 → 28 B と下げる（v3.0） */
static void prv_apply_clock(void) {
  if (!s_clock_layer) { return; }
  int lv = s_font_clk;
  const int left_limit = STN_X + s_stn_w + 4;
  while (lv >= 3 && CLK_RIGHT - prv_clk_text_w(lv) < left_limit) { lv = (lv == 4) ? 3 : 0; }
  s_clk_eff = lv;

  int dy, h, w;
  prv_clk_geom(lv, &dy, &h, &w);
  layer_set_frame(text_layer_get_layer(s_clock_layer), GRect(CLK_RIGHT - w, dy, w, h));

  /* 同梱フォントは使うときだけ読み込み、使わなくなったら解放（新しいものを設定してから古いものを解放） */
  GFont old = NULL;
  GFont f;
  if (lv >= 3) {
    if (s_clk_custom_lv != lv) {
      old = s_clk_custom;
      s_clk_custom = fonts_load_custom_font(resource_get_handle(
          (lv == 3) ? RESOURCE_ID_CLK_30 : RESOURCE_ID_CLK_34));
      s_clk_custom_lv = lv;
    }
    f = s_clk_custom;
  } else {
    old = s_clk_custom;
    s_clk_custom = NULL;
    s_clk_custom_lv = -1;
    f = fonts_get_system_font((lv == 1) ? FONT_KEY_GOTHIC_24_BOLD
                              : (lv == 2) ? FONT_KEY_GOTHIC_18_BOLD : FONT_KEY_GOTHIC_28_BOLD);
  }
  text_layer_set_font(s_clock_layer, f);
  if (old) { fonts_unload_custom_font(old); }
}

/** src の先頭 n バイトを dst へ。UTF-8 の文字の途中では切らない */
static void prv_copy_utf8(char *dst, int dsz, const char *src, int n) {
  if (n > dsz - 1) { n = dsz - 1; }
  while (n > 0 && ((unsigned char)src[n] & 0xC0) == 0x80) { n--; }   /* src[n] が継続バイトなら先頭まで戻す */
  for (int i = 0; i < n; i++) { dst[i] = src[i]; }
  dst[n] = '\0';
}

/** src を f で maxw に収める。収まらなければ末尾を 1 文字ずつ削って「…」を付ける。dst は dsz バイト（末尾に 3 バイト足せること） */
static void prv_fit_ellipsis(char *dst, int dsz, const char *src, GFont f, int maxw) {
  const int n0 = (int)strlen(src);
  prv_copy_utf8(dst, dsz, src, n0);
  if (prv_text_w(dst, f) <= maxw) { return; }
  for (int len = n0 - 1; len >= 0; len--) {
    prv_copy_utf8(dst, dsz - 3, src, len);
    int n = (int)strlen(dst);
    dst[n] = (char)0xE2; dst[n + 1] = (char)0x80; dst[n + 2] = (char)0xA6; dst[n + 3] = '\0';   /* U+2026 … */
    if (prv_text_w(dst, f) <= maxw) { break; }
  }
}

/** 駅名・路線名を表示用に整える（v3.0: 駅名も、収まらなければ Gothic 14 B → 末尾「…」）。位置・フォントも設定する */
static void prv_apply_station_text(void) {
  if (!s_station_layer) { return; }
  FontSpec st = prv_stn_spec();
  GFont f = fonts_get_system_font(st.key);
  int w = prv_text_w(s_station_name_buf, f);
  if (w > STATION_W && s_font_stn != 2) {
    f = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
    st.dy = 189 + STN_DY; st.h = 18;
  }
  prv_fit_ellipsis(s_station_disp_buf, sizeof(s_station_disp_buf), s_station_name_buf, f, STATION_W);
  s_stn_w = (s_station_disp_buf[0] == '\0') ? 0 : prv_text_w(s_station_disp_buf, f);
  layer_set_frame(text_layer_get_layer(s_station_layer), GRect(STN_X, st.dy, STATION_W, st.h));
  text_layer_set_font(s_station_layer, f);
  text_layer_set_text(s_station_layer, s_station_disp_buf);
  layer_set_frame(text_layer_get_layer(s_line_layer), GRect(STN_X, st.dy + st.h - 3, LINE_W, 18));
  prv_apply_clock();   /* 駅名の幅が変わったので、時計との重なりを見直す */

  if (s_line_name_buf[0] == '\0') {
    prv_hide(s_line_layer, true);
    return;
  }
  GFont g14 = fonts_get_system_font(FONT_KEY_GOTHIC_14);
  prv_fit_ellipsis(s_line_disp_buf, sizeof(s_line_disp_buf), s_line_name_buf, g14, LINE_W);
  text_layer_set_text(s_line_layer, s_line_disp_buf);
  prv_hide(s_line_layer, false);
}

/** 駅名・更新時刻・時計のフォントと位置を設定に合わせる */
static void prv_apply_footer_fonts(void) {
  FontSpec up = prv_upd_spec();
  layer_set_frame(text_layer_get_layer(s_updated_layer), GRect(CLK_RIGHT - CLK_W, up.dy, CLK_W, up.h));
  text_layer_set_font(s_updated_layer, fonts_get_system_font(up.key));
  prv_apply_station_text();   /* 駅名・路線名・時計（自動縮小を含む） */
}

static void prv_render_updated(void) {
  static char buf[24];
  if (s_status == STATUS_NO_STATIONS) {
    buf[0] = '\0';
  } else if (s_have_data && s_status != STATUS_FETCH) {
    time_t ft = s_fetched_time;
    struct tm *lt = localtime(&ft);
    if (s_lang == LANG_EN) {
      snprintf(buf, sizeof(buf), "Upd %02d:%02d", lt->tm_hour, lt->tm_min);   /* Upd HH:MM */
    } else {
      snprintf(buf, sizeof(buf), "%02d:%02d更新", lt->tm_hour, lt->tm_min);   /* HH:MM更新 */
    }
  } else if (s_status == STATUS_FETCH) {
    snprintf(buf, sizeof(buf), "%s", prv_t(T_LOADING));                          /* 取得中… */
  } else {
    buf[0] = '\0';
  }
  text_layer_set_text(s_updated_layer, buf);
}

static void prv_render_clock(const struct tm *t) {
  static char buf[8];
  snprintf(buf, sizeof(buf), "%02d:%02d", t->tm_hour, t->tm_min);   /* 24時間表記 */
  text_layer_set_text(s_clock_layer, buf);
  s_shown_clock_min = t->tm_hour * 60 + t->tm_min;
}

/** 画面全体を再描画 */
static void prv_render_all(time_t now) {
  if (!s_head_next_layer) { return; }   /* ウィンドウ未ロード */

  int elapsed = prv_elapsed_min(now);
  s_shown_elapsed_min = elapsed;

  for (int i = 0; i < 3; i++) { s_marker_used[i] = false; }
  prv_render_headings();
  const int centers[2] = { ROW_CENTER_UP, ROW_CENTER_DOWN };
  for (int dir = 0; dir < 2; dir++) {
    bool shown = prv_render_left(dir, centers[dir], elapsed);
    prv_render_right(dir, centers[dir], elapsed, shown);
  }
  /* 小画面: 上段の方面名が見出し「次」と重なるため、出すときは「次」を消す（v3.3） */
  if (SMALL_SCREEN && !layer_get_hidden(text_layer_get_layer(s_arrow_sub_layer[DIR_UP]))) {
    prv_hide(s_head_next_layer, true);
  }
  prv_render_updated();
  prv_marker_release_unused();
}

/* ================================================================
 * 更新要求（時計 → JS）
 * ================================================================ */
static void prv_maybe_request_refresh(time_t now) {
  if (s_status != STATUS_OK || !s_have_data) { return; }
  if (s_last_req_time != 0 && (now - s_last_req_time) < REFRESH_MIN_INTERVAL_SEC) { return; }

  int elapsed = prv_elapsed_min(now);
  bool need = false;
  bool periodic = false;

  /* v2.9: 前回の取得から更新間隔（分）たった。失敗しても再要求は更新間隔ごと */
  long period = (long)s_refresh_min * 60;
  if ((long)(now - s_fetched_time) >= period &&
      (s_last_periodic_req == 0 || (long)(now - s_last_periodic_req) >= period)) {
    need = true;
    periodic = true;
  }
  for (int dir = 0; dir < 2; dir++) {
    const DirData *d = &s_dir[dir];
    if (d->flags & FLAG_NODIR) { continue; }   /* その方向がない駅は更新要求の対象外 */
    if ((d->flags & (FLAG_LAST | FLAG_END)) == 0 && prv_displayable(d, elapsed) <= 1) {
      need = true;
    }
  }
  if (!need) { return; }

  s_last_req_time = now;   /* 失敗しても間隔制限をかける（連打防止） */
  if (periodic) { s_last_periodic_req = now; }
  DictionaryIterator *out;
  if (app_message_outbox_begin(&out) == APP_MSG_OK) {
    dict_write_uint8(out, MESSAGE_KEY_REQ_REFRESH, 1);
    app_message_outbox_send();
    APP_LOG(APP_LOG_LEVEL_INFO, "REQ_REFRESH sent (%s)", periodic ? "periodic" : "low");
  } else {
    APP_LOG(APP_LOG_LEVEL_WARNING, "REQ_REFRESH: outbox busy");
  }
}

/* ================================================================
 * tick（毎秒）
 * ================================================================ */
static void prv_tick_handler(struct tm *t, TimeUnits u) {
  (void)u;
  time_t now = time(NULL);

  if (t->tm_hour * 60 + t->tm_min != s_shown_clock_min) {
    prv_render_clock(t);
  }
  /* 残り分数は受信からの経過分で進行する（取得時刻を基準にするので秒がずれない） */
  if (prv_elapsed_min(now) != s_shown_elapsed_min) {
    prv_render_all(now);
  }
  prv_maybe_request_refresh(now);
}

static void prv_cfg_apply_lang(void);   /* フォント設定画面（後述）の言語反映 */

/* ================================================================
 * AppMessage 受信ハンドラ（JS → Pebble）
 * ================================================================ */
static void prv_appmsg_received(DictionaryIterator *iter, void *ctx) {
  (void)ctx;
  Tuple *t;

  /* SHOW_AFTER_NEXT: 時計側で永続化 */
  t = dict_find(iter, MESSAGE_KEY_SHOW_AFTER_NEXT);
  if (t) {
    int v = (t->value->int8 != 0) ? 1 : 0;
    if (v != s_show_after_next) {
      s_show_after_next = v;
      prv_save_settings();
    }
  }

  /* LANG（v3.0）: 0=日本語 1=English のみ有効。範囲外・欠落は保存済みの値を維持 */
  t = dict_find(iter, MESSAGE_KEY_LANG);
  if (t) {
    int v = t->value->int8;
    if (v == LANG_JA || v == LANG_EN) {
      if (v != s_lang || !persist_exists(PKEY_LANG)) {
        s_lang = v;
        persist_write_int(PKEY_LANG, v);
        prv_cfg_apply_lang();
      }
    }
  }

  /* STATUS */
  t = dict_find(iter, MESSAGE_KEY_STATUS);
  if (t) { s_status = (uint8_t)t->value->int8; }
  if (s_status == STATUS_NO_STATIONS) {   /* 前の駅名を残さない */
    s_station_name_buf[0] = '\0';
    s_line_name_buf[0]    = '\0';
    prv_apply_station_text();
  }

  /* 方面マーカー（欠落時は前の値を保つ。範囲外は既定 上=⬆ 下=⬇） */
  t = dict_find(iter, MESSAGE_KEY_UP_MARK);
  if (t) { int v = t->value->int8; s_mark[DIR_UP] = (v >= 0 && v <= 3) ? v : 0; }
  t = dict_find(iter, MESSAGE_KEY_DOWN_MARK);
  if (t) { int v = t->value->int8; s_mark[DIR_DOWN] = (v >= 0 && v <= 3) ? v : 1; }

  /* 方面名「長い表記\n短い表記」（v3.3。欠落時は前の値を保つ。空文字 = 出さない） */
  for (int d = 0; d < 2; d++) {
    t = dict_find(iter, d == DIR_UP ? MESSAGE_KEY_UP_DIR_NAME : MESSAGE_KEY_DOWN_DIR_NAME);
    if (!t) { continue; }
    const char *src = t->value->cstring;
    int nl = 0;
    while (src[nl] && src[nl] != '\n') { nl++; }
    prv_copy_utf8(s_dn[d][0], sizeof(s_dn[d][0]), src, nl);
    if (src[nl] == '\n') { prv_copy_utf8(s_dn[d][1], sizeof(s_dn[d][1]), src + nl + 1, (int)strlen(src + nl + 1)); }
    else { s_dn[d][1][0] = '\0'; }
  }

  /* 便リスト＋フラグ。DEPS が来たときだけ更新する（STATUSのみの通知でデータを消さない）。
     FLAGS が欠落していたら 0（LAST=0, END=0 → データなし側に倒す） */
  Tuple *up_deps   = dict_find(iter, MESSAGE_KEY_UP_DEPS);
  Tuple *down_deps = dict_find(iter, MESSAGE_KEY_DOWN_DEPS);
  Tuple *up_flags   = dict_find(iter, MESSAGE_KEY_UP_FLAGS);
  Tuple *down_flags = dict_find(iter, MESSAGE_KEY_DOWN_FLAGS);
  if (up_deps) {
    s_dir[DIR_UP].count = prv_parse_deps(up_deps->value->cstring, s_dir[DIR_UP].deps, MAX_DEPS);
    s_dir[DIR_UP].flags = up_flags ? (uint8_t)up_flags->value->int8 : 0;
  }
  if (down_deps) {
    s_dir[DIR_DOWN].count = prv_parse_deps(down_deps->value->cstring, s_dir[DIR_DOWN].deps, MAX_DEPS);
    s_dir[DIR_DOWN].flags = down_flags ? (uint8_t)down_flags->value->int8 : 0;
  }

  /* FETCHED_AGO_SEC → 取得時刻（受信時刻 - FETCHED_AGO_SEC） */
  t = dict_find(iter, MESSAGE_KEY_FETCHED_AGO_SEC);
  if (t && (up_deps || down_deps)) {
    s_fetched_time = time(NULL) - (time_t)t->value->int32;
    s_have_data = true;
    s_last_periodic_req = 0;   /* 次の間隔更新は新しい取得時刻から数える（v2.9） */
  }

  /* 更新間隔・赤表示（v2.9）。欠落時は前の値を保つ。範囲外は既定（30 分・オフ） */
  t = dict_find(iter, MESSAGE_KEY_REFRESH_MIN);
  if (t) {
    int v = t->value->uint8;
    s_refresh_min = (v == 10 || v == 15 || v == 30 || v == 60) ? v : REFRESH_MIN_DEFAULT;
  }
  t = dict_find(iter, MESSAGE_KEY_ALERT_MIN);
  if (t) {
    int v = t->value->uint8;
    s_alert_min = (v >= 1 && v <= ALERT_MIN_MAX) ? v : 0;
  }

  /* STATION_NAME */
  t = dict_find(iter, MESSAGE_KEY_STATION_NAME);
  if (t) {
    /* 「駅名\n路線名」を最初の \n で分割（\n が無ければ駅名のみ） */
    const char *src = t->value->cstring;
    int nl = 0;
    while (src[nl] != '\0' && src[nl] != '\n') { nl++; }
    prv_copy_utf8(s_station_name_buf, sizeof(s_station_name_buf), src, nl);
    if (src[nl] == '\n') {
      const char *ln = src + nl + 1;
      prv_copy_utf8(s_line_name_buf, sizeof(s_line_name_buf), ln, (int)strlen(ln));
    } else {
      s_line_name_buf[0] = '\0';
    }
    prv_apply_station_text();
  }

  APP_LOG(APP_LOG_LEVEL_INFO, "appmsg: status=%d up=%d/f%d down=%d/f%d show_after=%d refresh=%d alert=%d lang=%d",
          (int)s_status, s_dir[DIR_UP].count, (int)s_dir[DIR_UP].flags,
          s_dir[DIR_DOWN].count, (int)s_dir[DIR_DOWN].flags, s_show_after_next, s_refresh_min, s_alert_min, s_lang);

  prv_render_all(time(NULL));
}

static void prv_appmsg_dropped(AppMessageResult reason, void *ctx) {
  (void)ctx;
  APP_LOG(APP_LOG_LEVEL_WARNING, "AppMessage dropped: %d", (int)reason);
}

static void prv_appmsg_out_failed(DictionaryIterator *iter, AppMessageResult reason, void *ctx) {
  (void)iter; (void)ctx;
  APP_LOG(APP_LOG_LEVEL_WARNING, "AppMessage out failed: %d", (int)reason);
}

/* ================================================================
 * 区切り線
 * ================================================================ */
static void prv_divider_update(Layer *layer, GContext *ctx) {
  graphics_context_set_fill_color(ctx, COLOR_LINE);
  graphics_fill_rect(ctx, layer_get_bounds(layer), 0, GCornerNone);
}

/* ================================================================
 * フォント設定画面（SELECT長押し700msで開く）
 *   ↑/↓ で項目選択、SELECT で値を切替、BACK で保存して戻る
 * ================================================================ */
static Window    *s_cfg_window;
static TextLayer *s_cfg_title_layer;
static TextLayer *s_cfg_row_layers[FONT_ITEMS];
static TextLayer *s_cfg_hint_layer;
static int        s_cfg_cursor = 0;
static int        s_cfg_top    = 0;   /* 先頭に見えている行（CFG_VISIBLE 行ずつ表示してスクロール） */
#if SMALL_SCREEN
#define CFG_ROW_FONT FONT_KEY_GOTHIC_14
#else
#define CFG_ROW_FONT FONT_KEY_GOTHIC_18
#endif

static const char *prv_lnum_label(int v) {
  switch (v) { case 1: return "Gothic 28 B"; case 2: return "Gothic 24 B"; default: return "Bitham 42 B"; }
}
static const char *prv_rnum_label(int v) {
  switch (v) { case 1: return "Gothic 18 B"; case 2: return "Gothic 28 B"; default: return "Gothic 24 B"; }
}
static const char *prv_stn_label(int v) {
  switch (v) { case 1: return "Gothic 24 B"; case 2: return "Gothic 14"; default: return "Gothic 18 B"; }
}
static const char *prv_upd_label(int v) { return (v == 1) ? "Gothic 18" : "Gothic 14"; }
static const char *prv_clk_label(int v) {
  switch (v) {
    case 1: return "Gothic 24 B"; case 2: return "Gothic 18 B";
    case 3: return "Narrow 30 B"; case 4: return "Narrow 34 B";
    default: return "Gothic 28 B";
  }
}
static const char *prv_lvl_label(int v) {
  switch (v) { case 1: return "Gothic 18"; case 2: return "Gothic 24"; default: return "Gothic 14"; }
}
static const char *prv_arrow_label(int v) {
  switch (v) { case 1: return "36"; case 2: return "44"; default: return "28"; }
}

/* 行の順序: 0=見出し 1=「分」 2=矢印 3=左数字 4=右数字 5=駅名 6=更新時刻 7=時計 */
static void prv_cfg_refresh(void) {
  static char row_bufs[FONT_ITEMS][40];
  snprintf(row_bufs[0], sizeof(row_bufs[0]), "%s: %s", prv_t(T_ROW_HEAD),  prv_lvl_label(s_font_head));
  snprintf(row_bufs[1], sizeof(row_bufs[1]), "%s: %s", prv_t(T_ROW_UNIT),  prv_lvl_label(s_font_unit));
  snprintf(row_bufs[2], sizeof(row_bufs[2]), "%s: %s", prv_t(T_ROW_ARROW), prv_arrow_label(s_font_arrow));
  snprintf(row_bufs[3], sizeof(row_bufs[3]), "%s: %s", prv_t(T_ROW_LNUM),  prv_lnum_label(s_font_lnum));
  snprintf(row_bufs[4], sizeof(row_bufs[4]), "%s: %s", prv_t(T_ROW_RNUM),  prv_rnum_label(s_font_rnum));
  snprintf(row_bufs[5], sizeof(row_bufs[5]), "%s: %s", prv_t(T_ROW_STN),   prv_stn_label(s_font_stn));
  snprintf(row_bufs[6], sizeof(row_bufs[6]), "%s: %s", prv_t(T_ROW_UPD),   prv_upd_label(s_font_upd));
  snprintf(row_bufs[7], sizeof(row_bufs[7]), "%s: %s", prv_t(T_ROW_CLK),   prv_clk_label(s_font_clk));

  /* 選択行が必ず見える位置にスクロール */
  if (s_cfg_cursor < s_cfg_top) { s_cfg_top = s_cfg_cursor; }
  if (s_cfg_cursor >= s_cfg_top + CFG_VISIBLE) { s_cfg_top = s_cfg_cursor - CFG_VISIBLE + 1; }

  for (int i = 0; i < FONT_ITEMS; i++) {
    bool vis = (i >= s_cfg_top && i < s_cfg_top + CFG_VISIBLE);
    Layer *ly = text_layer_get_layer(s_cfg_row_layers[i]);
    layer_set_hidden(ly, !vis);
    if (!vis) { continue; }
    layer_set_frame(ly, GRect(4, CFG_TOP + (i - s_cfg_top) * CFG_ROW_H, SCREEN_W - 4, CFG_ROW_H));
    text_layer_set_text(s_cfg_row_layers[i], row_bufs[i]);
    bool sel = (i == s_cfg_cursor);
    text_layer_set_background_color(s_cfg_row_layers[i], sel ? GColorBlack : GColorClear);
    text_layer_set_text_color(s_cfg_row_layers[i], sel ? GColorWhite : GColorBlack);
  }
}

/** 言語が変わったとき、開いているフォント設定画面の文字を直す */
static void prv_cfg_apply_lang(void) {
  if (!s_cfg_title_layer) { return; }
  text_layer_set_text(s_cfg_title_layer, prv_t(T_FONT_SET));
  text_layer_set_text(s_cfg_hint_layer, prv_t(T_HINT));
  prv_cfg_refresh();
}

static void prv_cfg_up(ClickRecognizerRef r, void *ctx) {
  (void)r; (void)ctx;
  s_cfg_cursor = (s_cfg_cursor + FONT_ITEMS - 1) % FONT_ITEMS;
  prv_cfg_refresh();
}
static void prv_cfg_down(ClickRecognizerRef r, void *ctx) {
  (void)r; (void)ctx;
  s_cfg_cursor = (s_cfg_cursor + 1) % FONT_ITEMS;
  prv_cfg_refresh();
}
static void prv_cfg_select(ClickRecognizerRef r, void *ctx) {
  (void)r; (void)ctx;
  switch (s_cfg_cursor) {
    case 0: s_font_head  = (s_font_head  + 1) % 3; break;
    case 1: s_font_unit  = (s_font_unit  + 1) % 3; break;
    case 2: s_font_arrow = (s_font_arrow + 1) % 3; break;
    case 3: s_font_lnum  = (s_font_lnum  + 1) % 3; break;
    case 4: s_font_rnum  = (s_font_rnum  + 1) % 3; break;
    case 5: s_font_stn   = (s_font_stn   + 1) % 3; break;
    case 6: s_font_upd   = (s_font_upd   + 1) % 2; break;
    case 7: s_font_clk   = prv_clk_next(s_font_clk); break;
  }
  prv_cfg_refresh();
}
static void prv_cfg_back(ClickRecognizerRef r, void *ctx) {
  (void)r; (void)ctx;
  prv_save_fonts();
  window_stack_pop(true);
  /* メイン画面へ反映（ウィンドウは残っているのでレイヤーはそのまま使える） */
  prv_apply_footer_fonts();
  prv_render_all(time(NULL));
}
static void prv_cfg_click_config(void *ctx) {
  (void)ctx;
  window_single_click_subscribe(BUTTON_ID_UP,     prv_cfg_up);
  window_single_click_subscribe(BUTTON_ID_DOWN,   prv_cfg_down);
  window_single_click_subscribe(BUTTON_ID_SELECT, prv_cfg_select);
  window_single_click_subscribe(BUTTON_ID_BACK,   prv_cfg_back);
}

static void prv_cfg_window_load(Window *window) {
  Layer *root  = window_get_root_layer(window);
  GRect bounds = layer_get_bounds(root);
  const int W  = bounds.size.w;
  const int H  = bounds.size.h;

  s_cfg_title_layer = text_layer_create(GRect(0, 0, W, CFG_TITLE_H));
  text_layer_set_font(s_cfg_title_layer, fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD));
  text_layer_set_text_alignment(s_cfg_title_layer, GTextAlignmentCenter);
  text_layer_set_text(s_cfg_title_layer, prv_t(T_FONT_SET));
  layer_add_child(root, text_layer_get_layer(s_cfg_title_layer));

  for (int i = 0; i < FONT_ITEMS; i++) {
    s_cfg_row_layers[i] = text_layer_create(GRect(4, CFG_TOP + i * CFG_ROW_H, W - 4, CFG_ROW_H));
    text_layer_set_font(s_cfg_row_layers[i], fonts_get_system_font(CFG_ROW_FONT));
    text_layer_set_text_alignment(s_cfg_row_layers[i], GTextAlignmentLeft);
    layer_add_child(root, text_layer_get_layer(s_cfg_row_layers[i]));
  }

  s_cfg_hint_layer = text_layer_create(GRect(0, H - CFG_HINT_H, W, CFG_HINT_H));
  text_layer_set_font(s_cfg_hint_layer, fonts_get_system_font(FONT_KEY_GOTHIC_14));
  text_layer_set_text_alignment(s_cfg_hint_layer, GTextAlignmentCenter);
  text_layer_set_text(s_cfg_hint_layer, prv_t(T_HINT));
  layer_add_child(root, text_layer_get_layer(s_cfg_hint_layer));

  prv_cfg_refresh();
  window_set_click_config_provider(window, prv_cfg_click_config);
}

static void prv_cfg_window_unload(Window *window) {
  (void)window;
  text_layer_destroy(s_cfg_title_layer);
  for (int i = 0; i < FONT_ITEMS; i++) { text_layer_destroy(s_cfg_row_layers[i]); }
  text_layer_destroy(s_cfg_hint_layer);
  s_cfg_title_layer = NULL;
  s_cfg_hint_layer  = NULL;
}

/* メイン画面: SELECT長押しで設定画面へ */
static void prv_main_long_select(ClickRecognizerRef r, void *ctx) {
  (void)r; (void)ctx;
  s_cfg_cursor = 0;
  s_cfg_top    = 0;
  window_stack_push(s_cfg_window, true);
}
static void prv_main_click_config(void *ctx) {
  (void)ctx;
  window_long_click_subscribe(BUTTON_ID_SELECT, 700, prv_main_long_select, NULL);
}

/* ================================================================
 * メインウィンドウ: load / unload
 * ================================================================ */
static void prv_window_load(Window *window) {
  Layer *root = window_get_root_layer(window);
  window_set_background_color(window, GColorWhite);

  s_divider_layer = layer_create(GRect(DIVIDER_X, DIVIDER_Y, 1, DIVIDER_H));
  layer_set_update_proc(s_divider_layer, prv_divider_update);
  layer_add_child(root, s_divider_layer);

  /* 矢印マーカー・時計の同梱フォントは、使うときに読み込む（prv_marker_font / prv_apply_clock） */

  prv_new_text(&s_head_next_layer,  root);
  prv_new_text(&s_head_after_layer, root);
  for (int d = 0; d < 2; d++) {
    prv_new_text(&s_arrow_layer[d],  root);
    prv_new_text(&s_arrow_sub_layer[d], root);
    prv_new_text(&s_l_num_layer[d],  root);
    prv_new_text(&s_l_unit_layer[d], root);
    prv_new_text(&s_l_msg_layer[d],  root);
    prv_new_text(&s_l_sub_layer[d],  root);
    prv_new_text(&s_r_main_layer[d], root);
    prv_new_text(&s_r_unit_layer[d], root);
  }
  prv_new_text(&s_station_layer, root);
  prv_new_text(&s_line_layer,    root);
  prv_new_text(&s_updated_layer, root);
  prv_new_text(&s_clock_layer,   root);

  /* 駅名（左下）・路線名（駅名の下）・時計（右下）・更新時刻（時計の下） */
  prv_put(s_station_layer, GRect(STN_X, 185 + STN_DY, STATION_W, 24),
          fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD), COLOR_BLACK, GTextAlignmentLeft, "");
  prv_put(s_line_layer, GRect(STN_X, 206 + STN_DY, LINE_W, 18),
          fonts_get_system_font(FONT_KEY_GOTHIC_14), COLOR_GRAY, GTextAlignmentLeft, "");
  prv_hide(s_line_layer, true);
  prv_put(s_updated_layer, GRect(CLK_RIGHT - CLK_W, 208 + UPD_DY, CLK_W, 18),
          fonts_get_system_font(FONT_KEY_GOTHIC_14), COLOR_GRAY, GTextAlignmentRight, "");
  prv_put(s_clock_layer, GRect(CLK_RIGHT - CLK_W, 176 + UPD_DY, CLK_W, 34),
          fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD), COLOR_BLACK, GTextAlignmentRight, "");
  prv_apply_footer_fonts();

  /* 初期状態: 取得中 / 未受信 */
  s_status        = STATUS_FETCH;
  s_have_data     = false;
  s_dir[DIR_UP].count   = 0; s_dir[DIR_UP].flags   = 0;
  s_dir[DIR_DOWN].count = 0; s_dir[DIR_DOWN].flags = 0;

  time_t now = time(NULL);
  prv_render_clock(localtime(&now));
  prv_render_all(now);

  APP_LOG(APP_LOG_LEVEL_INFO, "heap free after load: %u", (unsigned)heap_bytes_free());
  tick_timer_service_subscribe(SECOND_UNIT, prv_tick_handler);
  window_set_click_config_provider(window, prv_main_click_config);
}

static void prv_window_unload(Window *window) {
  (void)window;
  tick_timer_service_unsubscribe();
  layer_destroy(s_divider_layer);
  text_layer_destroy(s_head_next_layer);
  text_layer_destroy(s_head_after_layer);
  for (int d = 0; d < 2; d++) {
    text_layer_destroy(s_arrow_layer[d]);
    text_layer_destroy(s_arrow_sub_layer[d]);
    text_layer_destroy(s_l_num_layer[d]);
    text_layer_destroy(s_l_unit_layer[d]);
    text_layer_destroy(s_l_msg_layer[d]);
    text_layer_destroy(s_l_sub_layer[d]);
    text_layer_destroy(s_r_main_layer[d]);
    text_layer_destroy(s_r_unit_layer[d]);
  }
  text_layer_destroy(s_station_layer);
  text_layer_destroy(s_line_layer);
  text_layer_destroy(s_updated_layer);
  text_layer_destroy(s_clock_layer);
  s_head_next_layer = NULL;
  s_station_layer   = NULL;
  s_line_layer      = NULL;
  for (int i = 0; i < 3; i++) {
    if (s_marker_font[i]) { fonts_unload_custom_font(s_marker_font[i]); s_marker_font[i] = NULL; }
  }
  if (s_clk_custom) { fonts_unload_custom_font(s_clk_custom); s_clk_custom = NULL; s_clk_custom_lv = -1; }
  s_clock_layer = NULL;
}

/* ================================================================
 * App lifecycle
 * ================================================================ */
static void prv_init(void) {
  prv_load_settings();

  app_message_register_inbox_received(prv_appmsg_received);
  app_message_register_inbox_dropped(prv_appmsg_dropped);
  app_message_register_outbox_failed(prv_appmsg_out_failed);
  AppMessageResult amres = app_message_open(APPMSG_INBOX_SIZE, APPMSG_OUTBOX_SIZE);
  APP_LOG(APP_LOG_LEVEL_INFO, "app_message_open result=%d (inbox_max=%lu)",
          (int)amres, (unsigned long)app_message_inbox_size_maximum());

  s_window = window_create();
  window_set_window_handlers(s_window, (WindowHandlers) {
    .load   = prv_window_load,
    .unload = prv_window_unload,
  });
  window_stack_push(s_window, true);

  s_cfg_window = window_create();
  window_set_window_handlers(s_cfg_window, (WindowHandlers) {
    .load   = prv_cfg_window_load,
    .unload = prv_cfg_window_unload,
  });
}

static void prv_deinit(void) {
  window_destroy(s_cfg_window);
  window_destroy(s_window);
}

int main(void) {
  prv_init();
  app_event_loop();
  prv_deinit();
}
