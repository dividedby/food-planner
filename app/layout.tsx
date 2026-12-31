import type { Metadata, Viewport } from "next";
import { Grandstander, Mali, Nunito_Sans } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const grandstander = Grandstander({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-grandstander",
});
const nunitoSans = Nunito_Sans({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-nunito-sans",
});
const mali = Mali({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-mali",
});

export const metadata: Metadata = {
  title: "Picnic",
  description:
    "A household dinner planner: recipes, the kitchen and the week's dinners.",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  // The Sky color of each theme, so the browser bar runs into the FarmHeader.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#bfd3ff" },
    { media: "(prefers-color-scheme: dark)", color: "#1d2a6e" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${grandstander.variable} ${nunitoSans.variable} ${mali.variable}`}
    >
      <head>
        {/* use-credentials, or the browser fetches it without the sign-in cookie
            and Cloudflare Access answers with a redirect. */}
        <link
          rel="manifest"
          href="/manifest.webmanifest"
          crossOrigin="use-credentials"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
