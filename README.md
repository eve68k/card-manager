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

## 自分の Cloudflare アカウントで動かす (Fork した人向け)

アカウント ID やリソースの ID はリポジトリに書かず、デプロイ時に環境変数で `void.config.ts` に渡す。GitHub Actions では、公開リポジトリのログに値が出ないよう、すべて **Secrets** (Variables ではなく) に登録する。

### 手元で開発する

環境変数は要らない。`pnpm install` のあと `pnpm dev` で動く。環境変数が無いときは、Worker 名 `local`、D1・KV の ID `local`、R2 バケット `default` という手元用の値になる。`void.lock.json` には、この環境変数なしで `pnpm build` した内容をコミットする (CI が差分を検査する)。

### Cloudflare に用意するもの

1. D1 データベース: `pnpm exec wrangler d1 create card-manager-db` を実行し、出力された `database_id` を控える
2. KV namespace: `pnpm exec wrangler kv namespace create card-manager-kv` を実行し、出力された `id` を控える
3. R2 バケットの名前を決める (本番のデプロイで、無ければ作られる)
4. デプロイ用の API トークン: Workers・D1・KV・R2 の編集権限。独自ドメインを使うなら、そのゾーンの Workers Routes の編集権限も付ける
5. Cloudflare Access: このアプリにはログインの仕組みが無いので、公開する URL (独自ドメイン、または workers.dev) とプレビューの URL を Access で保護する。CI がデプロイ後の確認に使う Service Token も作る
6. R2 の使用量の確認 (Cron) を使うなら、Account Analytics の読み取り権限を持つ API トークンを Worker の Secret に入れる: `pnpm exec void secret put CLOUDFLARE_ANALYTICS_API_TOKEN`

### GitHub Secrets に登録するもの

```sh
gh secret set CLOUDFLARE_API_TOKEN           # 4 の API トークン
gh secret set CLOUDFLARE_ACCOUNT_ID          # Cloudflare のアカウント ID
gh secret set CLOUDFLARE_WORKER_NAME         # Worker の名前 (例: card-manager)
gh secret set CLOUDFLARE_D1_DATABASE_ID      # 1 の database_id
gh secret set CLOUDFLARE_KV_NAMESPACE_ID     # 2 の id
gh secret set CLOUDFLARE_R2_BUCKET_NAME      # 3 のバケット名
gh secret set CF_ACCESS_CLIENT_ID            # 5 の Service Token の Client ID
gh secret set CF_ACCESS_CLIENT_SECRET        # 5 の Service Token の Client Secret
gh secret set CLOUDFLARE_CUSTOM_DOMAIN       # 任意。独自ドメイン (例: cards.example.com)
```

- `CLOUDFLARE_CUSTOM_DOMAIN` を登録しなければ、独自ドメインを使わず workers.dev で公開する
- デプロイ系のワークフローは、必要な Secret が足りなければ最初のステップで、足りない名前を示して失敗する
- `Keep Cloudflare tokens from expiring` のワークフローは、Service Token の期限を延ばすために `CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN` (Access の Service Token の編集権限) も使う
