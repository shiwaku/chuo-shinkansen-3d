# ビューアーの開発

[地図の使い方](../README.md) ｜ [データの出典](../docs/data-sources.md) ｜ [検証手順](../docs/verification.md) ｜ [開発の引き継ぎ](../docs/handover.md)

## 地図と縦断面図の連動

品川からの距離を選択状態として持ち、[route.ts](src/route.ts) の `atKm` で最寄りの標本を取得します。地図と縦断面図は同じ標本から地表・線路の高さを読みます。

```mermaid
flowchart TD
  A["駅・路線・縦断面図の選択"] --> S["main.ts で距離を更新"]
  B["再生と一時停止"] --> S
  U["URL の km"] --> S
  S --> R["route.ts で選択地点を特定"]
  R --> P["profile.ts で縦断面図を更新"]
  R --> M{"表示モード"}
  M -->|立体・断面・真上| T["MapLibre のカスタム地形"]
  T --> D["PC では deck.gl で路線描画"]
  T --> C["タッチ端末では Canvas 2D で路線描画"]
  D -->|路線の WebGL 中断| C
  M -->|淡色地図| G["MapLibre の DEM と路線レイヤー"]
  R -->|詳細を開いたとき| N["周辺の Mapterhorn 最大 Z16"]
  N --> H["約1 km四方の地形格子"]
  H --> V["詳細表示と詳細GLB"]
  M -->|ズーム10以下| L["任意の地質構造線を投影"]
  M -->|比較を選択| Q["東海道新幹線の線形を重ねる"]
```

- **表示切り替え**　淡色地図へ切り替えるときは路線用のオーバーレイを外します。戻るときは破棄済みのレイヤーを再利用せず、選択地点と配色を反映して描き直します。
- **東海道新幹線**　比較のオン・オフは選択距離と独立しています。立体・断面・真上では地質構造線と同じ SVG を使い、淡色地図ではリニアの下に MapLibre の2本の線を重ねます。比較用の地形拡張は全域 GLB には渡しません。
- **WebGL の復旧**　地図本体の描画が中断したら再生を止めます。淡色地図の DEM をスタイル保存前に切り離し、復旧後に現在のモードを再設定します。立体表示で必要なカスタム地形もこの時点で追加します。
- **画面の回転**　再読み込み後も全体表示と手動の拡大を区別します。地図の高さが限られる場合はナビゲーションの位置を変更します。
- **URL**　MapLibre が `map`、アプリが `mode` と `km` を管理します。ドラッグの途中では標本のみを更新し、指を離したときに距離を確定します。無効なカメラ指定は取り除き、全体表示に戻します。

## 地形の彩色

