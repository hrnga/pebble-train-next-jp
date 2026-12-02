/**
 * stations.js / stationSelect.js / directions.js 単体テスト（v2.7）
 * テスト用の駅は実在する必要はない（個人の駅は使わない）。
 * 実行: node test/test_stations.js
 */
'use strict';
var _store = {};
global.localStorage = {
  getItem: function(k) { return Object.prototype.hasOwnProperty.call(_store, k) ? _store[k] : null; },
  setItem: function(k, v) { _store[k] = String(v); },
  removeItem: function(k) { delete _store[k]; },
  key: function(i) { return Object.keys(_store)[i] || null; },
  get length() { return Object.keys(_store).length; },
};
var stations = require('../src/pkjs/stations');
var select   = require('../src/pkjs/stationSelect');
var dirs     = require('../src/pkjs/directions');
var cfg      = require('../src/pkjs/odptConfig');

var pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' :: ' + e.message); }
}
function eq(a, b, m) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { throw new Error((m || '') + ' expected ' + y + ' got ' + x); } }
function ok(v, m) { if (!v) { throw new Error(m || 'expected truthy'); } }

var DIRS = [{ id: 'odpt.RailDirection:Inbound', mark: 0, o: 0 }, { id: 'odpt.RailDirection:Outbound', mark: 1, o: 1 }];   // v3.3: o は必須
function mk(id, lat, lon, extra) {
  var s = { id: id, nameJa: id.split('.').pop(), railwayId: 'odpt.Railway:X.Y', railwayJa: 'Y線', operatorId: 'odpt.Operator:X',
            tokenName: 'DefaultApplication', lat: lat, lon: lon, coordSource: 'api', dirs: DIRS };
  for (var k in (extra || {})) { s[k] = extra[k]; }
  return s;
}
/* 緯度 1 度 ≒ 111.2 km。南北にずらして距離を作る */
function north(lat, meters) { return lat + meters / 111195; }

console.log('--- 保存と読み込み ---');
t('初回は 0 件（既定の駅を持たない）', function() { _store = {}; eq(stations.load(), []); });
t('保存→読み込みで同じ', function() {
  _store = {};
  var l = [mk('odpt.Station:A.B.One', 35.0, 139.0), mk('odpt.Station:A.B.Two', 35.5, 139.5)];
  ok(stations.save(l).ok); eq(stations.load(), l);
});
t('0 件の保存を許可する（最低 1 件の制約なし）', function() {
  _store = {}; ok(stations.save([]).ok); eq(stations.load(), []);
});
t('21 件は拒否、20 件は許可', function() {
  var l = []; for (var i = 0; i < 21; i++) { l.push(mk('odpt.Station:A.B.S' + i, 35 + i * 0.01, 139)); }
  ok(!stations.save(l).ok);
  ok(stations.save(l.slice(0, 20)).ok);
});
t('壊れたデータは 0 件扱い＋退避キーに保存（消さない）', function() {
  _store = {}; _store[stations.KEY] = '{broken';
  eq(stations.load(), []);
  eq(_store[stations.KEY_BROKEN], '{broken');
});
t('検査に通らないデータは保存しない / 範囲外座標・重複 ID', function() {
  _store = {};
  ok(!stations.save([mk('odpt.Station:A.B.One', 10, 139)]).ok, '緯度範囲');
  ok(!stations.save([mk('odpt.Station:A.B.One', 35, 100)]).ok, '経度範囲');
  ok(!stations.save([mk('odpt.Station:A.B.One', 35, 139), mk('odpt.Station:A.B.One', 36, 139)]).ok, '重複');
  ok(!stations.save([mk('odpt.Station:A.B.One', 35, 139, { dirs: [null, null] })]).ok, '方面なし');
  ok(stations.save([mk('odpt.Station:A.B.One', 35, 139, { dirs: [DIRS[0], null] })]).ok, '1 方面は許可');
  eq(_store[stations.KEY].indexOf('[{') === 0, true);
});

console.log('--- Q10: 上位が 150m 以内なら登録できない ---');
t('149m は拒否、151m は許可', function() {
  var base = mk('odpt.Station:A.B.One', 35.0, 139.0);
  ok(stations.findBlocker([base], mk('x', north(35.0, 149), 139.0), cfg.TIE_RADIUS_M), '149m');
  eq(stations.findBlocker([base], mk('x', north(35.0, 151), 139.0), cfg.TIE_RADIUS_M), null);
});
t('同じ駅の別路線（同座標）は拒否。最も近い上位を返す', function() {
  var a = mk('odpt.Station:A.B.One', 35.0, 139.0), b = mk('odpt.Station:C.D.One', north(35.0, 100), 139.0);
  var r = stations.findBlocker([a, b], mk('odpt.Station:E.F.One', north(35.0, 90), 139.0), 150);
  eq(r.station.id, 'odpt.Station:C.D.One');
});
t('並べ替えで shadowed を検出する', function() {
  var a = mk('odpt.Station:A.B.One', 35.0, 139.0), b = mk('odpt.Station:C.D.One', north(35.0, 80), 139.0), c = mk('odpt.Station:E.F.Far', 36.0, 139.0);
  var sh = stations.findShadowed([a, b, c], 150);
  eq(sh.length, 1); eq(sh[0].index, 1); eq(sh[0].byIndex, 0);
  eq(stations.findShadowed([b, a, c], 150)[0].index, 1);
  eq(stations.findShadowed([a, c], 150), []);
});

