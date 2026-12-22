import {
  ArrowRight,
  Bookmark,
  Compass,
  ExternalLink,
  Info,
  Play,
  Sparkles,
  Telescope,
} from 'lucide-react';
import { CATEGORIES } from '../data/categories';
import { ALL_OBJECTS } from '../data/catalog';
import type { CosmicObject } from '../types/cosmos';
import { formatLightTravel, formatSpacecraftTravel, toFa } from '../utils/format';
import { ObjectCard } from './ObjectCard';

interface ObjectDetailProps {
  object: CosmicObject;
  isBookmarked: boolean;
  bookmarkedIds: Set<string>;
  onBack: () => void;
  onToggleBookmark: (id: string) => void;
  onSelectObject: (id: string) => void;
  onLaunch3D: (title: string) => void;
}

export function ObjectDetail({
  object,
  isBookmarked,
  bookmarkedIds,
  onBack,
  onToggleBookmark,
  onSelectObject,
  onLaunch3D,
}: ObjectDetailProps) {
  const catMeta = CATEGORIES.find((c) => c.id === object.category);
  const related = ALL_OBJECTS.filter(
    (o) => o.category === object.category && o.id !== object.id
  ).slice(0, 3);

  return (
    <div className="container detail-page">
      <div className="back-bar">
        <button className="ghost-btn" onClick={onBack}>
          <ArrowRight size={16} />
          <span>بازگشت</span>
        </button>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          {catMeta?.name} {object.catalogId ? `• ${object.catalogId}` : ''}
        </span>
      </div>

      {/* Hero Banner */}
      <section className="detail-hero">
        <img src={object.image} alt={object.name} />
        <div className="detail-hero-scrim" />
        <div className="detail-hero-body">
          <p className="detail-kicker">
            {object.subtype} {object.yearTag ? `• کشف برجسته ${object.yearTag}` : ''}
          </p>
          <h1 className="detail-title">{object.name}</h1>
          <p className="detail-en ltr">{object.englishName}</p>
          <p className="detail-summary">{object.summary}</p>
          <div className="detail-actions">
            <button
              className="btn-secondary"
              onClick={() => onToggleBookmark(object.id)}
            >
              <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
              {isBookmarked ? 'نشان‌شده است' : 'افزودن به نشان‌شده‌ها'}
            </button>
            {object.has3DSim && (
              <button
                className="btn-primary"
                onClick={() => onLaunch3D(object.name)}
              >
                <Play size={15} fill="currentColor" />
                مشاهده در شبیه‌ساز سه‌بعدی سیاهچاله
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Main Detail Grid */}
      <div className="detail-grid">
        {/* Left/Right Main Column */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Physical Specs */}
          <section className="panel">
            <h2 className="panel-title">
              <Compass size={17} />
              مشخصات کلیدی و مقیاس
            </h2>
            <div className="spec-grid">
              <div className="spec-cell">
                <span className="spec-label">جرم</span>
                <span className="spec-value">{object.specs.mass}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">شعاع / ابعاد</span>
                <span className="spec-value">{object.specs.radius}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">دما</span>
                <span className="spec-value ltr" style={{ textAlign: 'right' }}>
                  {object.specs.temperature}
                </span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">سن / دوره زمانی</span>
                <span className="spec-value">{object.specs.age}</span>
              </div>
              <div className="spec-cell" style={{ gridColumn: '1 / -1' }}>
                <span className="spec-label">مقایسه ساده</span>
                <span className="spec-value" style={{ color: 'var(--gold)' }}>
                  {object.specs.comparisonEarthOrSun}
                </span>
              </div>
            </div>

            {object.specialNote && (
              <div className="special-callout">
                <span>{object.specialNote.title}</span>
                <strong>{object.specialNote.value}</strong>
              </div>
            )}
          </section>

          {/* Lifecycle Story */}
          <section className="panel">
            <h2 className="panel-title">
              <Sparkles size={17} />
              داستان زندگی: از تولد تا سرنوشت نهایی
            </h2>
            <div className="lifecycle-list">
              <div className="lc-step">
                <div className="lc-label">۱. پیدایش</div>
                <p className="lc-text">{object.lifecycle.origin}</p>
              </div>
              <div className="lc-step active-stage">
                <div className="lc-label">۲. وضعیت کنونی</div>
                <p className="lc-text">{object.lifecycle.stage}</p>
              </div>
              <div className="lc-step">
                <div className="lc-label">۳. سرنوشت آینده</div>
                <p className="lc-text">{object.lifecycle.fate}</p>
              </div>
            </div>
          </section>

          {/* 3 Mind-blowing Facts */}
          <section className="panel">
            <h2 className="panel-title">
              <Info size={17} />
              نکات شگفت‌انگیز
            </h2>
            <ul className="fact-list">
              {object.facts.map((fact, idx) => (
                <li key={idx}>
                  <span className="fact-num">{toFa(idx + 1)}</span>
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Side Column: Discovery Card + Distance Calculator + Sources */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="panel">
            <h2 className="panel-title">
              <Telescope size={17} />
              شناسنامه کشف
            </h2>
            <div className="spec-grid">
              <div className="spec-cell">
                <span className="spec-label">سال کشف</span>
                <span className="spec-value">{object.discovery.year}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">وضعیت علمی</span>
                <span className="spec-value" style={{ color: object.discovery.status === 'کاندیدای علمی' ? 'var(--gold)' : 'var(--teal)' }}>
                  {object.discovery.status}
                </span>
              </div>
              <div className="spec-cell" style={{ gridColumn: '1 / -1' }}>
                <span className="spec-label">کاشف / تلسکوپ</span>
                <span className="spec-value">{object.discovery.by}</span>
              </div>
              <div className="spec-cell" style={{ gridColumn: '1 / -1' }}>
                <span className="spec-label">روش کشف</span>
                <span className="spec-value">{object.discovery.method}</span>
              </div>
            </div>
          </section>

          <section className="panel">
            <h2 className="panel-title">فاصله و زمان سفر</h2>
            <div className="spec-grid">
              <div className="spec-cell" style={{ gridColumn: '1 / -1' }}>
                <span className="spec-label">فاصله از زمین</span>
                <span className="spec-value">{object.distance.label}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">سفر با سرعت نور</span>
                <span className="spec-value">{formatLightTravel(object.distance.lightYears)}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-label">سفر با سرعت وویجر ۱</span>
                <span className="spec-value">{formatSpacecraftTravel(object.distance.lightYears)}</span>
              </div>
            </div>
          </section>

          <section className="panel">
            <h2 className="panel-title">منابع رسمی علمی</h2>
            <div className="source-list">
              {object.sources.map((src) => (
                <a
                  key={src.url}
                  className="source-link"
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span className="ltr">{src.label}</span>
                  <ExternalLink size={14} />
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Related Objects */}
      {related.length > 0 && (
        <section style={{ marginTop: 42 }}>
          <h2 className="section-title" style={{ marginBottom: 18 }}>
            اجرام مشابه در دسته {catMeta?.shortName}
          </h2>
          <div className="object-grid">
            {related.map((item) => (
              <ObjectCard
                key={item.id}
                object={item}
                isBookmarked={bookmarkedIds.has(item.id)}
                onSelect={onSelectObject}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
