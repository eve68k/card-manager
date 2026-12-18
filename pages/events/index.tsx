import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { Dialog } from "#shared/ui/Dialog/Dialog.tsx";
import { EventFields, emptyEventForm } from "../../src/components/EventFields";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import {
  DraftFormView,
  draftKey,
  FormErrorBoundary,
  useDraftForm,
  usePanelOpenedByDraft,
} from "#shared/forms/draft-form.tsx";
import { formatDateRange } from "../../src/event-dates";
import { isoDateInJapan } from "#shared/format.ts";
import type { Props } from "./index.server";

function NewEventForm({ onClose }: { onClose: () => void }) {
  const draft = useDraftForm(
    "/events",
    { ...emptyEventForm, date: isoDateInJapan(new Date()) },
    { resetOnSuccess: true, onSuccess: onClose },
  );
  const { form } = draft;

  return (
    <DraftFormView draft={draft} className="form">
      <EventFields
        idPrefix="new-event"
        data={form.data}
        errors={form.errors}
        setField={(key, value) => form.setData(key, value)}
      />
      <div className="form-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            draft.discard();
            onClose();
          }}
        >
          キャンセル
        </button>
        <PendingButton type="submit" className="button primary" pending={form.pending}>
          作成する
        </PendingButton>
      </div>
    </DraftFormView>
  );
}

export default function EventsPage({ events }: Props) {
  const [creating, setCreating] = usePanelOpenedByDraft(draftKey("/events"));

  return (
    <>
      <h1>イベント</h1>

      {events.length === 0 ? (
        <p className="empty">まだイベントはありません。</p>
      ) : (
        <ul className="card-list">
          {events.map((event) => (
            <li key={event.id}>
              <Link
                href={routeUrl("/events/[id]", { params: { id: event.id } })}
                className="card"
                prefetch
              >
                <span className="card-title">{event.name}</span>
                <span className="card-meta">
                  {[formatDateRange(event), event.place].filter(Boolean).join(" / ")}
                </span>
                <span className="card-sub">{event.contactCount}人</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        className="fab"
        aria-label="イベントを追加"
        onClick={() => setCreating(true)}
      >
        ＋
      </button>

      {creating && (
        <Dialog title="イベントを追加" onClose={() => setCreating(false)}>
          <FormErrorBoundary>
            <NewEventForm onClose={() => setCreating(false)} />
          </FormErrorBoundary>
        </Dialog>
      )}
    </>
  );
}
