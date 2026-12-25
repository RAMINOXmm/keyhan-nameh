import { Bookmark, Scale, ShieldCheck } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CosmicObject } from '../types/cosmos';
import { CATEGORIES } from '../data/categories';
import { DATA_VERIFIED_LABEL, getPrimarySourceBadge } from '../data/observatoryPhotos';
import { getObjectAccent, hexWithAlpha } from '../utils/accent';

interface ObjectCardProps {
  object: CosmicObject;
  isBookmarked: boolean;
  onSelect: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  compareMode?: boolean;
  isCompared?: boolean;
  onToggleCompare?: (id: string) => void;
}

const CAT_NAMES = new Map(CATEGORIES.map((c) => [c.id, c.shortName]));

export function ObjectCard({
  object,
  isBookmarked,
  onSelect,
  onToggleBookmark,
  compareMode = false,
  isCompared = false,
  onToggleCompare,
}: ObjectCardProps) {
  const accent = getObjectAccent(object);
  const cardStyle = {
    '--card-accent': accent,
    '--card-accent-soft': hexWithAlpha(accent, 0.14),
    '--card-accent-border': hexWithAlpha(accent, 0.45),
  } as CSSProperties;

  return (
    <article
      className={`obj-card ${isCompared ? 'is-compared' : ''}`}
      style={cardStyle}
      onClick={() => {
        if (compareMode && onToggleCompare) {
          onToggleCompare(object.id);
        } else {
          onSelect(object.id);
        }
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (compareMode && onToggleCompare) onToggleCompare(object.id);
          else onSelect(object.id);
        }
      }}
    >
      <div className="obj-media">
        <img src={object.image} alt={object.name} loading="lazy" />
        <div className="obj-media-overlay" />
        <div className="obj-badges">
          <span className={`obj-tag ${object.yearTag ? 'is-new' : ''}`}>
            {object.yearTag
              ? `NEW // ${object.yearTag}`
              : object.catalogId || CAT_NAMES.get(object.category)}
          </span>
          <div className="obj-badge-actions">
            {compareMode && onToggleCompare && (
              <button
                type="button"
                className={`fav-icon-btn ${isCompared ? 'active compare-active' : ''}`}
                aria-label={isCompared ? 'حذف از مقایسه' : 'انتخاب برای مقایسه'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCompare(object.id);
                }}
              >
                <Scale size={13} />
              </button>
            )}
            <button
              className={`fav-icon-btn ${isBookmarked ? 'active' : ''}`}
              aria-label={isBookmarked ? 'حذف از نشان‌شده‌ها' : 'افزودن به نشان‌شده‌ها'}
              onClick={(e) => {
                e.stopPropagation();
                onToggleBookmark(object.id);
              }}
            >
              <Bookmark size={13} fill={isBookmarked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      </div>

      <div className="obj-body">
        <div className="obj-subtype-row">
          <span className="obj-accent-dot" aria-hidden="true" />
          <span className="obj-subtype">{object.subtype}</span>
        </div>
        <div className="obj-title-row">
          <h3 className="obj-title">{object.name}</h3>
          <span className="obj-en ltr">{object.englishName}</span>
        </div>
        <p className="obj-desc">{object.shortDesc}</p>
        <div className="obj-meta">
          <span>
            <span className="obj-meta-key">کشف</span>{' '}
            <strong>{object.discovery.year}</strong>
          </span>
          <span className="obj-meta-dist">{object.distance.label.split('(')[0].trim()}</span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            marginTop: 6,
            paddingTop: 6,
            borderTop: '1px solid rgba(255,255,255,0.06)',
            fontSize: 10.5,
            color: 'var(--text-muted)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <ShieldCheck size={11} style={{ color: 'var(--teal)' }} />
            تأیید: {DATA_VERIFIED_LABEL}
          </span>
          <span className="mono-readout" style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
            {getPrimarySourceBadge(object.sources[0]?.label)}
          </span>
        </div>
      </div>
    </article>
  );
}
