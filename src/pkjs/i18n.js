/**
 * 多言語（日本語 / English）の辞書と、言語を決める関数（v3.0）
 * 差分仕様書 v3.0 3.5
 *
 * ⚠️ `tr` / `resolveLang` / `trErr` は設定ページの HTML に**文字列として埋め込まれて**
 *    WebView 内で実行される（configPage.js が String(fn) で取り出す）。
 *    外部変数・require に依存しない純粋関数にし、ES5 の構文だけを使うこと。
 *
 * 辞書のキーは英数字の識別子。値の中の `{name}` は params で置換する。
 * `<b>` `<br>` を含む値は HTML として挿入する（辞書は固定文言だけ。ユーザー入力は含めない）。
 * ODPT から返る路線名・事業者名・エラー本文は、辞書を通さずそのまま表示する。
 */

'use strict';

/* global module */

var STR = {
  ja: {
    /* ----- 共通 ----- */
    appTitle: 'Train Next JP 設定',
    topSub: '変更は「保存して閉じる」を押すまで確定しません。',
    save: '保存して閉じる',
    cancel: 'キャンセル',
    back: '‹ 戻る',
    version: 'バージョン {v}',

    /* ----- ODPT の表示（トップと接続(API)） ----- */
    odptNoticeTitle: 'データについて',
    odptNotice1: '本公共交通データは、公共交通オープンデータセンター(ODPT)において提供されるデータです。',
    odptNotice2: '本公共交通データは、正確性、完全性が保証されたものではありません。',

    /* ----- トップ ----- */
    menuStations: '登録駅',
    menuDisplay: '表示',
    menuLang: '言語 / Language',
    menuApi: '接続(API)',
    menuMaint: 'メンテナンス',
    sumStationsNone: '未登録（まず駅を登録してください）',
    sumStationsN: '{n} 件（{names}{more}）',
    sumMore: ' ほか',
    nameSep: '、',
    sumDisplay: '「その次」{after}・更新 {min} 分・赤表示 {alert}',
    sumAlertMin: '{n} 分',
    sumApiHas: 'トークン設定あり',
    sumApiNone: 'トークン未設定（駅の検索にはトークンが必要）',
    sumMaint: '保存時にキャッシュを削除します',
    sumLangAuto: '自動 / Auto（{lang}）',
    langNameJa: '日本語',
    langNameEn: 'English',

    /* ----- 言語の画面 ----- */
    langTitle: '言語 / Language',
    langAuto: '自動 / Auto',
    langAutoSub: '時計の言語に合わせます（日本語以外は English）',
    langJa: '日本語',
    langEn: 'English',
    langNote: '日本語を表示するには、時計に日本語フォントが必要です。表示されないときは English を選んでください。',

    /* ----- 登録駅 ----- */
    stTitle: '登録駅',
    stSub: '現在地から一番近い駅を表示します。距離の差が 150m 以内の駅が複数あるときは、上にある駅を表示します。',
    stAdd: '＋ 駅を追加',
    stCount: '{n} / {max} 駅',
    stEmpty: '登録された駅はありません。下のボタンから追加してください。',
    coordApi: '座標: API',
    coordManual: '座標: 手動',
    dirText: '上段 {a} ／ 下段 {b}',
    dirNone: 'なし',
    markUp: '⬆',
    markDown: '⬇',
    markInner: '↺ 内回り',
    markOuter: '↻ 外回り',
    showLine: '路線名を表示（時計の駅名の下）',
    showLineNone: '※路線名がないため使えません',
    delConfirm: '「{name}」を登録駅から削除します。よろしいですか？',
    delNote: '削除は「保存して閉じる」を押したときに確定します。',
    delOk: '削除する',
    delNo: 'やめる',
    shadow: '⚠ 上位の「{by}」が{m}m以内にあるため、近づいてもこの駅は選ばれません。',
    swap: '上下入替',
    mapOpen: '地図で確認',
    mapClose: '地図を閉じる',
    del: '削除',

    /* ----- v3.3: 方面名・入れ替え・地図の縮尺・部分一致・TIPS ----- */
    swapped: '（入れ替え中）',
    restore: '元に戻す',
    dnEdit: '方面名を編集',
    dnEditNote: '「方面」は付けずに入力します（最大 10 文字）。空欄にすると自動の名前に戻ります。',
    dnOk: '決定',
    dnNo: 'やめる',
    dirOpt: '{name}（{gen}）',
    mapZoomIn: '＋',
    mapZoomOut: '−',
    mapScale: '縮尺 {n}/3',
    idxLoading: '駅の一覧を読み込み中…（初回のみ）',
    idxFail: '部分一致の検索は使えませんでした（完全一致で検索しました）。',
    foundMore: 'ほか {n} 件。もう少し詳しく入力してください。',
    coordFetching: '駅の位置を取得しています…',
    idxTitle: '検索用の駅データ',
    idxNote: '駅名の一部で検索できるように、初めて検索したときに ODPT の駅一覧を取得し、駅名だけに縮めてこのスマホに保存します（21 日で取り直し。トークンを変えると削除）。',
    idxState: '{label}: {kb} KB（{date} 取得）',
    idxNone: '保存されていません。',
    idxDel: '検索用の駅データを削除',
    idxDeleted: '削除しました。',
    idxPublic: '公共',
    idxChallenge: 'チャレンジ',
    dnTitle: '時計に方面名を出す',
    dnSub: '矢印の上に「新宿方面」のように表示します。小さい画面で窮屈なときはオフにしてください。',
    tipsTitle: 'TIPS',
    tip1Title: 'ボタンの長押しですぐに起動',
    tip1Body: 'Pebble の設定の「クイック起動（Quick Launch）」で、ボタンの長押しにこのアプリを割り当てると、時計の画面からすぐに出発までの時間を見られます。',
    tip2Title: '同じ駅で 2 路線以上を使うとき',
    tip2Body: '登録した駅の位置が 150m 以内だと、一覧の上の駅だけが使われます（下の駅は登録もできません）。駅の位置を十字ボタンで、その路線のホームがある側の、駅の外側へ動かし、もう一方の駅から <b style="display:inline">150m 以上（目安 200m）</b> 離してください。乗り場に近い方の路線が表示されやすくなります。地図を縮小すると確認しやすくなります。',
    tip2Line: 'TIPS: 同じ駅で 2 路線以上を使うときは、それぞれの駅の位置をホームのある側へ動かし、150m 以上（目安 200m）離してください。',

    /* ----- 駅を追加 ----- */
    addTitle: '駅を追加',
    addBack: '‹ 登録駅へ戻る',
    addLabel: '1. 駅名を検索（一部でも可。例: 新宿）',
    addPh: '駅名',
    addGo: '検索',
    addNeedName: '駅名を入力してください。',
    addNoToken: 'トークンが未設定です。「接続(API)」で設定してください。',
    searching: '検索しています…',
    searchFail: '検索に失敗しました（{err}）。通信とトークンを確認してください。',
    notFound: '「{q}」は見つかりませんでした。正式な駅名（例: 新宿）で入力してください。',
    notFoundEn: '「{q}」は英語名では見つかりませんでした。綴りをご確認ください。日本語の駅名でも検索できます（例: 新宿）。',
    mapCredit: '出典: 国土地理院',
    mapFail: '地図を読み込めませんでした。座標で登録できます。',
    found: '{n} 件見つかりました。路線を選んでください（同じ名前の駅はすべて表示しています）。',
    noCoord: '座標なし（手入力が必要）',
    distKm: '現在地から約 {n} km',
    distM: '現在地から約 {n} m',
    ttChecking: '「{name}（{line}）」の時刻表を確認しています…',
    ttFail: '時刻表を取得できませんでした（{err}）。',
    ttNone: 'この駅の時刻表データがありません。別の路線の候補を選んでください。',
    catWeekday: '平日',
    catSat: '土曜',
    catHol: '日曜・祝日',
    catSep: '・',
    noDirs: 'この駅の方面を判別できませんでした。',
    missingCal: 'この路線は登録できません。{cats}のダイヤが見つかりません。',
    ttOk: '時刻表を確認しました。内容を確認して「追加」を押してください。',
    blockDup: 'この駅はすでに登録されています。',
    blockTie: 'この駅は登録できません。<br>すでに登録済みの「{up}（{line}）」が {m} m 以内にあり、この駅に近づいても上位の「{up}」が先に使われるため、登録しても使われません。<br>地図を開き、この駅の位置をホームのある側へ 150m 以上離すと登録できます。<br>路線を変えたい場合は、既存の駅を削除してから登録してください。',
    choose3: 'この駅は 3 つ以上の方面があります。表示する 2 つを選んでください。',
    rowTop: '上段',
    rowBottom: '下段',
    oneDir: 'この駅は 1 方面のみです。もう一方の段は「なし」と表示されます。',
    loopHelp: '山手線の場合: 外回り＝時計回り（品川→渋谷→新宿→池袋→上野→東京）、内回り＝反時計回り（品川→東京→上野→池袋→新宿→渋谷）',
    coordLabel: '座標（{src}）',
    srcApi: 'API',
    srcManual: '手動',
    latPh: '緯度',
    lonPh: '経度',
    useHere: '現在地を駅の位置にする',
    noGeo: 'この画面では現在地を取得できません。座標を手入力してください。',
    geoFail: '現在地を取得できませんでした。座標を手入力してください。',
    coordEmpty: '座標が未入力です。',
    addBtn: 'この駅を追加',
    maxStations: '登録できるのは最大 {n} 駅です。',

    /* ----- 位置の微調整 ----- */
    padTitle: '位置の微調整',
    padN: '▲<br>北',
    padW: '◀<br>西',
    padE: '東<br>▶',
    padS: '▼<br>南',
    padReset: '基準に<br>戻す',
    padStep: '1回の移動:',
    deltaPrefix: '基準から: ',
    deltaNone: '基準のまま',
    deltaN: '北 {m}m',
    deltaS: '南 {m}m',
    deltaE: '東 {m}m',
    deltaW: '西 {m}m',
    deltaSep: '・',
    padLimit: '基準から {n}m を超えては動かせません。',
    padTie: '「{name}」から {n}m 以内になるため動かせません。',

    /* ----- 表示 ----- */
    dispTitle: '表示',
    afterTitle: '『その次』の電車を表示',
    afterSub: 'オフにすると、次の電車だけを中央に大きく表示します。',
    refreshTitle: '時刻表と最寄り駅の更新間隔',
    refreshLabel: '更新間隔',
    refreshOpt: '{n} 分',
    gpsTitle: 'GPS が取れないとき前回の位置を使う',
    gpsSub: '地下などで GPS が取れないとき、3 時間以内の前回の位置で最寄り駅を決めます。位置が古いため、実際にいる駅と違う場合があります。オフにすると「GPS NG」を表示します。',
    refreshNote: '時刻表と最寄り駅をこの間隔で更新します。移動していれば最寄り駅も切り替わります。<b>短くするほど電池を消費します。</b>',
    alertTitle: '発車が近い便を赤で表示',
    alertLabel: '残り',
    alertUnit: '分以下の便を赤にする',
    alertNote: '指定した分以下の便の数字を赤で表示します。',
    bwNote: '※ 白黒の時計では赤くならず、黒で表示されます。',
    fontTitle: 'フォント',
    fontHead: '文字の大きさは、時計で変更します',
    fontBody: '時計の <b>右側の真ん中のボタン</b>（SELECT）を <b>長押し</b> すると「フォント設定」が開きます。',
    fontSteps: '上・下で項目を選び、真ん中のボタンで大きさを切り替え、戻るボタンで保存します。',
    fontNote: '※ 小画面の機種では、収まらないとき自動で小さくなります。',

    /* ----- 接続(API) ----- */
    apiTitle: '接続(API)',
    apiSub: 'トークンをお持ちでない場合は、下の「トークンの取り方」をご覧ください。',
    howTitle: 'トークンの取り方',
    howOwn: 'トークンは配布しません。各自で登録して取得してください。',
    howS1: '下のリンクから開発者サイトを開き、「規約・ガイドライン」を読みます。',
    howS2: '「ユーザ登録」から申し込みます（無料）。',
    howS3: '承認のメールが届くまで待ちます（最大2営業日程度）。',
    howS4: '承認後にログインし、アクセストークンを確認してコピーします。',
    howS5: 'この画面の下の欄（DefaultApplication）に貼り付けます。',
    howS6: '「接続テスト」を押し、OK なら「保存」します。',
    howEnter: '取得したトークンは、下の欄に入力してください。入力しないと時刻表は表示されません。',
    howCopy: 'URL をコピー',
    howCopied: 'コピーしました',
    howOpen: '開発者サイトを開く',
    howWarn: 'トークンは他の人に見せないでください。このアプリはスマホの中にだけ保存します。',
    howNote: '登録内容に問題があると、登録できないことがあります。画面の表示はサイト側の都合で変わることがあります。',
    tok2026Title: 'チャレンジ2026専用',
    tok2026Note: 'チャレンジ2026限定ライセンスの事業者（小田急など）に使います。',
    tokDefTitle: 'ODPTセンター用（任意）',
    tokDefNote: '標準ライセンスの事業者（東京メトロ・JR東日本など）に使います。',
    tokPhHas: '変更しない場合は空欄のまま',
    tokPhNone: '未設定',
    tokCurrent: '現在:',
    tokNone: '未設定',
    tokTest: '接続テスト',
    testNoToken: 'トークンが未入力です。',
    testWait: 'ODPT に問い合わせています…',
    testHint: '<br>トークンが誤り・失効、または種類の取り違えの可能性があります。この欄は「{n}」用です。',
    testEmpty: '接続できましたが「{label}」のデータが空です。ライセンス種別が違う可能性があります。',
    testOk: '✓ 有効です<br>「{title}」を取得できました（{ms}ms）',
    errParse: '応答を解釈できません',
    errNet: 'ネットワークエラー',
    errTimeout: 'タイムアウト',
    errSend: '送信に失敗',

    /* ----- メンテナンス ----- */
    maintTitle: 'メンテナンス',
    ccTitle: '時刻表キャッシュ',
    ccBtn: '時刻表キャッシュを削除',
    ccPending: '「保存して閉じる」で時刻表キャッシュを削除します（取り消すにはもう一度押す）',
    ccUndo: '削除を取り消す',
    ioTitle: '登録駅の書き出し／読み込み',
    ioNote: '端末の変更や再インストールに備えて、書き出した文字列を自分で保管してください（トークンは含まれません）。',
    ioEx: '書き出す',
    ioIm: '読み込む',
    exCopied: 'コピーしました。',
    exSelect: '上の文字列を選択してコピーしてください。',
    exKeep: '<br>自分で保管してください（トークンは含まれません）。',
    imAsk: '現在の登録駅 {a} 件を、読み込んだ {b} 件に置き換えます{skip}。よろしいですか？',
    imSkip: '（{n} 件は条件に合わず除外）',
    imNote: '置き換えは「保存して閉じる」を押したときに確定します。',
    imOk: '置き換える',
    imNo: 'やめる',
    imDone: '{n} 件を読み込みました。「保存して閉じる」で確定します。',

    /* ----- 登録駅の検査メッセージ（stations.js の日本語本文の訳。英語表示のときに引く） ----- */
    errItem: '{n} 件目: '
  },

  en: {
    appTitle: 'Train Next JP Settings',
    topSub: 'Changes are not applied until you tap “Save & close”.',
    save: 'Save & close',
    cancel: 'Cancel',
    back: '‹ Back',
    version: 'Version {v}',

    odptNoticeTitle: 'About the data',
    odptNotice1: 'This public transportation data is provided by the Public Transportation Open Data Center (ODPT).',
    odptNotice2: 'The accuracy and completeness of this public transportation data are not guaranteed.',

    menuStations: 'Stations',
    menuDisplay: 'Display',
    menuLang: '言語 / Language',
    menuApi: 'Connection (API)',
    menuMaint: 'Maintenance',
    sumStationsNone: 'None (register a station first)',
    sumStationsN: '{n} ({names}{more})',
    sumMore: ' and more',
    nameSep: ', ',
    sumDisplay: '“Then” {after} · refresh {min} min · red {alert}',
    sumAlertMin: '{n} min',
    sumApiHas: 'Token set',
    sumApiNone: 'No token (needed to search stations)',
    sumMaint: 'Cache will be deleted on save',
    sumLangAuto: '自動 / Auto ({lang})',
    langNameJa: '日本語',
    langNameEn: 'English',

    langTitle: '言語 / Language',
    langAuto: '自動 / Auto',
    langAutoSub: 'Follows the watch language (English unless Japanese)',
    langJa: '日本語',
    langEn: 'English',
    langNote: 'To show Japanese, the watch needs a Japanese font. If it does not appear, choose English.',

    stTitle: 'Stations',
    stSub: 'Shows the station nearest to your current location. If several stations are within 150 m of each other, the one higher in the list is shown.',
    stAdd: '+ Add station',
    stCount: '{n} / {max}',
    stEmpty: 'No stations registered. Add one with the button below.',
    coordApi: 'Coordinates: API',
    coordManual: 'Coordinates: manual',
    dirText: 'Top {a} / Bottom {b}',
    dirNone: 'None',
    markUp: '⬆',
    markDown: '⬇',
    markInner: '↺ Inner Loop (counterclockwise)',
    markOuter: '↻ Outer Loop (clockwise)',
    showLine: 'Show line name (below the station on the watch)',
    showLineNone: '(unavailable: no line name)',
    delConfirm: 'Remove “{name}” from your stations?',
    delNote: 'Removal is applied when you tap “Save & close”.',
    delOk: 'Remove',
    delNo: 'Cancel',
    shadow: '⚠ “{by}” above is within {m} m, so this station is never selected.',
    swap: 'Swap top/bottom',
    mapOpen: 'Show map',
    mapClose: 'Hide map',
    del: 'Remove',

    /* ----- v3.3 ----- */
    swapped: ' (swapped)',
    restore: 'Restore',
    dnEdit: 'Edit direction names',
    dnEditNote: 'Enter the name without “for” (up to 10 characters). Leave blank to use the automatic name.',
    dnOk: 'OK',
    dnNo: 'Cancel',
    dirOpt: '{name} ({gen})',
    mapZoomIn: '+',
    mapZoomOut: '−',
    mapScale: 'Zoom {n}/3',
    idxLoading: 'Loading the station list… (first time only)',
    idxFail: 'Partial-match search was not available (searched by exact name).',
    foundMore: '{n} more. Please type a little more.',
    coordFetching: 'Getting the station location…',
    idxTitle: 'Station data for search',
    idxNote: 'To search by part of a name, the ODPT station list is downloaded on your first search, reduced to names only, and stored on this phone (refreshed after 21 days; deleted when you change the token).',
    idxState: '{label}: {kb} KB (downloaded {date})',
    idxNone: 'Not stored.',
    idxDel: 'Delete station data for search',
    idxDeleted: 'Deleted.',
    idxPublic: 'Public',
    idxChallenge: 'Challenge',
    dnTitle: 'Show direction names on the watch',
    dnSub: 'Shows e.g. “for Shinjuku” above the arrow. Turn off if the small screen feels crowded.',
    tipsTitle: 'TIPS',
    tip1Title: 'Open it with a long press',
    tip1Body: 'In the watch’s Settings → Quick Launch, assign this app to a button’s long press. You can then see the time to the next train right from your watchface.',
    tip2Title: 'Two or more lines at one station',
    tip2Body: 'If registered stations are within 150 m of each other, only the upper one in the list is used (the lower one cannot even be registered). Use the arrow pad to move each station to the outer side of the station, where its platform is, <b style="display:inline">at least 150 m (about 200 m is safer)</b> from the other. The line whose platform you are near is then more likely to be shown. Zoom the map out to check.',
    tip2Line: 'TIPS: To use two or more lines at one station, move each station toward its platform side so they are at least 150 m (about 200 m) apart.',

    addTitle: 'Add station',
    addBack: '‹ Back to stations',
    addLabel: '1. Search by station name in Japanese (e.g. 新宿) or English (e.g. Shinjuku)',
    addPh: 'Station name',
    addGo: 'Search',
    addNeedName: 'Enter a station name.',
    addNoToken: 'No token set. Set one in “Connection (API)”.',
    searching: 'Searching…',
    searchFail: 'Search failed ({err}). Check your connection and token.',
    notFound: '“{q}” was not found. Enter the official station name (e.g. Shinjuku).',
    notFoundEn: '“{q}” was not found by English name. Check the spelling, or search by the Japanese station name (e.g. 新宿).',
    mapCredit: 'Source: Geospatial Information Authority of Japan',
    mapFail: 'Could not load the map. You can still register by coordinates.',
    found: '{n} found. Choose a line (all stations with the same name are listed).',
    noCoord: 'No coordinates (enter manually)',
    distKm: 'About {n} km from here',
    distM: 'About {n} m from here',
    ttChecking: 'Checking the timetable for “{name} ({line})”…',
    ttFail: 'Could not get the timetable ({err}).',
    ttNone: 'No timetable data for this station. Choose a candidate on another line.',
    catWeekday: 'weekdays',
    catSat: 'Saturdays',
    catHol: 'Sundays & holidays',
    catSep: ', ',
    noDirs: 'Could not determine this station\'s directions.',
    missingCal: 'This line cannot be registered. No timetable found for: {cats}.',
    ttOk: 'Timetable confirmed. Review and press “Add this station”.',
    blockDup: 'This station is already registered.',
    blockTie: 'This station cannot be registered.<br>The registered station “{up} ({line})” is within {m} m, and “{up}” would always be used first even when you are near this one, so it would never be used.<br>Open the map and move this station at least 150 m toward its platform side to register it.<br>To change the line, remove the existing station first.',
    choose3: 'This station has 3 or more directions. Choose the two to show.',
    rowTop: 'Top',
    rowBottom: 'Bottom',
    oneDir: 'This station has only one direction. The other row shows “None”.',
    loopHelp: 'On the Yamanote Line: Outer Loop = clockwise (Shinagawa → Shibuya → Shinjuku → Ikebukuro → Ueno → Tokyo); Inner Loop = counterclockwise (Shinagawa → Tokyo → Ueno → Ikebukuro → Shinjuku → Shibuya)',
    coordLabel: 'Coordinates ({src})',
    srcApi: 'API',
    srcManual: 'manual',
    latPh: 'Latitude',
    lonPh: 'Longitude',
    useHere: 'Use my location as the station',
    noGeo: 'Cannot get your location on this screen. Enter the coordinates manually.',
    geoFail: 'Could not get your location. Enter the coordinates manually.',
    coordEmpty: 'Coordinates are empty.',
    addBtn: 'Add this station',
    maxStations: 'You can register up to {n} stations.',

    padTitle: 'Fine-tune position',
    padN: '▲<br>N',
    padW: '◀<br>W',
    padE: 'E<br>▶',
    padS: '▼<br>S',
    padReset: 'Reset to<br>base',
    padStep: 'Step:',
    deltaPrefix: 'From base: ',
    deltaNone: 'unchanged',
    deltaN: 'N {m}m',
    deltaS: 'S {m}m',
    deltaE: 'E {m}m',
    deltaW: 'W {m}m',
    deltaSep: ' · ',
    padLimit: 'You cannot move more than {n} m from the base.',
    padTie: 'Too close (within {n} m) to “{name}”; cannot move.',

    dispTitle: 'Display',
    afterTitle: 'Show the “Then” train',
    afterSub: 'When off, only the next train is shown, large and centered.',
    refreshTitle: 'Timetable & nearest-station refresh',
    refreshLabel: 'Interval',
    refreshOpt: '{n} min',
    gpsTitle: 'Use last position when GPS is unavailable',
    gpsSub: 'When GPS is unavailable (e.g. underground), the nearest station is chosen from your last known position (within 3 hours). The position may be out of date, so it can differ from the station you are actually at. When off, “GPS NG” is shown.',
    refreshNote: 'Refreshes the timetable and nearest station at this interval. The nearest station changes as you move. <b>A shorter interval uses more battery.</b>',
    alertTitle: 'Show imminent trains in red',
    alertLabel: 'Within',
    alertUnit: 'min or less are shown in red',
    alertNote: 'Trains at or below this many minutes are shown in red.',
    bwNote: 'Note: black-and-white watches cannot show red; numbers stay black.',
    fontTitle: 'Font',
    fontHead: 'Change text size on the watch',
    fontBody: '<b>Press and hold</b> the middle button on the right side (SELECT) of the watch to open “Font settings”.',
    fontSteps: 'Use UP / DOWN to pick an item, the middle button to change its size, BACK to save.',
    fontNote: 'Note: on small-screen models, text shrinks automatically if it does not fit.',

    apiTitle: 'Connection (API)',
    apiSub: 'No token yet? See “How to get a token” below.',
    howTitle: 'How to get a token',
    howOwn: 'Tokens are not provided with this app. Please register and get your own.',
    howS1: 'Open the developer site with the link below and read the “Terms and Guidelines”.',
    howS2: 'Apply from “User registration” (free).',
    howS3: 'Wait for the approval email (up to about 2 business days).',
    howS4: 'After approval, log in, find your access token and copy it.',
    howS5: 'Paste it into the “DefaultApplication” field below on this screen.',
    howS6: 'Tap “Test connection”, and if it says OK, tap “Save”.',
    howEnter: 'Enter the token you got in the field below. Without it, timetables will not be shown.',
    howCopy: 'Copy URL',
    howCopied: 'Copied',
    howOpen: 'Open the developer site',
    howWarn: 'Do not show your token to others. This app stores it only on your phone.',
    howNote: 'Registration may be declined if the details are incorrect. The site’s screens may change without notice.',
    tok2026Title: 'For Challenge 2026',
    tok2026Note: 'Used for operators under the Challenge 2026 license (e.g. Odakyu).',
    tokDefTitle: 'For ODPT Center (optional)',
    tokDefNote: 'Used for operators under the standard license (e.g. Tokyo Metro, JR East).',
    tokPhHas: 'Leave empty to keep the current token',
    tokPhNone: 'Not set',
    tokCurrent: 'Current:',
    tokNone: 'Not set',
    tokTest: 'Test connection',
    testNoToken: 'No token entered.',
    testWait: 'Contacting ODPT…',
    testHint: '<br>The token may be wrong or expired, or of the wrong type. This field is for “{n}”.',
    testEmpty: 'Connected, but no data for “{label}”. The license type may be different.',
    testOk: '✓ Valid<br>Got “{title}” ({ms} ms)',
    errParse: 'Could not parse the response',
    errNet: 'Network error',
    errTimeout: 'Timeout',
    errSend: 'Send failed',

    maintTitle: 'Maintenance',
    ccTitle: 'Timetable cache',
    ccBtn: 'Delete timetable cache',
    ccPending: 'The timetable cache will be deleted when you save (tap again to undo)',
    ccUndo: 'Undo delete',
    ioTitle: 'Export / import stations',
    ioNote: 'Keep the exported text yourself in case you change phones or reinstall (tokens are not included).',
    ioEx: 'Export',
    ioIm: 'Import',
    exCopied: 'Copied.',
    exSelect: 'Select and copy the text above.',
    exKeep: '<br>Keep it yourself (tokens are not included).',
    imAsk: 'This replaces your {a} stations with the {b} imported{skip}. Continue?',
    imSkip: ' ({n} skipped as invalid)',
    imNote: 'Replacement is applied when you tap “Save & close”.',
    imOk: 'Replace',
    imNo: 'Cancel',
    imDone: '{n} stations imported. Tap “Save & close” to apply.',

    errItem: 'Item {n}: '
  }
};

