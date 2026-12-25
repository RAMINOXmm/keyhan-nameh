import {
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Eye,
  Flame,
  Info,
  Layers,
  Orbit,
  Ruler,
  Sparkles,
  Telescope,
} from 'lucide-react';
import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { CATEGORIES } from '../data/categories';
import { ALL_OBJECTS } from '../data/catalog';
import type { CosmicObject } from '../types/cosmos';
import { getObjectAccent, hexWithAlpha } from '../utils/accent';
import {
  describeTemperature,
  formatLightTravel,
  formatSpacecraftTravel,
  getTempBadgeTone,
  toFa,
} from '../utils/format';
import { ObjectCard } from './ObjectCard';

interface ObjectDetailProps {
  object: CosmicObject;
  isBookmarked: boolean;
  bookmarkedIds: Set<string>;
  onBack: () => void;
  onToggleBookmark: (id: string) => void;
  onSelectObject: (id: string) => void;
  onOpenUniverse: (objectId: string) => void;
}

type DetailTab = 'overview' | 'lifecycle' | 'discovery';

export function ObjectDetail({
  object,
  isBookmarked,
  bookmarkedIds,
  onBack,
  onToggleBookmark,
  onSelectObject,
  onOpenUniverse,
}: ObjectDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');

  useLayoutEffect(() => {
    setActiveTab('overview');
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } catch {
      try {
        window.scrollTo(0, 0);
      } catch {
        // ignore restricted WebView scroll errors
      }
    }
  }, [object.id]);

  const accent = getObjectAccent(object);
  const accentStyle = {
    '--accent': accent,
    '--accent-soft': hexWithAlpha(accent, 0.12),
    '--accent-border': hexWithAlpha(accent, 0.42),
    '--accent-glow': hexWithAlpha(accent, 0.18),
  } as CSSProperties;

  const catMeta = CATEGORIES.find((c) => c.id === object.category);
  const sameCategory = ALL_OBJECTS.filter((o) => o.category === object.category);
  const catIndex = sameCategory.findIndex((o) => o.id === object.id);
  const prevObj =
    sameCategory.length > 1
      ? sameCategory[(catIndex - 1 + sameCategory.length) % sameCategory.length]
      : null;
  const nextObj =
    sameCategory.length > 1
      ? sameCategory[(catIndex + 1) % sameCategory.length]
      : null;
  const related = sameCategory.filter((o) => o.id !== object.id).slice(0, 3);

  const tempAnalogy = describeTemperature(object.specs.temperature);
  const tempTone = getTempBadgeTone(object.specs.temperature);

  // Subtle logarithmic visual size bar compared to Earth (6,371 km) or Sun (696,340 km)
  const earthRadius = 6371;
  const radiusKm = object.scale?.radiusKm ?? null;
  const sizeRatioLog =
    radiusKm && radiusKm > 0
      ? Math.max(8, Math.min(100, (Math.log10(radiusKm + 1) / Math.log10(2e10)) * 100))
      : null;
  const earthRatioLog = Math.max(8, Math.min(100, (Math.log10(earthRadius + 1) / Math.log10(2e10)) * 100));

  return (
    <div className="container detail-page" style={accentStyle}>
      <div className="back-bar">
        <button className="ghost-btn" onClick={onBack}>
          <ArrowRight size={15} />
          <span>بازگشت</span>
        </button>
        <span className="detail-breadcrumb">
          <span className="detail-crumb-dot" aria-hidden="true" />
          <span>{catMeta?.name}</span>
          {object.catalogId && (
            <span className="mono-readout detail-crumb-code">{object.catalogId}</span>
          )}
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
          {object.englishName.trim().toLowerCase() !== object.name.trim().toLowerCase() && (
            <p className="detail-en ltr">{object.englishName}</p>
          )}
          <p className="detail-summary">{object.summary}</p>
          <div className="detail-actions">
            <button
              className="btn-primary"
              onClick={() => onOpenUniverse(object.id)}
            >
              <Orbit size={16} />
              سفر در جهان 3D
            </button>
            <button
              className="btn-secondary"
              onClick={() => onToggleBookmark(object.id)}
            >
              <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
              {isBookmarked ? 'نشان‌شده است' : 'افزودن به نشان‌شده‌ها'}
            </button>
          </div>
        </div>
      </section>

      {/* Top 3-Metric Quick Snapshot — answers the 3 instinctive questions immediately */}
      <section className="detail-snapshot-strip" aria-label="خلاصه فوری جرم">
        <div className="snap-card">
          <div className="snap-head">
            <Compass size={15} style={{ color: 'var(--blue)' }} />
            <span>فاصله و سفر نور</span>
          </div>
          <div className="snap-value">{object.distance.label}</div>
          <div className="snap-note">
            {object.distance.lightYears <= 0
              ? 'مبنا و خانه ما'
              : `نور: ${formatLightTravel(object.distance.lightYears)} • وویجر ۱: ${formatSpacecraftTravel(object.distance.lightYears)}`}
          </div>
        </div>

        <div className="snap-card">
          <div className="snap-head">
            <Ruler size={15} style={{ color: 'var(--gold)' }} />
            <span>مقیاس ملموس</span>
          </div>
          <div className="snap-value snap-value-gold">{object.specs.comparisonEarthOrSun}</div>
          {sizeRatioLog !== null && (
            <div className="snap-bar-wrap" aria-hidden="true">
              <div className="snap-bar-track">
                <div className="snap-bar-fill" style={{ width: `${sizeRatioLog}%` }} />
                <div className="snap-bar-earth" style={{ right: `${earthRatioLog}%` }} title="اندازه زمین" />
              </div>
              <div className="snap-bar-caption">
                <span>مقیاس لگاریتمی</span>
                <span>خط سفید: زمین</span>
              </div>
            </div>
          )}
        </div>

        <div className={`snap-card snap-tone-${tempTone}`}>
          <div className="snap-head">
            <Flame size={15} />
            <span>دما با درک انسانی</span>
          </div>
          <div className="snap-value ltr" style={{ textAlign: 'right' }}>
            {object.specs.temperature}
          </div>
          <div className="snap-note">{tempAnalogy}</div>
        </div>
      </section>

      {/* Clean Progressive-Disclosure Tabs — comprehensive without clutter */}
      <div className="detail-tabs-bar" role="tablist" aria-label="بخش‌های اطلاعات جرم">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          className={`detail-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <Info size={15} />
          نمای کلی و نکات کلیدی
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lifecycle'}
          className={`detail-tab-btn ${activeTab === 'lifecycle' ? 'active' : ''}`}
          onClick={() => setActiveTab('lifecycle')}
        >
          <Sparkles size={15} />
          سرگذشت و سرنوشت
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'discovery'}
          className={`detail-tab-btn ${activeTab === 'discovery' ? 'active' : ''}`}
          onClick={() => setActiveTab('discovery')}
        >
          <Telescope size={15} />
          کشف، سفر و منابع
        </button>
      </div>

      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="detail-tab-grid">
            <section className="panel">
              <h2 className="panel-title">
                <Compass size={17} />
                مشخصات اصلی علمی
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
                  <span className="spec-label">سن / دوره زمانی</span>
                  <span className="spec-value">{object.specs.age}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">وضعیت علمی</span>
                  <span
                    className="spec-value"
                    style={{
                      color:
                        object.discovery.status === 'کاندیدای علمی'
                          ? 'var(--gold)'
                          : 'var(--teal)',
                    }}
                  >
                    {object.discovery.status}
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

            <section className="panel">
              <h2 className="panel-title">
                <Info size={17} />
                نکات کلیدی و شگفت‌انگیز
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

          {object.sections && (
            <div className="detail-tab-grid">
              <section className="panel">
                <h2 className="panel-title">
                  <Layers size={17} />
                  ساختار، ترکیب و فیزیک درونی
                </h2>
                <p style={{ fontSize: 14, lineHeight: 1.9, color: 'var(--text-secondary)', margin: 0 }}>
                  {object.sections.structure}
                </p>
              </section>
              <section className="panel panel-accent">
                <h2 className="panel-title" style={{ color: 'var(--accent)' }}>
                  <Eye size={17} />
                  اگر نزدیکش بودیم چه می‌دیدیم؟
                </h2>
                <p style={{ fontSize: 14, lineHeight: 1.9, color: 'var(--text-secondary)', margin: 0 }}>
                  {object.sections.upClose}
                </p>
              </section>
            </div>
          )}
        </div>
      )}

      {activeTab === 'lifecycle' && (
        <section className="panel">
          <h2 className="panel-title">
            <Sparkles size={17} />
            داستان زندگی: از تولد تا سرنوشت نهایی
          </h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
            درک این‌که این جرم از کجا آمده و میلیون‌ها یا میلیاردها سال آینده به چه چیزی تبدیل می‌شود:
          </p>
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
      )}

      {activeTab === 'discovery' && (
        <div className="detail-tab-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="panel">
              <h2 className="panel-title">
                <Telescope size={17} />
                شناسنامه کشف و رصد
              </h2>
              <div className="spec-grid">
                <div className="spec-cell">
                  <span className="spec-label">سال کشف</span>
                  <span className="spec-value">{object.discovery.year}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">وضعیت علمی</span>
                  <span
                    className="spec-value"
                    style={{
                      color:
                        object.discovery.status === 'کاندیدای علمی'
                          ? 'var(--gold)'
                          : 'var(--teal)',
                    }}
                  >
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

            {object.sections?.observation && (
              <section className="panel">
                <h2 className="panel-title">
                  <Info size={17} />
                  پژوهش‌ها و رصد امروز
                </h2>
                <p style={{ fontSize: 14, lineHeight: 1.9, color: 'var(--text-secondary)', margin: 0 }}>
                  {object.sections.observation}
                </p>
              </section>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="panel">
              <h2 className="panel-title">فاصله و زمان سفر</h2>
              <div className="spec-grid">
                <div className="spec-cell" style={{ gridColumn: '1 / -1' }}>
                  <span className="spec-label">فاصله از زمین</span>
                  <span className="spec-value">{object.distance.label}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">با سرعت نور</span>
                  <span className="spec-value">{formatLightTravel(object.distance.lightYears)}</span>
                </div>
                <div className="spec-cell">
                  <span className="spec-label">با سرعت وویجر ۱</span>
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
      )}

      {/* Prev / Next in same category */}
      {prevObj && nextObj && (
        <div className="detail-pager">
          <button
            type="button"
            className="pager-btn"
            onClick={() => {
              setActiveTab('overview');
              onSelectObject(prevObj.id);
            }}
          >
            <ChevronRight size={16} />
            <div>
              <span className="pager-label">قبلی در {catMeta?.shortName}</span>
              <strong className="pager-name">{prevObj.name}</strong>
            </div>
          </button>
          <button
            type="button"
            className="pager-btn pager-next"
            onClick={() => {
              setActiveTab('overview');
              onSelectObject(nextObj.id);
            }}
          >
            <div>
              <span className="pager-label">بعدی در {catMeta?.shortName}</span>
              <strong className="pager-name">{nextObj.name}</strong>
            </div>
            <ChevronLeft size={16} />
          </button>
        </div>
      )}

      {/* Related Objects */}
      {related.length > 0 && (
        <section style={{ marginTop: 34 }}>
          <h2 className="section-title" style={{ marginBottom: 18 }}>
            اجرام مشابه در دسته {catMeta?.shortName}
          </h2>
          <div className="object-grid">
            {related.map((item) => (
              <ObjectCard
                key={item.id}
                object={item}
                isBookmarked={bookmarkedIds.has(item.id)}
                onSelect={(id) => {
                  setActiveTab('overview');
                  onSelectObject(id);
                }}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
