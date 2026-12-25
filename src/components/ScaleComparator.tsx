import { ArrowLeftRight, Orbit, Ruler } from 'lucide-react';
import { useState } from 'react';
import { SCALE_OBJECTS } from '../data/catalog';
import { formatRadiusKm, formatRatio, toFa } from '../utils/format';

interface ScalePreset {
  id: string;
  label: string;
  a: string;
  b: string;
  note?: string;
}

const SCALE_PRESETS: ScalePreset[] = [
  { id: 'earth-jup', label: 'زمین کنار مشتری', a: 'earth', b: 'jupiter' },
  { id: 'sun-uy', label: 'خورشید کنار UY Scuti', a: 'sun', b: 'uy-scuti' },
  {
    id: 'merc-ton',
    label: 'مدار عطارد کنار TON 618',
    a: 'mercury',
    b: 'ton-618',
    note: 'فاصله مدار عطارد تا خورشید حدود ۵۷.۹ میلیون کیلومتر است؛ افق رویداد TON 618 بیش از ۳٬۳۰۰ برابر پهن‌تر از آن است!',
  },
  { id: 'earth-sgr', label: 'زمین کنار Sgr A*', a: 'earth', b: 'sagittarius-a' },
  { id: 'sun-steph', label: 'خورشید کنار Stephenson 2-18', a: 'sun', b: 'stephenson-2-18' },
];

interface ScaleComparatorProps {
  defaultA?: string;
  defaultB?: string;
  title?: string;
  onOpenUniverse?: (objectId: string) => void;
  compact?: boolean;
}

const MERCURY_ORBIT_KM = 57_909_050;

