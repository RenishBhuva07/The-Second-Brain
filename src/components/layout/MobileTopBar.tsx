import { Link } from 'react-router-dom';
import { Menu, Search } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { useSearch } from '@/context/SearchContext';

interface MobileTopBarProps {
  onOpenMenu: () => void;
}

export function MobileTopBar({ onOpenMenu }: MobileTopBarProps) {
  const { openSearch } = useSearch();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-canvas/95 px-4 lg:hidden">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open navigation"
        className="rounded-xl p-2 text-ink transition hover:bg-surface-2"
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link to="/" className="flex items-center gap-2 text-ink">
        <BrandLogo className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-soft" />
        <span className="font-brand text-xl font-semibold tracking-wide">
          The Second Brain
        </span>
      </Link>
      <button
        type="button"
        onClick={openSearch}
        aria-label="Search notes"
        className="rounded-xl p-2 text-ink transition hover:bg-surface-2"
      >
        <Search className="h-5 w-5" />
      </button>
    </header>
  );
}
