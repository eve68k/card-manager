import { Link, useNavigation, useRouter, useShared } from "@void/react";
import { useEffect, useRef, type ReactNode } from "react";
import { BackLink } from "#shared/ui/BackLink/BackLink.tsx";
import { PageLoading } from "#shared/ui/PageLoading/PageLoading.tsx";
import { R2UsageIndicator } from "../src/components/R2UsageIndicator";
import { isLeavingPage, parentPage, rememberPreviousPage } from "#shared/navigation.ts";
import "./style.css";

export default function Layout({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const router = useRouter();
  const leaving = isLeavingPage(navigation, router.url.pathname);
  const { r2Notices } = useShared();
  const parent = parentPage(router.url.pathname);
  const currentPage = router.url.pathname + router.url.search;
  const previousPage = useRef<string | null>(null);

  useEffect(() => {
    rememberPreviousPage(previousPage.current);
    previousPage.current = currentPage;
  }, [currentPage]);

  return (
    <div className="app">
      <header className="app-header">
        {parent ? (
          <BackLink to={parent} />
        ) : (
          <Link href="/" className="app-title">
            名刺管理
          </Link>
        )}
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
