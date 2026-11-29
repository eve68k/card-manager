# card-manager

名刺や SNS アカウントを、出会ったイベントや特徴と紐づけて管理するアプリ。スマートフォンでの利用を前提に画面を作る。Void で作り、Cloudflare Workers (D1 / KV) にデプロイする。本番もプレビューも Cloudflare Access の内側にある。

オーナーは主にスマートフォンから、Orca 経由でエージェントに開発を任せている。diff を細かく読めない前提で、自分で検証し、短く報告すること。

## 構成

- `pages/` — サーバーレンダリングするページ。データの取得は `*.server.ts` の `loader`
- `routes/` — API ルート
- `src/` — ドメインロジックと DB アクセス (`src/repository.ts`)
- `db/schema.ts` — Drizzle スキーマ。`db/migrations/` は `void db generate` で生成する
- `tests/` — `vite-plus/test` によるテスト

## 完了の定義

作業を終える前に、次のコマンドがすべて通ること。Stop hook (`.claude/hooks/verify-on-stop.sh`) が変更のあるときに自動で実行し、失敗していれば作業を終わらせない。

```sh
pnpm exec vp check            # フォーマットと lint。自動修正は pnpm exec vp check --fix
pnpm exec tsc --noEmit -p .   # 型検査
pnpm exec vp test run         # テスト
pnpm exec void db migrate     # マイグレーションの検査 (ローカルの D1 に適用する)
```

## データベース

- スキーマを変えたら `db/schema.ts` を編集し、`pnpm exec void db generate` でマイグレーションを生成する。SQL を手で書かない
- テーブルや列を消すなど、破壊的なマイグレーションはデプロイで拒否される。意図どおりの場合だけ、ファイルの先頭に `-- void:allow-destructive` を書き、その下にデータを失っても問題ない理由をコメントで残す
- マイグレーションを含む PR は、PR の説明に影響を書く

## コードとテスト

- Void の API を使う前に `node_modules/void/docs/` の該当するドキュメントを読む
- 記述の役割: コードには How、テストコードには What、コミットログには Why、コードコメントには Why not (なぜ別のやり方にしなかったか) を書く
- `it` / `describe` のタイトルは日本語で、期待する振る舞いを書く。関数名だけの `describe` は識別子のままでよい
- ロジックは `src/` の純粋関数に寄せ、`tests/` でテストする
- 画面はスマートフォン幅を基準に作る

## ブランチ・コミット・PR

- `main` には直接 push しない。ブランチ名は `feat/` `fix/` `ci/` `chore/` `docs/` で始める
- コミットメッセージは `feat: 〜する` のように、Conventional Commits の type と日本語の要約で書く。本文には Why を書く
- PR は `.github/pull_request_template.md` に沿って書く。Issue を解決するなら `Closes #番号` を入れる
- 確認していないこと (例: 実機での見た目) は「未確認」と明記する
- PR を作ると、プレビュー環境の URL がボットのコメントで付く

## オーナーとのやりとり

- Issue の受け入れ条件があいまいなら、推測で進めず、選択肢を挙げて短く質問する
- 完了の報告は、PR の URL・プレビューの URL・オーナーに見てほしい点・未確認のことを数行で伝える
- Issue から PR までの一連の流れは `ship` スキル (`.claude/skills/ship/`) に従う

<!--injected-by-void-v1.12.0-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->
