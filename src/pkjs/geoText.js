/**
 * 地図タイルの計算と、英語の駅名検索の入力整形（v3.2）
 * 差分仕様書 v3.2 3.1（地図）・3.2（英語検索）
 *
 * ⚠️ ここの関数は configPage.js が String(fn) で設定ページ（WebView）へ前置きする。
 *    外部変数・require に依存しない（各関数の中で完結させる）。ES5 のみ。
 */

'use strict';

/* global module */

/**
 * 座標を中心に、z のタイル 3×3 枚の配置を計算する（Web メルカトル。256px タイル）。
 * 枠（w×h px）の中央が (lat, lon) になるよう、各タイルの左上の位置（枠内の px）を返す。
 * 枠の幅は 512px 以下（3 枚で覆える範囲）に丸める。範囲外のタイル（北極・南極側）は含めない。
 * @returns {{tiles:{x:number,y:number,left:number,top:number}[], w:number, h:number, z:number}}
 */
function tileLayout(lat, lon, z, w, h) {
  var PI = 3.141592653589793;
  var n = Math.pow(2, z);
  var la = Math.max(-85.0511, Math.min(85.0511, lat));
  var lo = ((lon + 180) % 360 + 360) % 360;
  var x = lo / 360 * n;
  var r = la * PI / 180;
  var y = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / PI) / 2 * n;
  var tx = Math.floor(x), ty = Math.floor(y);
  var fx = (x - tx) * 256, fy = (y - ty) * 256;
  var ww = Math.max(100, Math.min(512, w || 340));
  var hh = h || 220;
  var tiles = [];
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      var yy = ty + dy;
      if (yy < 0 || yy >= n) { continue; }
      tiles.push({ x: (((tx + dx) % n) + n) % n, y: yy,
                   left: Math.round(ww / 2 - fx + dx * 256), top: Math.round(hh / 2 - fy + dy * 256) });
    }
  }
  return { tiles: tiles, w: ww, h: hh, z: z };
}

/**
 * 英語の駅名の検索語を整える。ODPT の英語名は先頭が大文字で、一致は大文字・小文字を区別するため、
 * 各単語（区切りは空白とハイフン）の先頭だけ大文字、残りは小文字にそろえる。
 * 前後の空白・連続した空白、末尾の Station / Sta. / Stn、長音記号（ō など）も整える。
 */
function normalizeEn(q) {
  var s = String(q === null || q === undefined ? '' : q);
  var m = { 'ā': 'a', 'ī': 'i', 'ū': 'u', 'ē': 'e', 'ō': 'o', 'Ā': 'A', 'Ī': 'I', 'Ū': 'U', 'Ē': 'E', 'Ō': 'O' };
  s = s.replace(/[āīūēōĀĪŪĒŌ]/g, function(c) { return m[c]; });
  s = s.replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
  s = s.replace(/\s+(station|sta\.?|stn\.?)$/i, '');
  return s.toLowerCase().replace(/(^|[\s\-])([a-z])/g, function(all, p, c) { return p + c.toUpperCase(); });
}

/** 英語検索の別表記（最大 4 つ。重複なし）: そのまま／先頭の単語だけ大文字／ハイフン⇔空白／その先頭だけ大文字 */
function enVariants(q) {
  var firstCap = function(t) { return t.length ? t.charAt(0).toUpperCase() + t.substring(1).toLowerCase() : t; };
  var swap = (q.indexOf('-') >= 0) ? q.replace(/-/g, ' ') : q.replace(/ /g, '-');
  var cand = [q, firstCap(q), swap, firstCap(swap)];
  var out = [];
  for (var i = 0; i < cand.length; i++) { if (cand[i] && out.indexOf(cand[i]) < 0) { out.push(cand[i]); } }
  return out;
}

module.exports = { tileLayout: tileLayout, normalizeEn: normalizeEn, enVariants: enVariants };
