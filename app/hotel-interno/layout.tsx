import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

/**
 * Identidad propia de GEA Suites para el módulo privado del hotel: título, ícono, ícono de
 * iPhone y manifest distintos de RolHer. Si se guarda un acceso directo desde /hotel-interno,
 * en la pantalla de inicio aparece "GEA Suites" con su isotipo y abre directo en esta sección.
 */
export const metadata: Metadata = {
  title: { absolute: 'GEA Suites · Interno' },
  description: 'Caja diaria y turnos de mucamas de GEA Suites (módulo privado)',
  applicationName: 'GEA Suites',
  appleWebApp: { capable: true, title: 'GEA Suites', statusBarStyle: 'default' },
  icons: { icon: '/gea/icon.svg', apple: '/gea/apple-touch-icon.png' },
  manifest: '/gea/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#F3EEE7',
};

export default function HotelInternoLayout({ children }: { children: ReactNode }) {
  return children;
}
