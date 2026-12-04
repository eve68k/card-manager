import { Link, useNavigation, useRouter, useShared } from "@void/react";
import type { ReactNode } from "react";
import { PageLoading } from "../src/components/PageLoading";
import { R2UsageIndicator } from "../src/components/R2UsageIndicator";
import { isLeavingPage } from "../src/navigation";
import "./style.css";

export default function Layout({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const router = useRouter();
  const leaving = isLeavingPage(navigation, router.url.pathname);
  const { r2Notices } = useShared();

  return (
    <div className="app">
      <header className="app-header">
        <Link href="/" className="app-title">
          名刺管理
        </Link>
        <R2UsageIndicator notices={r2Notices} />
        <nav className="app-nav">
          <Link href="/">人物</Link>
          <Link href="/events" activeMatch="prefix">
            イベント
          </Link>
        </nav>
      </header>
      <main className="app-main" aria-busy={leaving || undefined}>
        {leaving && <PageLoading />}
        {children}
      </main>
    </div>
  );
}