/**
 * stations.js が返す日本語の検査メッセージ → 英語（英語表示のときに引く）。
 * stations.js の文言を変えたらここも直す（テストで ja の全文言に訳があることを確認する）。
 */
var ERR_EN = {
  '駅データがありません': 'No station data',
  '駅IDがありません': 'Missing station ID',
  '駅名がありません': 'Missing station name',
  'トークン名称がありません': 'Missing token name',
  '緯度が日本の範囲外です': 'Latitude is outside Japan',
  '経度が日本の範囲外です': 'Longitude is outside Japan',
  '座標の出所が不正です': 'Invalid coordinate source',
  '基準の緯度が日本の範囲外です': 'Base latitude is outside Japan',
  '基準の経度が日本の範囲外です': 'Base longitude is outside Japan',
  '路線名の表示指定が不正です': 'Invalid line-name setting',
  '方面が不正です': 'Invalid directions',
  '方面の指定が不正です': 'Invalid direction setting',
  '方面名が不正です': 'Invalid direction name',
  '方面が 1 つもありません': 'No directions',
  '英語名が不正です': 'Invalid English name',
  '登録駅の形式が不正です': 'Invalid station list format',
  '同じ駅が重複しています': 'Duplicate station',
  'JSON として読み取れません': 'Cannot read as JSON',
  '登録駅のデータが見つかりません': 'No station data found',
  '読み込める駅がありませんでした': 'No importable stations'
};

