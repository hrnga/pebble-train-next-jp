# Train Next JP

日本の鉄道の「次の電車まで」を Pebble の時計に表示する watchapp。公共交通オープンデータ（ODPT）を使い、GPS で最寄り駅を選びます。日本語 / English 対応。

A Pebble watchapp that shows the next trains from your nearest station in Japan, using ODPT open data. Japanese / English UI.

- **Rebble App Store**: https://apps.rebble.io/en_US/application/6b05bdd0566c710009b54b99
- 対応機種 / Platforms: aplite, basalt, diorite, flint, emery
- ライセンス / License: MIT（フォントは `THIRD_PARTY.md` を参照）

[English README](README.md) / 日本語（このファイル）

![emery](screenshots/watch_ja_next.png) ![emery](screenshots/watch_ja_end.png)

## 使うには（ODPT トークンが必要）

ODPT のデータを使うため、各自で <https://developer.odpt.org/> からアクセストークンを取得し、スマホの設定画面に入力してください。このリポジトリにトークンは含まれません。

## Building & running

```sh
pebble build                          # build for all targetPlatforms
pebble install --emulator emery       # install on the emery emulator
pebble install --phone <ip>           # install to a paired phone
```

## Target platforms

`package.json` の `targetPlatforms` は **aplite / basalt / diorite / flint / emery**（v3.0）。1 つの pbw に 5 機種分が入る。

| 機種 | 製品 | 画面 | 色 |
| --- | --- | --- | --- |
| aplite | Pebble / Pebble Steel | 144x168 | 白黒 |
| basalt | Pebble Time | 144x168 | カラー |
| diorite | Pebble 2 | 144x168 | 白黒 |
| flint | Pebble 2 Duo | 144x168 | 白黒 |
| emery | Pebble Time 2 | 200x228 | カラー |

丸型（chalk・gabbro）は対象外。画面幅 `PBL_DISPLAY_WIDTH` で、emery 用と小画面（144x168）用のレイアウト定数を切り替える
（`src/c/pebble_train_next_watch.c` の「画面レイアウト」）。白黒機は赤・オレンジ・灰色がすべて黒になる（赤表示は黒のまま）。

## 変更履歴
変更履歴は [CHANGELOG.md](CHANGELOG.md) を参照。

## v0.3.2 の主な変更
- 設定画面の地図は国土地理院タイル（OpenStreetMap の埋め込みは Pebble アプリの制限で白紙になるため廃止）。英語の駅検索は大文字・小文字を問わない。
- GPS が取れないとき、前回の位置（3 時間以内）で最寄り駅を決める（設定でオフ可）。「トークンの取り方」に入力の案内と URL コピー。アプリのアイコン（`resources/images/menu_icon~*.png`）。
- 詳細は [CHANGELOG.md](CHANGELOG.md)。

## Fonts / third-party

- `resources/fonts/DejaVuSans-Bold.ttf`: 矢印（⬆⬇↺↻）用。DejaVu のライセンス（Bitstream Vera 系・再配布可）。
- `resources/fonts/ArchivoNarrow-Bold.ttf`: 時計の数字 30・34 用（ビルド時に数字 0〜9 と「:」だけをビットマップ化して pbw に入れる）。
  **Archivo Narrow（The Archivo Narrow Project Authors / Omnibus-Type）。SIL Open Font License 1.1**（公開配布可）。
  全文は `resources/fonts/ArchivoNarrow-OFL.txt`。取得元: https://github.com/Omnibus-Type/ArchivoNarrow （`fonts/ttf/ArchivoNarrow-Bold.ttf`）。
  v3.0 で使った Liberation Sans Narrow（GPL v2 ＋フォント例外）は、公開配布を考えて v3.0.1 で差し替えた。

## フォークして公開する場合
`package.json` の UUID は、時計とストアでアプリを識別する ID です。フォークを別アプリとして公開するときは、**新しい UUID（例: `uuidgen`）に変更し、名前も変えてください**（元のアプリと衝突するため）。公式の配布は上記の Rebble ストアのみです。

## Language / 言語

設定画面の「言語 / Language」で 自動 / 日本語 / English を選ぶ（既定は自動）。自動は、時計の言語が日本語なら日本語、
それ以外は English。時計の画面・フォント設定・スマホの設定画面がすべて切り替わる。English のときの駅名・路線名は、
ODPT の英語名（`odpt:stationTitle.en` / `odpt:railwayTitle.en`）を登録駅に保存して使う（無ければ日本語名）。
日本語の表示には、時計に日本語フォントが必要（無いと四角になる）。

## Project layout

```
src/c/           時計側 C ソース
src/pkjs/        スマホ側 PebbleKit JS（設定画面・ODPT 取得）
resources/       フォント・アイコン
test/            JS テストと C ホスト検証
screenshots/     画面キャプチャ
```

## Tests

```sh
for f in test/test_*.js; do NODE_PATH=<jsdom のある node_modules> node $f; done   # jsdom が必要なのは test_configPage / test_geo_search（画面の操作）
cd test/c_host && gcc -std=gnu11 -w -I. harness.c -o harness && ./harness                              # emery（200x228）
cd test/c_host && gcc -std=gnu11 -w -I. -DPBL_DISPLAY_WIDTH=144 harness.c -o harness_s && ./harness_s  # 小画面（144x168）
for p in aplite basalt diorite flint emery; do arm-none-eabi-readelf -r build/$p/pebble-app.elf | awk '/Relocation section .\.rel\.text/,/^$/' | grep -c ABS32; done   # すべて 0
```
