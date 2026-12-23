import { Globe, Orbit, Ruler, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SCALE_OBJECTS } from '../data/catalog';
import { formatFaNumber, formatRadiusKm, formatRatio, toFa } from '../utils/format';

interface LabViewProps {
  onOpenUniverse: (objectId?: string) => void;
}

interface EvolutionOutcome {
  label: string;
  lifespan: string;
  giantPhase: string;
  explosion: string;
  remnant: string;
  remnantColor: string;
  recycled: string;
  starColor: string;
  nodes: string[];
}

function getEvolution(mass: number): EvolutionOutcome {
  if (mass < 0.5) {
    return {
      label: 'کوتوله سرخ کم‌جرم',
      lifespan: '۱۰۰ میلیارد تا چند تریلیون سال',
      giantPhase: 'تغییر آهسته به کوتوله آبی (بدون غول سرخ بزرگ)',
      explosion: 'بدون انفجار — پایان بسیار آرام',
      remnant: 'کوتوله سفید هلیمی',
      remnantColor: '#d9ebff',
      recycled: 'تقریباً تمام ماده‌اش را نگه می‌دارد و عناصر سنگین زیادی آزاد نمی‌کند.',
      starColor: '#d95a3f',
      nodes: ['ابر مولکولی', 'پیش‌ستاره', 'کوتوله سرخ', 'سرد شدن آرام', 'کوتوله سفید'],
    };
  }
  if (mass < 8) {
    return {
      label: 'ستاره شبیه خورشید / جرم متوسط',
      lifespan: mass < 1.3 ? 'حدود ۱۰ میلیارد سال' : `حدود ${formatFaNumber(10 / Math.pow(mass, 2.5) * 1000, 0)} میلیون سال`,
      giantPhase: 'تورم به غول سرخ عظیم',
      explosion: 'پرتاب آرام لایه‌ها (سحابی سیاره‌نما)',
      remnant: 'کوتوله سفید کربن-اکسیژنی',
      remnantColor: '#eef5ff',
      recycled: 'کربن، نیتروژن و اکسیژن آزادشده در سحابی، بذر سیاره‌های آینده می‌شود.',
      starColor: mass < 1.6 ? '#f2ba5d' : '#cfe2ff',
      nodes: ['سحابی زایشی', 'ستاره رشته اصلی', 'غول سرخ', 'سحابی سیاره‌نما', 'کوتوله سفید'],
    };
  }
  if (mass < 20) {
    return {
      label: 'ستاره پرجرم (آبی-سفید)',
      lifespan: `تنها حدود ${formatFaNumber(Math.max(8, 10000 / Math.pow(mass, 2.5)), 0)} میلیون سال`,
      giantPhase: 'ابرغول سرخ (همجوشی تا هسته آهنی)',
      explosion: 'انفجار سهمگین ابرنواختری نوع II',
      remnant: 'ستاره نوترونی / تپ‌اختر یا مگنتار',
      remnantColor: '#8cd3ff',
      recycled: 'اکسیژن، سیلیس، گوگرد و آهن را با سرعت هزاران کیلومتر بر ثانیه به فضا می‌پاشد!',
      starColor: '#7fb9ff',
      nodes: ['ابر مولکولی', 'ستاره پرجرم آبی', 'ابرغول سرخ', 'انفجار ابرنواختری', 'ستاره نوترونی'],
    };
  }
  return {
    label: 'ستاره ابرپرجرم (هیولای کیهانی)',
    lifespan: `کمتر از ${formatFaNumber(Math.max(3, 10000 / Math.pow(mass, 2.3)), 0)} میلیون سال`,
    giantPhase: 'فراغول ناپایدار / ستاره ولف-رایه',
    explosion: 'فراابرنواختر یا رمبش مستقیم هسته',
    remnant: 'سیاهچاله ستاره‌ای',
    remnantColor: '#171c26',
    recycled: 'عناصر بسیار سنگین تولید و پرتاب می‌کند و یک افق رویداد جاودانه می‌سازد.',
    starColor: '#6ca8ff',
    nodes: ['ابر متراکم', 'ابرستاره آبی', 'فراغول سرخ/آبی', 'فراابرنواختر', 'سیاهچاله ستاره‌ای'],
  };
}

