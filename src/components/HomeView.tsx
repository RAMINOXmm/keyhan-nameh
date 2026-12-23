import { ArrowLeft, Clock, FlaskConical, Orbit } from 'lucide-react';
import { CATEGORIES, COSMIC_STATS_2026 } from '../data/categories';
import { ALL_OBJECTS, getCategoryCount } from '../data/catalog';
import type { CategoryId } from '../types/cosmos';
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
    <div>
      {/* Hero */}
      <section className="hero-section">
        <img className="hero-bg" src="/images/hero_cosmos.jpg" alt="کهکشان مارپیچی در اعماق کیهان" />
        <div className="hero-scrim" />
        <div className="container">
          <div className="hero-content">
            <p className="hero-kicker">دایره‌المعارف علمی و کاوشگر تعاملی فضا — ویرایش دسامبر ۲۰۲۶</p>
            <h1 className="hero-title">هر آن‌چه بشر در کیهان کشف کرده، در یک نگاه روشن</h1>
            <p className="hero-desc">
              از سیاره‌های زنده و ستاره‌های در حال مرگ تا سیاهچاله‌های تازه‌کشف‌شده <span className="ltr">Gaia DR4</span> و آرشیو فراسیاره‌های ناسا — با زبان دقیق و روان فارسی، مقایسه مقیاس و پرواز در <strong style={{ whiteSpace: 'nowrap' }}>جهان 3D</strong>.
            </p>
            <div className="hero-actions">
              <button className="btn-primary" onClick={() => onOpenUniverse('earth')}>
                <Orbit size={17} />
                ورود به جهان 3D (شروع از زمین)
              </button>
              <button className="btn-secondary" onClick={() => onNavigate('explore')}>
                کاوشگر {toFa(ALL_OBJECTS.length)} جرم کلیدی
                <ArrowLeft size={15} />
              </button>
              <button className="btn-secondary" onClick={() => onNavigate('timeline')}>
                <Clock size={15} />
                خط زمانی
              </button>
            </div>
            <div className="quick-start-row" aria-label="شروع سریع بر اساس موضوع">
              <span className="qs-label">شروع سریع:</span>
              <button type="button" className="qs-chip" onClick={() => onOpenUniverse('solar-system')}>
                منظومه شمسی در 3D
              </button>
              <button type="button" className="qs-chip" onClick={() => onSelectCategory('blackHoles')}>
                عجیب‌ترین سیاهچاله‌ها
              </button>
              <button
                type="button"
                className="qs-chip"
                onClick={() => {
                  document.getElementById('discoveries-2026')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                کشفیات جدید ۲۰۲۶
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live 2026 KPI Row */}
      <section className="stats-strip" aria-label="آمار به‌روز کیهان‌شناسی">
        {COSMIC_STATS_2026.map((item) => (
          <div key={item.label} className="stat-item">
            <div className="stat-num">{item.value}</div>
            <div className="stat-lbl">{item.label}</div>
            <div className="stat-note">{item.note}</div>
          </div>
        ))}
      </section>

      {/* 6 Categories */}
      <section className="section-block">
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">دسته‌بندی‌های اصلی کیهان</h2>
              <p className="section-sub">روی هر دسته بزن تا شناسنامه علمی، فاصله، مقیاس، سرگذشت و نکات جالب اجرام آن را ببینی.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('explore')}>
              نمایش همه
              <ArrowLeft size={15} />
            </button>
          </div>

          <div className="category-grid">
            {CATEGORIES.map((cat) => (
              <button key={cat.id} className="cat-card" onClick={() => onSelectCategory(cat.id)}>
                <img src={cat.image} alt={cat.name} loading="lazy" />
                <div className="cat-scrim" />
                <div className="cat-body">
                  <div className="cat-count">{toFa(getCategoryCount(cat.id))} مدخل علمی</div>
                  <h3 className="cat-name">{cat.name}</h3>
                  <p className="cat-desc">{cat.description}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2026 Discoveries */}
      <section id="discoveries-2026" className="section-block" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">کشفیات شاخص سال ۲۰۲۶</h2>
              <p className="section-sub">جدیدترین یافته‌های تلسکوپ‌های Gaia DR4، جیمز وب و پژوهش‌های کوتوله‌های سفید.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('timeline')}>
              مشاهده خط زمانی کامل
              <ArrowLeft size={15} />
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

      {/* Stellar Death & Cosmic Recycling Callout */}
      <section className="section-block" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="editorial-banner">
            <div className="editorial-text">
              <p className="hero-kicker">مفهوم کلیدی اخترفیزیک</p>
              <h2 className="section-title">ستاره‌ای که می‌میرد دقیقاً به چه تبدیل می‌شود؟</h2>
              <p className="section-sub" style={{ marginTop: 10, fontSize: 14 }}>
                یک ستاره پس از مرگ مستقیماً سیاره نمی‌شود؛ هسته آن به کوتوله سفید، ستاره نوترونی یا سیاهچاله تبدیل می‌شود و گازهای سرشار از کربن، اکسیژن و آهن که به فضا می‌ریزد، مواد سازنده ستاره‌ها و سیاره‌های نسل بعد است.
              </p>
              <div className="cycle-steps">
                <span className="cycle-chip">سحابی</span>
                <span>←</span>
                <span className="cycle-chip">ستاره زنده</span>
                <span>←</span>
                <span className="cycle-chip">ابرنواختر / سحابی سیاره‌نما</span>
                <span>←</span>
                <span className="cycle-chip">بقایای فشرده + نسل جدید سیاره‌ها</span>
              </div>
              <div className="hero-actions">
                <button className="btn-primary" onClick={() => onNavigate('lab')}>
                  <FlaskConical size={16} />
                  آزمایش چرخه حیات ستاره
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
      <section className="section-block" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="section-header">
            <div>
              <h2 className="section-title">مدخل‌های برگزیده</h2>
              <p className="section-sub">شروع سریع با شناخته‌شده‌ترین و شگفت‌انگیزترین اجرام کشف‌شده.</p>
            </div>
            <button className="text-link-btn" onClick={() => onNavigate('explore')}>
              همه {toFa(ALL_OBJECTS.length)} جرم
              <ArrowLeft size={15} />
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
