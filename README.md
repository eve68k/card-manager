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

[Vite+](https://viteplus.dev/guide/) の `vp` コマンドを入れておく (`curl -fsSL https://vite.plus | bash`)。環境変数は要らない。

```sh
vp install   # 依存を入れる (パッケージマネージャーは pnpm が選ばれる)
vp dev       # 開発サーバー
vp build     # ビルド
```

環境変数が無いときは、Worker 名 `local`、D1・KV の ID `local`、R2 バケット `default` という手元用の値になる。`void.lock.json` には、この環境変数なしで `vp build` した内容をコミットする (CI が差分を検査する)。

### 初めてデプロイする (手元から)

[Void のデプロイ手順](https://void.cloud/guide/deployment) に沿って、最初の 1 回は手元から `void deploy` する。Void が D1 と KV を作り、マイグレーションを当て、ID を `void.lock.json` に書く。その ID を GitHub Secrets に移し、以後は GitHub Actions がデプロイする。

1. **デプロイの前に Cloudflare Access を掛ける。** このアプリにはログインの仕組みが無い。Cloudflare のダッシュボードの Workers & Pages で「Protect all Workers」をオンにし、まだ無い Worker も含めてアカウントの全 Worker (workers.dev・プレビューの URL・独自ドメイン) を Access の内側に置く。あわせて Zero Trust で Service Token を作り、その Access のポリシーに Service Auth として加える (CI とデプロイ後の確認が使う)
2. R2 バケットを [`cf`](https://developers.cloudflare.com/cf/get-started/) で作る。Void はバケット名を指定すると作らないため、これだけは自分で作る

   ```sh
   npm install --global cf
   cf auth login
   cf r2 buckets create --name <バケット名>
   ```

3. 手元からデプロイする。独自ドメインを使わないなら `CLOUDFLARE_CUSTOM_DOMAIN` と `CF_ACCESS_READINESS_ORIGIN` は設定しない (workers.dev で公開する)

   ```sh
   export CLOUDFLARE_WORKER_NAME=card-manager
   export CLOUDFLARE_R2_BUCKET_NAME=<バケット名>
   export CLOUDFLARE_CUSTOM_DOMAIN=cards.example.com
   export CF_ACCESS_READINESS_ORIGIN=https://cards.example.com
   export CF_ACCESS_CLIENT_ID=<Service Token の Client ID>
   export CF_ACCESS_CLIENT_SECRET=<Service Token の Client Secret>
   vpx void connect --platform cloudflare
   vpx void deploy --platform cloudflare
   ```

4. 作られた ID を、画面に出さずに `void.lock.json` から GitHub Secrets に移す

   ```sh
   id=$(jq -er '.resolved.d1_databases[0].database_id' void.lock.json) && gh secret set CLOUDFLARE_D1_DATABASE_ID --body "$id"
   id=$(jq -er '.resolved.kv_namespaces[0].id' void.lock.json) && gh secret set CLOUDFLARE_KV_NAMESPACE_ID --body "$id"
   id=$(jq -er '.resolved.account_id' void.lock.json) && gh secret set CLOUDFLARE_ACCOUNT_ID --body "$id"
   ```

   `jq` が失敗したら (値が無い)、その Secret はダッシュボードで値を確かめて `gh secret set <名前>` で登録する。アカウント ID は、`void connect` で選んだアカウントのダッシュボードにも出ている

5. `void.lock.json` をコミット済みの ID の無いものに戻す。自分の ID はコミットしない

   ```sh
   git restore void.lock.json
   git status   # 変更が残っていないことを確かめる
   ```

6. R2 の使用量の確認 (Cron) を使うなら、Account Analytics の読み取り権限を持つ API トークンを Worker の Secret に入れる: `vpx void secret put CLOUDFLARE_ANALYTICS_API_TOKEN`

### GitHub Secrets に登録する残りのもの

```sh
gh secret set CLOUDFLARE_API_TOKEN           # デプロイ用の API トークン
gh secret set CLOUDFLARE_WORKER_NAME         # 3 の CLOUDFLARE_WORKER_NAME
gh secret set CLOUDFLARE_R2_BUCKET_NAME      # 2 のバケット名
gh secret set CF_ACCESS_CLIENT_ID            # 1 の Service Token の Client ID
gh secret set CF_ACCESS_CLIENT_SECRET        # 1 の Service Token の Client Secret
gh secret set CLOUDFLARE_CUSTOM_DOMAIN       # 任意。3 の独自ドメイン
```

- デプロイ用の API トークンには、Workers・D1・KV・R2 の編集権限を付ける。独自ドメインを使うなら、そのゾーンの Workers Routes の編集権限も付ける
- `CLOUDFLARE_CUSTOM_DOMAIN` を登録しなければ、独自ドメインを使わず workers.dev で公開する
- デプロイ系のワークフローは、必要な Secret が足りなければ最初のステップで、足りない名前を示して失敗する
- `Keep Cloudflare tokens from expiring` のワークフローは、Service Token の期限を延ばすために `CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN` (Access の Service Token の編集権限) も使う