/**
 * 文言を引く。lang が不明なら ja。キーが無ければ ja、それも無ければキーそのもの。
 * @param {Object} table  { ja: {...}, en: {...} }
 * @param {string} lang   'ja' | 'en'
 * @param {string} key
 * @param {Object} [params] { name: value }（`{name}` を置換する）
 */
function tr(table, lang, key, params) {
  var d = table[lang] || table.ja;
  var s = d[key];
  if (s === undefined) { s = table.ja[key]; }
  if (s === undefined) { return key; }
  if (params) {
    s = s.replace(/\{(\w+)\}/g, function(m, k) { return params[k] !== undefined ? String(params[k]) : m; });
  }
  return s;
}

/**
 * 言語の決め方（3.5.1）。setting が 'ja' / 'en' ならそれ、それ以外（'auto'・不正）は自動:
 * ①時計の言語（例 ja_JP）が ja で始まれば日本語、それ以外は English
 * ②取れなければスマホの言語で同じ判定　③それも取れなければ日本語（既存ユーザーの見た目を変えない）
 * @returns {string} 'ja' | 'en'
 */
function resolveLang(setting, watchLang, navLang) {
  if (setting === 'ja' || setting === 'en') { return setting; }
  var cands = [watchLang, navLang];
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i];
    if (typeof c === 'string' && c.length >= 2) {
      return c.substring(0, 2).toLowerCase() === 'ja' ? 'ja' : 'en';
    }
  }
  return 'ja';
}

