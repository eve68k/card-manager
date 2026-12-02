import { readCardWithServer } from "../../src/card-ocr-client";
import { CardOcrPanel } from "../../src/components/CardOcrPanel";
import { ContactFields, emptyContactForm } from "../../src/components/ContactFields";
import { PendingButton } from "../../src/components/PendingButton";
import { DraftFormView, FormErrorBoundary, useDraftForm } from "../../src/draft-form";
import type { Props } from "./new.server";

function NewContactForm({ events }: Props) {
  const draft = useDraftForm("/contacts/new", emptyContactForm);
  const { form } = draft;

  return (
    <DraftFormView draft={draft} className="form">
      <CardOcrPanel
        current={{ name: form.data.name, affiliation: form.data.affiliation }}
        setField={(key, value) => form.setData(key, value)}
        readCard={readCardWithServer}
      />
      <ContactFields
        data={form.data}
        errors={form.errors}
        setField={(key, value) => form.setData(key, value)}
        events={events}
      />
      <div className="form-actions">
        <PendingButton type="submit" className="button primary" pending={form.pending}>
          登録する
        </PendingButton>
      </div>
    </DraftFormView>
  );
}

export default function NewContactPage(props: Props) {
  return (
    <>
      <h1>人物を追加</h1>
      <FormErrorBoundary>
        <NewContactForm {...props} />
      </FormErrorBoundary>
    </>
  );
}
