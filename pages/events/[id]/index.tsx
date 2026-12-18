import { action } from "@void/react";
import { ConfirmDeleteButton } from "#shared/ui/ConfirmDeleteButton/ConfirmDeleteButton.tsx";
import { ContactList } from "../../../src/components/ContactList";
import { EventFields } from "../../../src/components/EventFields";
import { formatDateRange } from "../../../src/event-dates";
import type { Props } from "./index.server";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import {
  DraftFormView,
  draftKey,
  FormErrorBoundary,
  useDraftForm,
  usePanelOpenedByDraft,
} from "#shared/forms/draft-form.tsx";

function EditEventForm({ event, onClose }: Pick<Props, "event"> & { onClose: () => void }) {
  const draft = useDraftForm(
    "/events/[id]?update",
    { name: event.name, date: event.date ?? "", endDate: event.endDate ?? "", place: event.place },
    { params: { id: String(event.id) }, onSuccess: onClose },
  );
  const { form } = draft;

  return (
    <DraftFormView draft={draft} className="form panel">
      <EventFields
        idPrefix="edit-event"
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
          保存する
        </PendingButton>
      </div>
    </DraftFormView>
  );
}

export default function EventPage({ event, contacts }: Props) {
  const params = { id: String(event.id) };
  const [editing, setEditing] = usePanelOpenedByDraft(draftKey("/events/[id]?update", params));

  return (
    <article className="detail">
      {editing ? (
        <FormErrorBoundary>
          <EditEventForm event={event} onClose={() => setEditing(false)} />
        </FormErrorBoundary>
      ) : (
        <header className="detail-header">
          <h1>{event.name}</h1>
          <p className="detail-sub">
            {[formatDateRange(event), event.place].filter(Boolean).join(" / ")}
          </p>
          <div className="detail-actions">
            <button type="button" className="button small" onClick={() => setEditing(true)}>
              編集
            </button>
            <ConfirmDeleteButton
              label="削除"
              onConfirm={async () => {
                await action("/events/[id]?delete", { params });
              }}
            />
          </div>
        </header>
      )}

      <section className="detail-section">
        <h2>出会った人 ({contacts.length})</h2>
        {contacts.length === 0 ? (
          <p className="empty">まだ誰もいません。</p>
        ) : (
          <ContactList contacts={contacts} />
        )}
      </section>
    </article>
  );
}
