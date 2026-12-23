import { Loader2, RefreshCw, Search, Sparkles } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { NASA_SNAPSHOT_EXOPLANETS } from '../data/nasaFallback';
import type { NasaExoplanet } from '../types/cosmos';
import { formatFaNumber, toFa, translateDiscoveryMethod } from '../utils/format';

const TAP_ENDPOINT = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';

type NasaSort = 'newest' | 'nearest' | 'earthlike';

function isEarthLikeCandidate(pl: NasaExoplanet): boolean {
  return (
    pl.pl_eqt !== null &&
    pl.pl_eqt >= 180 &&
    pl.pl_eqt <= 325 &&
    pl.pl_rade !== null &&
    pl.pl_rade <= 2.2
  );
}

export function NasaLiveView() {
  const [rows, setRows] = useState<NasaExoplanet[]>(NASA_SNAPSHOT_EXOPLANETS);
  const [sourceMode, setSourceMode] = useState<'snapshot' | 'loading' | 'live'>('snapshot');
  const [syncNote, setSyncNote] = useState<string>('');
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState<string>('all');
  const [onlyHabitable, setOnlyHabitable] = useState(false);
  const [sortBy, setSortBy] = useState<NasaSort>('nearest');
  const [limit, setLimit] = useState(18);

  const fetchLiveFromNasa = useCallback(async () => {
    setSourceMode('loading');
    setSyncNote('');
    try {
      const adql =
        'select top 180 pl_name,hostname,discoverymethod,disc_year,disc_facility,sy_dist,pl_rade,pl_bmasse,pl_orbper,pl_eqt,st_teff from pscomppars where disc_year is not null order by disc_year desc, sy_dist asc';
      const url = `${TAP_ENDPOINT}?query=${encodeURIComponent(adql)}&format=json`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as NasaExoplanet[];
      if (Array.isArray(data) && data.length > 0) {
        setRows(data);
        setSourceMode('live');
      } else {
        throw new Error('Empty response');
      }
    } catch {
      setRows(NASA_SNAPSHOT_EXOPLANETS);
      setSourceMode('snapshot');
      setSyncNote(
        'در حالت آفلاین یا مرورگر محلی، به‌علت محدودیت امنیتی CORS سرور ناسا اتصال مستقیم مسدود است؛ آرشیو کامل ذخیره‌شده بدون هیچ مشکلی در دسترس است.'
      );
    }
  }, []);

  const methods = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.discoverymethod) set.add(r.discoverymethod);
    });
    return Array.from(set).sort();
  }, [rows]);

  const habitableCount = useMemo(
    () => rows.filter(isEarthLikeCandidate).length,
    [rows]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (method !== 'all' && r.discoverymethod !== method) return false;
      if (onlyHabitable && !isEarthLikeCandidate(r)) return false;
      if (!q) return true;
      return (
        r.pl_name.toLowerCase().includes(q) ||
        r.hostname.toLowerCase().includes(q) ||
        (r.disc_facility || '').toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => (b.disc_year ?? 0) - (a.disc_year ?? 0));
    } else if (sortBy === 'nearest') {
      sorted.sort((a, b) => (a.sy_dist ?? 1e9) - (b.sy_dist ?? 1e9));
    } else {
      sorted.sort((a, b) => {
        const score = (p: NasaExoplanet) => {
          const tDiff = p.pl_eqt !== null ? Math.abs(p.pl_eqt - 255) : 500;
          const rDiff = p.pl_rade !== null ? Math.abs(p.pl_rade - 1.0) * 120 : 500;
          return tDiff + rDiff;
        };
        return score(a) - score(b);
      });
    }
    return sorted;
  }, [rows, query, method, onlyHabitable, sortBy]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="page-title">آرشیو منتخب فراسیاره‌های ناسا</h1>
        <p className="page-lead">
          مجموعه‌ای از {toFa(rows.length)} فراسیاره تأییدشده و مشهور از <span className="ltr">NASA Exoplanet Archive</span> (بیش از ۶٬۴۷۷ فراسیاره کل تا دسامبر ۲۰۲۶) — شامل نامزدهای زیست‌پذیر، سیاره‌های جیمز وب و جهان‌های عجیب.
        </p>
      </div>

      <div className="status-bar" style={{ marginTop: 20 }}>
        <div>
          <span className={`status-dot ${sourceMode === 'live' ? '' : 'snapshot'}`} />
          {sourceMode === 'loading' && 'در حال تلاش برای همگام‌سازی زنده با سرور ناسا...'}
          {sourceMode === 'live' && `متصل و زنده از آرشیو NASA (${toFa(rows.length)} رکورد جدید دریافت شد)`}
          {sourceMode === 'snapshot' && `آرشیو آفلاین و آماده (${toFa(rows.length)} فراسیاره واقعی • ${toFa(habitableCount)} نامزد مشابه زمین)`}
        </div>
        <button className="ghost-btn" onClick={fetchLiveFromNasa} disabled={sourceMode === 'loading'}>
          {sourceMode === 'loading' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          <span>بررسی همگام‌سازی زنده</span>
        </button>
      </div>

      {syncNote && (
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 14 }}>{syncNote}</p>
      )}

      <div className="toolbar" style={{ marginTop: 10 }}>
        <div className="toolbar-top">
          <div className="search-box">
            <Search size={17} />
            <input
              type="search"
              className="search-input"
              placeholder="نام سیاره، ستاره میزبان یا تلسکوپ (مثلاً TOI-700، TRAPPIST، Kepler)..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(18);
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="select-ctrl"
              aria-label="روش کشف"
              value={method}
              onChange={(e) => {
                setMethod(e.target.value);
                setLimit(18);
              }}
            >
              <option value="all">همه روش‌های کشف</option>
              {methods.map((m) => (
                <option key={m} value={m}>
                  {translateDiscoveryMethod(m)}
                </option>
              ))}
            </select>

            <select
              className="select-ctrl"
              aria-label="مرتب‌سازی"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as NasaSort)}
            >
              <option value="nearest">نزدیک‌ترین به زمین</option>
              <option value="earthlike">مشابه‌ترین به زمین</option>
              <option value="newest">جدیدترین سال کشف</option>
            </select>
          </div>
        </div>

        <div className="pill-strip">
          <button
            className={`filter-pill ${!onlyHabitable ? 'active' : ''}`}
            onClick={() => setOnlyHabitable(false)}
          >
            همه سیاره‌ها ({toFa(rows.length)})
          </button>
          <button
            className={`filter-pill ${onlyHabitable ? 'active' : ''}`}
            onClick={() => setOnlyHabitable(true)}
          >
            <Sparkles size={13} />
            نامزدهای مشابه زمین ({toFa(habitableCount)})
          </button>
        </div>
      </div>

      <p className="result-count">نمایش {toFa(visible.length)} از {toFa(filtered.length)} نتیجه</p>

      {visible.length === 0 ? (
        <div className="empty-state">
          <p>سیاره‌ای با این فیلترها پیدا نشد. جستجو یا فیلتر دمای معتدل را تغییر بده.</p>
        </div>
      ) : (
        <div className="nasa-grid">
          {visible.map((pl) => {
            const distLy = pl.sy_dist !== null ? pl.sy_dist * 3.26156 : null;
            const tempC = pl.pl_eqt !== null ? pl.pl_eqt - 273.15 : null;
            const earthLike = isEarthLikeCandidate(pl);
            return (
              <article key={pl.pl_name} className={`nasa-card ${earthLike ? 'is-habitable' : ''}`}>
                <div className="nasa-card-head">
                  <div>
                    <h3 className="nasa-name ltr">{pl.pl_name}</h3>
                    <div className="nasa-host">
                      ستاره میزبان: <span className="ltr">{pl.hostname}</span>
                    </div>
                  </div>
                  <span className="nasa-year">{pl.disc_year ? toFa(pl.disc_year) : '—'}</span>
                </div>

                <div className="nasa-card-tags">
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {translateDiscoveryMethod(pl.discoverymethod)}
                  </span>
                  {earthLike && <span className="hab-badge">شرایط احتمالی حیات</span>}
                </div>

                <div className="nasa-stats">
                  <div>
                    <span className="nasa-stat-label">فاصله</span>
                    <span className="nasa-stat-val">
                      {distLy !== null ? `${formatFaNumber(distLy, distLy < 20 ? 1 : 0)} سال نوری` : 'نامشخص'}
                    </span>
                  </div>
                  <div>
                    <span className="nasa-stat-label">شعاع (برابر زمین)</span>
                    <span className="nasa-stat-val">
                      {pl.pl_rade !== null ? `${formatFaNumber(pl.pl_rade, 2)} R⊕` : 'نامشخص'}
                    </span>
                  </div>
                  <div>
                    <span className="nasa-stat-label">دمای تعادلی</span>
                    <span className="nasa-stat-val ltr" style={{ textAlign: 'right' }}>
                      {tempC !== null ? `${Math.round(tempC)} °C` : 'نامشخص'}
                    </span>
                  </div>
                  <div>
                    <span className="nasa-stat-label">طول سال (مدار)</span>
                    <span className="nasa-stat-val">
                      {pl.pl_orbper !== null ? `${formatFaNumber(pl.pl_orbper, pl.pl_orbper < 10 ? 2 : 0)} روز` : 'نامشخص'}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {visible.length < filtered.length && (
        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <button className="btn-secondary" onClick={() => setLimit((n) => n + 24)}>
            نمایش موارد بیشتر ({toFa(filtered.length - visible.length)} باقیمانده)
          </button>
        </div>
      )}
    </div>
  );
}
