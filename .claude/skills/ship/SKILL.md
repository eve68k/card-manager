---
name: ship
description: GitHub の Issue を実装し、検証して PR を出すまでの手順。「#12 をやって」「この Issue を進めて」「Issue から PR を作って」のように Issue 番号や Issue の内容を渡されたときに使う。
---

# Issue から PR まで

オーナーはスマートフォンから結果だけを見る。途中で確認を求めず最後まで進め、判断が必要な点だけを短く尋ねる。

## 1. Issue を読む

```sh
gh issue view <番号> --comments
```

- 受け入れ条件 (何ができれば完了か) を自分の言葉で箇条書きにする
- 条件があいまいで、実装が大きく変わる分岐がある場合だけ、選択肢を2〜4個に絞って質問する。そうでなければ妥当なほうを選び、PR に書く

## 2. ブランチを切る

Orca の worktree で作業している場合は、すでに専用のブランチにいることがあるので `git status` で確かめる。

```sh
git fetch origin
git switch -c <内容を表す英語の短い名前> origin/main
```

## 3. 実装する

- Void の API は `node_modules/void/docs/` を読んでから使う
- 振る舞いを変えたら `tests/` にテストを足す
- スキーマを変えたら `vp exec void db generate` でマイグレーションを作る

## 4. 検証する

```sh
vp check --fix
vp run verify
vp run e2e
```

`vp run e2e` は、人物の登録・一覧と検索・詳細と編集と、イベントの作成・詳細・編集の通しの操作を、seed のデータを入れた dev サーバーとブラウザで試す。CI でも動く。

画面を変えたら、変えたページをスマートフォン幅 (390px) で撮る。撮るページのパスを引数で渡す。

```sh
vp run screenshot / /contacts/1
```

- プロジェクトを一時ディレクトリに複製し、`db/seed.ts` のデータを入れた dev サーバーで撮る。手元の D1 のデータは使わず、書き換えもしない
- 画像は `.screenshots/` に出る。Read で開いて、崩れ・はみ出し・意図しない表示がないかを確かめ、あれば直して撮り直す
- seed のデータで表せない画面なら、`db/seed.ts` に架空のデータを足す。実在の人のデータは入れない
- 同じ画面に状態ごとの出し分け (エラーの種類、警告の段階、空の状態など) があるなら、状態ごとに撮って PR にコメントで貼る。メニューやダイアログなど操作で開くものは開いた状態も撮る。seed で作れない状態 (KV の値など) は、撮影用の一時コピーにだけ dev 専用のルート (`routes/*.dev.ts`) を足して作り、リポジトリには入れない
- 初めて撮るときに Chromium がないと言われたら `vp exec playwright install chromium` を実行する

確かめられなかったことは PR に「未確認」と書く。

## 5. PR を出す

- コミットメッセージの本文に、変更の理由と採らなかった案を書く
- `git push -u origin <ブランチ名>` してから、`.github/pull_request_template.md` に沿って `gh pr create` する。`Closes #<番号>` を入れる
- PR のタイトルは squash merge のコミットメッセージになる。形式は CI (`Pull request title`) が検査する

## 6. プレビューを確かめる

```sh
gh pr checks <PR番号> --watch
gh pr view <PR番号> --comments   # プレビューの URL はボットのコメントにある
```

画面を変えた PR には、4 で撮ったスクリーンショットをコメントで貼る。push し直して撮り直したら、もう一度実行する。前のスクリーンショットのコメントは消され、置き換わる。

```sh
vp run screenshot:post <PR番号>
```

CI が落ちたら直して push し直す。プレビューは Cloudflare Access の内側にあるため、開けなければ無理に試さず「プレビューは未確認」とする。

## 7. 報告する

スマートフォンで読む前提で、次の内容を数行にまとめる。

- PR の URL とプレビューの URL
- 何を変えたか (1〜2文)
- オーナーに見てほしい点 (例: プレビューで開くページと操作)
- 未確認のこと、判断を委ねたいこと
