#!/bin/sh
# Stop hook: 作業ツリーに変更があればチェック一式を実行し、失敗していればエージェントに直させる。
# 終了コード 2 で stderr の内容がエージェントに渡され、作業が続く。
set -u

input=$(cat)
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
git_dir=$(git rev-parse --absolute-git-dir 2>/dev/null) || exit 0

# 一時的な index に未追跡ファイルも含めて登録し、作業ツリー全体のツリーハッシュを状態とする。
# git status や git diff の出力を比べないのは、未追跡ファイルの中身の変更を検出できないため。
tmp_index=$(mktemp)
trap 'rm -f "$tmp_index"' EXIT
cp "$git_dir/index" "$tmp_index" 2>/dev/null
state=$(GIT_INDEX_FILE=$tmp_index git add -A >/dev/null 2>&1 && GIT_INDEX_FILE=$tmp_index git write-tree) || exit 0

# main と同じ内容 (質問に答えただけのターンなど) では回さない
main_tree=$(git rev-parse -q --verify 'origin/main^{tree}' 2>/dev/null || git rev-parse -q --verify 'main^{tree}' 2>/dev/null)
[ "$state" = "$main_tree" ] && exit 0

passed_file="$git_dir/claude-verify-passed"
[ "$(cat "$passed_file" 2>/dev/null)" = "$state" ] && exit 0

if ! command -v pnpm >/dev/null 2>&1; then
  printf '{"systemMessage":"verify-on-stop: pnpm が見つからないため、チェックを実行していません"}\n'
  exit 0
fi

failures=""
log=$(mktemp)
trap 'rm -f "$tmp_index" "$log"' EXIT
run() {
  if ! "$@" >"$log" 2>&1; then
    failures="$failures
## \$ $*
$(tail -n 40 "$log")
"
  fi
}
run pnpm exec vp check
run pnpm exec tsc --noEmit -p .
run pnpm exec vp test run
run pnpm exec void db migrate

session_id=$(printf '%s' "$input" | jq -r '.session_id // "unknown"' 2>/dev/null || echo unknown)
blocks_file="$git_dir/claude-verify-blocks-$session_id"

if [ -z "$failures" ]; then
  printf '%s\n' "$state" >"$passed_file"
  rm -f "$blocks_file"
  exit 0
fi

# 環境の問題など、エージェントには直せない失敗で終わらなくなるのを防ぐため、止める回数に上限を設ける
blocks=$(($(cat "$blocks_file" 2>/dev/null || echo 0) + 1))
if [ "$blocks" -gt 3 ]; then
  rm -f "$blocks_file"
  printf '{"systemMessage":"verify-on-stop: チェックが3回続けて失敗したため、エージェントを止めずに終了させました。チェックは失敗したままです"}\n'
  exit 0
fi
printf '%s\n' "$blocks" >"$blocks_file"

printf 'チェックが失敗しています。修正してから作業を終えてください。直せない場合は、その理由をオーナーに報告してください。\n%s' "$failures" >&2
exit 2
