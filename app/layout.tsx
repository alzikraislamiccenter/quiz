import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nasheed Recitation Quiz",
  description: "A 20-question written Nasheed recitation quiz."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
