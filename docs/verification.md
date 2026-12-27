# 公開版の検証記録

[地図を開く](https://shiwaku.github.io/chuo-shinkansen-3d/) ｜ [開発手順](../viewer/README.md) ｜ [引き継ぎ](handover.md)

2026年12月27日に [`61a4995`](https://github.com/shiwaku/chuo-shinkansen-3d/commit/61a49958473fcc3d0e318b6f9c98e8fb4aa2fa7c) のアプリを検証しました。Windows の Chrome と Edge、GitHub Actions の Linux 版 Chrome で自動テストが通過しました。スマートフォンの操作はタッチ端末エミュレーションで確認しました。

| 対象 | 結果と記録 |
| --- | --- |
| [PR #8](https://github.com/shiwaku/chuo-shinkansen-3d/pull/8) | スマホ表示、PWA、路線消失の修正。[PR の検証](https://github.com/shiwaku/chuo-shinkansen-3d/actions/runs/52047150761)と[配信](https://github.com/shiwaku/chuo-shinkansen-3d/actions/runs/52047545977)に成功 |
| [PR #9](https://github.com/shiwaku/chuo-shinkansen-3d/pull/9) | 選択地点と全体表示の復元、低い画面の操作部、淡色地図の描画復旧。[PR の検証](https://github.com/shiwaku/chuo-shinkansen-3d/actions/runs/52056955921)と[配信](https://github.com/shiwaku/chuo-shinkansen-3d/actions/runs/52057358664)に成功 |
| 手元の実タイル | 日本域の Mapterhorn と国土地理院の PMTiles を読み込み、Z16、Z14 への切り替え、拡大再生、写真取得失敗後の復帰を確認 |

**未確認の環境**　iPhone・Android 実機での動作とホーム画面への追加、Raspberry Pi での長時間稼働は未検証です。ローカルの実タイル試験では、公開配信元の障害や通信速度、外部フォント・記号の配信状態までは確認できません。

## 再現条件と確認した結果

| 操作 | 修正後の結果 |
| --- | --- |
| [名古屋駅の詳細表示](https://shiwaku.github.io/chuo-shinkansen-3d/#mode=gsi&map=16/35.171/136.882/0/40&km=285.6)を再読み込み | 地図の選択点と縦断面図がともに 285.6 km を示す。従来の `km` を含まない同一座標のリンクでも復元 |
| 途中で再生を止め、ページを開き直す | 選択距離が停止位置と一致 |
| 全体表示を再読み込みし、横画面から縦画面へ変更 | 両端の駅を含む6駅を表示。320×480 では縦断面図を閉じて起動 |
| 768×541、900×565、920×600 で地図を操作 | ナビゲーションのボタンが縦断面図に隠れず、中央をタップできる |
| 縦断面図を速くなぞった直後に凡例を押す | 最初のタップで区間別と赤一色が切り替わる |
| 4モード間を全12通り切り替え、連続操作も行う | 5駅間すべてで路線が見える。高さ30倍から淡色地図に移り、断面へ戻っても設定を維持 |
| 路線用 WebGL の中断を発生させる | 路線の描画が Canvas 2D に移り、地形上に線が残る |
| 淡色地図の WebGL を中断して復帰させる | 白黒の格子が残らず、地図の色と路線が戻る |
| PWA の準備完了後、通信を切ってページを開き直す | 立体・断面・真上が使える。淡色地図のリンクは立体に戻り、再接続でオンライン機能が有効になる |

## 描画をどう判定するか

![タッチ端末の横画面で赤い線が名古屋から品川まで全5区間を結ぶ例](mobile-route.png)

[route-pixels.mjs](../viewer/tests/route-pixels.mjs) は地図部分だけを画像として取得します。駅のマーカー周辺を除き、各駅間の横方向の列のうち、路線色の画素がある列の割合を計算します。**各区間で70%以上**が合格条件です。区間別の表示では桃色と青色の画素がそれぞれ30以上あることも確認します。赤い選択点や縦断面図だけが残る状態は合格しません。全体表示での描画を確認する試験で、線形の測量精度や全画素の連続性を評価するものではありません。

[modes.mjs](../viewer/tests/modes.mjs) の乗算試験では、空のベクトルタイルと標高70 mの平坦な検証用タイルを使います。段彩乗算0%の背景色は RGB（205、220、240）、100%の計算値と実測値はともに RGB（112、165、74）でした。WebGL の復旧後も同じ画素検査を実行します。

## 自動テストを再実行する

Node.js 24 と Chrome がある環境で、リポジトリ直下から実行します。

```sh
cd viewer
npm ci
npm run build
npm test
```

| テスト | 主な確認項目 |
| --- | --- |
| [check-data.mjs](../viewer/scripts/check-data.mjs) | ビルド時に公開用模式線、6駅、標本数、格子の寸法と駅間の補間を検査 |
| [relief.mjs](../viewer/tests/relief.mjs) | Terrarium の標高、段彩・陰影、海岸からの距離 |
| [smoke.mjs](../viewer/tests/smoke.mjs) | 単体 HTML のオフライン起動、駅選択、キー操作、再生、GLB・CSV・GeoJSON・出典の保存 |
| [modes.mjs](../viewer/tests/modes.mjs) | 路線色、乗算結果、モード切り替え、描画復旧、旧 URL と不正なカメラ指定 |
| [mobile.mjs](../viewer/tests/mobile.mjs) | 画面回転、ボタンの重なり、タッチ操作、共有 URL、PWA の適用範囲、オフライン起動と復帰 |

Edge は PowerShell で `viewer/` から実行できます。

```powershell
$env:BROWSER = 'msedge'
npm test
Remove-Item Env:BROWSER
```

## 手元の実タイル試験

[実タイル用のサーバー](../viewer/README.md)を起動し、別の端末ウィンドウで `viewer/` から次を実行します。アーカイブが必要なため、通常の `npm test` と GitHub Actions の対象外です。

```sh
node tests/archives.mjs http://127.0.0.1:4173/
```

[archives.mjs](../viewer/tests/archives.mjs) では、手元のデータで山岳部の Z16 と名古屋駅の Z14 を確認しました。配信データが更新された場合は、取得ズームや原典の変化も調べてください。地図上のズームと標高タイルの取得ズームは異なる場合があります。

## 追加で行った試験

- 画面幅 280〜1,366 px の23通りを点検し、全体表示の駅数と操作部の位置を確認しました。自動テストには主な境界サイズを収録しています。
- ピンチ拡大、回転、縦断面図のドラッグ後、品川から名古屋の 285.6 km まで再生し、終点でも全5区間の路線を確認しました。
- Chrome の新規プロファイルでインストール可否の検査を実行し、エラーがないことを確認しました。オフライン用の8ファイルは HTML、マニフェスト、アイコン4点、JS、CSS で、外部タイルは含まれていませんでした。

画面例の [全体表示](overview.png)、[縦画面の断面](mobile-cut.png)、[横画面の赤い路線](mobile-route.png) は、公開用ビルドをそれぞれ 1,200×800、390×844、844×390 で撮影したものです。
