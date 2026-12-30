import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, Inter_Tight, Jost } from 'next/font/google';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import { SCRIPT_TEMA } from '@/lib/tema';

// Tipografías autoalojadas por Next (sin pedidos a Google desde el navegador).
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const interTight = Inter_Tight({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-inter-tight', display: 'swap' });
const jost = Jost({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-jost', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'RolHer App', template: '%s · RolHer' },
  description: 'Gestión financiera y control de flota · UBER · TRY · HOTEL',
  applicationName: 'RolHer',
  appleWebApp: { capable: true, title: 'RolHer', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
  // Manifest estático (no app/manifest.ts) para que /hotel-interno pueda declarar el suyo (GEA Suites).
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F5F6F8',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // El script de tema agrega "dark" y data-app antes de hidratar: se avisa a React que es esperado.
    <html lang="es-AR" suppressHydrationWarning className={`${inter.variable} ${interTight.variable} ${jost.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
