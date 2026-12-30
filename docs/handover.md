# 開発の引き継ぎ

[公開地図](https://shiwaku.github.io/chuo-shinkansen-3d/) ｜ [Issues](https://github.com/shiwaku/chuo-shinkansen-3d/issues) ｜ [Pull requests](https://github.com/shiwaku/chuo-shinkansen-3d/pulls) ｜ [検証結果](verification.md)

## 開発を始める前に

縦断面図の富士山は路線外の参考標高です。地表や線路の標本には含めず、[変更前後の比較図](verification.md#富士山の高さ比較)と同じ縦軸を保ちます。

東海道新幹線は[国土数値情報から抽出した比較線](data-sources.md#東海道新幹線)です。表示設定を変えてもリニアの距離・標高と保存範囲が変わらないことを[比較テスト](../viewer/tests/tokaido.mjs)で確認します。

以下は分担案です。担当者は作業範囲、画面案、テスト方法を Issue に記録し、オーナーは出典の確認、PR のレビュー、マージ、公開を担当します。個人の認証情報は共有しません。

| 登録済みの Issue | 最初に確認すること | 関連ファイル |
| --- | --- | --- |
| [#3 富士山の参考表示](https://github.com/shiwaku/chuo-shinkansen-3d/issues/3) | 標高3,776 mの破線と路線の縮尺、狭い画面での6駅の表示 | [profile.ts](../viewer/src/profile.ts)、[places.ts](../viewer/src/places.ts) |
| [#4 糸魚川－静岡構造線と中央構造線](https://github.com/shiwaku/chuo-shinkansen-3d/issues/4) | 地質構造線と活断層の区別、データの縮尺と利用条件 | [geology.ts](../viewer/src/geology.ts)、[地質構造線の出典](data-sources.md#地質構造線) |
| [#13 詳細地形と GLB](https://github.com/shiwaku/chuo-shinkansen-3d/issues/13) | 親タイルを含む取得ズーム、通信失敗、断面と保存範囲 | [detail-grid.ts](../viewer/src/detail-grid.ts)、[detail.ts](../viewer/src/detail.ts) |
| [#5 東海道新幹線との比較](https://github.com/shiwaku/chuo-shinkansen-3d/issues/5) | 線形の出典、リニアとの見分け方、表示の切り替え | [tokaido.ts](../viewer/src/tokaido.ts)、[線形の抽出](../scripts/tokaido.py)、[地形の拡張](../scripts/terrain_south.py) |
| [#6 カレンダー](https://github.com/shiwaku/chuo-shinkansen-3d/issues/6) | 月間・年間の選択と、縦横画面での地図の広さ | [index.html](../viewer/index.html)、[style.css](../viewer/src/style.css) |
| [#7 Raspberry Pi での常時表示](https://github.com/shiwaku/chuo-shinkansen-3d/issues/7) | 実機の WebGL 2、再起動後の視点、通信断と連続稼働 | [main.ts](../viewer/src/main.ts)、[worker.js](../viewer/scripts/worker.js) |

最新の担当者、実装範囲、完了条件は各 Issue を確認してください。

## 手元で起動する

Node.js 24、npm、Git を用意します。地形と GLB の検証は `viewer/` で `npm run check:terrain` を実行します。画面の自動テストには別途 Chrome を使います。自分の GitHub アカウントにフォークした後、次の YOUR_ACCOUNT を置き換えます。

```sh
git clone https://github.com/YOUR_ACCOUNT/chuo-shinkansen-3d.git
cd chuo-shinkansen-3d
git remote add upstream https://github.com/shiwaku/chuo-shinkansen-3d.git
git switch -c feature/fuji-profile
cd viewer
npm ci
npm run dev
```

端末に表示された URL で6駅と縦断面図を確認します。通常の開発には同梱の JSON を使用でき、元の標高アーカイブは不要です。公開データで作業し、参考画像、トレースした線形、ローカル用 HTML や PMTiles はコミットしません。

## 変更時に守りたい動作

- **路線の見え方**　PC の deck.gl、タッチ端末の Canvas 2D、淡色地図の MapLibre で同じ地点・色を表示します。実装箇所は[描画の構成図](../viewer/README.md)を参照してください。
- **地図と縦断面図の一致**　左が名古屋、右が品川です。URL の `km` は品川を起点とし、名古屋が 285.6 km です。選択地点と再生停止地点が再読み込み後にも一致するか確認します。
- **公開範囲**　新しいデータを使うときは、取得元、版、加工方法、再配布条件を[使用データと公開範囲](data-sources.md)に記録してください。独自コードのライセンスと標高格子・GLB の二次配布に関する未確認事項も同資料にあります。

## PR と公開

```mermaid
flowchart TD
  I["Issue に範囲と完了条件を記載"] --> F["フォークで作業・テスト"]
  F --> P["main 宛てに PR を提出"]
  P --> C["Viewer の検証とレビュー"]
  C --> M["main にマージ"]
  M --> A{"公開する変更か"}
  A -->|資料のみ| D["リポジトリで図とリンクを確認"]
  A -->|アプリを更新| B["main でビルド・テスト"]
  B --> G["Pages に viewer/dist を配信"]
  G --> V["公開地図と変更箇所を確認"]
```

1. `viewer/` で `npm run build`、`npm test` を順に実行します。タイル処理の変更時は[実タイルの検証手順](verification.md)も参照します。
2. PR の宛先を `shiwaku/chuo-shinkansen-3d` の `main` にします。目的、変更前後の画像、テスト結果、未確認の環境を記載します。Issue の完了条件を満たしたら本文に `Closes #3` など対象番号を書きます。
3. [Viewer ワークフロー](../.github/workflows/viewer.yml) の結果を確認します。PR と通常の main への push は検証のみです。
4. アプリを公開するときは main の先頭コミットのメッセージを `[deploy]` と半角スペースで始めます。手動で公開する場合は [Viewer](https://github.com/shiwaku/chuo-shinkansen-3d/actions/workflows/viewer.yml) から main を選び、`publish` を有効にして実行します。
5. 配信ジョブの成功後、[初期表示](https://shiwaku.github.io/chuo-shinkansen-3d/)と[名古屋駅の共有リンク](https://shiwaku.github.io/chuo-shinkansen-3d/#mode=3d&km=285.6)を確認します。不具合があれば該当変更を取り消す PR を作成し、検証後に再公開します。

画面や操作を変更した場合は [README](../README.md)、開発手順、検証記録、該当する画像を同じ PR で更新してください。