export function LabView({ onOpenUniverse }: LabViewProps) {
  const [mass, setMass] = useState(1);
  const [objAId, setObjAId] = useState('earth');
  const [objBId, setObjBId] = useState('ton-618');

  const evo = useMemo(() => getEvolution(mass), [mass]);

  const objA = SCALE_OBJECTS.find((o) => o.id === objAId) ?? SCALE_OBJECTS[0];
  const objB = SCALE_OBJECTS.find((o) => o.id === objBId) ?? SCALE_OBJECTS[1];

  const radA = objA.scale!.radiusKm;
  const radB = objB.scale!.radiusKm;
  const maxR = Math.max(radA, radB);
  const minR = Math.min(radA, radB);
  const ratio = maxR / minR;

  // Logarithmic visual sizing so both tiny & huge objects stay cleanly visible
  const logA = Math.log10(radA + 1);
  const logB = Math.log10(radB + 1);
  const logMax = Math.max(logA, logB, 1);
  const sizeA = Math.max(24, (logA / logMax) * 148);
  const sizeB = Math.max(24, (logB / logMax) * 148);

  const bigger = radA >= radB ? objA : objB;
  const smaller = radA >= radB ? objB : objA;

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="page-title">آزمایشگاه تعاملی کیهان</h1>
        <p className="page-lead">
          سرنوشت ستاره‌ها را با تغییر جرم آزمایش کن، اندازه اجرام کیهانی را مقایسه کن و در جهان 3D از زمین تا TON 618 پرواز کن.
        </p>
      </div>

      <div className="lab-stack">
        {/* 1. Interactive Stellar Lifecycle Simulator */}
        <section className="panel">
          <h2 className="panel-title">
            <Sparkles size={18} />
            ۱. چرخه مرگ و تولد ستاره (بر اساس جرم)
          </h2>

          <div className="mass-slider-row">
            <div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                جرم اولیه ستاره را نسبت به خورشید انتخاب کن:
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{evo.label}</div>
            </div>
            <div className="mass-readout">{formatFaNumber(mass, mass < 1 ? 2 : 1)} برابر خورشید</div>
          </div>

          <input
            type="range"
            className="range-slider"
            min={0.1}
            max={45}
            step={0.1}
            value={mass}
            onChange={(e) => setMass(parseFloat(e.target.value))}
            aria-label="جرم ستاره"
          />

          <div className="preset-row">
            {[
              { label: 'کوتوله سرخ (۰.۲×)', val: 0.2 },
              { label: 'سرنوشت خورشید (۱×)', val: 1 },
              { label: 'ستاره شباهنگ (۲.۱×)', val: 2.1 },
              { label: 'ابرنواختر (۱۲×)', val: 12 },
              { label: 'سیاهچاله (۳۵×)', val: 35 },
            ].map((p) => (
              <button
                key={p.val}
                className={`filter-pill ${Math.abs(mass - p.val) < 0.05 ? 'active' : ''}`}
                onClick={() => setMass(p.val)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Animated SVG Lifecycle Diagram */}
          <div className="svg-stage">
            <svg viewBox="0 0 760 150" width="100%" style={{ minWidth: 560, display: 'block' }} aria-label="نمودار چرخه حیات ستاره">
              <line x1="76" y1="68" x2="684" y2="68" stroke="rgba(255,255,255,0.16)" strokeWidth="2" strokeDasharray="5 5" />
              {evo.nodes.map((node, i) => {
                const cx = 684 - i * 152;
                const isStar = i === 1;
                const isGiant = i === 2;
                const isEnd = i === 4;
                const r = isGiant ? 30 : isStar ? 21 : isEnd ? 18 : 16;
                const fill =
                  i === 0
                    ? '#43797c'
                    : isStar
                    ? evo.starColor
                    : isGiant
                    ? '#d95c38'
                    : i === 3
                    ? '#e5b567'
                    : evo.remnantColor;
                const stroke = isEnd && mass >= 20 ? '#e5b567' : 'rgba(255,255,255,0.22)';
                return (
                  <g key={node}>
                    <circle
                      cx={cx}
                      cy="68"
                      r={r}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isEnd && mass >= 20 ? 3 : 1.5}
                      style={{ transition: 'all 0.3s ease' }}
                    />
                    <text
                      x={cx}
                      y="126"
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize="13"
                      fontFamily="Vazirmatn, Tahoma, sans-serif"
                      fontWeight={isEnd ? 700 : 500}
                    >
                      {node}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="evolution-summary">
            <div className="evo-box">
              <span>طول عمر تقریبی</span>
              <strong>{evo.lifespan}</strong>
            </div>
            <div className="evo-box">
              <span>سرنوشت نهایی (بقایای هسته)</span>
              <strong style={{ color: 'var(--gold)' }}>{evo.remnant}</strong>
            </div>
            <div className="evo-box">
              <span>بازیافت به سیاره‌های نسل بعد</span>
              <strong>{evo.recycled}</strong>
            </div>
          </div>
        </section>

        {/* 2. Cosmic Scale Comparator */}
        <section className="panel">
          <h2 className="panel-title">
            <Ruler size={18} />
            ۲. مقایسه‌گر مقیاس کیهانی
          </h2>

          <div className="compare-controls">
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                جرم اول
              </label>
              <select
                className="select-ctrl"
                style={{ width: '100%' }}
                value={objAId}
                onChange={(e) => setObjAId(e.target.value)}
              >
                {SCALE_OBJECTS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.englishName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'block', marginBottom: 6 }}>
                جرم دوم
              </label>
              <select
                className="select-ctrl"
                style={{ width: '100%' }}
                value={objBId}
                onChange={(e) => setObjBId(e.target.value)}
              >
                {SCALE_OBJECTS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.englishName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="compare-stage">
            <div className="scale-sphere-wrap">
              <div
                className="scale-circle"
                style={{
                  width: sizeA,
                  height: sizeA,
                  background: objA.scale!.isBlackHole
                    ? '#020308'
                    : `radial-gradient(circle at 35% 32%, #ffffff40, ${objA.scale!.color} 58%, #05070c 100%)`,
                  borderColor: objA.scale!.isBlackHole ? '#e5b567' : 'rgba(255,255,255,0.2)',
                  borderWidth: objA.scale!.isBlackHole ? 2.5 : 1,
                }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{objA.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatRadiusKm(radA)}</div>
              </div>
            </div>

            <div className="scale-sphere-wrap">
              <div
                className="scale-circle"
                style={{
                  width: sizeB,
                  height: sizeB,
                  background: objB.scale!.isBlackHole
                    ? '#020308'
                    : `radial-gradient(circle at 35% 32%, #ffffff40, ${objB.scale!.color} 58%, #05070c 100%)`,
                  borderColor: objB.scale!.isBlackHole ? '#e5b567' : 'rgba(255,255,255,0.2)',
                  borderWidth: objB.scale!.isBlackHole ? 2.5 : 1,
                }}
              />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{objB.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatRadiusKm(radB)}</div>
              </div>
            </div>
          </div>

          <div className="ratio-banner">
            {radA === radB ? (
              <span>هر دو جرم هم‌اندازه انتخاب شده‌اند.</span>
            ) : (
              <span>
                شعاع <strong>{bigger.name}</strong> حدود <strong>{formatRatio(ratio)} برابر</strong> شعاع{' '}
                <strong>{smaller.name}</strong> است{' '}
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  (نمایش دایره‌ها لگاریتمی است تا هر دو دیده شوند).
                </span>
              </span>
            )}
          </div>
          <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8 }}>
            نکته: برای تپ‌اخترها شعاع فیزیکی و برای سیاهچاله‌ها شعاع افق رویداد (شوارتزشیلد) مقایسه شده است. جرم‌های انتخاب‌شده تا {toFa(SCALE_OBJECTS.length)} مورد شامل زمین تا TON 618 را پوشش می‌دهند.
          </p>
        </section>

        {/* 3. Live 3D Universe Explorer Integration */}
        <section className="editorial-banner">
          <div className="editorial-text">
            <p className="hero-kicker">کاوشگر بلادرنگ 3D</p>
            <h2 className="section-title">جهان 3D کیهان (از زمین تا TON 618)</h2>
            <p className="section-sub" style={{ marginTop: 8, fontSize: 14 }}>
              از سیاره زمین و ماه تا منظومه شمسی، همسایگی ستاره‌ای، کهکشان راه شیری و ابرسیاهچاله TON 618 در ۵ مقیاس پیوسته پرواز کن، هر ۶۴ جرم کاتالوگ را با فاصله واقعی و شناسنامه زنده ببین و بدون وقفه زوم کن.
            </p>
            <div className="hero-actions" style={{ marginTop: 20 }}>
              <button className="btn-primary" onClick={() => onOpenUniverse('ton-618')}>
                <Orbit size={16} />
                ورود به جهان 3D (پرواز تا TON 618)
              </button>
              <button className="btn-secondary" onClick={() => onOpenUniverse('earth')}>
                <Globe size={15} />
                شروع از زمین
              </button>
            </div>
          </div>
          <div className="editorial-img">
            <img src="/images/cat_blackhole.jpg" alt="کاوشگر سه‌بعدی کل کیهان" loading="lazy" />
          </div>
        </section>
      </div>
    </div>
  );
}