console.log('--- エクスポート / インポート ---');
t('書き出し→読み込みで元に戻る（トークンを含まない）', function() {
  var l = [mk('odpt.Station:A.B.One', 35.0, 139.0), mk('odpt.Station:A.B.Two', 36.0, 139.5)];
  var txt = stations.exportJson(l);
  ok(!/token|consumerKey/i.test(txt.replace(/tokenName/g, '')), 'トークンらしき文字列');
  var r = stations.parseImport(txt, 20, 150);
  ok(r.ok); eq(r.list, l); eq(r.skipped, 0);
});
t('不正な駅・重複・150m 以内は除外して件数を返す', function() {
  var good = mk('odpt.Station:A.B.One', 35.0, 139.0);
  var arr = [good, mk('odpt.Station:A.B.One', 35.0, 139.0), mk('odpt.Station:A.B.Near', north(35.0, 50), 139.0),
             { id: 'x' }, mk('odpt.Station:A.B.Far', 36.0, 139.0)];
  var r = stations.parseImport(JSON.stringify({ stations: arr }), 20, 150);
  ok(r.ok); eq(r.list.length, 2); eq(r.skipped, 3);
});
t('JSON でない / 駅がない → エラー', function() {
  ok(!stations.parseImport('not json', 20, 150).ok);
  ok(!stations.parseImport('{"a":1}', 20, 150).ok);
  ok(!stations.parseImport('{"stations":[{"id":"x"}]}', 20, 150).ok);
});

console.log('--- 最寄り駅の判定 ---');
var A = mk('odpt.Station:A.B.A', 35.0, 139.0);
var B = mk('odpt.Station:A.B.B', 36.0, 139.0);
t('登録 0 件 → null', function() { eq(select.selectNearestStation(35, 139, []), null); });
t('最短の駅を選ぶ（150m 超の差）', function() {
  eq(select.selectNearestStation(35.01, 139.0, [B, A]).station.id, 'odpt.Station:A.B.A');
});
t('距離の上限なし（遠くても最寄りを返す）', function() {
  eq(select.selectNearestStation(40.0, 139.0, [A]).station.id, 'odpt.Station:A.B.A');
});
t('最短+150m 以内なら一覧の上位を優先（下位の方が少し近くても）', function() {
  var up = mk('odpt.Station:A.B.Up', north(35.0, 100), 139.0);       // 一覧で上位
  var down = mk('odpt.Station:A.B.Down', 35.0, 139.0);               // 下位。現在地はこの真上
  var r = select.selectNearestStation(35.0, 139.0, [up, down]);
  eq(r.station.id, 'odpt.Station:A.B.Up'); eq(r.index, 0);
});
t('最短+150m の外なら上位でも選ばない', function() {
  var up = mk('odpt.Station:A.B.Up', north(35.0, 200), 139.0);
  var down = mk('odpt.Station:A.B.Down', 35.0, 139.0);
  eq(select.selectNearestStation(35.0, 139.0, [up, down]).station.id, 'odpt.Station:A.B.Down');
});

console.log('--- 方面の割り当て ---');
var I = 'odpt.RailDirection:Inbound', O = 'odpt.RailDirection:Outbound', IN = 'odpt.RailDirection:InnerLoop', OU = 'odpt.RailDirection:OuterLoop';
t('Inbound=上段⬆ / Outbound=下段⬇（見つかる順に関係なく）', function() {
  eq(dirs.assign([O, I]).dirs, [{ id: I, mark: 0, o: 0 }, { id: O, mark: 1, o: 1 }]);   // v3.3: o = 登録時の段
});
t('山手線: 内回り=上段↺ / 外回り=下段↻', function() {
  eq(dirs.assign([OU, IN]).dirs, [{ id: IN, mark: 2, o: 0 }, { id: OU, mark: 3, o: 1 }]);
});
t('末尾一致（事業者プレフィクス付き）も判定する', function() {
  eq(dirs.assign(['odpt.RailDirection:JR-East.InnerLoop', 'odpt.RailDirection:JR-East.OuterLoop']).dirs[0].mark, 2);
});
t('未知の ID は見つかった順に上段・下段（段に追従して⬆⬇）', function() {
  eq(dirs.assign(['odpt.RailDirection:X', 'odpt.RailDirection:Y']).dirs,
     [{ id: 'odpt.RailDirection:X', mark: 0, o: 0 }, { id: 'odpt.RailDirection:Y', mark: 1, o: 1 }]);
});
t('1 方面のみ → もう一方は null（NODIR）', function() {
  eq(dirs.assign([O]).dirs, [null, { id: O, mark: 1, o: 1 }]);
  eq(dirs.assign([I]).dirs, [{ id: I, mark: 0, o: 0 }, null]);
});
t('3 方面以上 → needsChoice、候補を返す', function() {
  var a = dirs.assign([I, O, 'odpt.RailDirection:Z']);
  ok(a.needsChoice); eq(a.candidates.length, 3);
});
t('上下入替: ⬆⬇は段に追従、↺↻は方面に固定', function() {
  eq(dirs.swap([{ id: I, mark: 0 }, { id: O, mark: 1 }]), [{ id: O, mark: 0 }, { id: I, mark: 1 }]);
  eq(dirs.swap([{ id: IN, mark: 2 }, { id: OU, mark: 3 }]), [{ id: OU, mark: 3 }, { id: IN, mark: 2 }]);
  eq(dirs.swap([{ id: I, mark: 0 }, null]), [null, { id: I, mark: 1 }]);
});
t('fromChoice で選んだ 2 方面から dirs を作る', function() {
  eq(dirs.fromChoice(O, 'odpt.RailDirection:Z'), [{ id: O, mark: 0, o: 0 }, { id: 'odpt.RailDirection:Z', mark: 1, o: 1 }]);
  eq(dirs.fromChoice(I, null), [{ id: I, mark: 0, o: 0 }, null]);
});

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail === 0 ? 0 : 1);
