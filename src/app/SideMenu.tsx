import { Suspense, type ReactNode } from "react";
import { ActiveMenuLink, MenuLink } from "./MenuLink";

const LINKS = [
  { href: "/", label: "Net worth" },
  { href: "/portfolio", label: "Zerodha MF portfolio" },
  { href: "/overlap", label: "Overlap" },
  { href: "/expert", label: "Expert" },
  { href: "/data", label: "Data" },
];

export function SideMenu({ children }: { children: ReactNode }) {
  return (
    <nav
      aria-label="Main"
      className="flex flex-wrap items-center gap-1 border-line p-3 max-md:border-b md:w-52 md:flex-col md:flex-nowrap md:items-stretch md:border-r md:py-5 md:sticky md:top-0 md:h-screen md:overflow-y-auto"
    >
      <span className="px-3.5 text-base font-semibold md:pb-3.5">My funds</span>
      {LINKS.map((link) => (
        // The address of a fund page isn't known until it is visited, so highlighting waits for it.
        <Suspense key={link.href} fallback={<MenuLink {...link} />}>
          <ActiveMenuLink {...link} />
        </Suspense>
      ))}
      {children}
    </nav>
  );
}
