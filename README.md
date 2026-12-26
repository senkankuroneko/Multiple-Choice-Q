自分用に作ったｎ択問題演習用のサイト。


## フォント工房 (`font-maker/`)

縦線・横線だけの自作フォントを骨組みに分解し、派生フォントを量産するツール

- 使い方：`font-maker/index.html` を Web サーバー経由で開き、自作フォント（.ttf / .otf）を読み込み
- `kaku.js`：分解と組み立て
- `kaku-app.js`：画面、案づくり、書き出し
- `kaku-kanji.json`：縦線・横線・斜め線に分解した漢字の骨組み（2,999字）
- `kanji-cut.js`：漢字データの作成。元フォントの輪郭の直立化・正方形化・線への分解
  - 実行：`node kanji-cut.js <clipper.js> <opentype.js> <851Gkktt_005.ttf>`
- `kaku-base.json`：最初から表示する骨組み（任意、git の対象外）
- 漢字の土台：[851ゴチカクット](https://pm85122.onamae.jp/851Gkktt.html)（8:51:22 pm 作）を変形
  - [利用規約](https://pm85122.onamae.jp/851fontTerm.html)：改造・再配布・商用利用は自由
  - 漢字入りフォントの販売：作者への事前問い合わせが必要
  - 代用の字形：塡→填、剝→剥、頰→頬

### 漢字版 (`kanji.html`)

- `engine.js`：骨格とスタイルからの輪郭作成
- `kana.js`：かなの骨格（新規設計）
- `symbols.js`：約物・記号の骨格
- `app.js`：画面と書き出し
- `base1.json` `base2.json`：[KanjiVG](https://kanjivg.tagaini.net/)（© Ulrich Apel、CC BY-SA 3.0）の変換データ
- ライセンス：変換データと漢字版で書き出したフォントは CC BY-SA 3.0
