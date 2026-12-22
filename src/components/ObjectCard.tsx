import { Bookmark } from 'lucide-react';
import type { CosmicObject } from '../types/cosmos';
import { CATEGORIES } from '../data/categories';

interface ObjectCardProps {
  object: CosmicObject;
  isBookmarked: boolean;
  onSelect: (id: string) => void;
  onToggleBookmark: (id: string) => void;
}

const CAT_NAMES = new Map(CATEGORIES.map((c) => [c.id, c.shortName]));

export function ObjectCard({
  object,
  isBookmarked,
  onSelect,
  onToggleBookmark,
}: ObjectCardProps) {
  return (
    <article
      className="obj-card"
      onClick={() => onSelect(object.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(object.id);
        }
      }}
    >
      <div className="obj-media">
        <img src={object.image} alt={object.name} loading="lazy" />
        <div className="obj-media-overlay" />
        <div className="obj-badges">
          <span className={`obj-tag ${object.yearTag ? 'gold' : ''}`}>
            {object.yearTag ? `تازه ${object.yearTag}` : CAT_NAMES.get(object.category)}
          </span>
          <button
            className={`fav-icon-btn ${isBookmarked ? 'active' : ''}`}
            aria-label={isBookmarked ? 'حذف از نشان‌شده‌ها' : 'افزودن به نشان‌شده‌ها'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(object.id);
            }}
          >
            <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>

      <div className="obj-body">
        <span className="obj-subtype">{object.subtype}</span>
        <div className="obj-title-row">
          <h3 className="obj-title">{object.name}</h3>
          <span className="obj-en ltr">{object.englishName}</span>
        </div>
        <p className="obj-desc">{object.shortDesc}</p>
        <div className="obj-meta">
          <span>
            کشف: <strong>{object.discovery.year}</strong>
          </span>
          <span>{object.distance.label.split('(')[0].trim()}</span>
        </div>
      </div>
    </article>
  );
}
