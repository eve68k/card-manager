import { useEffect, useRef, useState } from "react";
import { mergeCardOcr, type CardFields } from "../card-ocr";
import {
  CARD_OCR_FAILURE_MESSAGES,
  cardOcrFailureKind,
  type CardOcrFailureKind,
} from "../card-ocr-failure";
import "./CardOcrPanel.css";

export type ReadCard = (file: File) => Promise<CardFields>;

type Status =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "filled"; fields: (keyof CardFields)[] }
  | { kind: "nothing-new" }
  | { kind: "failed"; reason: CardOcrFailureKind };

const FIELD_LABELS: Record<keyof CardFields, string> = {
  name: "名前",
  affiliation: "所属・肩書き",
};

export function CardOcrPanel({
  current,
  setField,
  readCard,
}: {
  current: CardFields;
  setField: (key: keyof CardFields, value: string) => void;
  readCard: ReadCard;
}) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [suggestions, setSuggestions] = useState<Partial<CardFields>>({});
  const latest = useRef({ current, setField });
  latest.current = { current, setField };
  const requestId = useRef(0);

  useEffect(
    () => () => {
      requestId.current += 1;
    },
    [],
  );

  const start = (file: File) => {
    const id = ++requestId.current;
    setStatus({ kind: "reading" });
    setSuggestions({});
    readCard(file).then(
      (read) => {
        if (id !== requestId.current) return;
        const merge = mergeCardOcr(latest.current.current, read);
        const filled = Object.keys(merge.fill) as (keyof CardFields)[];
        for (const key of filled) latest.current.setField(key, merge.fill[key] ?? "");
        setSuggestions(merge.suggestions);
        const suggested = Object.keys(merge.suggestions).length > 0;
        setStatus(
          filled.length > 0 || suggested
            ? { kind: "filled", fields: filled }
            : { kind: "nothing-new" },
        );
      },
      (error: unknown) => {
        if (id === requestId.current)
          setStatus({ kind: "failed", reason: cardOcrFailureKind(error) });
      },
    );
  };

  const accept = (key: keyof CardFields, value: string) => {
    setField(key, value);
    setSuggestions((previous) => ({ ...previous, [key]: undefined }));
  };

  const pendingSuggestions = (
    Object.entries(suggestions) as [keyof CardFields, string | undefined][]
  ).filter((entry): entry is [keyof CardFields, string] => {
    const [key, value] = entry;
    return value !== undefined && value !== current[key].trim();
  });

  return (
    <div className="card-ocr">
      <label className="button">
        {status.kind === "reading" ? "別の名刺で読み直す" : "名刺を撮って読み取る"}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="visually-hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) start(file);
          }}
        />
      </label>
      <p className="hint" role="status">
        {status.kind === "idle" && "読み取りは裏で進むので、待たずに入力を続けられます。"}
        {status.kind === "reading" && (
          <>
            <span className="spinner" aria-hidden="true" />
            名刺を読み取っています。入力はそのまま続けられます。
          </>
        )}
        {status.kind === "filled" &&
          (status.fields.length > 0
            ? `名刺から${status.fields.map((key) => FIELD_LABELS[key]).join("と")}を入力しました。内容を確かめてください。`
            : "名刺から読み取った候補があります。")}
        {status.kind === "nothing-new" && "名刺から新しく入力できる内容はありませんでした。"}
        {status.kind === "failed" && CARD_OCR_FAILURE_MESSAGES[status.reason]}
      </p>
      {pendingSuggestions.map(([key, value]) => (
        <div key={key} className="card-ocr-suggestion">
          <span>
            {FIELD_LABELS[key]}の候補: <strong>{value}</strong>
          </span>
          <button type="button" className="button small" onClick={() => accept(key, value)}>
            置き換える
          </button>
        </div>
      ))}
    </div>
  );
}
