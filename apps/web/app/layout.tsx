import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import '@fontsource-variable/besley';
import '@fontsource-variable/libre-franklin';
import { THEME_COOKIE } from '@/lib/theme';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'workra', template: '%s, workra' },
  description: 'one room per client. the hours, the files and the statement at the end of the month.',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f6f1' },
    { media: '(prefers-color-scheme: dark)', color: '#13191e' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const chosen = (await cookies()).get(THEME_COOKIE)?.value;
  return (
    <html lang="en" data-theme={chosen === 'light' || chosen === 'dark' ? chosen : undefined}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
