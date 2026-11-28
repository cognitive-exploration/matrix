# 探索マトリクス

様相 S01–S12 × 認知操作 C01–C16 の探索マトリクスを、暗記と全探索のための地図として閲覧する静的サイト。

Cognitive Exploration Lab の仕様を「分厚い参考書」とみなし、そのうち探索マトリクスだけを小さく切り出したもの。

## 使い方

- **地図**：ドラッグで移動、スクロール（またはピンチ）で拡大。セルを選ぶと、様相の中分類と認知操作の自問・下位パターンを組み合わせた問いが出る
- **暗記マップ**：様相の 3×4（Map A）と認知操作の 4×4（Map B）。「ラベルを隠す」で配置を思い出す練習ができる
- キー操作：`/` 検索、`R` ランダムなセル、`M` 表示の切り替え、矢印 セル移動、`Esc` 閉じる、`0` 全体表示、`H` ラベルを隠す
- 開いたセルの数は、この端末のブラウザに記録される（右上の数字をダブルクリックで消去）

## データ

`src/data/catalog.json` は仕様（`cognitive-exploration-lab/spec/catalogs/aspects.md`・`cognitive-operations.md`）から生成する。仕様が正本で、このファイルは手で編集しない。

```bash
pnpm sync   # ../cognitive-exploration-lab/spec から作り直す（別の場所なら引数で spec のパスを渡す）
pnpm test   # 件数（様相12・中分類88・操作16・下位パターン142）を確かめる
```

## 開発

```bash
pnpm install
pnpm dev
pnpm build
```

`main` に push すると GitHub Actions が GitHub Pages に公開する。
