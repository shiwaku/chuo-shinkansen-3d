# ビューアーの開発

通常の起動、ビルド、テストは[ルートの README](../README.md)を参照してください。

| ファイル | 処理 |
| --- | --- |
| `src/basemap.ts`、`src/pale.json` | 最適化ベクトルタイル、標高タイル、陰影段彩図の生成、注記下への乗算合成 |
| `src/relief.js` | 地形・GLB・標高タイルで共用する段彩と陰影、海岸からの距離による水面の彩色 |
| `src/places.ts` | 地形の標高を使った地名ラベルの投影と衝突判定 |
| `src/main.ts` | MapLibre のカメラ操作、表示モード、駅ラベル、再生と地点選択 |
| `src/route.ts` | 距離から最寄りの標本を選択し、標高を含む座標に変換 |
| `src/mesh.js` | 標高を彩色して通常地形と北側断面の三角形メッシュを作成 |
| `src/terrain.ts` | メッシュを Web Mercator 座標に変換し、WebGL 2 で描画 |
| `src/layers.ts` | deck.gl の PathLayer と ScatterplotLayer で地下の線路も透視表示 |
| `src/screen-route.ts` | タッチ端末と路線用 WebGL の中断時に駅ラベルと同じ投影で路線を描画 |
| `src/profile.ts` | 縦断面図を Canvas で描画し、選択地点を地図と同期 |
| `src/exports.ts`、`src/glb.js` | 路線データ、地形モデル、出典の保存 |
| `scripts/check-data.mjs` | 公開ビルドの前に駅数、標本数、位置、標高格子のサイズを検査 |
| `scripts/standalone.mjs` | 依存ライブラリの権利表記と JS・CSS を HTML に埋め込み |
| `tests/relief.mjs` | Terrarium の標高・段彩・光源の向きと海岸距離を検査 |
| `tests/smoke.mjs` | ブラウザで主要操作、保存データ、オフライン動作を確認 |
| `tests/modes.mjs`、`tests/route-pixels.mjs` | 地図部分の画像で全5区間の桃色・青色の路線と赤一色の路線を検査。段彩の乗算結果を画素値で確認し、4モード間の全12通り、連続操作、30倍での淡色地図との往復、淡色地図のURLから立体への切り替えを試験。外部通信を避けるため背景には平坦な標高タイルと空のベクトルタイルを使用 |
| `tests/mobile.mjs` | タッチ操作、縦横の切り替え、描画の復帰と PWA のオフライン起動を検査 |
| `scripts/worker.js` | 公開ビルドに含めたファイルだけをバージョンごとに保存 |
| `tests/archives.mjs` | ローカルの実タイルを使い、乗算の有無、最大ズームと親タイルへの切り替え、拡大再生、画面サイズ別の駅選択、空中写真の通信失敗からの復帰を検査 |

## データ仕様

`data/model.json` の `route` は品川からの距離（km）、経度、緯度、線路標高（m）、地表標高（m）の順です。`stops` は駅名と距離の組です。`ground_zoom` は各地点の地表標高の抽出ズームです。`data/terrain.json` の `relief` は北西から東へ行優先に並べた2,369列×993行の符号付き16ビット整数（リトルエンディアン、m）を Base64 で格納しています。各地点で利用できる最も高いズームの Terrarium タイルを復号し、地表断面は双線形補間、地形格子は最近傍の画素で取得して整数に丸めています。

GLB の原点は東経138.31度・北緯35.37度の標高0 mで、東が +X、上が +Y、南が +Z です。経度1度を90.87 km、緯度1度を110.95 kmとする局所近似です。線路や駅の大きさと底面の厚みは視認用です。底面を閉じていないため、そのままの3Dプリントには適しません。

## 手元のデータで確認する場合

同じ形式の非公開データを `../data/local.json` に置いた場合のみ、`npm run build:local` で `dist-local/` と `../ChuoLinear-MapLibre-Local.html` を作れます。確認には `node tests/smoke.mjs --local` を使用します。ローカルのタイルを併用する場合は `scripts/serve.py` に `--local` を指定します。このビルドは Pages に配信しません。元資料の利用条件を確認するまで、当該 HTML やそこから出力したファイルの外部共有は避けてください。
