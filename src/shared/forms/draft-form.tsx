import "./draft-form.css";
import { Form, isVoidActionError, useForm, type VoidActionError } from "@void/react";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import type { ActionUrl } from "void/routes";

type UseFormOptions<U extends ActionUrl & string> = NonNullable<Parameters<typeof useForm<U>>[2]>;

export function draftKey(url: string, params?: Record<string, string>): string {
  return `draft:${JSON.stringify([url, params ?? {}])}`;
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export function readDraft(key: string): Record<string, unknown> | null {
  try {
    const raw = storage()?.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, data: unknown) {
  try {
    storage()?.setItem(key, JSON.stringify(data));
  } catch {
    return;
  }
}

function removeDraft(key: string) {
  try {
    storage()?.removeItem(key);
  } catch {
    return;
  }
}

function sameShape(value: unknown, reference: unknown): boolean {
  if (Array.isArray(reference)) return Array.isArray(value);
  return typeof value === typeof reference && (value === null) === (reference === null);
}

export function useDraftForm<U extends ActionUrl & string>(
  url: U,
  defaults: Parameters<typeof useForm<U>>[1],
  options?: UseFormOptions<U>,
) {
  const params = (options as { params?: Record<string, string> } | undefined)?.params;
  const key = draftKey(url, params);
  const [restored, setRestored] = useState(false);
  const form = useForm<U>(url, defaults, {
    ...options,
    throwOnError: false,
    onSuccess: async (result?: unknown) => {
      removeDraft(key);
      setRestored(false);
      await (options?.onSuccess as ((result?: unknown) => unknown) | undefined)?.(result);
    },
  } as UseFormOptions<U>);

  const loaded = useRef(false);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      const draft = readDraft(key);
      if (!draft) return;
      const fields = defaults as Record<string, unknown>;
      let applied = false;
      for (const [field, value] of Object.entries(draft)) {
        if (!(field in fields) || !sameShape(value, fields[field])) continue;
        form.setData(field as never, value as never);
        applied = true;
      }
      setRestored(applied);
      return;
    }
    if (form.hasChanges) writeDraft(key, form.data);
    else removeDraft(key);
  }, [form.data, form.hasChanges]);

  const discard = () => {
    removeDraft(key);
    setRestored(false);
    form.reset({ initial: true });
  };

  return { form, restored, discard };
}

type DraftFormModel = {
  form: Parameters<typeof Form>[0]["form"];
  restored: boolean;
  discard: () => void;
};

export function actionErrorMessage(error: VoidActionError): string {
  if (error.status === 401 || error.status === 403)
    return "ログインが切れたか、権限がないため保存できませんでした。入力内容はこの端末に一時保存されています。ページを再読み込みしてから、もう一度送信してください。";
  if (error.status >= 500)
    return "サーバーでエラーが起きたため保存できませんでした。入力内容はそのまま残っています。時間をおいて、もう一度送信してください。";
  return error.message;
}

export function DraftFormView({
  draft,
  className,
  method,
  children,
}: {
  draft: DraftFormModel;
  className?: string;
  method?: "post" | "put" | "patch" | "delete";
  children: ReactNode;
}) {
  return (
    <Form
      form={draft.form}
      method={method}
      className={className}
      renderError={(error) => actionErrorMessage(error)}
    >
      {draft.restored && (
        <div className="form-notice" role="status">
          <p>送信できなかった入力内容を復元しました。</p>
          <button type="button" className="button small" onClick={draft.discard}>
            破棄する
          </button>
        </div>
      )}
      {children}
    </Form>
  );
}

export function usePanelOpenedByDraft(key: string) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (readDraft(key)) setOpen(true);
  }, [key]);
  return [open, setOpen] as const;
}

type BoundaryState = { error: unknown };

export class FormErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error };
  }

  override render() {
    if (this.state.error === null) return this.props.children;
    const message = isVoidActionError(this.state.error)
      ? actionErrorMessage(this.state.error)
      : "通信に失敗したため保存できませんでした。入力内容はこの端末に一時保存されています。通信状況を確かめて、もう一度送信してください。";
    return (
      <div className="form-notice error" role="alert">
        <p>{message}</p>
        <button
          type="button"
          className="button primary small"
          onClick={() => this.setState({ error: null })}
        >
          入力に戻る
        </button>
      </div>
    );
  }
}
