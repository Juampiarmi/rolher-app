import type { Config } from 'tailwindcss';

/** Paletas que cambian con el tema: cada tono lee su canal RGB de app/tema.css. */
const TEMATICAS = ['slate', 'stone', 'teal', 'emerald', 'orange', 'rose', 'amber', 'sky', 'violet', 'indigo', 'pink', 'blue', 'red', 'green'] as const;
const PASOS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
const canal = (v: string) => `rgb(var(--${v}) / <alpha-value>)`;
const escala = (h: string) => Object.fromEntries(PASOS.map((p) => [p, canal(`${h}-${p}`)]));

const config: Config = {
  // Modo oscuro por clase en <html> (lo pone el script de tema antes de pintar: sin parpadeo).
  darkMode: 'class',
  // Evita estados hover "pegados" tras un toque en iOS/Android.
  future: { hoverOnlyWhenSupported: true },
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        white: canal('white'),
        ...Object.fromEntries(TEMATICAS.map((h) => [h, escala(h)])),
        // Series del gráfico de flujo (paleta validada para daltonismo).
        ingreso: '#0d9488',
        egreso: '#ea580c',
        // Identidad GEA Suites: en oscuro el grafito pasa a arena y el lino a superficie nocturna.
        gea: {
          grafito: canal('gea-grafito'),
          lino: canal('gea-lino'),
          beige: canal('gea-beige'),
          borde: canal('gea-borde'),
          'rosa-texto': canal('gea-rosa-texto'),
          rosa: '#FF3385',
        },
        vidrio: canal('vidrio'),
      },
      fontFamily: {
        sans: ['var(--font-texto)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-titulo)', 'var(--font-texto)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        tarjeta: '14px',
      },
      boxShadow: {
        card: 'var(--sombra-card)',
        'card-hover': 'var(--sombra-card-hover)',
        sm: 'var(--sombra-sm)',
        md: 'var(--sombra-md)',
        lg: 'var(--sombra-lg)',
      },
    },
  },
  plugins: [],
};

export default config;
