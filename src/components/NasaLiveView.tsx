import { Loader2, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { NASA_SNAPSHOT_EXOPLANETS } from '../data/nasaFallback';
import type { NasaExoplanet } from '../types/cosmos';
import { formatFaNumber, toFa, translateDiscoveryMethod } from '../utils/format';

const TAP_ENDPOINT = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync';

export function NasaLiveView() {
  const [rows, setRows] = useState<NasaExoplanet[]>(NASA_SNAPSHOT_EXOPLANETS);
  const [sourceMode, setSourceMode] = useState<'loading' | 'live' | 'snapshot'>('snapshot');
  const [errorNote, setErrorNote] = useState<string>('');
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState<string>('all');
  const [onlyHabitable, setOnlyHabitable] = useState(false);
  const [limit, setLimit] = useState(18);

  const fetchLiveFromNasa = useCallback(async () => {
    setSourceMode('loading');
    setErrorNote('');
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
      setErrorNote(
        'دسترسی مستقیم مرورگر به سرویس TAP ناسا (به‌علت محدودیت شبکه یا CORS) در دسترس نبود؛ نسخه ذخیره‌شده واقعی آرشیو ناسا نمایش داده می‌شود.'
      );
    }
  }, []);

  useEffect(() => {
    // Attempt live sync once on mount while showing instant snapshot
    fetchLiveFromNasa();
  }, [fetchLiveFromNasa]);

  const methods = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.discoverymethod) set.add(r.discoverymethod);
    });
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (method !== 'all' && r.discoverymethod !== method) return false;
      if (onlyHabitable) {
        const tempOk = r.pl_eqt !== null && r.pl_eqt >= 180 && r.pl_eqt <= 325;
        const sizeOk = r.pl_rade !== null && r.pl_rade <= 2.2;
        if (!tempOk || !sizeOk) return false;
      }
      if (!q) return true;
      return (
        r.pl_name.toLowerCase().includes(q) ||
        r.hostname.toLowerCase().includes(q) ||
        (r.disc_facility || '').toLowerCase().includes(q)
      );
    });
  }, [rows, query, method, onlyHabitable]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="container">
      <div className="page-head">
        <h1 className="page-title">آرشیو زنده فراسیاره‌های ناسا</h1>
        <p className="page-lead">
          اتصال مستقیم به سرویس رسمی <span className="ltr">NASA Exoplanet Archive (TAP)</span> — بیش از ۶٬۴۷۷ فراسیاره تأییدشده تا دسامبر ۲۰۲۶.
        </p>
      </div>

      <div className="status-bar" style={{ marginTop: 20 }}>
        <div>
          <span className={`status-dot ${sourceMode === 'live' ? '' : 'snapshot'}`} />
          {sourceMode === 'loading' && 'در حال همگام‌سازی زنده با سرور Caltech / NASA...'}
          {sourceMode === 'live' && `متصل و زنده از آرشیو NASA (${toFa(rows.length)} رکورد جدید دریافت شد)`}
          {sourceMode === 'snapshot' && `نسخه واقعی ذخیره‌شده آرشیو NASA (${toFa(rows.length)} فراسیاره شاخص)`}
        </div>
        <button className="ghost-btn" onClick={fetchLiveFromNasa} disabled={sourceMode === 'loading'}>
          {sourceMode === 'loading' ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          <span>تلاش مجدد اتصال زنده</span>
        </button>
      </div>

      {errorNote && (
        <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 16 }}>{errorNote}</p>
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
            نامزدهای مشابه زمین (دمای معتدل و شعاع ≤ ۲.۲ زمین)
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
            return (
              <article key={pl.pl_name} className="nasa-card">
                <div className="nasa-card-head">
                  <div>
                    <h3 className="nasa-name ltr">{pl.pl_name}</h3>
                    <div className="nasa-host">
                      ستاره میزبان: <span className="ltr">{pl.hostname}</span>
                    </div>
                  </div>
                  <span className="nasa-year">{pl.disc_year ? toFa(pl.disc_year) : '—'}</span>
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10 }}>
                  روش: {translateDiscoveryMethod(pl.discoverymethod)}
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
