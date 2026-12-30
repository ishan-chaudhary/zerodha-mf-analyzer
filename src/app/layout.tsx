import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatDate } from "./format";
import { loadPortfolio } from "./loadPortfolio";
import { SideMenu } from "./SideMenu";
import "./globals.css";

const sans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });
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
            <HoldingsDate />
          </Suspense>
        </SideMenu>
        <main className="flex min-w-0 flex-1 flex-col gap-3.5 p-5">{children}</main>
      </body>
    </html>
  );
}

async function HoldingsDate() {
  await connection();
  const { snapshot } = await loadPortfolio();
  if (!snapshot) return null;
  return (
    <p className="px-3.5 text-[13px] text-muted max-md:ml-auto md:mt-auto">
      Holdings from {formatDate(snapshot.asOf)}
    </p>
  );
}
