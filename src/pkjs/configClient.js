/**
 * 設定ページ（WebView）側のコード（v3.0）
 * 設定画面仕様書 2〜3 章 / 差分仕様書 v3.0 3.3〜3.5
 *
 * ⚠️ このファイルの `clientMain` は、設定ページの HTML に**文字列として埋め込まれて**
 *    WebView 内で実行される（configPage.js が String(clientMain) で取り出す）。
 *    そのため:
 *      - 外部変数・require に依存しない（DATA 引数と、configPage.js が前置きするヘルパー関数だけを使う）
 *      - ES5 の構文のみ（アロー関数・let/const・テンプレートリテラルは使わない）
 *      - 画面に出る文字列は日本語・英語とも辞書（i18n.js）に置き、T('キー') で引く（v3.0）。
 *        このファイルに日本語の文字列リテラルを直接書かない（テストで検出する）
 *    前置きされるヘルパー（stations.js / directions.js / i18n.js の純粋関数）:
 *      haversineMeters, findBlocker, findShadowed, validateList, parseImport, assign, swap, fromChoice, markFor,
 *      tr, resolveLang, trErr（と辞書 STR・ERR_EN）
 *    前置きされる定数: cfg（DATA.cfg と同じ内容は DATA 側にも渡す）
 *
 * トークンはこのページの中（DATA.tokens）にだけ存在する。ログ・URL には出さない。
 */

'use strict';

/* global module, document, window, navigator, location, XMLHttpRequest, setTimeout, clearTimeout,
          haversineMeters, findBlocker, findShadowed, validateList, parseImport, assign, swap, fromChoice, markFor,
          tr, resolveLang, trErr, STR, ERR_EN, tileLayout, normalizeEn, enVariants,
          isDefault, defaultOf, dirLabel, dirNameRows, resolveDirNames, applyDirNames, genericDirName,
          buildStationIndex, matchIndex, normJa, normEnKey, utf8Len */

