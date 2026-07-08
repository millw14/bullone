import type { Metadata } from "next";
import { Belanosima, Inter } from "next/font/google";
import "./globals.css";
import Providers from "./providers";

const belanosima = Belanosima({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-display" });
const inter = Inter({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "bullone — order from any delivery app, pay with $ANSEM",
  description: "Concierge food ordering: build your cart on DoorDash, Uber Eats & more — pay in $ANSEM. Priced in USD, settled in USDC.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${belanosima.variable}`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
