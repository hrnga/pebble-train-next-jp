# Train Next JP

A Pebble watchapp that shows **minutes until the next trains** from your nearest station in Japan. It picks the station by GPS and uses ODPT (Open Data Challenge for Public Transportation) data. Japanese / English UI.

[日本語 README](README_jp.md)

- **Rebble App Store**: https://apps.rebble.io/en_US/application/6b05bdd0566c710009b54b99
- Platforms: aplite, basalt, diorite, flint, emery
- License: MIT (fonts: see [THIRD_PARTY.md](THIRD_PARTY.md))

| Watch (emery) | Watch (English) | Watch (diorite, B/W) | Settings |
| --- | --- | --- | --- |
| ![](screenshots/watch_ja_next.png) | ![](screenshots/watch_en_next.png) | ![](screenshots/watch_bw_diorite.png) | ![](screenshots/settings_top_en.png) |

| Stations (swapped) | Map zoom | Partial-match search | TIPS |
| --- | --- | --- | --- |
| ![](screenshots/settings_stations_en.png) | ![](screenshots/settings_map_zoom_en.png) | ![](screenshots/settings_search_en.png) | ![](screenshots/settings_tips_en.png) |

## Features
- Next two departures for both directions, with "after next" column, red highlight when a train is imminent.
- Nearest station chosen by GPS (up to 20 registered stations); falls back to the last known position (≤ 3 h) when GPS is unavailable, e.g. in a subway. Can be turned off.
- Settings page on the phone: station registration with a map (GSI tiles, 3 zoom levels) and partial-match search, refresh interval, display options, language (auto / Japanese / English).
- Direction names ("for Shinjuku") above the arrows on the watch; swap top/bottom with a visible "(swapped)" state and a Restore button.
- Five clock font sizes; layouts for 144x168 and 200x228 screens.

## You need an ODPT token
This app reads timetable data from ODPT. Get your own access token at <https://developer.odpt.org/> and enter it in the phone-side settings page ("API" screen). **No token is included in this repository**, and you must follow the ODPT terms of use (check the conditions of the token you use, e.g. the Challenge token).

## About the data (ODPT)
- This app uses public transportation data provided by the Public Transportation Open Data Center (ODPT).
- The accuracy and completeness of the data are not guaranteed.
- For questions about this app, please use [GitHub Issues](https://github.com/hrnga/pebble-train-next-jp/issues). **Do not contact the railway operators or ODPT about this app.**
- For partial-match search, the ODPT station list is downloaded to your phone, reduced to station names, and kept there for up to 21 days. It is not redistributed and is not included in this repository.

## Build
Requires the [Pebble SDK](https://developer.repebble.com).

```sh
pebble build                          # build for all targetPlatforms
pebble install --emulator emery       # install on the emery emulator
pebble install --phone <ip>           # install to a paired phone
```

| Platform | Device | Screen | Color |
| --- | --- | --- | --- |
| aplite | Pebble / Pebble Steel | 144x168 | B/W |
| basalt | Pebble Time | 144x168 | Color |
| diorite | Pebble 2 | 144x168 | B/W |
| flint | Pebble 2 Duo | 144x168 | B/W |
| emery | Pebble Time 2 | 200x228 | Color |

Round watches (chalk, gabbro) are not supported. Layout constants switch on `PBL_DISPLAY_WIDTH`. On B/W watches red/orange/gray all render as black.

## Forking
The app UUID in `package.json` identifies the app on the watch and in the Rebble store. If you publish your own fork as a separate app, **generate a new UUID** (e.g. `uuidgen`) and change the name, so it does not collide with the original. The official release is only the Rebble store link above.

## Language
Settings → "Language": auto / Japanese / English (default auto: Japanese if the watch language is Japanese, otherwise English). In English mode, station and line names use the ODPT English titles when available. Showing Japanese on the watch requires a Japanese system font (otherwise boxes appear).

## Project layout
```
src/c/           Watch-side C source
src/pkjs/        Phone-side PebbleKit JS (settings page, ODPT access)
resources/       Fonts and icons
test/            JS tests and host-side C checks
screenshots/     Screenshots
```

## Tests
```sh
for f in test/test_*.js; do NODE_PATH=<node_modules with jsdom> node $f; done   # jsdom is needed by test_configPage, test_geo_search, test_dirnames_search and test_two_tokens
cd test/c_host && gcc -std=gnu11 -w -I. harness.c -o harness && ./harness                              # emery (200x228)
cd test/c_host && gcc -std=gnu11 -w -I. -DPBL_DISPLAY_WIDTH=144 harness.c -o harness_s && ./harness_s  # 144x168
```

## Changelog
See [CHANGELOG.md](CHANGELOG.md).

## Credits
See [THIRD_PARTY.md](THIRD_PARTY.md): Archivo Narrow (OFL 1.1), DejaVu Sans, ODPT, GSI map tiles.
