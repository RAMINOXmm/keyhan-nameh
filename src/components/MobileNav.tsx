import { Clock, Compass, FlaskConical, Home, Radio } from 'lucide-react';
import type { RouteTab } from './Header';

interface MobileNavProps {
  activeTab: RouteTab;
  onNavigate: (tab: RouteTab) => void;
}

const TABS: { id: RouteTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'خانه', icon: Home },
  { id: 'explore', label: 'کاوشگر', icon: Compass },
  { id: 'nasa', label: 'ناسا', icon: Radio },
  { id: 'lab', label: 'آزمایشگاه', icon: FlaskConical },
  { id: 'timeline', label: 'خط زمانی', icon: Clock },
];

export function MobileNav({ activeTab, onNavigate }: MobileNavProps) {
  return (
    <nav className="mobile-nav" aria-label="ناوبری موبایل">
      {TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          className={`mob-tab ${activeTab === id ? 'active' : ''}`}
          onClick={() => onNavigate(id)}
        >
          <Icon size={19} strokeWidth={activeTab === id ? 2.2 : 1.7} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
