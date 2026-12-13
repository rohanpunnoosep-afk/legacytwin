import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LegacyTwin",
  description: "A digital twin of a legacy ERP for testing code and agents safely.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