export function ScaleComparator({
  defaultA = 'earth',
  defaultB = 'jupiter',
  title = 'مقایسه مقیاس واقعی دو جرم کیهانی',
  onOpenUniverse,
  compact = false,
}: ScaleComparatorProps) {
  const safeDefaultA = SCALE_OBJECTS.some((o) => o.id === defaultA) ? defaultA : SCALE_OBJECTS[0].id;
  const safeDefaultB = SCALE_OBJECTS.some((o) => o.id === defaultB) ? defaultB : SCALE_OBJECTS[1].id;

  const [objAId, setObjAId] = useState(safeDefaultA);
  const [objBId, setObjBId] = useState(safeDefaultB);
  const [mode, setMode] = useState<'log' | 'linear'>('log');

  const objA = SCALE_OBJECTS.find((o) => o.id === objAId) ?? SCALE_OBJECTS[0];
  const objB = SCALE_OBJECTS.find((o) => o.id === objBId) ?? SCALE_OBJECTS[1];

  const radA = objA.scale!.radiusKm;
  const radB = objB.scale!.radiusKm;
  const maxR = Math.max(radA, radB, 1);
  const minR = Math.max(Math.min(radA, radB), 0.001);
  const ratio = maxR / minR;

  const logA = Math.log10(radA + 1);
  const logB = Math.log10(radB + 1);
  const logMax = Math.max(logA, logB, 1);

  const maxDia = compact ? 116 : 148;
  const sizeA =
    mode === 'log'
      ? Math.max(20, (logA / logMax) * maxDia)
      : Math.max(4, (radA / maxR) * maxDia);
  const sizeB =
    mode === 'log'
      ? Math.max(20, (logB / logMax) * maxDia)
      : Math.max(4, (radB / maxR) * maxDia);

  const bigger = radA >= radB ? objA : objB;
  const smaller = radA >= radB ? objB : objA;

  const activePreset = SCALE_PRESETS.find(
    (p) => (p.a === objAId && p.b === objBId) || (p.a === objBId && p.b === objAId)
  );
  const showsMercuryOrbit =
    (objAId === 'ton-618' && objBId === 'mercury') ||
    (objBId === 'ton-618' && objAId === 'mercury');

  const handleSwap = () => {
    setObjAId(objBId);
    setObjBId(objAId);
  };

  return (
    <section className="panel" aria-label={title}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 12,
        }}
      >
        <h2 className="panel-title" style={{ marginBottom: 0 }}>
          <Ruler size={17} />
          {title}
        </h2>
        <div
          style={{
            display: 'inline-flex',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
          }}
          role="group"
          aria-label="حالت نمایش مقیاس"
        >
          <button
            type="button"
            onClick={() => setMode('log')}
            style={{
              padding: '4px 10px',
              fontSize: 11.5,
              border: 'none',
              cursor: 'pointer',
              background: mode === 'log' ? '#f5f6f8' : 'transparent',
              color: mode === 'log' ? '#020305' : 'var(--text-secondary)',
              fontWeight: mode === 'log' ? 700 : 500,
            }}
          >
            لگاریتمی
          </button>
          <button
            type="button"
            onClick={() => setMode('linear')}
            style={{
              padding: '4px 10px',
              fontSize: 11.5,
              border: 'none',
              cursor: 'pointer',
              background: mode === 'linear' ? '#f5f6f8' : 'transparent',
              color: mode === 'linear' ? '#020305' : 'var(--text-secondary)',
              fontWeight: mode === 'linear' ? 700 : 500,
            }}
          >
            خطی واقعی
          </button>
        </div>
      </div>

      {/* Quick iconic comparison presets */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {SCALE_PRESETS.map((p) => {
          const isCur = activePreset?.id === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setObjAId(p.a);
                setObjBId(p.b);
              }}
              style={{
                padding: '4px 10px',
                fontSize: 11.5,
                borderRadius: 2,
                border: `1px solid ${isCur ? '#f5f6f8' : 'var(--border)'}`,
                background: isCur ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.02)',
                color: isCur ? '#f5f6f8' : 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Object pickers + swap */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          gap: 8,
          alignItems: 'center',
          marginBottom: 14,
        }}
      >
        <select
          className="select-ctrl"
          style={{ width: '100%' }}
          value={objAId}
          onChange={(e) => setObjAId(e.target.value)}
          aria-label="انتخاب جرم اول"
        >
          {SCALE_OBJECTS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({o.englishName})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ghost-btn"
          onClick={handleSwap}
          aria-label="جابه‌جایی دو جرم"
          title="جابه‌جایی دو جرم"
          style={{ padding: '7px 9px' }}
        >
          <ArrowLeftRight size={14} />
        </button>
        <select
          className="select-ctrl"
          style={{ width: '100%' }}
          value={objBId}
          onChange={(e) => setObjBId(e.target.value)}
          aria-label="انتخاب جرم دوم"
        >
          {SCALE_OBJECTS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({o.englishName})
            </option>
          ))}
        </select>
      </div>

      {/* Visual comparison arena */}
      <div className="compare-stage" style={compact ? { minHeight: 168 } : undefined}>
        <div className="scale-sphere-wrap">
          <div
            className="scale-circle"
            style={{
              width: sizeA,
              height: sizeA,
              background: objA.scale?.isBlackHole
                ? '#020308'
                : `radial-gradient(circle at 35% 32%, rgba(255,255,255,0.62) 0%, ${objA.scale?.color || '#7fb9ff'} 48%, #05070c 100%)`,
              borderColor: objA.scale?.isBlackHole ? '#e5b567' : 'rgba(255,255,255,0.22)',
              borderWidth: objA.scale?.isBlackHole ? 2.5 : 1,
            }}
          />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{objA.name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>شعاع: {formatRadiusKm(radA)}</div>
            {objA.scale?.massLabel && (
              <div className="ltr" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {objA.scale.massLabel}
              </div>
            )}
          </div>
          {onOpenUniverse && (
            <button
              type="button"
              className="ghost-btn"
              style={{ marginTop: 4, padding: '3px 8px', fontSize: 11 }}
              onClick={() => onOpenUniverse(objA.id)}
            >
              <Orbit size={11} />
              در جهان 3D
            </button>
          )}
        </div>

        <div className="scale-sphere-wrap">
          <div
            className="scale-circle"
            style={{
              width: sizeB,
              height: sizeB,
              background: objB.scale?.isBlackHole
                ? '#020308'
                : `radial-gradient(circle at 35% 32%, rgba(255,255,255,0.62) 0%, ${objB.scale?.color || '#f0b868'} 48%, #05070c 100%)`,
              borderColor: objB.scale?.isBlackHole ? '#e5b567' : 'rgba(255,255,255,0.22)',
              borderWidth: objB.scale?.isBlackHole ? 2.5 : 1,
            }}
          />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{objB.name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>شعاع: {formatRadiusKm(radB)}</div>
            {objB.scale?.massLabel && (
              <div className="ltr" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {objB.scale.massLabel}
              </div>
            )}
          </div>
          {onOpenUniverse && (
            <button
              type="button"
              className="ghost-btn"
              style={{ marginTop: 4, padding: '3px 8px', fontSize: 11 }}
              onClick={() => onOpenUniverse(objB.id)}
            >
              <Orbit size={11} />
              در جهان 3D
            </button>
          )}
        </div>
      </div>

      <div className="ratio-banner">
        {objA.id === objB.id ? (
          <span>هر دو جرم یکی هستند — {objA.name} شعاعی برابر با {formatRadiusKm(radA)} دارد.</span>
        ) : (
          <span>
            شعاع <strong>{bigger.name}</strong> حدود{' '}
            <strong style={{ color: 'var(--gold)' }}>{formatRatio(ratio)} برابر</strong> شعاع{' '}
            <strong>{smaller.name}</strong> است{' '}
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              ({mode === 'log' ? 'نمایش لگاریتمی برای دید هم‌زمان' : 'نمایش خطی واقعی'}).
            </span>
          </span>
        )}
      </div>

      {showsMercuryOrbit && (
        <div
          style={{
            marginTop: 10,
            padding: '9px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'rgba(217, 164, 91, 0.08)',
            border: '1px solid rgba(217, 164, 91, 0.25)',
            fontSize: 12,
            color: 'var(--text-secondary)',
          }}
        >
          مقایسه مداری: شعاع مدار عطارد حول خورشید <strong>{toFa('57.9')} میلیون کیلومتر</strong> است، در حالی که افق رویداد <strong>TON 618</strong> بیش از <strong>{formatRatio(194_000_000_000 / MERCURY_ORBIT_KM)} برابر</strong> از کل مدار عطارد بزرگ‌تر است!
        </div>
      )}

      {activePreset?.note && !showsMercuryOrbit && (
        <div
          style={{
            marginTop: 10,
            fontSize: 12,
            color: 'var(--text-secondary)',
          }}
        >
          {activePreset.note}
        </div>
      )}
    </section>
  );
}
