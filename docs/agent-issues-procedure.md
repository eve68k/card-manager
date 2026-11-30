# Agent ラベルの Issue を巡回する手順

Orca の Bot (「機能実装」「不具合修正」) が、定期実行のたびに `main` のこのファイルを読んで従う。設定の作り方は [agent-issues.md](agent-issues.md) にある。

automation のプロンプトが、担当する Issue の検索条件を渡す。

- 機能実装: `label:Agent -label:不具合`
- 不具合修正: `label:Agent label:不具合`

## 1. 未着手の Issue を探す

```sh
gh issue list --repo eve68k/card-manager --state open --limit 100 \
  --search '<担当の検索条件> -label:agent:working -label:agent:needs-input -label:agent:pr-open' \
  --json number,title,url
```

0件なら、何もせずに「対象なし」とだけ書いて終える。

## 2. 1件ずつ着手する

見つかった Issue ごとに、次を順に行う。同じ Issue に二重に着手しないよう、ワーカーを起動する前に必ずラベルを付ける。

```sh
gh issue edit <番号> --repo eve68k/card-manager --add-label agent:working
gh issue comment <番号> --repo eve68k/card-manager --body "エージェントが着手しました。"
```

続けて、Issue ごとに新しい worktree でワーカーを起動する。Issue どうしは別の worktree・別のブランチになるため、並列に進めても干渉しない。

```sh
orca orchestration worker-start --repo name:card-manager --worktree new-child \
  --base-branch origin/main --name issue-<番号> --agent claude \
  --task-title "card-manager #<番号>" --spec-file <下の 3 の本文を書いたファイル>
```

## 3. ワーカーに渡す本文

`<番号>` を置き換えて渡す。

```text
eve68k/card-manager の Issue #<番号> を、.claude/skills/ship/ の ship スキルの手順で PR まで進める。マージはしない。

- 着手時の Issue には agent:working ラベルが付いている。完了か停止のときに、下のとおり付け替える
- 受け入れ条件があいまいで判断が必要なら、選択肢を挙げた質問を Issue にコメントし、
  `gh issue edit <番号> --repo eve68k/card-manager --remove-label agent:working --add-label agent:needs-input`
  を実行して止まる。質問の内容を worker_done の本文に書く
- PR を出したら、PR の URL を Issue にコメントし、
  `gh issue edit <番号> --repo eve68k/card-manager --remove-label agent:working --add-label agent:pr-open`
  を実行する。PR の URL・プレビューの URL・オーナーに見てほしい点・未確認のことを worker_done の本文に書く
- 実装を進められない障害 (権限がない、CI が直せない など) で止まるときは、agent:working を外して agent:needs-input を付け、理由を Issue にコメントする
```

## 4. 報告する

ワーカーの worker_done が届いたら、このチャットに Issue ごとに数行で書く。オーナーは Orca の Bot のチャットで結果に気づく。

- PR を出した: PR の URL、プレビューの URL、見てほしい点、未確認のこと
- 質問して止まった: Issue の URL と質問の要約

## 回答を受けて再開する

オーナーは Issue のコメントで回答し、`agent:needs-input` ラベルを外す。次の巡回で未着手として拾われ、2 からやり直す。ワーカーは Issue のコメントを読み、回答を踏まえて進める。
