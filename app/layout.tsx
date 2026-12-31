import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
// Fuentes dentro del proyecto (no se bajan de Google al publicar: así el build de Vercel no falla por eso)
import '@fontsource/archivo/latin-500.css';
import '@fontsource/archivo/latin-700.css';
import '@fontsource/archivo/latin-800.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Broker · Pedidos y envíos',
  description: 'Logística carga → Depósito prepara → Andreani retira',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
