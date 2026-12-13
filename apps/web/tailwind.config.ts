import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: '#1F3D2F',
        emerald: '#1F9D6B',
        ivory: '#F7F3E8',
        charcoal: '#232623',
        stone: '#6B6F68',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-body)', 'system-ui', 'sans-serif'],
      },
    },
  },
} satisfies Config;
