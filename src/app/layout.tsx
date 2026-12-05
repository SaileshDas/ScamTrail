import type { Metadata, Viewport } from 'next';
import { Atkinson_Hyperlegible_Next } from 'next/font/google';
import './globals.css';

const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ['latin'],
  weight: ['400', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ScamTrail',
  description:
    'Share anything suspicious to ScamTrail. It connects it with earlier messages, predicts what scammers ask next, and gives one clear action.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#14233c',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={atkinson.className}>
      <body>{children}</body>
    </html>
  );
}
