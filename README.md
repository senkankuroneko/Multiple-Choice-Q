自分用に作ったｎ択問題演習用のサイト。


## フォント工房 (`font-maker/`)

縦線・横線だけの自作フォントを骨組みに分解し、派生フォントを量産するツール

- 使い方：`font-maker/index.html` を Web サーバー経由で開き、自作フォント（.ttf / .otf）を読み込み
- `kaku.js`：分解と組み立て
- `kaku-app.js`：画面、案づくり、書き出し
- `kaku-kanji.json`：縦線・横線・斜め線に組み直した漢字の骨組み（KanjiVG 由来、CC BY-SA 3.0）
- `kaku-parts.js`：漢字のパーツの型（手で設計、約370種）
- `kanji-gen.js`：型を並べて漢字データを作成、すき間と太さの自動調整
- `parts-layout.json`：パーツ名と外枠の一覧（`kanji-gen.js` の入力、git の対象外）
- `kaku-base.json`：最初から表示する骨組み（任意、git の対象外）

### 漢字版 (`kanji.html`)

- `engine.js`：骨格とスタイルからの輪郭作成
- `kana.js`：かなの骨格（新規設計）
- `symbols.js`：約物・記号の骨格
- `app.js`：画面と書き出し
- `base1.json` `base2.json`：[KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel、CC BY-SA 3.0）の変換データ
- ライセンス：変換データと漢字版で書き出したフォントは CC BY-SA 3.0
