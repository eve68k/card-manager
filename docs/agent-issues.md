# Agent ラベルでエージェントに任せる

Issue に `Agent` ラベルを付けると、オーナーの Mac で動く Orca の Bot が10分以内に拾い、Issue ごとに新しい worktree でワーカーを起動して、`ship` スキルの手順で PR まで進める。マージはしない。

- `不具合` ラベルのない Issue は「機能実装」Bot、`不具合` ラベルの付いた Issue は「不具合修正」Bot が担当する
- Bot がやることは [agent-issues-procedure.md](agent-issues-procedure.md) に書いてある。Bot は実行のたびに `main` のこのファイルを読むため、手順を変えるときは PR でこのファイルを直せばよく、automation を作り直す必要はない
- Mac がスリープしているあいだや Orca が起動していないあいだは動かない。起きたあとの巡回で拾う

## Issue の状態

| ラベル              | 意味                                                                                                     | 付けるのは |
| ------------------- | -------------------------------------------------------------------------------------------------------- | ---------- |
| `Agent`             | エージェントに任せてよい                                                                                 | オーナー   |
| `agent:working`     | 作業中。着手したときに Issue に「着手しました」とコメントする                                            | Bot        |
| `agent:needs-input` | Issue のコメントでオーナーの回答を待っている。回答したらオーナーがこのラベルを外すと、もう一度着手される | ワーカー   |
| `agent:pr-open`     | PR を出した。Issue のコメントに PR の URL がある                                                         | ワーカー   |

## 通知

ワーカーが PR を出すか質問して止まると、Bot がその Bot のチャットに PR の URL や質問を書く。オーナーは Orca の Bot のチャットで気づく。PR は `Closes #<番号>` で Issue にリンクされる。

Bot は GitHub をオーナーとして操作するため、Issue のコメントや PR では GitHub の通知は届かない。

## 設定を作り直す

ラベルと automation はリポジトリの外にあるため、消えたら次の手順で作り直す。Bot (「機能実装」「不具合修正」) そのものは Orca の画面でオーナーが作る。

### ラベル

```sh
gh label create Agent --repo eve68k/card-manager --color 5319e7 --description "エージェントが担当する" --force
gh label create agent:working --repo eve68k/card-manager --color fbca04 --description "エージェントが作業中" --force
gh label create agent:needs-input --repo eve68k/card-manager --color d93f0b --description "エージェントがオーナーの回答を待っている。回答したらこのラベルを外す" --force
gh label create agent:pr-open --repo eve68k/card-manager --color 0e8a16 --description "エージェントが PR を出した" --force
```

### automation

```sh
orca automations create --bot 機能実装 --name "card-manager の Agent ラベルの Issue に着手" \
  --trigger "*/10 * * * *" --runs-in new --results-to chat \
  --prompt "gh api -H 'Accept: application/vnd.github.raw' repos/eve68k/card-manager/contents/docs/agent-issues-procedure.md で手順を読み、それに従う。担当する Issue の検索条件は 'label:Agent -label:不具合'。"

orca automations create --bot 不具合修正 --name "card-manager の Agent ラベルの不具合に着手" \
  --trigger "*/10 * * * *" --runs-in new --results-to chat \
  --prompt "gh api -H 'Accept: application/vnd.github.raw' repos/eve68k/card-manager/contents/docs/agent-issues-procedure.md で手順を読み、それに従う。担当する Issue の検索条件は 'label:Agent label:不具合'。"
```

作り直す前に `orca automations list` で同じ名前のものがないかを確かめ、あれば `orca automations remove <ID>` で消す。

### 動作を確かめる

```sh
orca automations list
orca automations run <ID>
orca automations runs --id <ID>
```

`orca automations run` は次の定期実行を待たずに1回動かす。
