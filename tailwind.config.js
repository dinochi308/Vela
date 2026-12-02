/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        'surface-dim': 'rgb(var(--color-surface-dim) / <alpha-value>)',
        'surface-container-low': 'rgb(var(--color-surface-container-low) / <alpha-value>)',
        'surface-container': 'rgb(var(--color-surface-container) / <alpha-value>)',
        'surface-container-high': 'rgb(var(--color-surface-container-high) / <alpha-value>)',
        'surface-container-highest': 'rgb(var(--color-surface-container-highest) / <alpha-value>)',
        'surface-variant': 'rgb(var(--color-surface-variant) / <alpha-value>)',
        'on-surface': 'rgb(var(--color-on-surface) / <alpha-value>)',
        'on-surface-variant': 'rgb(var(--color-on-surface-variant) / <alpha-value>)',
        outline: 'rgb(var(--color-outline) / <alpha-value>)',
        'outline-variant': 'rgb(var(--color-outline-variant) / <alpha-value>)',
        accent: 'rgb(var(--color-accent) / <alpha-value>)',
        'accent-hover': 'rgb(var(--color-accent-hover) / <alpha-value>)',
        'accent-foreground': 'rgb(var(--color-accent-foreground) / <alpha-value>)',
        'accent-tint': 'var(--color-accent-tint)',
        'heading-1': 'rgb(var(--color-heading-1) / <alpha-value>)',
        'heading-2': 'rgb(var(--color-heading-2) / <alpha-value>)',
        'heading-3': 'rgb(var(--color-heading-3) / <alpha-value>)',
        'status-stable': 'rgb(var(--color-status-stable) / <alpha-value>)',
        'status-review': 'rgb(var(--color-status-review) / <alpha-value>)',
        'status-draft': 'rgb(var(--color-status-draft) / <alpha-value>)',
        'status-error': 'rgb(var(--color-status-error) / <alpha-value>)',
      },
      fontFamily: {
        headline: ['Geist', 'Noto Sans TC', 'system-ui', 'sans-serif'],
        body: ['Geist', 'Noto Sans TC', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        DEFAULT: 'var(--radius-ui, 0.5rem)',
        sm: '0.25rem',
        md: 'var(--radius-ui, 0.5rem)',
        lg: 'var(--radius-ui, 0.5rem)',
        xl: '0.75rem',
      },
      transitionTimingFunction: {
        studio: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
