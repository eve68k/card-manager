import { useRef, useState } from "react";
import { readCardWithServer } from "../../src/card-ocr-client";
import { cropCardPhoto, loadCardPhoto } from "../../src/card-photo";
import { AttachedCardImage, useAttachedCardPhoto } from "../../src/components/AttachedCardImage";
import { CardOcrPanel } from "../../src/components/CardOcrPanel";
import {
  ContactFields,
  emptyContactForm,
  type ContactFormData,
} from "../../src/components/ContactFields";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import { DraftFormView, FormErrorBoundary, useDraftForm } from "#shared/forms/draft-form.tsx";
import type { Props } from "./new.server";

type NewContactFormData = ContactFormData & { cardImage: string };

const emptyNewContactForm: NewContactFormData = { ...emptyContactForm, cardImage: "" };

function NewContactForm({ events }: Props) {
  const draft = useDraftForm("/contacts/new", emptyNewContactForm);
  const { form } = draft;
  const { attached, prepare, recrop, detach } = useAttachedCardPhoto({
    load: loadCardPhoto,
    crop: cropCardPhoto,
    setImage: (image) => form.setData("cardImage", image),
  });
  const prepareRef = useRef(prepare);
  prepareRef.current = prepare;
  const [readCard] = useState(() => readCardWithServer((file) => prepareRef.current(file)));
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
        attached={attached}
        error={form.errors.cardImage}
        submitVerb="登録"
        detachLabel="画像を外す"
        recrop={recrop}
        detach={detach}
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
