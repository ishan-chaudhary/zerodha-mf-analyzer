"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Props = { href: string; label: string; current?: "page" | "true" };

export function MenuLink({ href, label, current }: Props) {
  return (
    <Link
      href={href}
      aria-current={current}
      className="flex min-h-11 items-center rounded-md px-3.5 font-medium text-muted hover:text-ink aria-[current]:bg-raised aria-[current]:font-semibold aria-[current]:text-ink"
    >
      {label}
    </Link>
  );
}

export function ActiveMenuLink({ href, label }: Props) {
  const pathname = usePathname();
  const isInside = href === "/portfolio" && pathname.startsWith("/funds/"); // fund pages belong to the portfolio
  return <MenuLink href={href} label={label} current={pathname === href ? "page" : isInside ? "true" : undefined} />;
}
