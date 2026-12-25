import { Bookmark, Orbit, Search, SlidersHorizontal } from 'lucide-react';
import { toFa } from '../utils/format';

export type RouteTab = 'home' | 'universe' | 'explore' | 'nasa' | 'lab' | 'timeline';

interface HeaderProps {
  activeTab: RouteTab;
  onNavigate: (tab: RouteTab) => void;
  onOpenBookmarks: () => void;
  onOpenSettings: () => void;
  bookmarkCount: number;
}

const NAV_ITEMS: { id: RouteTab; label: string }[] = [
  { id: 'home', label: 'خانه' },
  { id: 'explore', label: 'کاوشگر' },
  { id: 'nasa', label: 'آرشیو ناسا' },
  { id: 'lab', label: 'آزمایشگاه' },
  { id: 'timeline', label: 'خط زمانی' },
];

export function Header({
  activeTab,
  onNavigate,
  onOpenBookmarks,
  onOpenSettings,
  bookmarkCount,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <button className="brand-btn" onClick={() => onNavigate('home')}>
          <span className="brand-mark" aria-hidden="true">
            <span className="brand-mark-dot" />
          </span>
          <span className="brand-copy">
            <span className="brand-name">کیهان‌نامه</span>
            <span className="brand-sub mono-readout">OBSERVATORY // v2.3</span>
          </span>
        </button>

        <nav className="desktop-nav" aria-label="ناوبری اصلی">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                className={`nav-link ${isActive ? 'active' : ''}`}
                onClick={() => onNavigate(item.id)}
              >
                {item.label}
              </button>
            );
          })}
          <button
            className={`nav-launch-btn ${activeTab === 'universe' ? 'active' : ''}`}
            onClick={() => onNavigate('universe')}
          >
            <Orbit size={14} />
            <span>جهان 3D</span>
          </button>
        </nav>

        <div className="header-actions">
          <button
            className="ghost-btn"
            onClick={() => onNavigate('explore')}
            aria-label="جستجو در اجرام کیهانی"
          >
            <Search size={14} />
            <span className="ghost-btn-label">جستجو</span>
          </button>
          <button
            className={`ghost-btn ${bookmarkCount > 0 ? 'has-items' : ''}`}
            onClick={onOpenBookmarks}
            aria-label="ذخیره‌شده‌ها"
          >
            <Bookmark size={14} fill={bookmarkCount > 0 ? 'currentColor' : 'none'} />
            <span className="ghost-btn-label">
              نشان‌شده{bookmarkCount > 0 ? ` ${toFa(bookmarkCount)}` : ''}
            </span>
          </button>
          <button
            className="ghost-btn"
            onClick={onOpenSettings}
            aria-label="تنظیمات کیفیت و نسخه آفلاین"
            title="تنظیمات کیفیت و نسخه آفلاین"
          >
            <SlidersHorizontal size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
