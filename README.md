# 名刺管理

## 解決したいこと

各種技術イベントに参加していると名刺交換やSNSのアカウントをフォローすることがある

しかし、イベントでしか顔を合わせない関係の場合や、もしくは「いつなんの用事でフォローしたっけ・・・」と名刺やアカウントを見てどういう人なのか思い出せないことがある

そこで、名刺やSNSアカウントをイベントや特徴と紐づけて管理することで、どういう人だったかを思い出せるようにする

## デモ

https://eve68k.github.io/card-manager/ で、登録もデプロイもせずに試せる。データは架空のもので、登録した内容は開いているブラウザの中にだけ保存される。名刺の文字の読み取りは、どの写真でも見本の結果を返す。

## 動作環境

スマートフォンでの利用を前提とした画面設計とする

デスクトップ環境でも利用できるが、スマートフォンファーストとすることでレスポンシブデザインへの対応を容易にする

## 技術

Voidフレームワークを利用しCloudflare上にデプロイする

## 手元での開発

[Vite+](https://viteplus.dev/guide/) の `vp` を入れておく。Node と pnpm は、このリポジトリが指定するバージョンを `vp` が用意する。Cloudflare のアカウントは要らない。

リポジトリを clone したディレクトリで、依存を入れ、手元のデータベースに架空のデータを入れてから、開発サーバーを起動する。

```sh
vp install
vp exec void db seed
vp dev
```

`vp exec void db seed` は、手元のデータベースを空にしてからデータを入れ直す。

名刺の文字の読み取りは、手元でも Cloudflare の Workers AI を呼び出す。使うときだけ `vp exec void cloudflare login` でログインする。ログインしたアカウントの利用枠を消費する。

| コマンド                   | 内容                                             |
| -------------------------- | ------------------------------------------------ |
| `vp run verify`            | lint・型・テスト・マイグレーションを検査する     |
| `vp run e2e`               | 人物とイベントの登録・検索・編集をブラウザで試す |
| `vp build`                 | ビルドする                                       |
| `vp run demo:dev`          | デモサイトの開発サーバーを起動する               |
| `vp exec void db generate` | `db/schema.ts` の変更からマイグレーションを作る  |

`vp run e2e` は `db/seed.ts` のデータを入れた dev サーバーを一時ディレクトリで起動するので、手元のデータベースは書き換えない。初回は `vp exec playwright install chromium` でブラウザを入れる。

`void.config.ts` を変えたら `vp build` を実行し、更新された `void.lock.json` も一緒にコミットする。CI が両者の食い違いを検査する。

## 自分の Cloudflare にデプロイする

このリポジトリを Fork し、自分の Cloudflare アカウントで動かす手順。初回だけ手元からデプロイし、そのあとは GitHub Actions が、PR ごとのプレビューと、`main` に入った変更の本番へのデプロイを行う。

**このアプリにはログイン機能が無い。** URL を知っている人なら誰でも名刺を読み書きできてしまうので、[Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) でログインを必須にしてから、デプロイする。

`<…>` は自分の値に置き換える。コマンドは bash か zsh で実行する。

### 1. 用意する

- `vp`、[GitHub CLI](https://cli.github.com/) (`gh auth login` でログインしておく)、[jq](https://jqlang.org/)
- Cloudflare のアカウント。ダッシュボードで [Zero Trust](https://developers.cloudflare.com/cloudflare-one/setup/) と [R2](https://developers.cloudflare.com/r2/get-started/) を使えるようにしておく。どちらも無料枠があるが、申し込みの手続きが要る
- 独自ドメインで公開するなら、そのドメインを同じ Cloudflare アカウントに追加しておく。無ければ `workers.dev` の URL で公開する

GitHub でこのリポジトリを Fork し、Fork したほうを clone する。

```sh
git clone https://github.com/<GitHub のユーザー名>/<リポジトリ名>.git
cd <リポジトリ名>
vp install
```

### 2. Cloudflare Access でログインを必須にする

Worker を作る前に、アカウントのすべての Worker を Access で保護する。Cloudflare の文書によれば、これから作る Worker も、その `workers.dev`・プレビュー・独自ドメインの URL も対象になる。

> [!WARNING]
> 同じアカウントで公開中のほかの Worker にも、ログインが必要になる。公開のままにしたい Worker があれば、[個別に除外する](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#make-a-worker-public-when-all-workers-are-protected)か、別のアカウントを使う。

1. ダッシュボードの **Workers & Pages** で、**Protect all Workers** の **Enable Access** を選ぶ。対象は **Previews only** ではなく **All traffic** にし、ログインを許す人を選んで適用する
2. **Zero Trust** > **Access controls** > **Service credentials** > **Service Tokens** で Service Token を作る。デプロイ中に、Void が Access の内側のアプリの起動を確かめるために使う。期間は 1 年にする (無期限にすると、期限を延ばすワークフローが失敗する)。Client Secret は一度しか表示されないので控えておく
3. **Zero Trust** の Access のアプリケーション一覧で、1 で作られたものを編集し、ポリシーを足す。Action は **Service Auth**、Include は 2 の Service Token にする

### 3. デプロイの設定を書く

clone したディレクトリの 1 つ上に `deploy.env` を作る。秘密の値を誤ってコミットしないよう、リポジトリの外に置く。

```sh
CLOUDFLARE_ACCOUNT_ID=<アカウント ID>
CLOUDFLARE_WORKER_NAME=<Worker の名前>
CLOUDFLARE_R2_BUCKET_NAME=<名刺の画像を置く R2 バケットの名前>
CLOUDFLARE_CUSTOM_DOMAIN=<公開するドメイン。例: cards.example.com>
CF_ACCESS_CLIENT_ID=<Service Token の Client ID>
CF_ACCESS_CLIENT_SECRET=<Service Token の Client Secret>
ACCESS_TEAM_DOMAIN=<Access のチームドメイン。例: https://your-team.cloudflareaccess.com>
ACCESS_AUD=<Access アプリケーションの AUD タグ。複数あるならカンマ区切り>
```

- アカウント ID は、ダッシュボードの **Workers & Pages** の **Account Details** にある
- Worker とバケットの名前は、英小文字・数字・ハイフンで決める。まだ使っていない名前にする
- 独自ドメインを使わないなら、`CLOUDFLARE_CUSTOM_DOMAIN` の行を消す
- チームドメインは **Zero Trust** > **Settings** にある。AUD タグは、手順 2 の 1 で作られた Access アプリケーションの画面にある **Application Audience (AUD) Tag**。アプリは届いた Access のトークンをこの 2 つで検証し、合わなければ 401 を返す。Access が外れても名刺を見られないようにするため

### 4. 初回のデプロイをする

設定を読み込む。このあとのコマンドは、最後まで同じターミナルで実行する。

```sh
set -a; . ../deploy.env; set +a
```

独自ドメインを使うときだけ、アプリの起動を確かめるために Service Token を送る先も指定する。

```sh
export CF_ACCESS_READINESS_ORIGIN="https://$CLOUDFLARE_CUSTOM_DOMAIN"
```

R2 バケットを作り、デプロイする。途中で、ブラウザーから Cloudflare にログインする。

```sh
vp exec cf auth login
vp exec cf r2 buckets create --name "$CLOUDFLARE_R2_BUCKET_NAME"
vp exec void connect --platform cloudflare
vp exec void deploy --platform cloudflare
```

D1 データベース (`card-manager-db`) と KV は Void が作り、マイグレーションも適用する。同じ名前の D1 データベースがアカウントにすでにあると、それを使うので注意する。

デプロイが失敗で終わっても、Worker は公開されていることがある。その場合も先に手順 5 を確かめ、表示された原因を直してから `vp exec void deploy --platform cloudflare` をやり直す。

### 5. ログインが必須になっていることを確かめる

名刺を登録する前に、公開された URL をブラウザーのプライベートウィンドウで開き、Access のログイン画面が出ることを確かめる。独自ドメインを使うときは、ダッシュボードで Worker の **Deployments** から開ける `workers.dev` の URL も確かめる。

ログインせずにアプリが表示されたら、ダッシュボードでその Worker を削除し、手順 2 の設定を見直してからデプロイをやり直す。

### 6. R2 の使用量を確認できるようにする (任意)

アプリは R2 の使用量を 1 時間ごとに調べ、無料枠の上限が近づくと警告し、画像の保存を止める。設定しなくても使えるが、使用量を確認できていないという注意が画面に出続け、上限が近づいても保存が止まらない。

[API トークン](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)を **Account Analytics** の **Read** 権限で作り、次のコマンドの入力欄に貼る。

```sh
vp exec void secret put CLOUDFLARE_ANALYTICS_API_TOKEN
```

### 7. GitHub Actions に引き継ぐ

Void が作った D1 と KV の ID は `void.lock.json` に入っている。`deploy.env` に書き足してから、`void.lock.json` を ID の無い元の内容に戻す。ID の入った `void.lock.json` をコミットすると、CI が失敗する。

```sh
jq -r '.resolved | "", "CLOUDFLARE_D1_DATABASE_ID=" + (.d1_databases[] | select(.binding == "DB") | .database_id), "CLOUDFLARE_KV_NAMESPACE_ID=" + (.kv_namespaces[] | select(.binding == "KV") | .id)' void.lock.json >> ../deploy.env
git restore void.lock.json
```

API トークンを 2 つ作り、これも `deploy.env` に書き足す。トークンの対象は、このアカウントと、使うなら独自ドメインのゾーンだけにする。

```sh
CLOUDFLARE_API_TOKEN=<デプロイ用のトークン>
CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN=<Service Token の期限を延ばすトークン>
```

- デプロイ用の権限: Workers の Admin、D1・Workers KV Storage・Workers R2 Storage の Edit。独自ドメインを使うなら、そのゾーンの Workers Routes の Edit も
- 期限を延ばすトークンの権限: Access: Service Tokens の Edit

`deploy.env` の中身を、Fork したリポジトリの Secrets に登録する。

```sh
gh secret set --env-file ../deploy.env --repo <GitHub のユーザー名>/<リポジトリ名>
```

登録できたら、次の 3 つをする。

- Fork したリポジトリの **Actions** タブで、ワークフローを有効にする。**Keep Cloudflare tokens from expiring** が無効のままなら **Enable workflow** を選び、**Run workflow** で一度実行して成功することを確かめる。このワークフローは毎週、Service Token の期限を延ばし、デプロイ用のトークンの期限が 30 日以内に迫ると失敗して知らせる
- `deploy.env` を、パスワードマネージャーなどの安全な場所に移すか、消す。GitHub に登録した Secrets の値は、あとから読み出せない
- ここまで使ったターミナルを閉じる。設定が残ったまま `vp build` を実行すると、`void.lock.json` に自分の ID が入る

このあとは、Fork したリポジトリの中で PR を作るとプレビューの URL が PR にコメントされ、`main` にマージすると本番にデプロイされる。文書だけの変更ではデプロイしない。Secrets が足りないときは、ワークフローが最初のステップで足りない名前を示して失敗する。

## デモサイトを公開する

デモサイトは、このアプリの画面・サーバーの処理・マイグレーションを、そのままブラウザの中で動かす静的サイト。Cloudflare は使わない。アプリは DB・画像の保存・KV を `#backend/*` から import し、`package.json` の `imports` が、本番では `src/shared/backend/` に、デモでは `demo/backend/` につなぐ。デモでは D1 の代わりに [sql.js](https://sql.js.org/) を、R2 の代わりに IndexedDB を使う。

GitHub のリポジトリの **Settings** > **Pages** で **Source** を **GitHub Actions** にし、**Actions** タブの **Demo site** で **Run workflow** を選ぶ。そのあとは、`main` に変更が入るたびに公開し直す。Pages を有効にしていないリポジトリでは、ワークフローは何もしない。

## デプロイした版を前の版に戻す

本番にデプロイした版に問題があったときに、コードと D1 を前の版に戻す手順。コードは Worker の版を切り替えて戻し、D1 は Time Travel で戻す。D1 のマイグレーションは、コードを戻しても戻らない。

### 1. 準備する

Actions タブで **Deploy to Cloudflare** が実行中なら、終わるまで待つ。

手順 7 で安全な場所に移した `deploy.env` を、clone したディレクトリの 1 つ上に置き直して読み込む。このあとのコマンドは、最後まで同じターミナルで実行する。`deploy.env` を消していたら、`CLOUDFLARE_ACCOUNT_ID`・`CLOUDFLARE_WORKER_NAME`・`CLOUDFLARE_D1_DATABASE_ID` の 3 行だけを書いて作り直し、`vp exec cf auth login` でログインする。D1 の ID は、ダッシュボードの D1 の一覧で `card-manager-db` を開くと表示される。

```sh
set -a; . ../deploy.env; set +a
```

初回のデプロイをしたディレクトリでなければ、デプロイ先を Cloudflare に設定する。

```sh
vp exec void connect --platform cloudflare
```

### 2. 版を確かめる

```sh
vp exec void project status
```

Worker の版の一覧と、いま動いている版、記録されているマイグレーションの数が表示される。戻したい版の ID を控える。

### 3. コードを戻す

```sh
vp exec void project rollback <版の ID> --platform cloudflare
```

版の ID は、ほかと区別できる長さの先頭部分でもよい。省略すると、一覧から選べる。選んだ版が 100% の通信を受けるようになり、ルートや独自ドメインなどのトリガーも、その版のときの設定に戻る。戻す版の適用済みマイグレーションが今より少ないときは、差分が表示され、続けるかを聞かれる。

### 4. D1 を戻す

問題の版がマイグレーションを適用していて、前の版のコードが新しいスキーマで動かないときだけ行う。

Actions タブで問題の版をデプロイした **Deploy to Cloudflare** の実行を開き、**Deploy** ステップのログで `Saved a D1 restore point` の行を探す。マイグレーションを適用する前の復元ポイント (bookmark) と、戻すためのコマンドが表示されている。

```sh
vp exec void db restore --bookmark <bookmark> --platform cloudflare
```

復元ポイントが見つからないときは、戻したい時刻を、タイムゾーン付きで指定する。

```sh
vp exec void db restore --timestamp 2026-10-16T09:30:00Z --platform cloudflare
```

> [!WARNING]
> 指定した時点より後に書き込んだデータ (登録・編集した名刺など) は、すべて消える。戻せるのは、Workers Free では 7 日前まで、Workers Paid では 30 日前まで。それより前のマイグレーションは、打ち消すマイグレーションを新しく作って戻す。

戻したあとに、取り消すためのコマンドが表示されるので控えておく。マイグレーションの記録も戻るので、次のデプロイでは、まだ適用していないマイグレーションがもう一度適用される。

### 5. `main` を直す

`main` に次の変更が入ると、その時点の `main` の内容でデプロイし直される。問題の変更を `git revert` で取り消すか、直す PR を作ってマージする。D1 を戻したときは、失敗したマイグレーションを直すか消してからマージする。

終わったら `git restore void.lock.json` で自分の ID を消し、ターミナルを閉じる。

### 100% と 0% の 2 つの版が残ったとき

デプロイ (Actions では **Deploy** ステップのログ) が、100% と 0% の 2 つの版があると言って失敗することがある。動いている版 (100%) がすべての通信を受けているので、アプリは使える。使われていない 0% の版を片付けてから、やり直す。

1. 実行中のデプロイがあれば終わるまで待ち、新しいデプロイをしない。ダッシュボードで、エラーに表示されたアカウントと Worker を選び、**Deployments** を開く
2. **Active Deployment** に、エラーに表示されたのと同じ版と割合が出ていることを確かめる。0% の版が、バージョンのオーバーライドも含めて使われていないときだけ進む
3. 動いている版で **Rollback** を選ぶ ([Cloudflare の文書](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/#rolling-back-from-a-split-deployment))

**Active Deployment** に動いている版だけが出るようになってから、やり直す。まだ 2 つの版があると言われたら、少し待ってからやり直す。シークレットを変えた後だと、Cloudflare が Rollback を受け付けないことがある (エラー `10220`)。
