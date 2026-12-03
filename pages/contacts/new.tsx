import { useRef, useState } from "react";
import { readCardWithServer } from "../../src/card-ocr-client";
import { AttachedCardImage } from "../../src/components/AttachedCardImage";
import { CardOcrPanel } from "../../src/components/CardOcrPanel";
import {
  ContactFields,
  emptyContactForm,
  type ContactFormData,
} from "../../src/components/ContactFields";
import { PendingButton } from "../../src/components/PendingButton";
import { DraftFormView, FormErrorBoundary, useDraftForm } from "../../src/draft-form";
import type { Props } from "./new.server";

type NewContactFormData = ContactFormData & { cardImage: string };

const emptyNewContactForm: NewContactFormData = { ...emptyContactForm, cardImage: "" };

function NewContactForm({ events }: Props) {
  const draft = useDraftForm("/contacts/new", emptyNewContactForm);
  const { form } = draft;
  const setData = useRef(form.setData);
  setData.current = form.setData;
  const [readCard] = useState(() =>
    readCardWithServer((image) => setData.current("cardImage", image)),
  );
  const setField = <K extends keyof ContactFormData>(key: K, value: ContactFormData[K]) =>
    form.setData(key, value as NewContactFormData[K]);

  return (
    <DraftFormView draft={draft} className="form">
      <CardOcrPanel
        current={{ name: form.data.name, affiliation: form.data.affiliation }}
        setField={setField}
        readCard={readCard}
      />
      <AttachedCardImage
        image={form.data.cardImage}
        error={form.errors.cardImage}
        detach={() => form.setData("cardImage", "")}
      />
      <ContactFields data={form.data} errors={form.errors} setField={setField} events={events} />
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
