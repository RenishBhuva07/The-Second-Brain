/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('color-canvas'),
        surface: token('color-surface'),
        'surface-2': token('color-surface-2'),
        ink: token('color-ink'),
        muted: token('color-muted'),
        line: token('color-line'),
        accent: token('color-accent'),
        'accent-2': token('color-accent-2'),
        success: token('color-success'),
        warning: token('color-warning'),
        danger: token('color-danger'),
        code: token('color-code'),
        'code-text': token('color-code-text'),
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
        brand: ['ReagaVintage', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgb(16 16 30 / 0.04), 0 8px 24px -12px rgb(16 16 30 / 0.12)',
        lift: '0 2px 4px rgb(16 16 30 / 0.05), 0 18px 40px -16px rgb(16 16 30 / 0.22)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 420ms cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
};
