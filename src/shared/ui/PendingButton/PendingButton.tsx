import type { ButtonHTMLAttributes } from "react";

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function PendingButton({
  pending,
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { pending: boolean }) {
  return (
    <button {...props} disabled={disabled || pending} aria-busy={pending || undefined}>
      {pending && <Spinner />}
      {children}
    </button>
  );
}
