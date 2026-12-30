"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/", label: "Portfolio" },
  { href: "/data", label: "Data" },
];

export function SideMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-1 border-line p-3 max-md:border-b md:w-52 md:flex-col md:flex-nowrap md:items-stretch md:border-r md:py-5">
      <span className="px-3.5 text-base font-semibold md:pb-3.5">My funds</span>
      {LINKS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="flex min-h-11 items-center rounded-md px-3.5 font-medium text-muted hover:text-ink aria-[current=page]:bg-raised aria-[current=page]:font-semibold aria-[current=page]:text-ink"
        >
          {label}
        </Link>
      ))}
      {children}
    </nav>
  );
}