[relief.js](src/relief.js) の `shadeGrid` が、同梱の約125 m格子、詳細地形、淡色地図の標高タイルを共通の手順で彩色します。[USGS の多方向陰影法](https://pubs.usgs.gov/of/1992/of92-422/)と [japan-lakebed-tiles の陸域処理](https://github.com/shiwaku/japan-lakebed-tiles/blob/b48cae96d75c3665252a198fabe919aa5d846faa/viewer/src/colors.js#L40-L92)を参考にしています。

1. 標高の原値から段彩色を選びます。陰影用にだけ5×5の平滑化を行い、間隔が32 mを超える格子では平滑化を弱めます。
2. 近傍と周囲3〜6セル先の傾斜から、北・北西・西・南西の各方向、高度30°の光による明るさを求めます。広い範囲の斜面方位と光源方位の差の正弦を2乗して重み付けします。
3. 周囲との標高差を使って尾根を明るく、谷を暗くします。平坦面では凡例の色を保ち、緩斜面では明暗を強め、急斜面では明暗の変化を抑えます。海の色は従来どおりです。

淡色地図では、同じズームで地図がすでに要求した隣接タイルの縁を8画素分参照します。未取得・欠測の側は使わず、境界処理のための追加通信は行いません。親タイルに遡った場合は元の解像度で彩色してから切り出します。地形用の標高は最近傍で拡大し、色のみを補間します。

タッチ端末で全体を表示するときも傾斜は元の格子で計算し、描画する頂点だけを彩色します。拡大、断面表示、GLB出力では全格子の色を計算して再利用します。陰影は地形の高さ倍率やカメラの向きに依存しません。

## 主なファイル

| ファイル | 処理 |
| --- | --- |
| `src/basemap.ts`、`src/pale.json` | 最適化ベクトルタイル、標高タイル、陰影段彩図の生成、注記下への乗算合成 |
| `src/terrain-tiles.ts` | 最大 Z16 の取得、親タイルへの切り替え、共有キャッシュ、不要な通信の中止 |
| `src/detail-grid.ts` | 周囲9枚の接合、画素中心を基準とした地形格子、概略路線の切り出し |
| `src/detail.ts`、`src/detail-projection.ts` | 詳細地形の操作と正射影。路線と地形は同じ視点・倍率を使用 |
| `src/tokaido.ts` | 東海道新幹線の地表への投影、比較時の視点調整、淡色地図の線レイヤー |
| `src/geology.ts` | 南アルプス周辺の概略線を地形に沿って投影し、断面では路線の北側に制限 |
| `src/relief.js` | 地形・GLB・標高タイルで共用する段彩と陰影、海岸からの距離による水面の彩色 |
| `src/places.ts` | 地形の標高を使った地名ラベルの投影と衝突判定 |
| `src/main.ts` | MapLibre のカメラ操作、表示モード、駅ラベル、再生と地点選択 |
| `src/route.ts` | 距離から最寄りの標本を選択し、標高を含む座標に変換 |
| `src/mesh.js` | 標高を彩色して通常地形と北側断面の三角形メッシュを作成 |
| `src/terrain.ts` | メッシュを Web Mercator 座標に変換し、WebGL 2 で描画 |
| `src/layers.ts` | deck.gl の PathLayer と ScatterplotLayer で地下の線路も透視表示 |
| `src/screen-route.ts` | タッチ端末と路線用 WebGL の中断時に駅ラベルと同じ投影で路線を描画 |
| `src/profile.ts` | 縦断面図と富士山の参考標高に同じ縦軸を使用。路線の Canvas だけで距離を選択 |
| `src/exports.ts`、`src/glb.js` | 路線データ、地形モデル、出典の保存 |
| `scripts/check-data.mjs` | 公開ビルドの前に駅数、標本数、位置、標高格子のサイズを検査 |
| `scripts/standalone.mjs` | 出典の埋め込み、単体 HTML と公開版のサービスワーカー生成 |
| `scripts/worker.js` | 公開ビルドに含めたファイルだけをバージョンごとに保存 |
| [public/manifest.webmanifest](public/manifest.webmanifest) | ホーム画面用の名前、アイコン、起動 URL、適用範囲 |

## ビルドと PWA

Node.js 24 を用意し、`viewer/` で `npm ci` を実行します。

| コマンド | 確認できる内容 |
| --- | --- |
| `npm run dev` | Vite の開発サーバー。サービスワーカーは登録しない |
| `npm run build` | 公開用データの検査、型検査、`dist/` とリポジトリ直下の単体 HTML を生成 |
| `npm run preview` | 生成した配布版を localhost で配信。PWA の登録・更新を確認 |
| `npm run check:terrain` | Node.js のみで縦断面図・富士山の縮尺、4方向陰影、タイルの取得と中止、詳細GLB、構造線、東海道新幹線と追加地形を検査 |
| `npm test` | Chrome を起動してビルド済みの公開版で[自動テスト一式](../docs/verification.md)を実行 |

[standalone.mjs](scripts/standalone.mjs) は公開版の HTML にマニフェストとアイコンを設定し、ビルドで決まったファイル名とバージョンを [worker.js](scripts/worker.js) に埋め込みます。URL は配信先のサブディレクトリを基準に解決します。キャッシュはサイトのスコープとビルド内容ごとに分かれ、更新時に同じスコープの旧版を削除します。

単体 HTML は JS・CSS を内包します。開発サーバー、単体 HTML、ローカルのタイルサーバー、非公開ビルドでは PWA のサービスワーカーを登録しません。WebGL 2 は地形の表示に必要です。

## データ仕様

`../data/model.json` の `route` は品川からの距離（km）、経度、緯度、線路標高（m）、地表標高（m）の順です。`stops` は駅名と距離の組です。`ground_zoom` は各地点の地表標高の抽出ズームです。`../data/terrain.json` の `relief` は北西から東へ行優先に並べた2,369列×993行の符号付き16ビット整数（リトルエンディアン、m）を Base64 で格納しています。各地点で利用できる最も高いズームの Terrarium タイルを復号し、地表断面は双線形補間、地形格子は最近傍の画素で取得して整数に丸めています。

`../data/tokaido.json` の `coordinates` は東海道新幹線の経度・緯度、`stations` は駅名と座標の添字です。`../data/terrain-south.json` は通常格子の直後に追加する192行です。`spans` の各要素は、追加部分の先頭を0とする行優先の開始位置と、通常格子と同じ形式の標高列です。省略した区間には0を入れます。

全域 GLB の原点は東経138.31度・北緯35.37度の標高0 mで、東が +X、上が +Y、南が +Z です。経度1度を90.87 km、緯度1度を110.95 kmとする局所近似です。線路や駅の大きさと底面の厚みは視認用です。底面を閉じていないため、そのままの3Dプリントには適しません。
詳細 GLB では、選択地点に最も近い格子の画素中心を原点とし、Web メルカトルの座標差を原点の緯度で地上距離に換算します。水平1単位は1 kmです。地形の高さは倍率を反映し、真上の視点で保存しても起伏が残ります。断面は概略路線で切り、全域版の約200 m間隔の縦断標高を使って切り口を上書きせず、詳細標高を補間します。

| 詳細 GLB の `extras` | 値 |
| --- | --- |
| `origin_lon`, `origin_lat`, `km_from_shinagawa` | 原点の経緯度と選択地点の距離 |
| `width_m`, `terrain_grid_m`, `vertical_exaggeration` | 四方の幅、格子間隔、高さ倍率 |
| `source_zooms`, `center_zoom` | 実際に使用したズームの一覧と中心タイルのズーム |
| `source_tiles_3x3` | 左上の Z16 タイルの `z, x, y` と、北西から東への行優先で並べた9枚の取得ズーム `levels` |

## 標高データを再生成する場合

通常の開発では再生成を省略できます。再生成は **リポジトリ直下** から Python 3.10 以降で行います。[Mapterhorn の配信方法](https://mapterhorn.com/data-access/)を確認し、日本域の `6-56-25.pmtiles` と、低ズーム用の planet.pmtiles の日本域を抽出した `planet-japan.pmtiles` を `data/archives/` に用意します。

```sh
python -m pip install -r scripts/requirements.txt
python scripts/prepare.py data/archives
python scripts/terrain_max.py data/archives
python scripts/terrain_south.py data/archives
```

[prepare.py](../scripts/prepare.py) は `data/model.json`、[terrain_max.py](../scripts/terrain_max.py) は `data/terrain.json` を更新します。地表標高だけを再取得する場合は `python scripts/profile_max.py data/archives` を使います。出力を変更したら差分と[データの検査項目](scripts/check-data.mjs)を確認してください。

[terrain_south.py](../scripts/terrain_south.py) は通常格子の南端2,369点を再取得し、すべての標高が一致した場合にだけ `data/terrain-south.json` を更新します。東海道新幹線の線形は[国土数値情報の2025年度版](../docs/data-sources.md#東海道新幹線)の全国版ZIPを用意し、次のコマンドで再生成します。ZIPの展開は不要です。

```sh
python scripts/tokaido.py data/archives/N02-25_GML.zip
```

実タイルで詳細地形を検証する場合は、リポジトリ直下で `python scripts/check_detail.py data/archives` を実行します。Python で一時フォルダーに復号した標高を置き、Node.js で5地点の地形と断面の GLB を検査します。ブラウザや地図サーバーを使いません。`--save-examples .` を付けると、検証済みの南アルプス（144.6 km）の詳細地形と北側断面を高さ1倍の GLB で保存できます。同名のファイルがあるときは上書きしません。

## 実タイルをローカルで表示する

公開版をビルドしてから、上記の標高アーカイブと国土地理院の `optimal_bvmap-v1.pmtiles` を指定します。パスは手元の配置に合わせて変更できます。

```sh
python scripts/serve.py data/archives data/archives/optimal_bvmap-v1.pmtiles
```

[ローカル地図](http://127.0.0.1:4173/) ではシステムフォントを使い、外部スプライトを省略します。空中写真には通信が必要です。別の端末ウィンドウで `viewer/` に移動し、`node tests/archives.mjs` を実行します。Vite のプレビューと同じポートを使用する場合は、片方を停止するか `--port` で変更します。

## 非公開の線形を確認する場合

`viewer/` で、公開モデルと同じ形式の非公開データを `../data/local.json` に置いた場合のみ、`npm run build:local` で `dist-local/` と `../ChuoLinear-MapLibre-Local.html` を作れます。確認には `node tests/smoke.mjs --local` を使用します。ローカルのタイルを併用する場合は、リポジトリ直下から `python scripts/serve.py data/archives data/archives/optimal_bvmap-v1.pmtiles --local` を実行します。このビルドは Pages に配信しません。元資料の利用条件を確認するまで、当該 HTML やそこから出力したファイルの外部共有は避けてください。
