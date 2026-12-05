import type { Metadata } from "next";
import "./globals.css";
import "./deployment.css";

export const metadata: Metadata = {
  title: "Polaris — Aurora launchpad",
  description: "Discover and manage token launches",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
