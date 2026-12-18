import { Link } from "@void/react";
import { routeUrl } from "void/routes";
import { CARD_IMAGE_DELETION } from "../../../src/card-image";
import { requestCardOcr } from "../../../src/card-ocr-client";
import { cropCardPhoto, loadCardPhoto } from "../../../src/card-photo";
import { useAttachedCardPhoto } from "../../../src/components/AttachedCardImage";
import { CardImageField } from "../../../src/components/CardImageField";
import { ContactFields, type ContactFormData } from "../../../src/components/ContactFields";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import { DraftFormView, FormErrorBoundary, useDraftForm } from "#shared/forms/draft-form.tsx";
import { supportedSocialLinks } from "../../../src/social";
import type { Props } from "./edit.server";

type EditContactFormData = ContactFormData & { cardImage: string };

async function locateCard(image: string) {
  return (await requestCardOcr(image)).corners;
}

function EditContactForm({ id, events, cardImageUrl, initial }: Props) {
  const initialData: EditContactFormData = {
    ...initial,
    socialLinks: supportedSocialLinks(initial.socialLinks),
    cardImage: "",
  };
  const draft = useDraftForm("/contacts/[id]/edit", initialData, { params: { id: String(id) } });
  const { form } = draft;
  const { attached, prepare, recrop, detach } = useAttachedCardPhoto({
    load: loadCardPhoto,
    crop: cropCardPhoto,
    setImage: (image) => form.setData("cardImage", image),
  });

  return (
    <DraftFormView draft={draft} className="form">
      <CardImageField
        src={cardImageUrl}
        alt={`${initial.name} の名刺`}
        image={form.data.cardImage}
        attached={attached}
        error={form.errors.cardImage}
        prepare={prepare}
        locate={locateCard}
        recrop={recrop}
        detach={detach}
        requestDeletion={() => form.setData("cardImage", CARD_IMAGE_DELETION)}
      />
      <ContactFields
        data={form.data}
        errors={form.errors}
        setField={(key, value) => form.setData(key, value as EditContactFormData[typeof key])}
        events={events}
      />
      <div className="form-actions">
        <Link
          href={routeUrl("/contacts/[id]", { params: { id } })}
          className="button"
          onClick={() => {
            detach();
            draft.discard();
          }}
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
