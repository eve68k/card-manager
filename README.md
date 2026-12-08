# 名刺管理

## 解決したいこと

各種技術イベントに参加していると名刺交換やSNSのアカウントをフォローすることがある

しかし、イベントでしか顔を合わせない関係の場合や、もしくは「いつなんの用事でフォローしたっけ・・・」と名刺やアカウントを見てどういう人なのか思い出せないことがある

そこで、名刺やSNSアカウントをイベントや特徴と紐づけて管理することで、どういう人だったかを思い出せるようにする

## 動作環境

スマートフォンでの利用を前提とした画面設計とする

デスクトップ環境でも利用できるが、スマートフォンファーストとすることでレスポンシブデザインへの対応を容易にする

## 技術

Voidフレームワークを利用しCloudflare上にデプロイする

## 手元での開発

[Vite+](https://viteplus.dev/guide/) の `vp` を入れておく。Node は `.node-version`、pnpm は `package.json` の `packageManager` のバージョンを `vp` が用意する。CI も同じコマンドを使う。

```sh
vp install            # 依存を入れる
vp exec void db seed  # 手元の D1 を空にして、架空のデータを入れる
vp dev                # 開発サーバー
vp run verify         # 検査 (lint・型・テスト・マイグレーション)
vp build              # ビルド
```

`vp run` は `package.json` の scripts を、`vp exec` は依存に入っているコマンド (`void` など) を実行する。

## デプロイに必要な GitHub Secrets

Cloudflare のアカウント ID やリソースの ID はリポジトリに書かず、デプロイ時に環境変数で `void.config.ts` に渡す。GitHub Actions では次の Secrets から渡す。足りなければ、デプロイ系のワークフローが最初のステップで名前を示して失敗する。

- `CLOUDFLARE_ACCOUNT_ID`・`CLOUDFLARE_WORKER_NAME`・`CLOUDFLARE_D1_DATABASE_ID`・`CLOUDFLARE_KV_NAMESPACE_ID`・`CLOUDFLARE_R2_BUCKET_NAME`・`CLOUDFLARE_CUSTOM_DOMAIN`
- 既存: `CLOUDFLARE_API_TOKEN`・`CF_ACCESS_CLIENT_ID`・`CF_ACCESS_CLIENT_SECRET`・`CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN`

環境変数が無い手元では、void が手元用とみなす値 (D1・KV の ID `local`、R2 `default`) を使う。`void.lock.json` には、環境変数なしでビルドした ID の無いものをコミットする。
