import { Bookmark, Orbit, Scale, Search, Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES } from '../data/categories';
import { ALL_OBJECTS, OBJECTS_BY_ID } from '../data/catalog';
import type { CategoryId } from '../types/cosmos';
import {
  describeTemperature,
  formatLightTravel,
  formatRatio,
  toFa,
} from '../utils/format';
import { ObjectCard } from './ObjectCard';

interface ExploreViewProps {
  initialCategory: CategoryId | 'all' | 'saved';
  bookmarkedIds: Set<string>;
  onCategoryChange: (cat: CategoryId | 'all' | 'saved') => void;
  onSelectObject: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onOpenUniverse?: (objectId: string) => void;
}

type SortKey = 'featured' | 'newest' | 'nearest' | 'largest' | 'name';
type IntentKey = 'none' | 'nearest' | 'giants' | 'new2026' | 'deadStars';

export function ExploreView({
  initialCategory,
  bookmarkedIds,
  onCategoryChange,
  onSelectObject,
  onToggleBookmark,
  onOpenUniverse,
}: ExploreViewProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const [intent, setIntent] = useState<IntentKey>('none');
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const toggleCompareId = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const applyIntent = (next: IntentKey) => {
    const toggled = intent === next ? 'none' : next;
    setIntent(toggled);
    if (toggled === 'nearest') {
      onCategoryChange('all');
      setSortBy('nearest');
    } else if (toggled === 'giants') {
      onCategoryChange('all');
      setSortBy('largest');
    } else if (toggled === 'new2026') {
      onCategoryChange('all');
      setSortBy('newest');
    } else if (toggled === 'deadStars') {
      onCategoryChange('remnants');
      setSortBy('featured');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ALL_OBJECTS.filter((obj) => {
      if (initialCategory === 'saved' && !bookmarkedIds.has(obj.id)) return false;
      if (initialCategory !== 'all' && initialCategory !== 'saved' && obj.category !== initialCategory) {
        return false;
      }
      if (intent === 'new2026' && obj.yearTag !== '۲۰۲۶') return false;
      if (intent === 'giants' && !(obj.scale?.radiusKm && obj.scale.radiusKm >= 600_000)) return false;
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
    } else if (sortBy === 'largest') {
      sorted.sort((a, b) => (b.scale?.radiusKm ?? 0) - (a.scale?.radiusKm ?? 0));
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
  }, [initialCategory, intent, query, sortBy, bookmarkedIds]);

  const compareA = compareIds[0] ? OBJECTS_BY_ID.get(compareIds[0]) ?? null : null;
  const compareB = compareIds[1] ? OBJECTS_BY_ID.get(compareIds[1]) ?? null : null;
  const sizeRatio =
    compareA?.scale?.radiusKm && compareB?.scale?.radiusKm
      ? Math.max(compareA.scale.radiusKm, compareB.scale.radiusKm) /
        Math.min(compareA.scale.radiusKm, compareB.scale.radiusKm)
      : null;

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="page-title">کاوشگر اجرام کیهانی</h1>
        <p className="page-lead">
          {toFa(ALL_OBJECTS.length)} مدخل علمی و فارسی در ۶ دسته اصلی — بر اساس کنجکاوی، سال کشف، فاصله یا اندازه جستجو و دو جرم را کنار هم مقایسه کن.
        </p>
      </div>

      {/* Curiosity-driven one-tap discovery intents */}
      <div className="intent-strip" aria-label="میانبرهای کشف سریع">
        <span className="qs-label">
          <Sparkles size={13} style={{ color: 'var(--gold)' }} />
          پیشنهاد سریع:
        </span>
        {[
          { id: 'nearest' as IntentKey, label: 'نزدیک‌ترین‌ها به زمین' },
          { id: 'giants' as IntentKey, label: 'غول‌پیکرهای کیهان' },
          { id: 'new2026' as IntentKey, label: 'کشفیات ۲۰۲۶' },
          { id: 'deadStars' as IntentKey, label: 'بقایای ستاره‌های مرده' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`intent-pill ${intent === chip.id ? 'active' : ''}`}
            onClick={() => applyIntent(chip.id)}
          >
            {chip.label}
          </button>
        ))}
        <button
          type="button"
          className={`intent-pill compare-toggle ${compareMode ? 'active' : ''}`}
          onClick={() => {
            setCompareMode((v) => !v);
            if (compareMode) {
              setCompareIds([]);
              setCompareOpen(false);
            }
          }}
        >
          <Scale size={13} />
          {compareMode ? 'خروج از حالت مقایسه' : 'مقایسه ۲ جرم'}
        </button>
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
            <option value="largest">بزرگ‌ترین ابعاد</option>
            <option value="name">الفبایی (نام)</option>
          </select>
        </div>

        <div className="pill-strip" role="tablist" aria-label="فیلتر دسته‌ها">
          <button
            className={`filter-pill ${initialCategory === 'all' ? 'active' : ''}`}
            onClick={() => {
              setIntent('none');
              onCategoryChange('all');
            }}
          >
            همه اجرام ({toFa(ALL_OBJECTS.length)})
          </button>
          <button
            className={`filter-pill ${initialCategory === 'saved' ? 'active' : ''}`}
            onClick={() => {
              setIntent('none');
              onCategoryChange('saved');
            }}
          >
            <Bookmark size={13} fill={initialCategory === 'saved' ? 'currentColor' : 'none'} />
            نشان‌شده‌ها ({toFa(bookmarkedIds.size)})
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              className={`filter-pill ${initialCategory === cat.id ? 'active' : ''}`}
              onClick={() => {
                setIntent('none');
                onCategoryChange(cat.id);
              }}
            >
              {cat.shortName}
            </button>
          ))}
        </div>
      </div>

      <p className="result-count">
        نمایش {toFa(filtered.length)} نتیجه
        {compareMode ? ' • روی دو کارت بزن تا کنار هم مقایسه شوند' : ''}
      </p>

      {filtered.length === 0 ? (
        <div className="empty-state">
          {initialCategory === 'saved' && bookmarkedIds.size === 0 ? (
            <p>هنوز هیچ جرمی را نشان نکرده‌ای. روی آیکون نشانک کنار کارت‌ها بزن تا اینجا ذخیره شوند.</p>
          ) : (
            <p>هیچ جرمی با این جستجو یا فیلتر پیدا نشد. عبارت یا میانبر دیگری را امتحان کن.</p>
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
              compareMode={compareMode}
              isCompared={compareIds.includes(obj.id)}
              onToggleCompare={toggleCompareId}
            />
          ))}
        </div>
      )}

      {/* Floating Compare Action Bar */}
      {compareMode && compareIds.length > 0 && !compareOpen && (
        <div className="compare-dock">
          <div className="compare-dock-names">
            <Scale size={16} style={{ color: 'var(--gold)', flexShrink: 0 }} />
            <span>
              {compareA?.name}
              {compareB ? ` در برابر ${compareB.name}` : ' — یک جرم دیگر انتخاب کن'}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {compareA && compareB && (
              <button type="button" className="btn-primary" style={{ padding: '8px 14px', fontSize: 12.5 }} onClick={() => setCompareOpen(true)}>
                نمایش مقایسه
              </button>
            )}
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setCompareIds([])}
              aria-label="پاک کردن انتخاب‌ها"
            >
              پاک‌کردن
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side 2-Object Comparison Modal */}
      {compareOpen && compareA && compareB && (
        <div className="cmp-scrim" role="dialog" aria-modal="true" aria-label="مقایسه دو جرم کیهانی" onClick={() => setCompareOpen(false)}>
          <div className="cmp-modal" onClick={(e) => e.stopPropagation()}>
            <div className="cmp-head">
              <div>
                <h2 className="cmp-title">مقایسه مستقیم دو جرم</h2>
                {sizeRatio && (
                  <p className="cmp-ratio">
                    تفاوت ابعاد شعاعی: حدود <strong>{formatRatio(sizeRatio)} برابر</strong>
                  </p>
                )}
              </div>
              <button type="button" className="ghost-btn" onClick={() => setCompareOpen(false)} aria-label="بستن مقایسه">
                <X size={16} />
              </button>
            </div>

            <div className="cmp-table">
              {[compareA, compareB].map((obj) => (
                <div key={obj.id} className="cmp-col">
                  <img src={obj.image} alt={obj.name} className="cmp-img" />
                  <h3 className="cmp-name">{obj.name}</h3>
                  <span className="cmp-sub">{obj.subtype}</span>

                  <div className="cmp-row">
                    <span>فاصله</span>
                    <strong>{obj.distance.label}</strong>
                    <small>{obj.distance.lightYears <= 0 ? 'مبنا' : `نور: ${formatLightTravel(obj.distance.lightYears)}`}</small>
                  </div>
                  <div className="cmp-row">
                    <span>جرم</span>
                    <strong>{obj.specs.mass}</strong>
                  </div>
                  <div className="cmp-row">
                    <span>ابعاد</span>
                    <strong>{obj.specs.radius}</strong>
                    <small>{obj.specs.comparisonEarthOrSun}</small>
                  </div>
                  <div className="cmp-row">
                    <span>دما</span>
                    <strong className="ltr" style={{ textAlign: 'right' }}>{obj.specs.temperature}</strong>
                    <small>{describeTemperature(obj.specs.temperature)}</small>
                  </div>
                  <div className="cmp-row">
                    <span>کشف</span>
                    <strong>{obj.discovery.year}</strong>
                  </div>

                  <div className="cmp-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 12, padding: '7px 10px', justifyContent: 'center' }}
                      onClick={() => {
                        setCompareOpen(false);
                        onSelectObject(obj.id);
                      }}
                    >
                      صفحه کامل
                    </button>
                    {onOpenUniverse && (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ fontSize: 12, padding: '7px 10px', justifyContent: 'center' }}
                        onClick={() => {
                          setCompareOpen(false);
                          onOpenUniverse(obj.id);
                        }}
                      >
                        <Orbit size={13} />
                        جهان 3D
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
