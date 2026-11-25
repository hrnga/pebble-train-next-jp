/**
 * GPS 最寄り駅判定（v2.7）
 * 差分仕様書 4.4
 *
 * 登録駅（stations.js）の中から、現在地に最も近い駅を選ぶ。
 * 最短距離 + cfg.TIE_RADIUS_M（150m）以内の駅を候補にし、候補の中では一覧の上位を優先する
 * （同じ場所に複数登録した場合に GPS のゆらぎで表示が入れ替わらないため）。
 * 距離の上限なし。ヒステリシスなし（v2.6 と同じ）。
 */

'use strict';

/* global module, require */

var cfg      = require('./odptConfig');
var stations = require('./stations');

/**
 * @param {number}  lat
 * @param {number}  lon
 * @param {Object[]} list 登録駅（優先順位順）
 * @returns {{station:Object, distanceM:number, index:number}|null} 登録 0 件なら null
 */
function selectNearestStation(lat, lon, list) {
  if (!list || list.length === 0) { return null; }
  var dists = [];
  var min = Infinity;
  for (var i = 0; i < list.length; i++) {
    var d = stations.haversineMeters(lat, lon, list[i].lat, list[i].lon);
    dists.push(d);
    if (d < min) { min = d; }
  }
  for (var j = 0; j < list.length; j++) {       // 先頭から探す = 一覧の上位を優先
    if (dists[j] <= min + cfg.TIE_RADIUS_M) {
      return { station: list[j], distanceM: dists[j], index: j };
    }
  }
  return null;   // 到達しない
}

module.exports = {
  selectNearestStation: selectNearestStation,
  haversineMeters:      stations.haversineMeters,
};
