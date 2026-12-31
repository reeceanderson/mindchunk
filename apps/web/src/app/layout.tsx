import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import "./globals.css";

const grotesk = Inter_Tight({ variable: "--font-grotesk", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Mindchunk",
  description: "Text it, forget it. Your thoughts, sorted into a living mind map.",
  // Added to the iPhone home screen, it opens full screen like an app.
  appleWebApp: { capable: true, title: "Mindchunk", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0b0b0b",
  // Lets the layout reach under the notch and home bar; safe-area insets keep content clear.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${grotesk.variable} h-full antialiased`}>
      <body className="h-full overflow-hidden font-sans">{children}</body>
    </html>
  );
}
