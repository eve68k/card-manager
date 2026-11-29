import { Form, Link, useForm } from "@void/react";
import { routeUrl } from "void/routes";
import { ContactFields, type ContactFormData } from "../../../src/components/ContactFields";
import { supportedSocialLinks } from "../../../src/social";
import type { Props } from "./edit.server";

export default function EditContactPage({ id, events, initial }: Props) {
  const initialData: ContactFormData = {
    ...initial,
    socialLinks: supportedSocialLinks(initial.socialLinks),
  };
  const form = useForm("/contacts/[id]/edit", initialData, { params: { id: String(id) } });

  return (
    <>
      <h1>{initial.name} を編集</h1>
      <Form form={form} className="form">
        <ContactFields
          data={form.data}
          errors={form.errors}
          setField={(key, value) => form.setData(key, value)}
          events={events}
        />
        <div className="form-actions">
          <Link href={routeUrl("/contacts/[id]", { params: { id } })} className="button">
            キャンセル
          </Link>
          <button type="submit" className="button primary" disabled={form.pending}>
            保存する
          </button>
        </div>
      </Form>
    </>
  );
}
