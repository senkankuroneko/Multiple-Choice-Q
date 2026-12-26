自分用に作ったｎ択問題演習用のサイト。


## フォント工房 (`font-maker/`)

日本語フォントを作るエディタ。全体のスタイル(太さ・明朝/ゴシックなど)を決め、一字ずつ骨格や面を直して、OTF で書き出す。
JSON を読み込むので、`font-maker/index.html` は Web サーバー経由(GitHub Pages や `python3 -m http.server`)で開く。

- `kana.js` かなの骨格（新規設計）
- `engine.js` 骨格+スタイルから輪郭を作る / `symbols.js` 約物・記号の骨格 / `app.js` 画面と書き出し
- `base1.json` `base2.json` は [KanjiVG](https://kanjivg.tagaini.net/)(© Ulrich Apel、CC BY-SA 3.0)を変換したもの。このデータと、書き出したフォントには CC BY-SA 3.0 が適用される。
