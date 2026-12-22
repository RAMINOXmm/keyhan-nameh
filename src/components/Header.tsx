import { Bookmark, Search } from 'lucide-react';

export type RouteTab = 'home' | 'explore' | 'nasa' | 'lab' | 'timeline';

interface HeaderProps {
  activeTab: RouteTab;
  onNavigate: (tab: RouteTab) => void;
  onOpenBookmarks: () => void;
  bookmarkCount: number;
}

const NAV_ITEMS: { id: RouteTab; label: string }[] = [
  { id: 'home', label: 'خانه' },
  { id: 'explore', label: 'کاوشگر اجرام' },
  { id: 'nasa', label: 'آرشیو زنده ناسا' },
  { id: 'lab', label: 'آزمایشگاه' },
  { id: 'timeline', label: 'خط زمانی' },
];

export function Header({
  activeTab,
  onNavigate,
  onOpenBookmarks,
  bookmarkCount,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <button className="brand-btn" onClick={() => onNavigate('home')}>
          <span className="brand-mark" aria-hidden="true" />
          <span>
            <span className="brand-name">کیهان‌نامه</span>
            <span className="brand-sub">دایره‌المعارف اخترفیزیک</span>
          </span>
        </button>

        <nav className="desktop-nav" aria-label="ناوبری اصلی">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`nav-link ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onNavigate(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <button
            className="ghost-btn"
            onClick={() => onNavigate('explore')}
            aria-label="جستجو در اجرام کیهانی"
          >
            <Search size={15} />
            <span className="ghost-btn-label">جستجو</span>
          </button>
          <button
            className={`ghost-btn ${bookmarkCount > 0 ? 'has-items' : ''}`}
            onClick={onOpenBookmarks}
            aria-label="ذخیره‌شده‌ها"
          >
            <Bookmark size={15} fill={bookmarkCount > 0 ? 'currentColor' : 'none'} />
            <span className="ghost-btn-label">
              نشان‌شده{bookmarkCount > 0 ? ` (${bookmarkCount})` : ''}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
