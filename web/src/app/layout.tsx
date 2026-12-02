import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", weight: ["400", "500", "600"] });
const space = Space_Grotesk({ subsets: ["latin"], variable: "--font-space", weight: ["700"] });
const jb = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jb", weight: ["400"] });

export const metadata: Metadata = {
  title: "prefill_",
  description: "A private workspace for your CVs, cover letters and answers.",
  other: { "prefill-app": "1" }, // lets the extension recognise this site
};

const themeScript = `try{var t=localStorage.getItem("prefill:theme");if(t==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${space.variable} ${jb.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
