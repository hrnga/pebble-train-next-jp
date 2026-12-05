# Changelog / 変更履歴

## v0.3.4
- **Fix: some stations could not be registered when both ODPT tokens are set.** Many stations (e.g. JR, Keio and Odakyu at Shinjuku) appear in both the public and the Challenge API, but only one of them has the location and the timetable. The settings page sometimes kept the copy without them, showing "No location" and then "No timetable data". It now merges the same station into one candidate, prefers the API that has the location, and when registering tries each API in turn until a timetable is found. / **不具合の修正**: 公共とチャレンジの両方のトークンを登録していると、両方に載っている駅（新宿の JR・京王・小田急など）が「座標なし」になり、「時刻表データがありません」で登録できないことがあった。同じ駅は 1 件にまとめて座標のある接続先を優先し、登録時は時刻表が取れる接続先を順に試すようにした。
- Station names that differ between the two APIs (e.g. 押上〈スカイツリー前〉 / 押上) are taken from the API chosen for the candidate. / 接続先で駅名が違う駅は、代表の接続先の駅名を使う。
- No change for users with only one token, and no change on the watch. / 片方のトークンだけの場合と、時計側は変更なし。

## v0.3.3
- **Direction names on the watch**: a small "for Shinjuku" / 「新宿方面」 label above each arrow, made from the line's terminal station (or the most frequent destination). Falls back to the short form or hides itself when it does not fit; can be turned off in Display, and edited per station. / 時計の矢印の上に方面名（「新宿方面」など）を表示。路線の終点（なければ最も多い行先）から自動で作成。入らないときは短い表記→非表示。設定でオフ・駅ごとに書き換え可能。
- **Swap is now visible**: in the settings page each station shows two lines (arrow + direction name) and "(swapped)"; a new **Restore** button returns to the registered order. Arrows stay ⬆ top / ⬇ bottom; loop lines (↺ ↻) work as before. / 上下入れ替えが分かるように、設定画面で矢印と方面名を 2 行で表示し「（入れ替え中）」を表示。「元に戻す」ボタンを追加。
- **Map zoom**: + / − buttons switch the registration map between three levels (z17 / z16 / z15). / 駅登録の地図を 3 段階（z17・z16・z15）で切り替え。
- **Partial-match station search**: e.g. 「新宿」 also finds 西新宿 and 新宿三丁目; の／ノ, ヶ／ケ and similar spellings are treated alike. The ODPT station list is downloaded on the first search, reduced to names only and kept on the phone for 21 days (deleted when the token changes, or from the API screen). / 駅名の部分一致検索（例: 「新宿」で 西新宿・新宿三丁目）。の／ノ・ヶ／ケなどの表記の違いを吸収。駅一覧は初回の検索時に取得し、名前だけに縮めてスマホに 21 日保存（トークン変更時・API 画面のボタンで削除）。
- **TIPS** on the top page: launching with a long press (Quick Launch) and using two or more lines at one station. / トップ画面に TIPS（長押しで起動・同じ駅で 2 路線以上を使う方法）。
- Watch: the "min / 分" unit on the left cell is now at the lower right of the number on all platforms; on 144x168 watches the "Next / 次" heading is hidden while a direction name is shown above the top arrow. Inbox 320 → 400 bytes. / 左セルの「分」を数字の右下へ。小画面では方面名を出すとき見出し「次」を消す。
- Data: each direction now records its registered row (`o`). Stations saved by v0.3.2 are converted once on first load; for lines without Inbound/Outbound (e.g. Northbound/Southbound) the order at that time becomes the default. / 方面ごとに登録時の段（`o`）を記録。v0.3.2 の登録駅は初回読み込み時に 1 回だけ変換（北行・南行などは変換時の並びが既定）。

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
