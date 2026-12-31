import type { MetadataRoute } from 'next';

// Para instalar la app en el celular o la compu (se abre en su propia ventana, sin barra del navegador)
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Broker · Pedidos y envíos',
    short_name: 'Broker Pedidos',
    description: 'Logística carga → Depósito prepara → Andreani retira',
    start_url: '/',
    display: 'standalone',
    background_color: '#141414',
    theme_color: '#141414',
    lang: 'es-AR',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
