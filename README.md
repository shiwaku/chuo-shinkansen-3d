# リニア中央新幹線 3D地形図

[3D地形図を開く](https://shiwaku.github.io/chuo-shinkansen-3d/)　｜　[陰影段彩図と淡色地図を重ねて見る](https://shiwaku.github.io/chuo-shinkansen-3d/#mode=gsi)

品川から名古屋までの6駅と南アルプスの高低差を、立体地図と縦断面図でたどる非公式のウェブ地図です。MapLibre GL JS のカスタムレイヤーで地形を描き、deck.gl で線路と選択地点を重ねています。タッチ端末の立体・断面・真上では、駅名と同じ座標変換で路線を Canvas 2D に描き、追加の WebGL コンテキストを使いません。

![品川から名古屋までの地形と縦断面図](docs/overview.png)

**公開モデルの線形は6駅の概略位置を結んだ模式線です。** 距離と線路標高も表示用の概算です。計画線の特定、トンネルの境界や土かぶりの算出、設計・施工には使えません。中間4駅は仮称です。

## スマートフォンで使う

[公開地図](https://shiwaku.github.io/chuo-shinkansen-3d/) を開き、端末の共有メニューやブラウザメニューから「ホーム画面に追加」または「アプリをインストール」を選べます。インストールせずにブラウザでも利用できます。

- 駅をタップするか縦断面図を指でなぞると地点を選べます。2本指で拡大・縮小、回転、傾斜を調整できます。
- 「縦断面図」をタップすると折りたたみ・展開を切り替えます。高さの限られた横画面では、最初は地図を広く表示します。
- 「データ」の中に「オフライン起動の準備ができました」と表示されたら、次回から通信がなくても立体・断面・真上と縦断面図を使えます。サイトデータを削除した場合などは再度オンラインで開いてください。
- 公開版の淡色地図・最高解像度・空中写真は通信が必要です。外部タイルはアプリのオフライン保存対象に含みません。通信が切れた状態で淡色地図のリンクを開くと、立体の全体表示に戻ります。

## 使い方

起動時は「立体」で全区間を表示します。左上のボタンで「断面」「真上」「淡色地図」に切り替えられます。

地図を動かすと URL の末尾が `#map=ズーム/緯度/経度/方位角/傾斜角&mode=表示モード` の形式で更新されます。方位角と傾斜角が 0 の場合は省略されることがあります。URL を開き直すと、その視点と表示モード（`3d`、`cut`、`top`、`gsi`）が復元されます。駅や縦断面図で地点を選択したときや再生を止めたときは、品川からの距離も URL に記録されます。例えば [名古屋駅を選択した全体図](https://shiwaku.github.io/chuo-shinkansen-3d/#mode=3d&km=285.6) を開くと、縦断面図も名古屋駅を示します。

- 「断面」は路線の南側の地形を取り除きます。「南アルプス」で山岳部を拡大できます。
- ドラッグで移動、右ドラッグで回転と傾斜、ホイールで拡大・縮小します。高さの強調は1〜30倍です。
- 駅、路線、縦断面図を選ぶと距離・標高と地図のマーカーが連動します。縦断面図は左が名古屋、右が品川です。← は名古屋方面、→ は品川方面、Home は品川、End は名古屋に移動します。
- 路線は概算の線路標高が地表以上で桃色、地表未満で青色です。実際のトンネル位置を示すものではありません。縦断面図の凡例を押すと地図と断面図を赤一色に切り替えられます。
- 「真上」では高さによる見かけのずれを取り除き、段彩と陰影で起伏を表示します。「立体」「真上」に山脈、富士山、都県、湾の名前を表示します。狭い画面やラベルが重なる場所では駅名を優先します。海の濃淡は海岸からの距離による演出で、深さは表していません。
- 再生ボタンで品川から進みます。途中の地点を選んだ場合や「最高解像度」で拡大した場合は、その地点から再生します。淡色地図では拡大時に再生速度を落とし、タイルの読み込み負荷を抑えます。
- 「保存」から GLB、CSV、GeoJSON、出典情報を取得できます。GLB には選択した地形と高さ倍率を反映します。
- 「淡色地図」は国土地理院の最適化ベクトルタイルに、Mapterhorn の標高から作った陰影段彩図を乗算します。低地は黄緑、山地は黄土色、高峰は淡いクリーム色で、北西からの光で起伏を表現しています。「段彩乗算」で濃さを調整できます。地名・記号・路線を乗算の上に配置します。空中写真はズーム14以上で表示します。
- 「最高解像度」で選択した地点を Z16 に拡大します。左下には中心で読み込んだ標高タイルのズームを表示します。未整備の区画は親タイルを使用します。

### 標高の解像度

対象地域の Mapterhorn アーカイブは最大 Z16 です。北緯35度付近で1画素は約1 mに相当します。これはタイルの画素間隔で、測量精度を表す数値ではありません。

| 表示 | 使用データ |
| --- | --- |
| 淡色地図 | 表示範囲に合わせて取得し、詳細表示では最大 Z16 を使用 |
| 縦断面図 | 約200 m間隔の1,431地点で最高ズームを検索。公開モデルでは1,356地点が Z16、75地点が Z14 |
| 立体・断面・真上・GLB | 各格子点で最高ズームから抽出し、約125 m間隔の2,369×993格子として保存。タッチ端末の全体表示（Z8未満）は縦横1点おきに描画。拡大時とGLBは元の格子を使用 |

## 起動とビルド

Node.js 24 と npm を使用します。公開用の加工データを同梱しているため通常のビルドに Python や外部の地図サービスは不要です。

```sh
cd viewer
npm ci
npm run dev
```

```sh
npm run build
npm test
npm run preview
```

PWA の確認にはビルド後の `npm run preview`（localhost）または HTTPS の公開サイトを使います。開発サーバー、単体 HTML、ローカル PMTiles 用のサーバーではサービスワーカーを登録しません。

ビルドすると静的サイト `viewer/dist/` と、単体で開ける `ChuoLinear-MapLibre.html` が生成されます。WebGL 2 の使える Chrome または Edge で単体 HTML を開くと、淡色地図と最高解像度以外の機能をオフラインで利用できます。テストはインストール済みの Chrome を使用します。環境変数 `BROWSER=msedge` で Edge に変更できます。

## ディレクトリ

| パス | 役割 |
| --- | --- |
| [viewer/](viewer/) | TypeScript、Vite、描画処理、UI、ブラウザテスト |
| [data/model.json](data/model.json) | 公開用の模式線、駅データ、縦断面の地表標高と使用ズーム |
| [data/terrain.json](data/terrain.json) | 立体表示とGLB用の標高格子 |
| [scripts/](scripts/) | 地形と模式線の再生成 |
| [docs/data-sources.md](docs/data-sources.md) | 出典、利用条件、公開範囲と精度上の注意 |
| [.github/workflows/viewer.yml](.github/workflows/viewer.yml) | ビルド検証と手動の Pages 配信 |

## GitHub Pages

リポジトリの Settings → Pages で GitHub Actions を選択します。Actions → Viewer → Run workflow で main ブランチを選び、公開のチェックを付けて実行すると `viewer/dist/` を配信します。main への push でも、先頭コミットのメッセージが `[deploy] `（末尾に半角スペース）で始まる場合は公開します。それ以外の push とプルリクエストは検証のみです。[GitHub Pages のワークフロー](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)を参照してください。

## データの再生成

リポジトリ直下から Python 3.10 以降で実行します。

```sh
python -m pip install -r scripts/requirements.txt
python scripts/prepare.py data/archives
python scripts/terrain_max.py data/archives
```

事前に [Mapterhorn の配信方法](https://mapterhorn.com/data-access/)を参照し、対象領域の `6-56-25.pmtiles` と、Z0〜12 の日本域を含む `planet-japan.pmtiles` を `data/archives/` に置きます。後者は planet.pmtiles の地域抽出です。再生成には大容量のアーカイブを読み込むため時間がかかります。通常のビルドでは同梱の JSON をそのまま使用します。

## ローカル PMTiles による表示

標高の2ファイルと国土地理院の `optimal_bvmap-v1.pmtiles` が手元にある場合は、ビルド後に次のコマンドで外部通信なしに淡色地図と陰影を確認できます。引数のパスは任意です。空中写真には通信が必要です。

```sh
python scripts/serve.py data/archives data/archives/optimal_bvmap-v1.pmtiles
```

[ローカル地図](http://127.0.0.1:4173/) を開きます。ローカル配信はシステムフォントを利用し、外部スプライトのアイコンを省きます。実タイル検証はサーバー起動中に `viewer/` から `node tests/archives.mjs` を実行します。

## 出典と利用条件

地形は [Mapterhorn Terrain と各原典](https://mapterhorn.com/attribution/)を加工しました。オンライン背景図は[国土地理院](https://maps.gsi.go.jp/development/ichiran.html)の地理院タイルを使用します。線路標高は[ＪＲ東海](https://jr-central.co.jp/)の工事実施計画にある線路縦断面図を参考にしています。詳しくは[使用データと公開範囲](docs/data-sources.md)を確認してください。

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

淡色地図と乗算合成は [maplibre-multiply-blend-demo](https://github.com/shiwaku/maplibre-multiply-blend-demo) のスタイルと実装を参考にしました。[MIT ライセンス](docs/maplibre-multiply-blend-demo-LICENSE.txt)を同梱しています。

画面構成は [npa-traffic-accident-converter の viewer](https://github.com/shiwaku/npa-traffic-accident-converter/tree/main/viewer) を参考にしました。依存ライブラリのライセンスは配布ビルドの「データと出典」と `dist/licenses.md` に収録されます。各データの利用条件は個別に適用されます。
