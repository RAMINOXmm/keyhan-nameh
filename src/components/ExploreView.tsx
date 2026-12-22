import { Bookmark, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES } from '../data/categories';
import { ALL_OBJECTS } from '../data/catalog';
import type { CategoryId } from '../types/cosmos';
import { ObjectCard } from './ObjectCard';
import { toFa } from '../utils/format';

interface ExploreViewProps {
  initialCategory: CategoryId | 'all' | 'saved';
  bookmarkedIds: Set<string>;
  onCategoryChange: (cat: CategoryId | 'all' | 'saved') => void;
  onSelectObject: (id: string) => void;
  onToggleBookmark: (id: string) => void;
}

type SortKey = 'featured' | 'newest' | 'nearest' | 'name';

export function ExploreView({
  initialCategory,
  bookmarkedIds,
  onCategoryChange,
  onSelectObject,
  onToggleBookmark,
}: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('featured');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ALL_OBJECTS.filter((obj) => {
      if (initialCategory === 'saved' && !bookmarkedIds.has(obj.id)) return false;
      if (initialCategory !== 'all' && initialCategory !== 'saved' && obj.category !== initialCategory) {
        return false;
      }
      if (!q) return true;
      return (
        obj.name.toLowerCase().includes(q) ||
        obj.englishName.toLowerCase().includes(q) ||
        obj.subtype.toLowerCase().includes(q) ||
        obj.shortDesc.toLowerCase().includes(q) ||
        (obj.catalogId && obj.catalogId.toLowerCase().includes(q)) ||
        obj.discovery.by.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => b.discovery.yearNum - a.discovery.yearNum);
    } else if (sortBy === 'nearest') {
      sorted.sort((a, b) => a.distance.lightYears - b.distance.lightYears);
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name, 'fa'));
    } else {
      sorted.sort((a, b) => {
        const scoreA = (a.yearTag ? 3 : 0) + (a.featured ? 2 : 0);
        const scoreB = (b.yearTag ? 3 : 0) + (b.featured ? 2 : 0);
        return scoreB - scoreA;
      });
    }
    return sorted;
  }, [initialCategory, query, sortBy, bookmarkedIds]);

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="page-title">کاوشگر اجرام کیهانی</h1>
        <p className="page-lead">
          {toFa(ALL_OBJECTS.length)} مدخل علمی و فارسی در ۶ دسته اصلی — قابل جستجو بر اساس نام فارسی یا انگلیسی، شناسه کاتالوگی، تلسکوپ کاشف و نوع جرم.
        </p>
      </div>

      <div className="toolbar">
        <div className="toolbar-top">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              className="search-input"
              placeholder="جستجو: مثلاً Gaia BH21، کپلر، تپ‌اختر، زحل..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                aria-label="پاک کردن جستجو"
                onClick={() => setQuery('')}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <select
            className="select-ctrl"
            aria-label="مرتب‌سازی"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
          >
            <option value="featured">برگزیده و تازه‌ترین‌ها</option>
            <option value="newest">جدیدترین سال کشف</option>
            <option value="nearest">نزدیک‌ترین به زمین</option>
            <option value="name">الفبایی (نام)</option>
          </select>
        </div>

        <div className="pill-strip" role="tablist" aria-label="فیلتر دسته‌ها">
          <button
            className={`filter-pill ${initialCategory === 'all' ? 'active' : ''}`}
            onClick={() => onCategoryChange('all')}
          >
            همه اجرام ({toFa(ALL_OBJECTS.length)})
          </button>
          <button
            className={`filter-pill ${initialCategory === 'saved' ? 'active' : ''}`}
            onClick={() => onCategoryChange('saved')}
          >
            <Bookmark size={13} fill={initialCategory === 'saved' ? 'currentColor' : 'none'} />
            نشان‌شده‌ها ({toFa(bookmarkedIds.size)})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              className={`filter-pill ${initialCategory === cat.id ? 'active' : ''}`}
              onClick={() => onCategoryChange(cat.id)}
            >
              {cat.shortName}
            </button>
          ))}
        </div>
      </div>

      <p className="result-count">نمایش {toFa(filtered.length)} نتیجه</p>

      {filtered.length === 0 ? (
        <div className="empty-state">
          {initialCategory === 'saved' && bookmarkedIds.size === 0 ? (
            <p>هنوز هیچ جرمی را نشان نکرده‌ای. روی آیکون نشانک کنار کارت‌ها بزن تا اینجا ذخیره شوند.</p>
          ) : (
            <p>هیچ جرمی با این جستجو یا فیلتر پیدا نشد. عبارت دیگری را امتحان کن.</p>
          )}
        </div>
      ) : (
        <div className="object-grid">
          {filtered.map((obj) => (
            <ObjectCard
              key={obj.id}
              object={obj}
              isBookmarked={bookmarkedIds.has(obj.id)}
              onSelect={onSelectObject}
              onToggleBookmark={onToggleBookmark}
            />
          ))}
        </div>
      )}
    </div>
  );
}
