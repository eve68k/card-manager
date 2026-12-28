import "./DemoNotice.css";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import { usePendingTask } from "#shared/forms/pending.ts";

const REPOSITORY_URL: string = import.meta.env.VITE_REPOSITORY_URL;

export function DemoNotice({ resetData }: { resetData: () => Promise<void> }) {
  const resetting = usePendingTask();
  return (
    <aside className="demo-notice" aria-label="デモについて">
      <details>
        <summary>これはデモです</summary>
        <ul>
          <li>最初から入っている人物とイベントは、すべて架空のものです。</li>
          <li>登録した内容と画像は、このブラウザの中にだけ保存されます。</li>
          <li>名刺の読み取りは、どの写真でも見本の名前と所属を返します。</li>
          <li>SNS のアイコンは、GitHub と unavatar.io から読み込みます。</li>
        </ul>
        <PendingButton
          type="button"
          className="button small"
          pending={resetting.isPending("reset")}
          onClick={() => void resetting.run("reset", resetData)}
        >
          最初の状態に戻す
        </PendingButton>
      </details>
      <a href={`${REPOSITORY_URL}#自分の-cloudflare-にデプロイする`}>自分の環境で使う</a>
    </aside>
  );
}
