import {
  NavigationContext,
  ParamsContext,
  PublicRouterContext,
  RouterContext,
  SharedContext,
} from "../shims/void-react.tsx";
import { useEffect, useMemo, useSyncExternalStore, type ComponentType } from "react";
import ErrorPage from "../../pages/_error.tsx";
import NotFoundPage from "../../pages/_not-found.tsx";
import Layout from "../../pages/layout.tsx";
import { publicPath } from "../base-path.ts";
import type { Navigator, View } from "../navigator.ts";
import { DemoNotice } from "../DemoNotice/DemoNotice.tsx";

type PageModule = { default: ComponentType<Record<string, unknown>> };

const pages = import.meta.glob<PageModule>("../../pages/**/*.tsx", { eager: true });

const NO_PARAMS = {};
const SHARED_WITHOUT_NOTICES = { r2Notices: [] };

function Page({ result }: Pick<View, "result">) {
  if ("error" in result)
    return result.error.status === 404 ? (
      <NotFoundPage />
    ) : (
      <ErrorPage error={{ ...result.error, id: "", origin: "browser" }} />
    );
  const PageComponent = pages[`../../pages/${result.page.page}.tsx`]?.default;
  return PageComponent ? <PageComponent {...result.page.props} /> : <NotFoundPage />;
}

function pageTitle(result: View["result"]): string {
  const title = "page" in result ? result.page.title : "";
  return title ? `${title} | 名刺管理 デモ` : "名刺管理 デモ";
}

export function DemoApp({
  navigator,
  resetData,
}: {
  navigator: Navigator;
  resetData: () => Promise<void>;
}) {
  const view = useSyncExternalStore(navigator.subscribe, navigator.getView);
  const url = view?.url;
  const routers = useMemo(() => {
    if (!url) return null;
    const siteUrl = new URL(url);
    siteUrl.pathname = publicPath(url.pathname);
    return { app: navigator.routerAt(url), site: navigator.routerAt(siteUrl) };
  }, [navigator, url]);
  const title = view ? pageTitle(view.result) : null;

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  if (!view || !routers) return null;
  const page = "page" in view.result ? view.result.page : null;

  return (
    <PublicRouterContext.Provider value={routers.site}>
      <RouterContext.Provider value={routers.app}>
        <NavigationContext.Provider value={view.navigation}>
          <ParamsContext.Provider value={page?.params ?? NO_PARAMS}>
            <SharedContext.Provider value={page?.shared ?? SHARED_WITHOUT_NOTICES}>
              <DemoNotice resetData={resetData} />
              <Layout>
                <Page result={view.result} />
              </Layout>
            </SharedContext.Provider>
          </ParamsContext.Provider>
        </NavigationContext.Provider>
      </RouterContext.Provider>
    </PublicRouterContext.Provider>
  );
}
