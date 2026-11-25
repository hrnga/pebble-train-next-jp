# Changelog / 変更履歴

## v0.3.2
- **Settings map fixed**: the OpenStreetMap embed rendered blank in the Pebble app, so it now uses GSI (国土地理院) map tiles. / 設定画面の地図を国土地理院タイルに変更（OSM 埋め込みが白紙になる不具合の修正）。
- **English station search**: case-insensitive input (normalized to `Tokyo`, `Shin-Osaka` …), with fallback spellings. / 英語の駅検索で大文字・小文字を問わず検索。
- **GPS fallback**: when GPS is unavailable (e.g. subway), use the last known position (within 3 h; can be turned off). / GPS が取れないとき、3 時間以内の前回位置で最寄り駅を決める（設定でオフ可）。
- **ODPT token guide**: 6-step instructions, link and "copy URL" button. / ODPT トークンの取り方の案内を改善。
- **App icon** added. / アプリのアイコンを追加。
- Watch-side C code unchanged.

## v0.3.1
- Clock font changed from Liberation Sans Narrow (GPL) to **Archivo Narrow Bold (SIL OFL 1.1)** for public distribution. / 時計のフォントを OFL の Archivo Narrow に変更。
- Added the "how to get a token" card in the settings page. / 設定画面に「トークンの取り方」を追加。

## v0.3.0
- Clock font: 5 sizes (Gothic 28B / Narrow 30 / Narrow 34 / 24B / 18B), auto-shrinking when it would collide with the station name. / 時計のフォントを 5 段階に。
- **More platforms**: aplite, basalt, diorite, flint, emery (144x168 and 200x228 layouts). / 対応機種を拡大（aplite・basalt・diorite・flint・emery）。
- **Japanese / English** UI (auto, Japanese, English); English station and line names from ODPT. / 日本語・English 切り替え。
- Renamed to **Train Next JP**; ODPT attribution shown in settings. / 名称を Train Next JP に変更、ODPT の表記を追加。
- Older versions (≤ v0.2.9): see git history. / v0.2.9 以前は git 履歴を参照。
