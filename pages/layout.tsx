import { Link, useNavigation, useRouter } from "@void/react";
import type { ReactNode } from "react";
import { PageLoading } from "../src/components/PageLoading";
import { isLeavingPage } from "../src/navigation";
import "./style.css";

export default function Layout({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const router = useRouter();
  const leaving = isLeavingPage(navigation, router.url.pathname);

  return (
    <div className="app">
      <header className="app-header">
        <Link href="/" className="app-title">
          名刺管理
        </Link>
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
