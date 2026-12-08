# card-manager

名刺や SNS アカウントを、出会ったイベントや特徴と紐づけて管理するアプリ。Void で作り、Cloudflare Workers (D1 / KV) にデプロイする。本番もプレビューも Cloudflare Access の内側にある。

オーナーは主にスマートフォンから、Orca 経由でエージェントに開発を任せている。diff を細かく読めない前提で、自分で検証し、短く報告すること。

## 規約は機械で検査する

規約は lint・テスト・CI で検査している。`vp run verify` が失敗したら、メッセージに従って直す。Stop hook は変更があるときに `vp run verify` を実行し、失敗していれば作業を終わらせない。

検査を通すために lint のルールを外したり、テストを消したりしない。オーナーに同じ指摘を受けたら、まず lint ルール・型・API の形・テストで再発を防げないかを考え、できる場合はそちらで直す。

## 検査できないこと

- Void の API を使う前に `node_modules/void/docs/` の該当するドキュメントを読む
- 画面はスマートフォン幅 (390px 程度) を基準に作る
- 変更の理由と採らなかった案は、コミットメッセージと PR の説明に書く
- PR には、確認していないこと (例: 実機での見た目) を「未確認」と書く
- Issue の受け入れ条件があいまいなら、推測で進めず、選択肢を挙げて短く質問する
- 完了の報告は、PR の URL・プレビューの URL・オーナーに見てほしい点・未確認のことを数行で伝える
- Issue から PR までの一連の流れは `ship` スキル (`.claude/skills/ship/`) に従う

<!--injected-by-void-v1.12.0-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->
