import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.tsx', './components/**/*.{ts,tsx}', './lib/**/*.ts'],
  theme: {
    // replaces the default palette, so a colour that isn't on this list can't creep in.
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      paper: 'var(--paper)',
      sheet: 'var(--sheet)',
      shade: 'var(--shade)',
      ink: 'var(--ink)',
      faded: 'var(--faded)',
      rule: 'var(--rule)',
      mark: 'var(--mark)',
      'on-mark': 'var(--on-mark)',
      bad: 'var(--bad)',
      heat: {
        0: 'var(--heat-0)',
        1: 'var(--heat-1)',
        2: 'var(--heat-2)',
        3: 'var(--heat-3)',
        4: 'var(--heat-4)',
      },
    },
    fontFamily: {
      sans: ['"Libre Franklin Variable"', 'system-ui', 'sans-serif'],
      heading: ['"Besley Variable"', 'Georgia', 'serif'],
    },
    borderRadius: { none: '0', DEFAULT: '2px', full: '9999px' },
    boxShadow: { lifted: '0 12px 40px rgb(10 16 22 / 0.28)' },
    extend: {
      fontSize: {
        sm: ['0.8125rem', '1.25rem'],
        base: ['0.9375rem', '1.5rem'],
        lg: ['1.0625rem', '1.6rem'],
      },
    },
  },
} satisfies Config;
