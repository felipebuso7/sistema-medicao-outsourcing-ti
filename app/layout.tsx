import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SERVICIA | Gestão de Outsourcing de TI",
  description: "Gestão auditável de ativos, medições e faturamento de outsourcing de TI",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
