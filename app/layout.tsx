import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./deployment.css";
import "./components/ui.css";
import "./components/refactor.css";

export const metadata: Metadata = {
  title: "Polaris Pad — Launches rise from the dark",
  description: "Discover, create and trade token launches on GIWA Sepolia.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#05060f",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
