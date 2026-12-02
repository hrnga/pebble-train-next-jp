/**
 * 地図タイルの計算と、英語の駅名検索の入力整形（v3.2）、駅索引の部分一致（v3.3）
 * 差分仕様書 v3.2 3.1（地図）・3.2（英語検索） / v3.3 3 章（部分一致）
 * 日本語の文字はテストの都合で \u エスケープで書く（ソースに日本語の文字列リテラルを置かない）。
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

/**
 * 日本語の駅名の比較用の形（v3.3 3.2）: ひらがな→カタカナ、之→ノ（の はカタカナ化で ノ）、
 * ヶ・ガ（が）→ケ、ヱ→エ、全角英数→半角、空白・中黒・末尾の「駅」を除き、英字は小文字。
 */
function normJa(q) {
  var s = String(q === null || q === undefined ? '' : q);
  s = s.replace(/[！-～]/g, function(c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
  s = s.replace(/[ぁ-ゖ]/g, function(c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); });
  s = s.replace(/\u4E4B/g, '\u30CE').replace(/[\u30F6\u30AC]/g, '\u30B1').replace(/\u30F1/g, '\u30A8');
  s = s.replace(/[\s　・･]/g, '').replace(/駅$/, '');
  return s.toLowerCase();
}

/** 英語の駅名の比較用の形: 長音記号を外し、小文字にして、空白・ハイフン・記号を除く（ochanomizu で Shin-ochanomizu も当たる） */
function normEnKey(q) {
  var s = String(q === null || q === undefined ? '' : q);
  var m = { 'ā': 'a', 'ī': 'i', 'ū': 'u', 'ē': 'e', 'ō': 'o',
            'Ā': 'a', 'Ī': 'i', 'Ū': 'u', 'Ē': 'e', 'Ō': 'o' };
  s = s.replace(/[Ā-ū]/g, function(c) { return m[c] || c; });
  s = s.toLowerCase().replace(/\s+(station|sta\.?|stn\.?)$/, '');
  return s.replace(/[\s\-‐-―'’.()]/g, '');
}

/**
 * ODPT の駅一覧（odpt:Station.json のダンプ）を、部分一致に使う索引に縮める。
 * 1 駅 = [駅 ID, 日本語名, 英語名, 路線 ID, 事業者 ID]。座標などは持たない（生データは呼ぶ側で捨てる）。
 */
function buildStationIndex(dump) {
  var out = [];
  for (var i = 0; i < (dump || []).length; i++) {
    var d = dump[i];
    if (!d || typeof d['owl:sameAs'] !== 'string') { continue; }
    var t = d['odpt:stationTitle'] || {};
    var ja = d['dc:title'] || t.ja || '';
    if (!ja) { continue; }
    out.push([d['owl:sameAs'], ja, (typeof t.en === 'string') ? t.en : '', d['odpt:railway'] || '', d['odpt:operator'] || '']);
  }
  return out;
}

/**
 * 索引から部分一致で探す。en = 英語の入力か。
 * 順位: 0 完全一致・1 前方一致・2 後方一致・3 途中一致。同じ順位は駅名の短い順。
 * 部分一致は日本語 1 文字以上、英語 3 文字以上（英語 1〜2 文字は完全一致のみ）。
 * @returns {Array<{e:Array, rank:number}>}
 */
function matchIndex(idx, q, en) {
  var key = en ? normEnKey(q) : normJa(q);
  var out = [];
  if (!key) { return out; }
  var partial = en ? key.length >= 3 : key.length >= 1;
  for (var i = 0; i < (idx || []).length; i++) {
    var e = idx[i];
    var name = en ? normEnKey(e[2]) : normJa(e[1]);
    if (!name) { continue; }
    var p = name.indexOf(key), rank = -1;
    if (name === key) { rank = 0; }
    else if (partial && p === 0) { rank = 1; }
    else if (partial && p > 0 && p === name.length - key.length) { rank = 2; }
    else if (partial && p > 0) { rank = 3; }
    if (rank >= 0) { out.push({ e: e, rank: rank, len: name.length }); }
  }
  out.sort(function(a, b) { return (a.rank - b.rank) || (a.len - b.len); });
  return out;
}

module.exports = { tileLayout: tileLayout, normalizeEn: normalizeEn, enVariants: enVariants,
                   normJa: normJa, normEnKey: normEnKey, buildStationIndex: buildStationIndex, matchIndex: matchIndex };
