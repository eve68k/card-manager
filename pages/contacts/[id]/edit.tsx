import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { ContactFields, type ContactFormData } from "../../../src/components/ContactFields";
import { PendingButton } from "../../../src/components/PendingButton";
import { DraftFormView, FormErrorBoundary, useDraftForm } from "../../../src/draft-form";
import { supportedSocialLinks } from "../../../src/social";
import type { Props } from "./edit.server";

function EditContactForm({ id, events, initial }: Props) {
  const initialData: ContactFormData = {
    ...initial,
    socialLinks: supportedSocialLinks(initial.socialLinks),
  };
  const draft = useDraftForm("/contacts/[id]/edit", initialData, { params: { id: String(id) } });
  const { form } = draft;

  return (
    <DraftFormView draft={draft} className="form">
      <ContactFields
        data={form.data}
        errors={form.errors}
        setField={(key, value) => form.setData(key, value)}
        events={events}
      />
      <div className="form-actions">
        <Link
          href={routeUrl("/contacts/[id]", { params: { id } })}
          className="button"
          onClick={draft.discard}
        >
          キャンセル
        </Link>
        <PendingButton type="submit" className="button primary" pending={form.pending}>
          保存する
        </PendingButton>
      </div>
    </DraftFormView>
  );
}

export default function EditContactPage(props: Props) {
  return (
    <>
      <h1>{props.initial.name} を編集</h1>
      <FormErrorBoundary>
        <EditContactForm {...props} />
      </FormErrorBoundary>
    </>
  );
}
