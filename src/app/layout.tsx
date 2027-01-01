import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import Link from "next/link";
import { fundsNeedingFile, stockListStatus } from "@/services/stockLists";
import { formatDate, priceSource } from "./format";
import { loadPortfolio } from "./loadPortfolio";
import { SideMenu } from "./SideMenu";
import "./globals.css";

const sans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
});
const mono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin", "latin-ext"], weight: ["500"] });

export const metadata: Metadata = {
  title: "My funds",
  description: "A private mutual fund tracker",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="flex min-h-screen flex-col md:flex-row">
        <SideMenu>
          <Suspense>
            <DataDates />
          </Suspense>
        </SideMenu>
        <main className="flex min-w-0 flex-1 flex-col gap-3.5 p-5">{children}</main>
      </body>
    </html>
  );
}

async function DataDates() {
  await connection();
  const { portfolio } = await loadPortfolio();
  if (!portfolio) return null;
  const { holdings, funds, lastRefresh } = portfolio;
  const { asOf } = stockListStatus(holdings, funds, lastRefresh);
  const needed = fundsNeedingFile(holdings, funds, lastRefresh).length;
  return (
    <div className="flex flex-col gap-1 px-3.5 text-[13px] text-muted max-md:ml-auto md:mt-auto">
      <p>Prices: {priceSource(holdings)}</p>
      {asOf && <p>Stock lists: {formatDate(asOf)}</p>}
      {needed > 0 && (
        <Link href="/data" className="text-on-review underline">
          {needed === 1 ? "1 needs a file" : `${needed} need a file`}
        </Link>
      )}
    </div>
  );
}
