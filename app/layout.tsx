import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Archivo, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const archivo = Archivo({ subsets: ['latin'], weight: ['500', '700', '800'], variable: '--f-sans' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['500', '700'], variable: '--f-mono' });

export const metadata: Metadata = {
  title: 'Broker · Pedidos y envíos',
  description: 'Logística carga → Depósito prepara → Andreani retira',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={`${archivo.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
