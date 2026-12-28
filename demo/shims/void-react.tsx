import { Link as VoidLink, RouterContext } from "@void/react";
import { createContext, useContext, type ComponentProps } from "react";
import { publicPath } from "../base-path.ts";

export * from "@void/react";

export type Router = NonNullable<ComponentProps<typeof RouterContext.Provider>["value"]>;

export const PublicRouterContext = createContext<Router | null>(null);

export function Link({ href, ...props }: ComponentProps<typeof VoidLink>) {
  return (
    <RouterContext.Provider value={useContext(PublicRouterContext)}>
      <VoidLink {...props} href={publicPath(href) as typeof href} />
    </RouterContext.Provider>
  );
}
