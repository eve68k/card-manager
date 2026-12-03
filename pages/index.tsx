import { Link, useRouter } from "@void/react";
import { useState } from "react";
import { ContactList } from "../src/components/ContactList";
import { PendingButton } from "../src/components/PendingButton";
import { R2UsageBanner } from "../src/components/R2UsageBanner";
import { usePendingTask } from "../src/pending";
import type { Props } from "./index.server";

export default function ContactsPage({ contacts, tags, search, event, r2Notices }: Props) {
  const router = useRouter();
  const [keyword, setKeyword] = useState(search.q ?? "");
  const filtered = Boolean(search.q || search.tag || search.event);
  const searching = usePendingTask();

  const replaceSearch = (trigger: string, next: { q?: string; tag?: string; event?: number }) => {
    const query: Record<string, string> = {};
    if (next.q) query.q = next.q;
    if (next.tag) query.tag = next.tag;
    if (next.event) query.event = String(next.event);
    void searching.run(trigger, () =>
      router.visit({ pathname: "/", query }, { replace: true, preserveScroll: true }),
    );
  };

  return (
    <>
      <R2UsageBanner notices={r2Notices} />
      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          replaceSearch("search", { ...search, q: keyword.trim() });
        }}
      >
        <input
          type="search"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="名前・所属・メモ・タグ・SNSで検索"
          aria-label="検索キーワード"
          enterKeyHint="search"
        />
        <PendingButton
          type="submit"
          className="button"
          pending={searching.isPending("search")}
          disabled={searching.pendingKey !== null}
        >
          検索
        </PendingButton>
      </form>

      {tags.length > 0 && (
        <div className="chips scroll" aria-label="タグで絞り込む">
          {tags.map((tag) => (
            <PendingButton
              key={tag.name}
              type="button"
              className="chip"
              aria-pressed={search.tag === tag.name}
              pending={searching.isPending(`tag:${tag.name}`)}
              disabled={searching.pendingKey !== null}
              onClick={() =>
                replaceSearch(`tag:${tag.name}`, {
                  ...search,
                  tag: search.tag === tag.name ? undefined : tag.name,
                })
              }
            >
              #{tag.name} <small>{tag.count}</small>
            </PendingButton>
          ))}
        </div>
      )}

      {filtered && (
        <p className="filter-summary">
          {event && <span>イベント: {event.name} </span>}
          {search.tag && <span>タグ: #{search.tag} </span>}
          {search.q && <span>「{search.q}」 </span>}
          {contacts.length}件
          <PendingButton
            type="button"
            className="link-button"
            pending={searching.isPending("clear")}
            disabled={searching.pendingKey !== null}
            onClick={() => {
              setKeyword("");
              replaceSearch("clear", {});
            }}
          >
            条件をクリア
          </PendingButton>
        </p>
      )}

      {contacts.length === 0 ? (
        <p className="empty">
          {filtered ? "該当する人はいません。" : "まだ誰も登録されていません。"}
        </p>
      ) : (
        <ContactList contacts={contacts} />
      )}

      <Link href="/contacts/new" className="fab" aria-label="人物を追加">
        ＋
      </Link>
    </>
  );
}
