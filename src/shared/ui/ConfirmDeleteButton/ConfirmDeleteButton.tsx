import "./ConfirmDeleteButton.css";
import { useState } from "react";
import { usePendingTask } from "../../forms/pending";
import { PendingButton } from "../PendingButton/PendingButton";

export function ConfirmDeleteButton({
  label,
  onConfirm,
}: {
  label: string;
  onConfirm: () => Promise<void>;
}) {
  const [armed, setArmed] = useState(false);
  const deletion = usePendingTask<"delete">();
  const pending = deletion.isPending("delete");

  if (!armed) {
    return (
      <button type="button" className="button danger-outline" onClick={() => setArmed(true)}>
        {label}
      </button>
    );
  }

  return (
    <div className="confirm-row">
      <button type="button" className="button" onClick={() => setArmed(false)} disabled={pending}>
        やめる
      </button>
      <PendingButton
        type="button"
        className="button danger"
        pending={pending}
        onClick={() => deletion.run("delete", onConfirm)}
      >
        本当に削除する
      </PendingButton>
    </div>
  );
}
