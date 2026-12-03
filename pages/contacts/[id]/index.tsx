import { action, Link } from "@void/react";
import { routeUrl } from "void/routes";
import { scaleQuad } from "../../../src/card-crop";
import { requestCardOcr } from "../../../src/card-ocr-client";
import { cropCardPhoto, loadCardPhoto, type CardPhoto } from "../../../src/card-photo";
import { CardImageSection } from "../../../src/components/CardImageSection";
import { R2UsageBanner } from "../../../src/components/R2UsageBanner";
import { ConfirmDeleteButton } from "../../../src/components/ConfirmDeleteButton";
import { usesUnavatar } from "../../../src/avatar";
import { SocialAvatar } from "../../../src/components/SocialAvatar";
import { formatDateRange } from "../../../src/event-dates";
import { displayHandle, socialLabel, socialUrl } from "../../../src/social";
import type { Props } from "./index.server";

async function locateCard(photo: CardPhoto) {
  const { corners } = await requestCardOcr(photo.url);
  return corners ? scaleQuad(corners, photo.size) : null;
}

export default function ContactPage({ contact, r2Notices }: Props) {
  const params = { id: contact.id };
  const actionParams = { id: String(contact.id) };

  return (
    <article className="detail">
      <header className="detail-header">
        <h1>{contact.name}</h1>
        {contact.affiliation && <p className="detail-sub">{contact.affiliation}</p>}
        {contact.tags.length > 0 && (
          <p className="chips">
            {contact.tags.map((tag) => (
              <Link key={tag} href="/" data={{ tag }} className="chip">
                #{tag}
              </Link>
            ))}
          </p>
        )}
      </header>

      <R2UsageBanner notices={r2Notices} />

      <CardImageSection
        src={contact.cardImageUrl}
        alt={`${contact.name} の名刺`}
        load={loadCardPhoto}
        locate={locateCard}
        crop={cropCardPhoto}
        save={(image) =>
          action("/contacts/[id]?saveCardImage", { params: actionParams, data: { image } })
        }
        remove={() => action("/contacts/[id]?deleteCardImage", { params: actionParams })}
      />

      {contact.memo && (
        <section className="detail-section">
          <h2>特徴・メモ</h2>
          <p className="memo">{contact.memo}</p>
        </section>
      )}

      {contact.events.length > 0 && (
        <section className="detail-section">
          <h2>出会ったイベント</h2>
          <ul className="plain-list">
            {contact.events.map((event) => (
              <li key={event.id}>
                <Link href={routeUrl("/events/[id]", { params: { id: event.id } })}>
                  {event.name}
                </Link>
                {event.date && <small> {formatDateRange(event)}</small>}
                {event.place && <small> / {event.place}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {contact.socialLinks.length > 0 && (
        <section className="detail-section">
          <h2>SNS・Web</h2>
          <ul className="plain-list">
            {contact.socialLinks.map((link, index) => {
              const url = socialUrl(link.service, link.handle);
              const text = displayHandle(link.service, link.handle);
              return (
                <li key={index}>
                  <span className="service-label">{socialLabel(link.service)}</span>
                  <SocialAvatar service={link.service} handle={link.handle} />
                  {url ? (
                    <a href={url} target="_blank" rel="noreferrer noopener">
                      {text}
                    </a>
                  ) : (
                    text
                  )}
                </li>
              );
            })}
          </ul>
          {contact.socialLinks.some((link) => usesUnavatar(link.service)) && (
            <UnavatarFreePlanAttribution />
          )}
        </section>
      )}

      <footer className="detail-actions">
        <Link href={routeUrl("/contacts/[id]/edit", { params })} className="button primary">
          編集する
        </Link>
        <ConfirmDeleteButton
          label="削除"
          onConfirm={async () => {
            await action("/contacts/[id]?delete", { params: actionParams });
          }}
        />
      </footer>
    </article>
  );
}

function UnavatarFreePlanAttribution() {
  return (
    <p className="attribution">
      アイコン提供:{" "}
      <a href="https://unavatar.io" target="_blank" rel="noreferrer noopener">
        unavatar.io
      </a>
    </p>
  );
}
