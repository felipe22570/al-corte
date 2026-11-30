import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { alCorteThemeColors, APP_NAME, APP_TAGLINE } from "@/lib/brand";
import "./globals.css";

// Space Grotesk for the name, titles and amounts; Inter for everything else (DESIGN.md).
const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-ac-display" });
const sans = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-ac-sans" });

export const metadata: Metadata = {
  title: { default: APP_NAME, template: "%s · Al Corte" },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: alCorteThemeColors.light },
    { media: "(prefers-color-scheme: dark)", color: alCorteThemeColors.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-CO" suppressHydrationWarning className={`${display.variable} ${sans.variable} antialiased`}>
      <body><ThemeProvider>{children}</ThemeProvider></body>
    </html>
  );
}
