import { ArrowLeft, Clock, FlaskConical, Orbit } from 'lucide-react';
import type { CSSProperties } from 'react';
import { CATEGORIES, COSMIC_STATS_2026 } from '../data/categories';
import { ALL_OBJECTS, getCategoryCount } from '../data/catalog';
import type { CategoryId } from '../types/cosmos';
import { getCategoryAccent, hexWithAlpha } from '../utils/accent';
import { ObjectCard } from './ObjectCard';
import { toFa } from '../utils/format';
import type { RouteTab } from './Header';

interface HomeViewProps {
  bookmarkedIds: Set<string>;
  onNavigate: (tab: RouteTab) => void;
  onSelectCategory: (cat: CategoryId) => void;
  onSelectObject: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onOpenUniverse: (objectId?: string) => void;
}

export function HomeView({
  bookmarkedIds,
  onNavigate,
  onSelectCategory,
  onSelectObject,
  onToggleBookmark,
  onOpenUniverse,
}: HomeViewProps) {
  const featured = ALL_OBJECTS.filter((o) => o.featured).slice(0, 4);
  const recent2026 = ALL_OBJECTS.filter((o) => o.yearTag === '۲۰۲۶');

  return (
    <div className="home-root">
      {/* Asymmetric Observatory Hero with subtle star-chart coordinate rules */}
      <section className="hero-section">
        <img className="hero-bg" src="/images/hero_cosmos.jpg" alt="کهکشان مارپیچی در اعماق کیهان" />
        <div className="hero-scrim" />
        <div className="hero-grid-overlay" aria-hidden="true" />
        <div className="container hero-container">
          <div className="hero-content">
            <div className="hero-index-row">
              <span className="hero-status-dot" aria-hidden="true" />
              <span className="hero-kicker mono-readout">KEYHAN-NAMEH // DEC 2026 EDITION</span>
            </div>
            <h1 className="hero-title">اطلس زندهٔ کیهان، از زمین تا مرزهای نور</h1>
            <p className="hero-desc">
              {toFa(ALL_OBJECTS.length)} جرم کلیدی کشف‌شده، آرشیو فراسیاره‌های ناسا و سفر تعاملی در{' '}
              <strong style={{ whiteSpace: 'nowrap', color: 'var(--text)' }}>جهان 3D</strong> با داده‌های دقیق و ساختار علمی بدون حاشیه.
            </p>
            <div className="hero-actions">
              <button className="btn-primary" onClick={() => onOpenUniverse('earth')}>
                <Orbit size={16} />
                <span>ورود به جهان 3D</span>
              </button>
              <button className="btn-secondary" onClick={() => onNavigate('explore')}>
                <span>مرور {toFa(ALL_OBJECTS.length)} جرم</span>
                <ArrowLeft size={15} />
              </button>
              <button className="btn-ghost-inline" onClick={() => onNavigate('timeline')}>
                <Clock size={14} />
                <span>خط زمانی</span>
              </button>
            </div>
            <div className="quick-start-row" aria-label="پرش سریع">
              <span className="qs-label">پرش سریع:</span>
              <button type="button" className="qs-link" onClick={() => onOpenUniverse('solar-system')}>
                منظومه شمسی در 3D
              </button>
              <span className="qs-sep" aria-hidden="true">/</span>
              <button type="button" className="qs-link" onClick={() => onSelectCategory('blackHoles')}>
                سیاهچاله‌ها
              </button>
              <span className="qs-sep" aria-hidden="true">/</span>
              <button
                type="button"
                className="qs-link"
                onClick={() => {
                  document.getElementById('discoveries-2026')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                کشفیات ۲۰۲۶
              </button>
            </div>
          </div>
          <div className="hero-telemetry mono-readout" aria-hidden="true">
            <span>RA 17h 45m 40s</span>
            <span>DEC −29° 00′ 28″</span>
            <span>EPOCH J2000.0</span>
          </div>
        </div>
      </section>

      {/* Razor-Ruled Telemetry KPI Strip */}
      <section className="stats-strip" aria-label="آمار به‌روز کیهان‌شناسی">
        {COSMIC_STATS_2026.map((item, idx) => (
          <div key={item.label} className="stat-item">
            <div className="stat-index mono-readout">0{idx + 1}</div>
            <div className="stat-num">{item.value}</div>
            <div className="stat-lbl">{item.label}</div>
            <div className="stat-note">{item.note}</div>
          </div>
        ))}
      </section>

      {/* 6 Sharp Architectural Category Plates */}
      <section className="section-block">
        <div className="container">
          <div className="section-header">
            <div className="section-title-group">
              <span className="section-index mono-readout">01 // ARCHIVE</span>
              <h2 className="section-title">دسته‌بندی‌های اصلی کیهان</h2>
              <p className="section-sub">فهرست علمی با ساختار واقعی، مقیاس لگاریتمی، سرگذشت و دسترسی مستقیم به نمای سه‌بعدی.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('explore')}>
              <span>نمایش همه</span>
              <ArrowLeft size={14} />
            </button>
          </div>

          <div className="category-grid">
            {CATEGORIES.map((cat, idx) => {
              const accent = getCategoryAccent(cat.id);
              const style = {
                '--cat-accent': accent,
                '--cat-accent-soft': hexWithAlpha(accent, 0.14),
              } as CSSProperties;
              return (
                <button
                  key={cat.id}
                  className="cat-card"
                  style={style}
                  onClick={() => onSelectCategory(cat.id)}
                >
                  <img src={cat.image} alt={cat.name} loading="lazy" />
                  <div className="cat-scrim" />
                  <div className="cat-body">
                    <div className="cat-top-line">
                      <span className="cat-num mono-readout">0{idx + 1}</span>
                      <span className="cat-count">{toFa(getCategoryCount(cat.id))} مدخل</span>
                    </div>
                    <h3 className="cat-name">{cat.name}</h3>
                    <p className="cat-desc">{cat.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2026 Discoveries */}
      <section id="discoveries-2026" className="section-block section-bordered">
        <div className="container">
          <div className="section-header">
            <div className="section-title-group">
              <span className="section-index mono-readout">02 // LATEST 2026</span>
              <h2 className="section-title">کشفیات شاخص سال ۲۰۲۶</h2>
              <p className="section-sub">تازه‌ترین یافته‌های Gaia DR4، جیمز وب و پژوهش‌های کوتوله‌های سفید.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('timeline')}>
              <span>خط زمانی کامل</span>
              <ArrowLeft size={14} />
            </button>
          </div>

          <div className="object-grid">
            {recent2026.map((obj) => (
              <ObjectCard
                key={obj.id}
                object={obj}
                isBookmarked={bookmarkedIds.has(obj.id)}
                onSelect={onSelectObject}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Stellar Recycling Hairline Editorial Band */}
      <section className="section-block section-bordered">
        <div className="container">
          <div className="editorial-banner">
            <div className="editorial-text">
              <span className="section-index mono-readout">03 // STELLAR LIFECYCLE</span>
              <h2 className="section-title">ستاره‌ای که می‌میرد دقیقاً به چه تبدیل می‌شود؟</h2>
              <p className="section-sub" style={{ marginTop: 10 }}>
                هسته ستاره پس از مرگ به کوتوله سفید، ستاره نوترونی یا سیاهچاله بدل می‌شود و گازهای سرشار از کربن، اکسیژن و آهن که به فضا می‌پاشد، مصالح ساخت ستاره‌ها و سیاره‌های نسل بعد است.
              </p>
              <div className="cycle-steps">
                <div className="cycle-step">
                  <span className="mono-readout">01</span>
                  <span>سحابی</span>
                </div>
                <div className="cycle-step">
                  <span className="mono-readout">02</span>
                  <span>ستاره زنده</span>
                </div>
                <div className="cycle-step">
                  <span className="mono-readout">03</span>
                  <span>ابرنواختر</span>
                </div>
                <div className="cycle-step">
                  <span className="mono-readout">04</span>
                  <span>بقایا + نسل بعد</span>
                </div>
              </div>
              <div className="hero-actions" style={{ marginTop: 22 }}>
                <button className="btn-primary" onClick={() => onNavigate('lab')}>
                  <FlaskConical size={15} />
                  <span>آزمایش چرخه حیات ستاره</span>
                </button>
              </div>
            </div>
            <div className="editorial-img">
              <img src="/images/cat_nebula.jpg" alt="سحابی باقی‌مانده از انفجار ابرنواختری" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      {/* Featured Entries */}
      <section className="section-block section-bordered">
        <div className="container">
          <div className="section-header">
            <div className="section-title-group">
              <span className="section-index mono-readout">04 // SPECIMENS</span>
              <h2 className="section-title">مدخل‌های برگزیده</h2>
              <p className="section-sub">شروع سریع با شناخته‌شده‌ترین و شگفت‌انگیزترین اجرام کشف‌شده.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('explore')}>
              <span>همه {toFa(ALL_OBJECTS.length)} جرم</span>
              <ArrowLeft size={14} />
            </button>
          </div>

          <div className="object-grid">
            {featured.map((obj) => (
              <ObjectCard
                key={obj.id}
                object={obj}
                isBookmarked={bookmarkedIds.has(obj.id)}
                onSelect={onSelectObject}
                onToggleBookmark={onToggleBookmark}
              />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
