import { ArrowLeft } from 'lucide-react';
import { useMemo, useState } from 'react';
import { TIMELINE_EVENTS } from '../data/timeline';
import type { TimelineEra } from '../types/cosmos';

interface TimelineViewProps {
  onSelectObject: (id: string) => void;
}

const ERAS: { id: TimelineEra; label: string }[] = [
  { id: 'all', label: 'همه دوران‌ها' },
  { id: 'classical', label: 'کلاسیک تا ۱۹۲۴' },
  { id: 'space-age', label: 'عصر فضا (۱۹۶۷–۱۹۸۷)' },
  { id: 'exoplanets', label: 'شکار فراسیاره‌ها (۱۹۹۵–۲۰۱۹)' },
  { id: 'jwst-gaia', label: 'جیمز وب و گایا (۲۰۲۲–۲۰۲۶)' },
];

export function TimelineView({ onSelectObject }: TimelineViewProps) {
  const [era, setEra] = useState<TimelineEra>('all');

  const events = useMemo(() => {
    const filtered = era === 'all' ? TIMELINE_EVENTS : TIMELINE_EVENTS.filter((e) => e.era === era);
    return [...filtered].sort((a, b) => b.sortYear - a.sortYear);
  }, [era]);

  return (
    <div className="container" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <h1 className="page-title">خط زمانی کشفیات بزرگ کیهان</h1>
        <p className="page-lead">
          از نخستین ثبت آندرومدا توسط عبدالرحمان صوفی (۹۶۴ میلادی) تا انتشار Gaia DR4 و رسیدن آرشیو ناسا به ۶٬۴۷۷ فراسیاره در دسامبر ۲۰۲۶.
        </p>
      </div>

      <div className="pill-strip" style={{ marginTop: 20 }}>
        {ERAS.map((item) => (
          <button
            key={item.id}
            className={`filter-pill ${era === item.id ? 'active' : ''}`}
            onClick={() => setEra(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="timeline-list">
        {events.map((ev) => (
          <article key={ev.id} className={`tl-item ${ev.highlight ? 'highlight' : ''}`}>
            <span className="tl-dot" aria-hidden="true" />
            <div className="tl-year">{ev.year}</div>
            <h3 className="tl-title">{ev.title}</h3>
            <p className="tl-summary">{ev.summary}</p>
            <div className="tl-footer">
              <span>مأموریت / ابزار: {ev.mission}</span>
              {ev.relatedObjectId && (
                <button
                  className="text-link-btn"
                  style={{ fontSize: 12.5 }}
                  onClick={() => onSelectObject(ev.relatedObjectId!)}
                >
                  مطالعه مدخل
                  <ArrowLeft size={14} />
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