function clientMain(D) {
  var CFG = D.cfg;
  var navLang = '';
  try { navLang = navigator.language || ''; } catch (eNav) { navLang = ''; }
  var S = {
    stations: JSON.parse(JSON.stringify(D.stations)),
    showAfterNext: D.showAfterNext,
    refreshMin: D.refreshMin,
    alertOn: D.alertOn,
    gpsFallback: D.gpsFallback,
    alertMin: D.alertMin,
    langSetting: D.langSetting,                                   /* 'auto' | 'ja' | 'en'（保存するのはこちら） */
    lang: resolveLang(D.langSetting, D.watchLang, navLang),       /* 画面に使う言語 'ja' | 'en' */
    view: 'top',
    delAsk: -1,      /* 削除の確認を出している駅の番号（-1 = なし） */
    impPending: null, /* 読み込みの確認中の一覧 */
    clearCache: false,
    typed: { Challenge2026DefaultApplication: '', DefaultApplication: '' },
    here: null,
    hereTried: false,
    railNames: {},
    railNamesEn: {},
    add: null,
    baseSrc: {},     /* 基準座標を持たなかった駅の、最初に動かす前の coordSource（基準に戻したときに復元） */
    mapTimers: {},   /* 駅ごとの地図更新デバウンス */
    enBusy: false,   /* 英語名の補完中 */
    dirName: D.dirName !== false,   /* 時計に方面名を出す（v3.3） */
    mapZ: {},        /* 地図の縮尺（キーごと。17/16/15。保存しない。v3.3） */
    idx: {},         /* 駅索引（トークン名称ごと。この画面の中だけの写し。v3.3） */
    dnEdit: -1,      /* 方面名を編集している駅の番号（-1 = なし） */
    dnBusy: false    /* 方面名の補完中 */
  };
  var M_PER_DEG = 111320;   /* 緯度 1 度 ≒ 111,320 m */
  var NUDGE_MAX_M = 1000;   /* 基準から動かせる上限 */

  /* ---------- 小道具 ---------- */
  function $(id) { return document.getElementById(id); }
  /** 辞書から文言を引く（現在の言語） */
  function T(key, p) { return tr(STR, S.lang, key, p); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function close(obj) {
    if (window.PTN_CLOSE) { window.PTN_CLOSE(obj); return; }   /* テスト用フック（本番では未定義） */
    location.href = 'pebblejs://close#' + encodeURIComponent(JSON.stringify(obj));
  }
  function tokenOf(name) { return S.typed[name] || D.tokens[name] || ''; }
  /** 駅名（English のとき英語名があればそれ、なければ日本語名） */
  function stName(st) { return (S.lang === 'en' && st.nameEn) ? st.nameEn : st.nameJa; }
  /** 路線名（English のとき英語名があればそれ、なければ日本語名、さらに ID の末尾） */
  function railLabel(st) {
    var en = (S.lang === 'en' && st.railwayEn) ? st.railwayEn : '';
    return en || st.railwayJa || (st.railwayId ? String(st.railwayId).split(':').pop() : '');
  }
  function markText(m) { return T(['markUp', 'markDown', 'markInner', 'markOuter'][m] || 'markUp'); }
  /** 方面の 1 行（v3.3）。例: 「上段 ⬆ 新宿方面（入れ替え中）」「下段 なし」 */
  function dirRowText(dirs, r) {
    var d = dirs[r];
    var t = T(r === 0 ? 'rowTop' : 'rowBottom') + ' ';
    if (!d) { return t + T('dirNone'); }
    var l = dirLabel(d, S.lang);
    t += markText(d.mark) + (l ? ' ' + l.long : '');
    if (r === 0 && !isDefault(dirs)) { t += T('swapped'); }
    return t;
  }
  /** 方面の 2 行（矢印と方面名。入れ替え中は「（入れ替え中）」） */
  function dirLinesHtml(dirs) {
    return '<div class="m dl">' + esc(dirRowText(dirs, 0)) + '</div><div class="m dl">' + esc(dirRowText(dirs, 1)) + '</div>';
  }
  function hasLoop(dirs) {
    for (var i = 0; i < 2; i++) { if (dirs[i] && (dirs[i].mark === 2 || dirs[i].mark === 3)) { return true; } }
    return false;
  }
  function errText(m) { return trErr(STR, ERR_EN, S.lang, m); }
  /** 地図タイルの URL（国土地理院の標準地図。差分仕様書 v3.2 3.1。OSM の埋め込みは Pebble アプリの制限で白紙になるため使わない） */
  var TILE_URL = 'https://cyberjapandata.gsi.go.jp/xyz/std/';
  var MAP_Z = 17, MAP_Z_MIN = 15;   /* 縮尺 1/3 = z17（既定）、2/3 = z16、3/3 = z15（v3.3 2 章） */
  function tileSrc(t, z) { return TILE_URL + z + '/' + t.x + '/' + t.y + '.png'; }
  function zoomOf(key) { var z = S.mapZ[key]; return (z >= MAP_Z_MIN && z <= MAP_Z) ? z : MAP_Z; }
  function distText(lat, lon) {
    if (!S.here) { return ''; }
    var m = haversineMeters(S.here.lat, S.here.lon, lat, lon);
    return m >= 1000 ? T('distKm', { n: Math.round(m / 100) / 10 }) : T('distM', { n: Math.round(m) });
  }

  function http(base, endpoint, params, tokenName, cb, timeoutMs) {
    var q = [];
    for (var k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k)) { q.push(encodeURIComponent(k) + '=' + encodeURIComponent(params[k])); }
    }
    q.push('acl:consumerKey=' + encodeURIComponent(tokenOf(tokenName)));
    var xhr = new XMLHttpRequest();
    var done = false;
    function fin(err, data) { if (done) { return; } done = true; cb(err, data); }
    xhr.open('GET', base + '/' + endpoint + '?' + q.join('&'), true);
    xhr.timeout = timeoutMs || 20000;
    xhr.onload = function() {
      if (xhr.status !== 200) { fin('HTTP ' + xhr.status); return; }
      try { fin(null, JSON.parse(xhr.responseText)); } catch (e) { fin(T('errParse')); }
    };
    xhr.onerror = function() { fin(T('errNet')); };
    xhr.ontimeout = function() { fin(T('errTimeout')); };
    try { xhr.send(); } catch (e2) { fin(T('errSend')); }
  }

  /* ---------- 言語（固定文言の差し替え） ---------- */
  var LANG_VALUES = ['auto', 'ja', 'en'];
  /** data-i18n の要素に辞書の文言を入れる（innerHTML。辞書は固定文言のみ）。placeholder は data-i18n-ph */
  function applyStatic() {
    var els = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < els.length; i++) {
      var p = {};
      var dn = els[i].getAttribute('data-n');
      if (dn !== null) { p.n = dn; }
      els[i].innerHTML = T(els[i].getAttribute('data-i18n'), p);
    }
    var phs = document.querySelectorAll('[data-i18n-ph]');
    for (var j = 0; j < phs.length; j++) { phs[j].setAttribute('placeholder', T(phs[j].getAttribute('data-i18n-ph'))); }
    document.title = T('appTitle');
    document.documentElement.setAttribute('lang', S.lang);
    $('ver').textContent = T('version', { v: D.version });
    var rs = document.getElementsByName('lang');
    for (var r = 0; r < rs.length; r++) { rs[r].checked = (rs[r].value === S.langSetting); }
  }
  /** 言語の設定を変えたとき: 文字を差し替え、いま開いている画面を描き直す（入力途中の値は S に保持済み） */
  function setLangSetting(v) {
    S.langSetting = (LANG_VALUES.indexOf(v) >= 0) ? v : 'auto';
    S.lang = resolveLang(S.langSetting, D.watchLang, navLang);
    applyStatic();
    if (S.view === 'top') { renderTop(); }
    else if (S.view === 'stations') { renderStations(); }
    else if (S.view === 'maint') { renderMaint(); }
    else if (S.view === 'add' && S.add) { renderDetail(); }
    refreshAllPads();
    backfillEn();
  }

  /* ---------- 画面切り替え ---------- */
  var VIEWS = ['top', 'stations', 'add', 'display', 'lang', 'api', 'maint'];
  function show(name) {
    S.view = name;
    for (var i = 0; i < VIEWS.length; i++) { $('v-' + VIEWS[i]).style.display = (VIEWS[i] === name) ? 'block' : 'none'; }
    if (name === 'top') { renderTop(); }
    if (name === 'stations') { renderStations(); }
    if (name === 'maint') { renderMaint(); }
    if (name === 'api') { renderIdx(); }
    window.scrollTo(0, 0);
  }

  /* ---------- トップ ---------- */
  function renderTop() {
    var n = S.stations.length;
    var names = [];
    for (var i = 0; i < n && i < 3; i++) { names.push(stName(S.stations[i])); }
    $('sum-stations').textContent = n === 0 ? T('sumStationsNone') :
      T('sumStationsN', { n: n, names: names.join(T('nameSep')), more: n > 3 ? T('sumMore') : '' });
    $('sum-display').textContent = T('sumDisplay', {
      after: S.showAfterNext ? 'ON' : 'OFF', min: S.refreshMin,
      alert: S.alertOn ? T('sumAlertMin', { n: S.alertMin }) : 'OFF' });
    var langName = S.lang === 'en' ? T('langNameEn') : T('langNameJa');
    $('sum-lang').textContent = S.langSetting === 'auto' ? T('sumLangAuto', { lang: langName }) : langName;
    var has = (D.tokens.Challenge2026DefaultApplication || S.typed.Challenge2026DefaultApplication ||
               D.tokens.DefaultApplication || S.typed.DefaultApplication);
    $('sum-api').textContent = has ? T('sumApiHas') : T('sumApiNone');
    $('sum-maint').textContent = S.clearCache ? T('sumMaint') : '';
  }

  /* ---------- 登録駅 ---------- */
  function renderStations() {
    var sh = findShadowed(S.stations, CFG.tie);
    var shMap = {};
    for (var s = 0; s < sh.length; s++) { shMap[sh[s].index] = sh[s]; }
    var h = '';
    for (var i = 0; i < S.stations.length; i++) {
      var st = S.stations[i];
      h += '<div class="card"><div class="t">' + (i + 1) + '. ' + esc(stName(st)) + '</div>' +
        '<div class="m">' + esc(railLabel(st)) + '　' + (st.coordSource === 'manual' ? T('coordManual') : T('coordApi')) + '</div>' +
        '<div id="dl' + i + '">' + dirLinesHtml(st.dirs) + '</div>' +
        '<div class="m"><label><input type="checkbox" class="shl" data-i="' + i + '"' + (st.showLine === true ? ' checked' : '') +
        (st.railwayJa ? '' : ' disabled') + '> ' + T('showLine') + (st.railwayJa ? '' : '　' + T('showLineNone')) + '</label></div>';
      if (S.delAsk === i) {
        h += '<div class="askbox"><div>' + T('delConfirm', { name: esc(stName(st)) }) + '</div>' +
          '<small>' + T('delNote') + '</small>' +
          '<div class="bt"><button data-a="delok" data-i="' + i + '">' + T('delOk') + '</button>' +
          '<button class="no" data-a="delno" data-i="' + i + '">' + T('delNo') + '</button></div></div></div>';
        continue;
      }
      if (shMap[i]) {
        h += '<div class="warnbox">' + T('shadow', { by: esc(stName(S.stations[shMap[i].byIndex])), m: Math.round(shMap[i].distanceM) }) + '</div>';
      }
      if (S.dnEdit === i) { h += dnEditHtml(st, i); }
      h += '<div class="btns">' +
        '<button class="sm" data-a="up" data-i="' + i + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button class="sm" data-a="down" data-i="' + i + '"' + (i === S.stations.length - 1 ? ' disabled' : '') + '>↓</button>' +
        '<button class="sm" data-a="swap" data-i="' + i + '">' + T('swap') + '</button>' +
        '<button class="sm" data-a="restore" data-i="' + i + '"' + (isDefault(st.dirs) ? ' disabled' : '') + '>' + T('restore') + '</button>' +
        '<button class="sm" data-a="dnedit" data-i="' + i + '">' + T('dnEdit') + '</button>' +
        '<button class="sm" id="mbtn' + i + '" data-a="map" data-i="' + i + '">' + T('mapOpen') + '</button>' +
        '<button class="sm del" data-a="del" data-i="' + i + '">' + T('del') + '</button></div>' +
        '<div class="mapbox" id="mb' + i + '" style="display:none"></div></div>';
    }
    if (S.stations.length === 0) { h += '<p class="m">' + T('stEmpty') + '</p>'; }
    $('st-list').innerHTML = h;
    $('st-add').disabled = S.stations.length >= CFG.max;
    $('st-count').textContent = T('stCount', { n: S.stations.length, max: CFG.max });
    var cbs = $('st-list').getElementsByClassName('shl');
    for (var c = 0; c < cbs.length; c++) { (function(cb) {
      cb.addEventListener('change', function() { S.stations[parseInt(cb.getAttribute('data-i'), 10)].showLine = cb.checked; });
    })(cbs[c]); }
    var bs = $('st-list').getElementsByTagName('button');
    for (var b = 0; b < bs.length; b++) { (function(btn) {
      btn.addEventListener('click', function() { onStationAction(btn.getAttribute('data-a'), parseInt(btn.getAttribute('data-i'), 10)); });
    })(bs[b]); }
  }

  /* ---------- 駅位置の調整（基準座標＋十字ボタン） ----------
   * v2.9: 「動かす対象」T を受け取る形に一般化し、登録駅カードと駅を追加する画面の両方で使う。
   *   P.key    要素 ID の接尾辞（登録駅は '0','1',…、追加画面は 'a'）
   *   P.rec    位置を持つもの（lat/lon/lat0/lon0/coordSource）。登録駅はレコード、追加画面は S.add
   *   P.id     駅 ID（基準を持たなかった駅の元の coordSource を S.baseSrc で引く）
   *   P.others 150m 判定の相手（登録駅は自分以外、追加画面は全登録駅）
   *   P.onMove 位置が変わったときの追加処理（追加画面は緯度・経度の入力欄を書き換える）
   * （v3.0: 関数 T は辞書を引く。ここでの「動かす対象」は引数名 P）
   */
  function hasNum(v) { return typeof v === 'number' && isFinite(v); }
  function baseOf(st) { return (hasNum(st.lat0) && hasNum(st.lon0)) ? { lat: st.lat0, lon: st.lon0 } : { lat: st.lat, lon: st.lon }; }
  function r6(v) { return Math.round(v * 1e6) / 1e6; }
  function offsetPos(lat, lon, northM, eastM) {
    return { lat: r6(lat + northM / M_PER_DEG), lon: r6(lon + eastM / (M_PER_DEG * Math.cos(lat * Math.PI / 180))) };
  }
  /** 基準からのずれ（北/南・東/西 の m）。ずれがなければ空配列 */
  function deltaParts(st) {
    var b = baseOf(st);
    var n = Math.round((st.lat - b.lat) * M_PER_DEG);
    var e = Math.round((st.lon - b.lon) * M_PER_DEG * Math.cos(b.lat * Math.PI / 180));
    var t = [];
    if (n !== 0) { t.push(T(n > 0 ? 'deltaN' : 'deltaS', { m: Math.abs(n) })); }
    if (e !== 0) { t.push(T(e > 0 ? 'deltaE' : 'deltaW', { m: Math.abs(e) })); }
    return t;
  }
  /** 基準からのずれの文字列。例: 「基準から: 北 30m・東 20m」 */
  function deltaText(st) {
    var t = deltaParts(st);
    return T('deltaPrefix') + (t.length ? t.join(T('deltaSep')) : T('deltaNone'));
  }
  var DIRV = { N: [1, 0], S: [-1, 0], E: [0, 1], W: [0, -1] };
  /** 方向 d に step m 動かした位置。基準から NUDGE_MAX_M を超えるときは null */
  function nudgedPos(st, d, step) {
    var b = baseOf(st), v = DIRV[d];
    var p = offsetPos(st.lat, st.lon, v[0] * step, v[1] * step);
    return haversineMeters(b.lat, b.lon, p.lat, p.lon) > NUDGE_MAX_M ? null : p;
  }
  /** Q10 の 150m ルール: 動かした結果、他の登録駅に（今より）近づいて tie 以内に入るなら、その駅を返す */
  function tieBlocker(P, p) {
    var L = P.others(), st = P.rec;
    for (var j = 0; j < L.length; j++) {
      var dn = haversineMeters(L[j].lat, L[j].lon, p.lat, p.lon);
      var dOld = haversineMeters(L[j].lat, L[j].lon, st.lat, st.lon);
      if (dn <= CFG.tie && dn < dOld) { return L[j]; }
    }
    return null;
  }
  /** 基準の位置（0.5m 未満）なら元の出所（無ければ api）、それ以外は manual */
  function srcAfterMove(P) {
    var st = P.rec;
    if (!hasNum(st.lat0) || !hasNum(st.lon0) || !hasNum(st.lat) || !hasNum(st.lon)) { return 'manual'; }
    return haversineMeters(st.lat0, st.lon0, st.lat, st.lon) < 0.5 ? (S.baseSrc[P.id] || 'api') : 'manual';
  }
  function stepOf(P) { var v = parseInt($('ms' + P.key).value, 10); return (v === 10 || v === 50 || v === 100) ? v : 50; }

  function regTarget(i) {
    var st = S.stations[i];
    return {
      key: String(i), rec: st, id: st.id,
      others: function() { var o = []; for (var j = 0; j < S.stations.length; j++) { if (S.stations[j] !== st) { o.push(S.stations[j]); } } return o; },
      onMove: function() {}
    };
  }
  function addTarget() {
    var A = S.add;
    return {
      key: 'a', rec: A, id: A.cand.id,
      others: function() { return S.stations; },
      onMove: function() { $('clat').value = A.lat; $('clon').value = A.lon; }
    };
  }

  function padHtml(P) {
    var k = P.key;
    var bt = 'style="margin:0;padding:0;width:100%;height:52px;font-size:13px;background:#556"';
    var d = function(dd, label) { return '<button class="pd" ' + bt + ' data-d="' + dd + '" data-i="' + k + '">' + label + '</button>'; };
    return '<div class="m" style="margin-top:10px">' + T('padTitle') + '</div>' +
      '<div id="pad' + k + '" style="display:grid;grid-template-columns:repeat(3,56px);gap:6px;justify-content:center;margin-top:6px">' +
      '<span></span>' + d('N', T('padN')) + '<span></span>' +
      d('W', T('padW')) +
      '<button class="pd" ' + 'style="margin:0;padding:0;width:100%;height:52px;font-size:11px;background:#888"' + ' data-d="R" data-i="' + k + '">' + T('padReset') + '</button>' +
      d('E', T('padE')) +
      '<span></span>' + d('S', T('padS')) + '<span></span></div>' +
      '<div class="m" id="md' + k + '" style="text-align:center"></div>' +
      '<div class="m">' + T('padStep') + ' <select id="ms' + k + '"><option value="10">10m</option><option value="50" selected>50m</option>' +
      '<option value="100">100m</option></select></div>' +
      '<div id="mw' + k + '"></div>';
  }

  /** 座標・ずれ・ボタンの有効/無効を更新（地図枠は作り直さない） */
  function refreshPad(P) {
    var st = P.rec;
    if (!$('pad' + P.key) || !hasNum(st.lat) || !hasNum(st.lon)) { return; }
    $('mc' + P.key).textContent = st.lat + ', ' + st.lon + '　' + distText(st.lat, st.lon);
    $('md' + P.key).textContent = deltaText(st);
    var step = stepOf(P);
    var bs = $('pad' + P.key).getElementsByTagName('button');
    for (var k = 0; k < bs.length; k++) {
      var d = bs[k].getAttribute('data-d');
      bs[k].disabled = (d === 'R') ? (deltaParts(st).length === 0) : (nudgedPos(st, d, step) === null);
    }
  }
  /** 言語を切り替えたとき、開いている地図欄の文字（ずれの表示など）を直す */
  function refreshAllPads() {
    for (var i = 0; i < S.stations.length; i++) {
      if ($('pad' + i)) { refreshPad(regTarget(i)); }
    }
    if (S.add && $('pada')) { refreshPad(addTarget()); }
  }

  function scheduleMap(P) {
    var k = P.key;
    if (S.mapTimers[k]) { clearTimeout(S.mapTimers[k]); }
    S.mapTimers[k] = setTimeout(function() {
      S.mapTimers[k] = null;
      var box = $('osm' + k);
      if (box && hasNum(P.rec.lat) && hasNum(P.rec.lon)) { showMap(box, P); }
    }, 400);
  }

  function onPad(P, d) {
    var st = P.rec, warn = $('mw' + P.key);
    warn.innerHTML = '';
    var b = baseOf(st);
    var np;
    if (d === 'R') {
      np = { lat: b.lat, lon: b.lon };
    } else {
      np = nudgedPos(st, d, stepOf(P));
      if (np === null) { warn.innerHTML = '<div class="res show ng">' + T('padLimit', { n: NUDGE_MAX_M }) + '</div>'; refreshPad(P); return; }
      var blk = tieBlocker(P, np);
      if (blk) {
        warn.innerHTML = '<div class="res show ng">' + T('padTie', { name: esc(stName(blk)), n: CFG.tie }) + '</div>';
        return;
      }
    }
    if (!hasNum(st.lat0) || !hasNum(st.lon0)) {   /* 基準が無い駅は、動かす前の位置を基準として保存 */
      S.baseSrc[P.id] = st.coordSource;
      st.lat0 = st.lat; st.lon0 = st.lon;
    }
    st.lat = np.lat; st.lon = np.lon;
    st.coordSource = srcAfterMove(P);
    P.onMove();
    refreshPad(P);
    scheduleMap(P);
  }

  function wirePad(root, P) {
    var bs = root.getElementsByClassName('pd');
    for (var k = 0; k < bs.length; k++) { (function(btn) {
      btn.addEventListener('click', function() { onPad(P, btn.getAttribute('data-d')); });
    })(bs[k]); }
    $('ms' + P.key).addEventListener('change', function() { refreshPad(P); });
    refreshPad(P);
  }

  /** 座標（コピー用の文字）・埋め込み地図・位置の微調整（v2.9: 地図はリンクを押さずに直接表示する） */
  function mapBoxHtml(P) {
    var st = P.rec;
    return '<div class="m sel" id="mc' + P.key + '">' + st.lat + ', ' + st.lon + '　' + esc(distText(st.lat, st.lon)) + '</div>' +
      '<div class="osm" id="osm' + P.key + '"></div>' +
      padHtml(P);
  }

  /**
   * 地図: 中心の座標のまわり 3×3 枚のタイル画像を並べ、中央にピンを重ねる（iframe・Worker・WebGL は使わない）。
   * v3.3: 右上の「＋」「−」で縮尺を z17・z16・z15 に切り替える（その場で組み直す）。
   */
  function showMap(box, P) {
    var lat = P.rec.lat, lon = P.rec.lon, z = zoomOf(P.key);
    var L = tileLayout(lat, lon, z, box.clientWidth || 340, 220);
    box.innerHTML = '';
    var frame = document.createElement('div');
    frame.className = 'mapf';
    var failed = 0;
    var fail = document.createElement('div');
    fail.className = 'mapfail';
    fail.textContent = T('mapFail');
    for (var i = 0; i < L.tiles.length; i++) {
      var t = L.tiles[i];
      var img = document.createElement('img');
      img.alt = '';
      img.setAttribute('draggable', 'false');
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.style.left = t.left + 'px';
      img.style.top = t.top + 'px';
      img.addEventListener('error', function() {
        failed++;
        if (failed >= L.tiles.length) { fail.style.display = 'flex'; }   /* 全部読めないときだけ案内（一部は灰色のまま） */
      });
      img.src = tileSrc(t, z);
      frame.appendChild(img);
    }
    var pin = document.createElement('div');
    pin.className = 'mappin';
    frame.appendChild(pin);
    frame.appendChild(fail);
    var zb = document.createElement('div');
    zb.className = 'mapzoom';
    var zbtn = function(label, dz, disabled) {
      var b = document.createElement('button');
      b.className = 'mz';
      b.setAttribute('data-z', String(dz));
      b.innerHTML = label;
      b.disabled = disabled;
      b.addEventListener('click', function() { S.mapZ[P.key] = zoomOf(P.key) + dz; showMap(box, P); });
      zb.appendChild(b);
    };
    zbtn(T('mapZoomIn'), 1, z >= MAP_Z);
    zbtn(T('mapZoomOut'), -1, z <= MAP_Z_MIN);
    frame.appendChild(zb);
    box.appendChild(frame);
    var cr = document.createElement('div');
    cr.className = 'm mapcr';
    cr.innerHTML = '<span>' + T('mapCredit') + '</span><span class="msc">' + T('mapScale', { n: MAP_Z - z + 1 }) + '</span>';
    box.appendChild(cr);
  }

  /** 地図欄を開く（座標・地図・十字ボタンを一度に出す） */
  function openMapBox(box, P) {
    box.innerHTML = mapBoxHtml(P);
    box.style.display = 'block';
    showMap($('osm' + P.key), P);
    wirePad(box, P);
  }
  function closeMapBox(box, key) {
    if (S.mapTimers[key]) { clearTimeout(S.mapTimers[key]); S.mapTimers[key] = null; }
    box.style.display = 'none';
    box.innerHTML = '';
  }

  /** 方面名の編集欄（v3.3 5.1）。上段・下段それぞれ最大 10 文字、「方面」は付けない。空欄で自動の名前に戻る */
  function dnEditHtml(st, i) {
    var h = '<div class="dnbox">' + '<div class="m">' + T('dnEditNote') + '</div>';
    for (var r = 0; r < 2; r++) {
      var d = st.dirs[r];
      if (!d) { continue; }
      h += '<div class="m">' + T(r === 0 ? 'rowTop' : 'rowBottom') + ' ' + esc(markText(d.mark)) +
        ' <input type="text" class="dnin" id="dn' + i + '_' + r + '" maxlength="10" value="' + esc(d.dnSet ? d.dn : '') +
        '" placeholder="' + esc(d.dnSet ? '' : ((S.lang === 'en' && d.dnEn) ? d.dnEn : (d.dn || ''))) + '"></div>';
    }
    return h + '<div class="btns"><button class="sm" data-a="dnok" data-i="' + i + '">' + T('dnOk') + '</button>' +
      '<button class="sm" data-a="dnno" data-i="' + i + '">' + T('dnNo') + '</button></div></div>';
  }
  /** 編集欄の値を登録駅に書く。空欄の段は自動の名前に戻す（名前を消して補完し直す） */
  function commitDnEdit(i) {
    var st = S.stations[i];
    var again = false;
    for (var r = 0; r < 2; r++) {
      var d = st.dirs[r], el = $('dn' + i + '_' + r);
      if (!d || !el) { continue; }
      var v = String(el.value || '').replace(/^\s+|\s+$/g, '').replace(/方面$/, '').substring(0, 10);
      if (v) { d.dn = v; d.dnSet = true; delete d.dnEn; }
      else if (d.dnSet) { delete d.dn; delete d.dnEn; delete d.dnSet; again = true; }
    }
    if (again) { delete st.dnTried; backfillDn(); }
  }

  function onStationAction(a, i) {
    var L = S.stations;
    if (a === 'dnedit') { S.dnEdit = (S.dnEdit === i) ? -1 : i; S.delAsk = -1; renderStations(); return; }
    if (a === 'dnok') { commitDnEdit(i); S.dnEdit = -1; renderStations(); return; }
    if (a === 'dnno') { S.dnEdit = -1; renderStations(); return; }
    if (a === 'map') {
      if (S.delAsk >= 0) { S.delAsk = -1; renderStations(); }   /* 確認表示は閉じる */
      var mb = $('mb' + i), btn = $('mbtn' + i);
      if (mb.style.display === 'block') { closeMapBox(mb, String(i)); btn.textContent = T('mapOpen'); return; }
      openMapBox(mb, regTarget(i));
      btn.textContent = T('mapClose');
      return;
    }
    if (a === 'up' || a === 'down' || a === 'del') { S.dnEdit = -1; }
    if (a === 'up' && i > 0) { var t = L[i - 1]; L[i - 1] = L[i]; L[i] = t; S.delAsk = -1; }
    else if (a === 'down' && i < L.length - 1) { var t2 = L[i + 1]; L[i + 1] = L[i]; L[i] = t2; S.delAsk = -1; }
    else if (a === 'swap') { L[i].dirs = swap(L[i].dirs); S.delAsk = -1; }
    else if (a === 'restore') { L[i].dirs = defaultOf(L[i].dirs); S.delAsk = -1; }
    else if (a === 'del') { S.delAsk = i; }          /* 画面内の確認表示（ブラウザの確認ダイアログは使わない） */
    else if (a === 'delok') { if (S.delAsk === i) { L.splice(i, 1); } S.delAsk = -1; }
    else if (a === 'delno') { S.delAsk = -1; }
    renderStations();
  }

  /* ---------- 駅を追加 ---------- */
  function startAdd() {
    S.add = null;
    $('add-q').value = '';
    $('add-msg').innerHTML = '';
    $('add-results').innerHTML = '';
    $('add-detail').style.display = 'none';
    show('add');
    if (!S.hereTried && navigator.geolocation) {
      S.hereTried = true;
      try {
        navigator.geolocation.getCurrentPosition(function(p) {
          S.here = { lat: p.coords.latitude, lon: p.coords.longitude };
        }, function() { /* 現在地は任意 */ }, { timeout: 5000, maximumAge: 300000 });
      } catch (e) { /* 任意機能 */ }
    }
  }

  function setMsg(html, cls) { $('add-msg').innerHTML = '<div class="res show ' + (cls || 'wait') + '">' + html + '</div>'; }

  function tokenNames() {
    var out = [];
    var order = ['DefaultApplication', 'Challenge2026DefaultApplication'];
    for (var i = 0; i < order.length; i++) { if (tokenOf(order[i])) { out.push(order[i]); } }
    return out;
  }

  /**
   * 英語の入力か（整形後に英字を含む英数字・記号だけ）。ODPT の odpt:stationTitle.en で検索する。
   * ODPT は大文字・小文字を区別する（Tokyo は当たり tokyo は当たらない。11/19 確認）ため、
   * normalizeEn で各単語の先頭だけ大文字にそろえて送る（差分仕様書 v3.2 3.2）
   */
  function isEnglishQuery(q) { return /^[\x20-\x7e]+$/.test(q) && /[A-Za-z]/.test(q); }

  function doSearch() {
    var raw = ($('add-q').value || '').replace(/^\s+|\s+$/g, '');
    var qn = normalizeEn(raw);
    var en = isEnglishQuery(qn);
    var q = en ? qn : raw.replace(/駅$/, '');
    if (!q) { setMsg(T('addNeedName'), 'ng'); return; }
    var names = tokenNames();
    if (names.length === 0) { setMsg(T('addNoToken'), 'ng'); return; }
    setMsg(T('searching'), 'wait');
    $('add-results').innerHTML = '';
    $('add-detail').style.display = 'none';
    /* v3.3: 完全一致（API）と、駅索引での部分一致を両方行い、同じ駅 ID は 1 つにまとめる */
    var pending = 2, exact = null, exactErrs = [], idxRes = null;
    var both = function() {
      if (--pending > 0) { return; }
      var m = mergeResults(exact, idxRes.list, q, en);
      onSearchDone(m.list, exactErrs, q, en, m.more, idxRes.failed);
    };
    /* 英語は、見つからなければ別の表記（先頭の単語だけ大文字・ハイフン⇔空白）で順に探す（通信エラーのときは再試行しない） */
    var variants = en ? enVariants(q) : [q];
    function attempt(idx) {
      searchOnce(names, variants[idx], en, function(found, errs) {
        if (found.length === 0 && errs.length === 0 && idx + 1 < variants.length) { attempt(idx + 1); return; }
        exact = found; exactErrs = errs; both();
      });
    }
    attempt(0);
    ensureIndex(names, function(entries, failed) {
      idxRes = { list: [], failed: failed };
      var hits = matchIndex(entries, q, en), byId = {};
      for (var i = 0; i < hits.length; i++) {
        var e = hits[i].e;
        /* v3.4（F6）: 同じ駅 ID の索引の項目は 1 件にまとめ、接続先を srcs に足す（代表は既定の順で最初） */
        if (byId[e[0]]) { if (!hasSrc(byId[e[0]].srcs, e[5])) { byId[e[0]].srcs.push({ tn: e[5] }); } continue; }
        byId[e[0]] = { id: e[0], nameJa: e[1], nameEn: e[2], railwayId: e[3], operatorId: e[4], tokenName: e[5],
                       rank: hits[i].rank, fromIdx: true, srcs: [{ tn: e[5] }] };
        idxRes.list.push(byId[e[0]]);
      }
      both();
    });
  }

  /* ---------- 駅索引（部分一致。v3.3 3 章） ----------
   * トークンのある接続先ごとに、初めて検索したときだけ odpt:Station.json（駅一覧のダンプ）を取得し、
   * 駅 ID・名前・路線・事業者だけの索引に縮めて、この画面の localStorage に 21 日間保存する。生データは保存しない。 */
  var IDX_VER = 'v1', IDX_DAYS = 21;
  function idxKey(tn) { return 'idx:' + IDX_VER + ':' + (tn === 'DefaultApplication' ? 'public' : 'challenge'); }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) { /* 使えなくてもよい */ } }
  /** 古い版の索引（キーの版が今と違うもの）を消す */
  function dropOldIdx() {
    try {
      var ls = window.localStorage, doomed = [];
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (k && k.indexOf('idx:') === 0 && k.indexOf('idx:' + IDX_VER + ':') !== 0) { doomed.push(k); }
      }
      for (var j = 0; j < doomed.length; j++) { ls.removeItem(doomed[j]); }
    } catch (e) { /* 使えなくてもよい */ }
  }
  /** 保存してある索引（21 日以内）。無い・古い・壊れているときは null（古いものは消す） */
  function idxLoad(tn) {
    var raw = lsGet(idxKey(tn));
    if (!raw) { return null; }
    try {
      var v = JSON.parse(raw);
      var age = new Date().getTime() - v.t;
      if (v && Array.isArray(v.d) && age >= 0 && age < IDX_DAYS * 86400000) { return v; }
    } catch (e) { /* 下で消す */ }
    lsDel(idxKey(tn));
    return null;
  }
  function idxDrop(tn) { lsDel(idxKey(tn)); delete S.idx[tn]; }
  function ensureIndex(names, cb) {
    var out = [], failed = false, n = 0;
    var next = function() {
      if (n >= names.length) { cb(out, failed); return; }
      var tn = names[n++];
      var add = function(d) { for (var i = 0; i < d.length; i++) { out.push(d[i].concat([tn])); } next(); };
      if (S.idx[tn]) { add(S.idx[tn]); return; }
      var v = idxLoad(tn);
      if (v) { S.idx[tn] = v.d; add(v.d); return; }
      setMsg(T('idxLoading'), 'wait');
      http(CFG.base[tn], 'odpt:Station.json', {}, tn, function(err, data) {
        if (err || !Array.isArray(data)) { failed = true; next(); return; }
        var d = buildStationIndex(data);
        data = null;   /* 生データはすぐ捨てる */
        S.idx[tn] = d;
        lsSet(idxKey(tn), JSON.stringify({ t: new Date().getTime(), d: d }));   /* 保存できなければ画面の中だけで使う */
        setMsg(T('searching'), 'wait');
        add(d);
      }, 60000);
    };
    next();
  }
  /** 完全一致（API）と部分一致（索引）をまとめ、並べて 30 件に切る */
  function mergeResults(exact, part, q, en) {
    var seen = {}, all = [];
    for (var i = 0; i < (exact || []).length; i++) { exact[i].rank = 0; seen[exact[i].id] = exact[i]; all.push(exact[i]); }
    for (var j = 0; j < part.length; j++) {
      var s = seen[part[j].id];
      if (!s) { seen[part[j].id] = part[j]; all.push(part[j]); continue; }
      /* v3.4（F6）: 完全一致の候補に、部分一致にしかない接続先を足す */
      for (var p = 0; p < part[j].srcs.length; p++) { if (!hasSrc(s.srcs, part[j].srcs[p].tn)) { s.srcs.push({ tn: part[j].srcs[p].tn }); } }
    }
    var nm = function(c) { return en ? normEnKey(c.nameEn || c.nameJa) : normJa(c.nameJa); };
    var dist = function(c) { return (S.here && hasNum(c.lat) && hasNum(c.lon)) ? haversineMeters(S.here.lat, S.here.lon, c.lat, c.lon) : null; };
    for (var k = 0; k < all.length; k++) { all[k].ord = k; }
    all.sort(function(a, b) {
      if (a.rank !== b.rank) { return a.rank - b.rank; }
      var da = dist(a), db = dist(b);
      if (da !== null && db !== null && da !== db) { return da - db; }
      return (nm(a).length - nm(b).length) || (a.ord - b.ord);
    });
    var MAX = 30;
    return { list: all.slice(0, MAX), more: all.length > MAX ? all.length - MAX : 0 };
  }

  /* v3.4（F6）: 全部の接続先の応答を待ってから、接続先の既定の順（公共 → チャレンジ）でまとめる。応答の順には依存しない */
  function searchOnce(names, q, en, cb) {
    var pending = names.length, byTn = {}, errs = [];
    var params = {};
    params[en ? 'odpt:stationTitle.en' : 'dc:title'] = q;
    for (var i = 0; i < names.length; i++) { (function(tn) {
      http(CFG.base[tn], 'odpt:Station', params, tn, function(err, data) {
        if (err) { errs.push(err); }
        else { byTn[tn] = data || []; }
        if (--pending === 0) { cb(mergeSources(names, byTn, q), errs); }
      });
    })(names[i]); }
  }
  function hasPos(o) { return hasNum(o.lat) && hasNum(o.lon); }
  function hasSrc(srcs, tn) { for (var i = 0; i < srcs.length; i++) { if (srcs[i].tn === tn) { return true; } } return false; }
  /**
   * v3.4（F6・Q67・Q71）: 同じ駅 ID は 1 件にまとめる。代表（接続先・座標・駅名）は、座標のある最初の接続先、
   * どれにも無ければ既定の順で最初の接続先。srcs = その駅 ID を返したすべての接続先（代表が先頭。画面の中だけで使う）
   */
  function mergeSources(names, byTn, q) {
    var found = [], byId = {};
    for (var i = 0; i < names.length; i++) {
      var tn = names[i], data = byTn[tn] || [];
      for (var j = 0; j < data.length; j++) {
        var d = data[j], id = d['owl:sameAs'];
        if (!id) { continue; }
        var ttl = d['odpt:stationTitle'];
        var c = { id: id, nameJa: d['dc:title'] || (ttl && ttl.ja) || q, nameEn: (ttl && typeof ttl.en === 'string') ? ttl.en : '',
                  railwayId: d['odpt:railway'] || '', operatorId: d['odpt:operator'] || '',
                  lat: d['geo:lat'], lon: d['geo:long'], tokenName: tn };
        var src = { tn: tn, lat: c.lat, lon: c.lon };
        var cur = byId[id];
        if (!cur) { c.srcs = [src]; byId[id] = c; found.push(c); continue; }
        if (hasSrc(cur.srcs, tn)) { continue; }
        if (!hasPos(cur) && hasPos(c)) {   /* 座標のある接続先を代表にする（並びの位置は変えない） */
          var keys = ['nameJa', 'nameEn', 'railwayId', 'operatorId', 'lat', 'lon', 'tokenName'];
          for (var k = 0; k < keys.length; k++) { cur[keys[k]] = c[keys[k]]; }
          cur.srcs.unshift(src);
        } else {
          cur.srcs.push(src);
        }
      }
    }
    return found;
  }

  function onSearchDone(found, errs, q, en, more, idxFailed) {
    /* 同じ駅名の候補が複数の路線にあるとき、時計に路線名を出す初期値にする */
    /* v3.3: 部分一致で別の駅名も並ぶため、駅名ごとに路線の数を数える */
    var rw = {}, nrw = {};
    for (var f = 0; f < found.length; f++) {
      var kf = found[f].nameJa + '|' + found[f].railwayId;
      if (!rw[kf]) { rw[kf] = true; nrw[found[f].nameJa] = (nrw[found[f].nameJa] || 0) + 1; }
    }
    for (var g = 0; g < found.length; g++) { found[g].multiLine = nrw[found[g].nameJa] > 1; }
    if (found.length === 0) {
      setMsg(errs.length ? T('searchFail', { err: esc(errs.join(' / ')) }) :
             (en ? T('notFoundEn', { q: esc(q) }) : T('notFound', { q: esc(q) })), 'ng');
      return;
    }
    setMsg(T('found', { n: found.length }) + (more ? '<br>' + T('foundMore', { n: more }) : '') +
           (idxFailed ? '<br><small>' + T('idxFail') + '</small>' : ''), 'ok');
    loadRailNames(found, function() { renderResults(found); });
  }

  function loadRailNames(found, cb) {
    var need = [], seen = {};
    for (var i = 0; i < found.length; i++) {
      var r = found[i].railwayId;
      if (r && !S.railNames[r] && !seen[r]) { seen[r] = true; need.push({ id: r, tn: found[i].tokenName }); }
    }
    if (need.length === 0) { cb(); return; }
    var pending = need.length;
    for (var j = 0; j < need.length; j++) { (function(n) {
      http(CFG.base[n.tn], 'odpt:Railway', { 'owl:sameAs': n.id }, n.tn, function(err, data) {
        if (!err && data && data[0]) {
          S.railNames[n.id] = data[0]['dc:title'] || '';
          var rt = data[0]['odpt:railwayTitle'];
          S.railNamesEn[n.id] = (rt && typeof rt.en === 'string') ? rt.en : '';
        }
        if (--pending === 0) { cb(); }
      });
    })(need[j]); }
  }

  function renderResults(found) {
    var h = '';
    for (var i = 0; i < found.length; i++) {
      var f = found[i];
      f.railwayJa = S.railNames[f.railwayId] || '';
      f.railwayEn = S.railNamesEn[f.railwayId] || '';
      var okc = (typeof f.lat === 'number' && typeof f.lon === 'number');
      h += '<div class="card pick" data-i="' + i + '"><div class="t">' + esc(stName(f)) + '　' + esc(railLabel(f)) + '</div>' +
           '<div class="m">' + (okc ? esc(distText(f.lat, f.lon)) : (f.fromIdx ? '' : T('noCoord'))) + '</div></div>';
    }
    $('add-results').innerHTML = h;
    var cs = $('add-results').getElementsByClassName('pick');
    for (var k = 0; k < cs.length; k++) { (function(el) {
      el.addEventListener('click', function() { pickCandidate(found[parseInt(el.getAttribute('data-i'), 10)]); });
    })(cs[k]); }
  }

  /* 候補を選ぶ: 時刻表から方面と休日区分を調べる。
     v3.3: 索引から選んだ駅は座標を持たないため、先にその駅だけ座標を取る
     v3.4（F7）: 座標はほかの接続先からも補い、時刻表は srcs の順に、取れた接続先で登録する */
  var pickSeq = 0;   /* 選んだ回ごとの番号。古い回の応答は捨てる */
  function srcsOf(c) { return (c.srcs && c.srcs.length) ? c.srcs : [{ tn: c.tokenName, lat: c.lat, lon: c.lon }]; }
  function pickCandidate(c) {
    var seq = ++pickSeq, srcs = srcsOf(c);
    for (var i = 0; i < srcs.length && !hasPos(c); i++) {
      if (hasPos(srcs[i])) { c.lat = srcs[i].lat; c.lon = srcs[i].lon; }
    }
    if (hasPos(c) || !c.fromIdx || c.posTried) { checkTimetable(c, seq); return; }
    c.posTried = true;
    setMsg(T('coordFetching'), 'wait');
    var k = 0;
    var nextPos = function() {
      if (seq !== pickSeq) { return; }
      if (k >= srcs.length) { checkTimetable(c, seq); return; }
      var s = srcs[k++];
      http(CFG.base[s.tn], 'odpt:Station', { 'owl:sameAs': c.id }, s.tn, function(err, data) {
        if (seq !== pickSeq) { return; }
        if (!err && data && data[0] && hasNum(data[0]['geo:lat']) && hasNum(data[0]['geo:long'])) {
          s.lat = c.lat = data[0]['geo:lat']; s.lon = c.lon = data[0]['geo:long'];
          checkTimetable(c, seq);
          return;
        }
        nextPos();
      });
    };
    nextPos();
  }

  /** v3.4（F7・Q68）: srcs の順に時刻表を問い合わせ、1 件以上返った接続先を採用する。0 件・通信エラーは次へ */
  function checkTimetable(c, seq) {
    setMsg(T('ttChecking', { name: esc(stName(c)), line: esc(railLabel(c)) }), 'wait');
    var srcs = srcsOf(c), k = 0, firstErr = null;
    var next = function() {
      if (seq !== pickSeq) { return; }
      if (k >= srcs.length) {
        if (firstErr) { setMsg(T('ttFail', { err: esc(firstErr) }), 'ng'); } else { setMsg(T('ttNone'), 'ng'); }
        return;
      }
      var tn = srcs[k++].tn;
      http(CFG.base[tn], 'odpt:StationTimetable', { 'odpt:station': c.id }, tn, function(err, data) {
        if (seq !== pickSeq) { return; }
        if (err) { if (!firstErr) { firstErr = err; } next(); return; }
        if (!data || data.length === 0) { next(); return; }
        c.tokenName = tn;   /* 登録・方面名はこの接続先 */
        onTimetable(c, data);
      });
    };
    next();
  }

  function onTimetable(c, data) {
    var ids = [], cals = {};
    for (var i = 0; i < data.length; i++) {
      var d = data[i]['odpt:railDirection'];
      if (d && ids.indexOf(d) < 0) { ids.push(d); }
      if (data[i]['odpt:calendar']) { cals[data[i]['odpt:calendar']] = true; }
    }
    var missing = [];
    var cats = ['weekday', 'saturday', 'holiday'], catKey = { weekday: 'catWeekday', saturday: 'catSat', holiday: 'catHol' };
    for (var k = 0; k < cats.length; k++) {
      var okcat = false;
      for (var m = 0; m < CFG.calendarIds[cats[k]].length; m++) { if (cals[CFG.calendarIds[cats[k]][m]]) { okcat = true; } }
      if (!okcat) { missing.push(T(catKey[cats[k]])); }
    }
    if (ids.length === 0) { setMsg(T('noDirs'), 'ng'); return; }
    if (missing.length) {
      setMsg(T('missingCal', { cats: esc(missing.join(T('catSep'))) }), 'ng');
      return;
    }
    var a = assign(ids);
    var apiPos = hasNum(c.lat) && hasNum(c.lon);
    /* 別の候補（路線）を選んだら地図欄は閉じた状態から（mapOpen=false） */
    S.add = { cand: c, ids: ids, dirs: a.dirs, needsChoice: a.needsChoice, coordSource: apiPos ? 'api' : 'manual',
              lat: c.lat, lon: c.lon, mapOpen: false };
    if (apiPos) { S.add.lat0 = c.lat; S.add.lon0 = c.lon; delete S.baseSrc[c.id]; }   /* 基準 = ODPT API の座標 */
    /* v3.3: 方面名を求める（全方面ぶん。3 方面以上の駅はプルダウンにも使う） */
    var add = S.add;
    dirNamesForIds(c, ids, data, function(names) {
      if (S.add !== add) { return; }   /* 待つ間に別の候補を選んだ */
      add.names = names;
      putNames(add.dirs, names);
      setMsg(T('ttOk'), 'ok');
      renderDetail();
    });
  }

  /** 設定画面から ODPT を引く関数（resolveDirNames に渡す） */
  function getter(tn) { return function(ep, params, cb) { http(CFG.base[tn], ep, params, tn, cb); }; }
  /** 方面 ID ごとの方面名 {id: {ja, en}}。2 つずつ resolveDirNames に渡す */
  function dirNamesForIds(c, ids, tables, cb) {
    var names = {}, k = 0;
    var next = function() {
      if (k >= ids.length) { cb(names); return; }
      var pair = [{ id: ids[k], mark: 0, o: 0 }, ids[k + 1] ? { id: ids[k + 1], mark: 1, o: 1 } : null];
      k += 2;
      resolveDirNames(getter(c.tokenName), { id: c.id, railwayId: c.railwayId }, pair, tables, function(res) {
        for (var r = 0; r < 2; r++) { if (pair[r] && res[r]) { names[pair[r].id] = res[r]; } }
        next();
      });
    };
    next();
  }
  /** 方面名を dirs に入れる（書き換え済みの段は触らない） */
  function putNames(dirs, names) {
    if (!names) { return; }
    applyDirNames(dirs, [dirs[0] ? names[dirs[0].id] : null, dirs[1] ? names[dirs[1].id] : null]);
  }

  function blockMessage() {
    var A = S.add;
    for (var i = 0; i < S.stations.length; i++) {
      if (S.stations[i].id === A.cand.id) { return T('blockDup'); }
    }
    if (typeof A.lat !== 'number' || typeof A.lon !== 'number') { return ''; }
    var b = findBlocker(S.stations, { lat: A.lat, lon: A.lon }, CFG.tie);
    if (!b) { return ''; }
    var up = b.station;
    return T('blockTie', { up: esc(stName(up)), line: esc(railLabel(up)), m: Math.round(b.distanceM) });
  }

  /** 3 方面以上の駅のプルダウンの表示（v3.3 5.5）: 「新宿方面（上り）」。方面名がなければ一般名、それも無ければ ID の末尾 */
  function choiceLabel(A, id) {
    var x = A.names && A.names[id];
    var gen = genericDirName(id, S.lang) || String(id).split(':').pop();
    var l = x ? dirLabel({ dn: x.ja, dnEn: x.en }, S.lang) : null;
    return (l && l.long !== gen) ? T('dirOpt', { name: l.long, gen: gen }) : gen;
  }

  function renderDetail() {
    var A = S.add, c = A.cand;
    var h = '<div class="card"><div class="t">' + esc(stName(c)) + '　' + esc(railLabel(c)) + '</div>';

    /* 方面 */
    if (A.needsChoice) {
      var opt = function(sel) {
        var o = '<option value="">' + T('dirNone') + '</option>';
        for (var i = 0; i < A.ids.length; i++) { o += '<option value="' + esc(A.ids[i]) + '"' + (sel === A.ids[i] ? ' selected' : '') + '>' + esc(choiceLabel(A, A.ids[i])) + '</option>'; }
        return o;
      };
      h += '<div class="m">' + T('choose3') + '</div>' +
           '<div class="m">' + T('rowTop') + ' <select id="d0">' + opt(A.dirs[0] && A.dirs[0].id) + '</select></div>' +
           '<div class="m">' + T('rowBottom') + ' <select id="d1">' + opt(A.dirs[1] && A.dirs[1].id) + '</select></div>';
    } else {
      h += dirLinesHtml(A.dirs);
      if (!A.dirs[0] || !A.dirs[1]) { h += '<div class="m">' + T('oneDir') + '</div>'; }
    }
    if (hasLoop(A.dirs)) { h += '<div class="m">' + T('loopHelp') + '</div>'; }

    /* 座標 */
    h += '<div class="m">' + T('coordLabel', { src: A.coordSource === 'api' ? T('srcApi') : T('srcManual') }) + '</div>' +
         '<div class="m"><input id="clat" type="text" inputmode="decimal" placeholder="' + T('latPh') + '" value="' + (typeof A.lat === 'number' ? A.lat : '') + '" style="width:45%"> ' +
         '<input id="clon" type="text" inputmode="decimal" placeholder="' + T('lonPh') + '" value="' + (typeof A.lon === 'number' ? A.lon : '') + '" style="width:45%"></div>' +
         '<div class="btns"><button class="sm" id="cuse">' + T('useHere') + '</button><button class="sm" id="cmap">' + (A.mapOpen ? T('mapClose') : T('mapOpen')) + '</button></div>' +
         '<div class="mapbox" id="cmapbox" style="display:none"></div>' +
         '<div id="cmsg"></div>' +
         '<div class="btns"><button id="cadd">' + T('addBtn') + '</button></div></div>';
    $('add-detail').innerHTML = h;
    $('add-detail').style.display = 'block';

    if (A.needsChoice) {
      var onSel = function() { A.dirs = fromChoice($('d0').value || null, $('d1').value || null); putNames(A.dirs, A.names); };
      $('d0').addEventListener('change', onSel); $('d1').addEventListener('change', onSel);
    }
    var readCoords = function() {
      var la = parseFloat($('clat').value), lo = parseFloat($('clon').value);
      A.lat = isNaN(la) ? undefined : la;
      A.lon = isNaN(lo) ? undefined : lo;
      A.coordSource = srcAfterMove(addTarget());
      if (A.mapOpen && hasNum(A.lat) && hasNum(A.lon)) { var P = addTarget(); refreshPad(P); scheduleMap(P); }
    };
    $('clat').addEventListener('change', readCoords);
    $('clon').addEventListener('change', readCoords);
    $('cuse').addEventListener('click', function() {
      if (!navigator.geolocation) { $('cmsg').innerHTML = '<div class="res show ng">' + T('noGeo') + '</div>'; return; }
      navigator.geolocation.getCurrentPosition(function(p) {
        A.lat = p.coords.latitude; A.lon = p.coords.longitude; A.coordSource = 'manual';
        S.here = { lat: A.lat, lon: A.lon };
        renderDetail();
      }, function() { $('cmsg').innerHTML = '<div class="res show ng">' + T('geoFail') + '</div>'; }, { timeout: 10000 });
    });
    $('cmap').addEventListener('click', function() {
      var box = $('cmapbox');
      if (A.mapOpen) { A.mapOpen = false; closeMapBox(box, 'a'); $('cmap').textContent = T('mapOpen'); return; }
      readCoords();
      if (!hasNum(A.lat) || !hasNum(A.lon)) { $('cmsg').innerHTML = '<div class="res show ng">' + T('coordEmpty') + '</div>'; return; }
      A.mapOpen = true;
      openMapBox(box, addTarget());
      $('cmap').textContent = T('mapClose');
    });
    if (A.mapOpen) {   /* 「現在地を駅の位置にする」などで描き直したときは開いたまま */
      if (hasNum(A.lat) && hasNum(A.lon)) { openMapBox($('cmapbox'), addTarget()); }
      else { A.mapOpen = false; $('cmap').textContent = T('mapOpen'); }
    }
    $('cadd').addEventListener('click', function() {
      readCoords();
      var bm = blockMessage();
      var msg = '';
      var errs = [];
      var rec = {
        id: c.id, nameJa: c.nameJa, railwayId: c.railwayId, railwayJa: c.railwayJa || '', operatorId: c.operatorId, tokenName: c.tokenName,
        lat: A.lat, lon: A.lon, coordSource: A.coordSource, dirs: A.dirs, showLine: c.multiLine === true
      };
      /* v3.0: ODPT の英語名があれば保存する（時計・設定画面を English にしたとき使う）。48 文字を超えるものは保存しない */
      if (c.nameEn && c.nameEn.length <= 48) { rec.nameEn = c.nameEn; }
      if (c.railwayEn && c.railwayEn.length <= 48) { rec.railwayEn = c.railwayEn; }
      if (hasNum(A.lat0) && hasNum(A.lon0)) { rec.lat0 = A.lat0; rec.lon0 = A.lon0; }   /* 基準（ODPT API の座標、または最初に十字ボタンを押した位置） */
      if (bm) { msg = bm; }
      else if (S.stations.length >= CFG.max) { msg = T('maxStations', { n: CFG.max }); }
      else {
        errs = validateList([rec], CFG.max);
        if (errs.length) { msg = esc(errText(errs.join(' / '))); }
      }
      if (msg) { $('cmsg').innerHTML = '<div class="res show ng">' + msg + '</div>'; return; }
      S.stations.push(rec);
      S.add = null;
      show('stations');
    });
    var bm0 = blockMessage();
    if (bm0) { $('cmsg').innerHTML = '<div class="res show ng">' + bm0 + '</div>'; }
  }

  /* ---------- 英語名の補完（v3.0） ----------
   * English のとき、英語名（nameEn）が無い登録駅について、ODPT から駅 ID・路線 ID で引いて S.stations に書き足す。
   * 1 駅ずつ順に。トークンが無い・取れない・ODPT が英語名に対応しないときは何もしない（日本語名のまま）。
   * 保存は「保存して閉じる」（S.stations の送信）で行う。 */
  function backfillEn() {
    if (S.lang !== 'en' || S.enBusy) { return; }
    var todo = [];
    for (var i = 0; i < S.stations.length; i++) {
      if (!S.stations[i].nameEn && !S.stations[i].enTried && tokenOf(S.stations[i].tokenName)) { todo.push(S.stations[i]); }
    }
    if (todo.length === 0) { return; }
    S.enBusy = true;
    var idx = 0;
    var next = function() {
      if (idx >= todo.length) {
        S.enBusy = false;
        if (S.view === 'top') { renderTop(); } else if (S.view === 'stations') { renderStations(); }
        return;
      }
      var st = todo[idx++];
      st.enTried = true;   /* この画面を開いている間は再試行しない（保存データには入れない。送信時に除く） */
      http(CFG.base[st.tokenName], 'odpt:Station', { 'owl:sameAs': st.id }, st.tokenName, function(err, data) {
        if (!err && data && data[0]) {
          var t = data[0]['odpt:stationTitle'];
          if (t && typeof t.en === 'string' && t.en.length > 0 && t.en.length <= 48) { st.nameEn = t.en; }
        }
        if (!st.railwayId) { next(); return; }
        http(CFG.base[st.tokenName], 'odpt:Railway', { 'owl:sameAs': st.railwayId }, st.tokenName, function(err2, data2) {
          if (!err2 && data2 && data2[0]) {
            var rt = data2[0]['odpt:railwayTitle'];
            if (rt && typeof rt.en === 'string' && rt.en.length > 0 && rt.en.length <= 48) { st.railwayEn = rt.en; }
          }
          next();
        });
      });
    };
    next();
  }
  /* ---------- 方面名の補完（v3.3 5.2） ----------
   * 方面名のない登録駅（v0.3.2 以前に登録した駅など）について、ODPT から方面名を求めて S.stations に書き足す。
   * 1 駅ずつ順に。この画面を開いている間は 1 駅 1 回。保存は「保存して閉じる」で行う。 */
  function backfillDn() {
    if (S.dnBusy) { return; }
    var todo = [];
    for (var i = 0; i < S.stations.length; i++) {
      var st = S.stations[i];
      if (!st.dnTried && dirNameRows(st.dirs).length > 0 && tokenOf(st.tokenName)) { todo.push(st); }
    }
    if (todo.length === 0) { return; }
    S.dnBusy = true;
    var idx = 0;
    var next = function() {
      if (idx >= todo.length) {
        S.dnBusy = false;
        /* 一覧は作り直さない（開いている地図や入力欄を閉じないため）。方面の行だけ書き換える */
        for (var k = 0; k < S.stations.length; k++) { var el = $('dl' + k); if (el) { el.innerHTML = dirLinesHtml(S.stations[k].dirs); } }
        return;
      }
      var st = todo[idx++];
      st.dnTried = true;   /* 送信時に除く */
      resolveDirNames(getter(st.tokenName), st, st.dirs, null, function(res) { applyDirNames(st.dirs, res); next(); });
    };
    next();
  }

  /** 送信する登録駅（作業用の印 enTried・dnTried を除く） */
  function stationsForSave() {
    var out = JSON.parse(JSON.stringify(S.stations));
    for (var i = 0; i < out.length; i++) { delete out[i].enTried; delete out[i].dnTried; }
    return out;
  }

  /* ---------- 表示 ---------- */
  /** 整数への補正（空欄・数値でない → prev、小数 → 四捨五入、範囲外 → 端の値） */
  function clampIn(v, lo, hi, prev) {
    var n = parseFloat(v);
    if (isNaN(n)) { return prev; }
    n = Math.round(n);
    return n < lo ? lo : (n > hi ? hi : n);
  }
  function commitAlertMin() {
    S.alertMin = clampIn($('alertmin').value, CFG.alertMinLo, CFG.alertMinHi, S.alertMin);
    $('alertmin').value = S.alertMin;
  }
  function initDisplay() {
    $('after').checked = S.showAfterNext;
    $('after').addEventListener('change', function() { S.showAfterNext = $('after').checked; });
    $('refresh').value = String(S.refreshMin);
    $('refresh').addEventListener('change', function() {
      var v = parseInt($('refresh').value, 10);
      S.refreshMin = (CFG.refreshChoices.indexOf(v) >= 0) ? v : 30;
    });
    $('dirname').checked = S.dirName;
    $('dirname').addEventListener('change', function() { S.dirName = $('dirname').checked; });
    $('gpsfb').checked = S.gpsFallback;
    $('gpsfb').addEventListener('change', function() { S.gpsFallback = $('gpsfb').checked; });
    $('alert').checked = S.alertOn;
    $('alertmin').value = S.alertMin;
    $('alertmin').disabled = !S.alertOn;
    $('alert').addEventListener('change', function() { S.alertOn = $('alert').checked; $('alertmin').disabled = !S.alertOn; });
    $('alertmin').addEventListener('change', commitAlertMin);
  }

  /* ---------- 言語の画面 ---------- */
  function initLang() {
    var rs = document.getElementsByName('lang');
    for (var i = 0; i < rs.length; i++) { (function(r) {
      r.addEventListener('change', function() { if (r.checked) { setLangSetting(r.value); } });
    })(rs[i]); }
  }

  /** URL をクリップボードへ（使えなければ URL の文字を選択状態にする）。リンクが開けない環境向け（v3.2） */
  function copyHowUrl() {
    var u = $('howurl'), done = function() { $('howcopied').textContent = T('howCopied'); };
    var text = u ? u.textContent : '';
    var selectIt = function() {
      try { var r = document.createRange(); r.selectNodeContents(u); var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); } catch (e1) { /* 選択できなくてもよい */ }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, selectIt);
        return;
      }
    } catch (e2) { /* 次の方法へ */ }
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) { done(); return; }
    } catch (e3) { /* 選択だけにする */ }
    selectIt();
  }

  /* ---------- 接続(API) ---------- */
  /** 検索用の駅データ（索引）の容量と取得日（v3.3 3.2 削除④） */
  function renderIdx() {
    var names = ['DefaultApplication', 'Challenge2026DefaultApplication'], lines = [], any = false;
    for (var i = 0; i < names.length; i++) {
      var raw = lsGet(idxKey(names[i]));
      var label = T(names[i] === 'DefaultApplication' ? 'idxPublic' : 'idxChallenge');
      if (!raw) { continue; }
      any = true;
      var t = 0;
      try { t = JSON.parse(raw).t; } catch (e) { t = 0; }
      var dt = new Date(t);
      lines.push(T('idxState', { label: label, kb: Math.max(1, Math.round(utf8Len(raw) / 1024)),
                                 date: dt.getFullYear() + '/' + (dt.getMonth() + 1) + '/' + dt.getDate() }));
    }
    $('idx-state').innerHTML = any ? lines.join('<br>') : T('idxNone');
    $('idx-del').disabled = !any;
  }
  function initApi() {
    $('idx-del').addEventListener('click', function() {
      idxDrop('DefaultApplication'); idxDrop('Challenge2026DefaultApplication');
      renderIdx();
      $('idx-msg').textContent = T('idxDeleted');
    });
    $('howcopy').addEventListener('click', copyHowUrl);
    var names = ['Challenge2026DefaultApplication', 'DefaultApplication'];
    for (var i = 0; i < names.length; i++) { (function(n) {
      $('t-' + n).addEventListener('input', function() { S.typed[n] = ($('t-' + n).value || '').replace(/^\s+|\s+$/g, ''); });
      $('test-' + n).addEventListener('click', function() { runTest(n); });
    })(names[i]); }
  }
  function runTest(n) {
    var p = CFG.probe[n], box = $('res-' + n);
    var show2 = function(cls, msg) { box.className = 'res show ' + cls; box.innerHTML = msg; };
    if (!tokenOf(n)) { show2('ng', T('testNoToken')); return; }
    show2('wait', T('testWait'));
    var t0 = new Date().getTime();
    http(CFG.base[n], p.endpoint, p.params, n, function(err, data) {
      var ms = new Date().getTime() - t0;
      if (err) {
        show2('ng', '✗ ' + esc(err) + (err === 'HTTP 403' || err === 'HTTP 401' ? T('testHint', { n: n }) : ''));
        return;
      }
      if (!data || data.length === 0) { show2('ng', T('testEmpty', { label: esc(p.label) })); return; }
      show2('ok', T('testOk', { title: esc(data[0]['dc:title'] || p.label), ms: ms }));
    });
  }

  /* ---------- メンテナンス ---------- */
  function renderMaint() {
    $('cc-state').textContent = S.clearCache ? T('ccPending') : '';
    $('cc').textContent = S.clearCache ? T('ccUndo') : T('ccBtn');
  }
  function initMaint() {
    $('cc').addEventListener('click', function() { S.clearCache = !S.clearCache; renderMaint(); });
    $('ex').addEventListener('click', function() {
      var out = { app: 'pebble-train-next', v: 1, stations: stationsForSave() };
      var ta = $('io');
      ta.value = JSON.stringify(out);
      ta.focus(); ta.select();
      var copied = false;
      try { copied = document.execCommand('copy'); } catch (e) { copied = false; }
      $('io-msg').innerHTML = '<div class="res show ok">' + (copied ? T('exCopied') : T('exSelect')) + T('exKeep') + '</div>';
    });
    $('im').addEventListener('click', function() {
      S.impPending = null;
      var r = parseImport($('io').value, CFG.max, CFG.tie);
      if (!r.ok) { $('io-msg').innerHTML = '<div class="res show ng">' + esc(errText(r.error)) + '</div>'; return; }
      /* 画面内の確認表示（ブラウザの確認ダイアログは使わない） */
      S.impPending = r.list;
      $('io-msg').innerHTML = '<div class="askbox"><div>' +
        T('imAsk', { a: S.stations.length, b: r.list.length, skip: r.skipped ? T('imSkip', { n: r.skipped }) : '' }) + '</div>' +
        '<small>' + T('imNote') + '</small>' +
        '<div class="bt"><button id="imok">' + T('imOk') + '</button><button class="no" id="imno">' + T('imNo') + '</button></div></div>';
      $('imok').addEventListener('click', function() {
        if (!S.impPending) { return; }
        S.stations = S.impPending; S.impPending = null; S.delAsk = -1;
        $('io-msg').innerHTML = '<div class="res show ok">' + T('imDone', { n: S.stations.length }) + '</div>';
      });
      $('imno').addEventListener('click', function() { S.impPending = null; $('io-msg').innerHTML = ''; });
    });
  }

  /* ---------- 配線 ---------- */
  function wire() {
    var menus = ['stations', 'display', 'lang', 'api', 'maint'];
    for (var i = 0; i < menus.length; i++) { (function(m) { $('go-' + m).addEventListener('click', function() { show(m); }); })(menus[i]); }
    var backs = document.getElementsByClassName('back');
    for (var b = 0; b < backs.length; b++) { backs[b].addEventListener('click', function() { show('top'); }); }
    $('st-add').addEventListener('click', startAdd);
    $('add-back').addEventListener('click', function() { show('stations'); });
    $('add-go').addEventListener('click', doSearch);
    $('save').addEventListener('click', function() {
      commitAlertMin();   /* 欄を離れる前に保存された場合も補正してから送る */
      if (S.dnEdit >= 0) { commitDnEdit(S.dnEdit); S.dnEdit = -1; }
      /* v3.3: トークンを変えた接続先の駅索引は消す（別のトークンで取ったデータを使い続けない） */
      var tns = ['Challenge2026DefaultApplication', 'DefaultApplication'];
      for (var k = 0; k < tns.length; k++) { if (S.typed[tns[k]] && S.typed[tns[k]] !== D.tokens[tns[k]]) { idxDrop(tns[k]); } }
      close({ action: 'save', showAfterNext: S.showAfterNext, refreshMin: S.refreshMin, gpsFallback: S.gpsFallback, alertOn: S.alertOn, alertMin: S.alertMin,
              dirName: S.dirName,
              lang: S.langSetting,
              challenge2026: S.typed.Challenge2026DefaultApplication,
              defaultApp: S.typed.DefaultApplication, stations: stationsForSave(), clearCache: S.clearCache });
    });
    $('cancel').addEventListener('click', function() { close({ action: 'cancel' }); });
    initDisplay(); initLang(); initApi(); initMaint();
    dropOldIdx();
    applyStatic();
    show('top');
    backfillEn();
    backfillDn();
  }
  wire();
}

module.exports = { clientMain: clientMain };
