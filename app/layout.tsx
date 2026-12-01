import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "RESERVA — Make time for yourself",
  description:
    "A private-sandbox booking platform for a fictional grooming studio. Independent software demonstration.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
