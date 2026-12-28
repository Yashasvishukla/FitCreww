import type { Metadata, Viewport } from 'next';
import '@fitcrew/ui/tokens.css';
import './globals.css';
import './workspace.css';
import './overview.css';
import './training.css';
import './loading.css';

export const viewport: Viewport = { viewportFit: 'cover' };

export const metadata: Metadata = {
  title: 'FitCrew',
  description: 'The operating system for coaching businesses.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