/**
 * stations.js の検査メッセージ（日本語）を、lang に合わせて返す。
 * 「N 件目: …」の接頭辞、「登録できるのは最大 N 駅です」、「保存に失敗しました: …」も訳す。
 */
function trErr(table, errEn, lang, msg) {
  if (lang !== 'en') { return msg; }
  msg = String(msg);
  var m = /^(\d+) 件目: (.*)$/.exec(msg);
  if (m) { return tr(table, 'en', 'errItem', { n: m[1] }) + trErr(table, errEn, lang, m[2]); }
  m = /^登録できるのは最大 (\d+) 駅です$/.exec(msg);
  if (m) { return tr(table, 'en', 'maxStations', { n: m[1] }); }
  m = /^保存に失敗しました: (.*)$/.exec(msg);
  if (m) { return 'Save failed: ' + m[1]; }
  return errEn[msg] !== undefined ? errEn[msg] : msg;
}

/** 設定ページ（WebView）に埋め込む i18n のコード（辞書＋関数）。configPage.js が使う */
function pageSource() {
  return 'var STR=' + JSON.stringify(STR).replace(/</g, '\\u003c') + ';' +
         'var ERR_EN=' + JSON.stringify(ERR_EN) + ';\n' +
         String(tr) + '\n' + String(resolveLang) + '\n' + String(trErr) + '\n';
}

module.exports = {
  STR: STR,
  ERR_EN: ERR_EN,
  tr: tr,
  resolveLang: resolveLang,
  trErr: trErr,
  pageSource: pageSource,
  t: function(lang, key, params) { return tr(STR, lang, key, params); }
};
