import type { Metadata } from 'next';
import './globals.css';
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'SpendCircle — money, in rhythm',
  description: 'A calmer daily view of spending, shared plans, and the money you can use today.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
