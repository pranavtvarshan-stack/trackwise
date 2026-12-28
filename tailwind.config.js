/** Colours live in src/index.css as CSS variables, so one class works in both themes. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const family = (name) => ({
  DEFAULT: token(name), // solid backgrounds that carry white text
  hover: token(`${name}-hover`),
  text: token(`${name}-text`), // text and icons on a surface
  soft: token(`${name}-soft`), // tinted backgrounds
  line: token(`${name}-line`), // borders of tinted areas
  vivid: token(`${name}-vivid`), // bars, dots and charts
});

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        muted: token('muted'),
        strong: token('strong'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        fg: { DEFAULT: token('fg'), muted: token('fg-muted'), subtle: token('fg-subtle') },
        accent: family('accent'),
        income: family('income'),
        expense: family('expense'),
        warn: family('warn'),
        // Deep emerald areas: the menu and the main dashboard block
        hero: { DEFAULT: token('hero'), fg: token('hero-fg'), muted: token('hero-muted'), line: token('hero-line'), gold: token('hero-gold') },
        // Coloured blocks that carry normal text
        tile: { mint: token('tile-mint'), peach: token('tile-peach'), butter: token('tile-butter'), sky: token('tile-sky'), lilac: token('tile-lilac') },
        transfer: { text: token('transfer-text'), soft: token('transfer-soft') },
      },
      fontFamily: {
        sans: ['Figtree', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      borderRadius: { lg: '10px', xl: '14px', '2xl': '18px', '3xl': '24px' },
      boxShadow: { card: '0 1px 2px rgb(var(--shadow) / 0.04), 0 10px 28px -18px rgb(var(--shadow) / 0.18)', overlay: '0 16px 48px -12px rgb(var(--shadow) / 0.28)' },
      transitionDuration: { DEFAULT: '150ms' },
      transitionTimingFunction: { glide: 'cubic-bezier(0.34, 1.3, 0.64, 1)' },
    },
  },
  plugins: [],
};
