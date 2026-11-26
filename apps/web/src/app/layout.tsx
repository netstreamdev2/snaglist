import type { Metadata, Viewport } from "next";
import { Fraunces, Hanken_Grotesk, Martian_Mono } from "next/font/google";
import "./globals.css";

// Display: Fraunces, run in its "soft" cut; the warmth plays against the sharp UI
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  axes: ["SOFT", "WONK", "opsz"],
  style: ["normal", "italic"],
  display: "swap",
});

// Interface: Hanken Grotesk, clear at 12–14px dashboard sizes
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  variable: "--font-hanken",
  display: "swap",
});

// Codes, kilometres and times: Martian Mono, narrowed with its width axis
const martian = Martian_Mono({
  subsets: ["latin"],
  variable: "--font-martian",
  axes: ["wdth"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Snaglist",
    template: "%s · Snaglist",
  },
  description: "Support, field and dev tickets in one place, from the first report to the customer's sign-off.",
  applicationName: "Snaglist",
};

export const viewport: Viewport = {
  themeColor: "#0f2e27",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${hanken.variable} ${martian.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
