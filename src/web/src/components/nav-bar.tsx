'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Ringkasan' },
  { href: '/katalog', label: 'Katalog Produk' },
  { href: '/buku-kas', label: 'Buku Kas' },
  { href: '/pesanan', label: 'Pesanan' },
  { href: '/pengaturan', label: 'Pengaturan & Handover' },
  { href: '/simulator', label: 'Simulator Chat' },
];

export function NavBar() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap items-center gap-1">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              active
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
