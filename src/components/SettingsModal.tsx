import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Vibrate,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import './SettingsModal.css';
import {
  getStoredHapticsEnabled,
  getStoredShowFps,
  getStoredSoundEnabled,
  setStoredHapticsEnabled,
  setStoredShowFps,
  setStoredSoundEnabled,
  triggerHaptic,
} from '../utils/cosmicAudio';
import {
  clearTierCache,
  fetchStandardPackManifest,
  formatBytesFa,
  getCacheStats,
  getStoredAssetTier,
  isServiceWorkerSupported,
  isSingleFileBuild,
  isStandaloneMode,
  prefetchAssetPack,
  probeUltraPackManifest,
  setStoredAssetTier,
  type AssetPackManifest,
  type AssetTier,
  type BeforeInstallPromptEvent,
  type CacheStats,
  type PrefetchProgress,
} from '../utils/assetTier';
import { toFa } from '../utils/format';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  installPrompt: BeforeInstallPromptEvent | null;
  onInstallPromptUsed: () => void;
  isInstalled: boolean;
}

export function SettingsModal({
  open,
  onClose,
  installPrompt,
  onInstallPromptUsed,
  isInstalled,
}: SettingsModalProps) {
  const [tier, setTier] = useState<AssetTier>(getStoredAssetTier);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [swActive, setSwActive] = useState<boolean>(false);
  const [stats, setStats] = useState<CacheStats | null>(null);
  const [standardManifest, setStandardManifest] = useState<AssetPackManifest | null>(null);
  const [ultraManifest, setUltraManifest] = useState<AssetPackManifest | null>(null);
  const [progress, setProgress] = useState<PrefetchProgress | null>(null);
  const [downloadingTier, setDownloadingTier] = useState<AssetTier | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [busyClear, setBusyClear] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getStoredSoundEnabled);
  const [hapticsEnabled, setHapticsEnabled] = useState<boolean>(getStoredHapticsEnabled);
  const [showFps, setShowFps] = useState<boolean>(getStoredShowFps);
  const abortRef = useRef<AbortController | null>(null);

  const singleFile = isSingleFileBuild();
  const standalone = isInstalled || isStandaloneMode();

  const refreshStats = useCallback(async () => {
    const nextStats = await getCacheStats();
    setStats(nextStats);
    if (isServiceWorkerSupported()) {
      setSwActive(Boolean(navigator.serviceWorker.controller));
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getCacheStats().then((nextStats) => {
      if (!active) return;
      setStats(nextStats);
      if (isServiceWorkerSupported()) {
        setSwActive(Boolean(navigator.serviceWorker.controller));
      }
    });
    if (!singleFile) {
      void fetchStandardPackManifest().then((m) => {
        if (active) setStandardManifest(m);
      });
      void probeUltraPackManifest().then((m) => {
        if (active) setUltraManifest(m);
      });
    }
    return () => {
      active = false;
    };
  }, [open, singleFile]);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const handleSelectTier = (nextTier: AssetTier) => {
    setTier(nextTier);
    setStoredAssetTier(nextTier);
    if (nextTier === 'ultra' && !ultraManifest) {
      setStatusMessage(
        'ترجیح کیفیت روی Ultra ذخیره شد. تا زمان انتشار بسته 4K در v2.4 / v2.5، بافت‌های 2K استاندارد نمایش داده می‌شوند.'
      );
    } else {
      setStatusMessage(null);
    }
  };

  const handleDownloadPack = async (targetTier: AssetTier) => {
    const manifest = targetTier === 'ultra' ? ultraManifest : standardManifest;
    if (!manifest || downloadingTier) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setDownloadingTier(targetTier);
    setStatusMessage(null);

    try {
      const result = await prefetchAssetPack(manifest, setProgress, controller.signal);
      await refreshStats();
      if (result.aborted) {
        setStatusMessage('دانلود متوقف شد؛ فایل‌های دریافت‌شده در کش محفوظ ماندند.');
      } else if (result.failed > 0) {
        setStatusMessage(
          `${toFa(result.completed)} فایل ذخیره شد و ${toFa(result.failed)} فایل دریافت نشد.`
        );
      } else {
        setStatusMessage(
          `بسته آفلاین ${targetTier === 'ultra' ? 'Ultra' : 'Standard'} کامل ذخیره شد (${toFa(result.completed)} فایل).`
        );
      }
    } finally {
      setDownloadingTier(null);
      abortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortRef.current?.abort();
  };

  const handleClearAssets = async () => {
    setBusyClear(true);
    try {
      await clearTierCache('standard');
      await clearTierCache('ultra');
      await refreshStats();
      setProgress(null);
      setConfirmClear(false);
      setStatusMessage('کش بافت‌ها پاک شد. هسته برنامه برای اجرای سریع باقی ماند.');
    } finally {
      setBusyClear(false);
    }
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      onInstallPromptUsed();
    }
  };

  const stdTotal = standardManifest?.totalBytes ?? 0;
  const stdCachedCount = stats?.standard.count ?? 0;
  const stdExpectedCount = standardManifest?.count ?? 0;
  const stdComplete = stdExpectedCount > 0 && stdCachedCount >= stdExpectedCount;
  const ultraCachedCount = stats?.ultra.count ?? 0;
  const ultraExpectedCount = ultraManifest?.count ?? 0;
  const ultraComplete = ultraExpectedCount > 0 && ultraCachedCount >= ultraExpectedCount;
  const progressPct =
    progress && progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  const totalCachedBytes =
    (stats?.shell.bytes ?? 0) + (stats?.standard.bytes ?? 0) + (stats?.ultra.bytes ?? 0);

  return (
    <div
      className="kn-settings-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="kn-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kn-settings-title"
      >
        <div className="kn-settings-head">
          <div className="kn-settings-title-wrap">
            <span className="kn-settings-eyebrow mono-readout">
              ASSET TIER &amp; PWA // {singleFile ? 'SINGLEFILE' : 'v2.7'}
            </span>
            <h2 id="kn-settings-title" className="kn-settings-title">
              تنظیمات کیفیت و نسخه آفلاین
            </h2>
          </div>
          <button
            type="button"
            className="kn-settings-close"
            onClick={onClose}
            aria-label="بستن تنظیمات"
          >
            <X size={16} />
          </button>
        </div>

        <div className="kn-settings-body">
          {/* Quality Tier Selector */}
          <section className="kn-settings-section">
            <div className="kn-settings-section-head">
              <span className="kn-settings-section-title">
                <Sparkles size={14} />
                انتخاب سطح کیفیت بافت‌ها
              </span>
            </div>

            <div className="kn-tier-grid" role="radiogroup" aria-label="سطح کیفیت بافت‌ها">
              <button
                type="button"
                role="radio"
                aria-checked={tier === 'standard'}
                className={`kn-tier-card ${tier === 'standard' ? 'active' : ''}`}
                onClick={() => handleSelectTier('standard')}
              >
                <div className="kn-tier-card-top">
                  <span className="kn-tier-name">Standard</span>
                  <span className="kn-tier-size ltr">~25 MB</span>
                </div>
                <p className="kn-tier-desc">
                  بافت‌های 2K فعلی برای باز شدن سریع، مصرف حجم کمتر و اجرای روان روی همه گوشی‌ها.
                </p>
                <span className={`kn-tier-badge ${stdComplete ? 'ready' : tier === 'standard' ? 'selected' : ''}`}>
                  {stdComplete ? (
                    <>
                      <CheckCircle2 size={11} />
                      آفلاین کامل
                    </>
                  ) : tier === 'standard' ? (
                    'انتخاب فعال'
                  ) : (
                    'آماده دانلود'
                  )}
                </span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={tier === 'ultra'}
                className={`kn-tier-card ${tier === 'ultra' ? 'active' : ''}`}
                onClick={() => handleSelectTier('ultra')}
              >
                <div className="kn-tier-card-top">
                  <span className="kn-tier-name">Ultra</span>
                  <span className="kn-tier-size ltr">
                    {ultraManifest ? `4K • ${formatBytesFa(ultraManifest.totalBytes)}` : '4K / 8K'}
                  </span>
                </div>
                <p className="kn-tier-desc">
                  بافت‌های واقعی 4K سیارات منظومه شمسی و راه شیری، نقشه‌های برجستگی دهانه‌ها (Normal) و اقمار واقعی.
                </p>
                <span className={`kn-tier-badge ${ultraComplete ? 'ready' : ultraManifest ? 'ready' : tier === 'ultra' ? 'selected' : ''}`}>
                  {ultraComplete ? (
                    <>
                      <CheckCircle2 size={11} />
                      بسته 4K آفلاین کامل
                    </>
                  ) : ultraManifest ? (
                    'بسته 4K آماده دانلود'
                  ) : tier === 'ultra' ? (
                    'فعال (در انتظار بسته)'
                  ) : (
                    'در v2.4 / v2.5'
                  )}
                </span>
              </button>
            </div>

            {tier === 'ultra' && !ultraManifest && (
              <div className="kn-tier-note">
                بسته بافت‌های 4K در نسخه‌های <strong>v2.4</strong> (منظومه شمسی) و <strong>v2.5</strong> (سحابی‌ها و کهکشان‌ها) اضافه می‌شود. ترجیح شما روی <strong>Ultra</strong> ذخیره شده و به محض انتشار، خودکار فعال خواهد شد.
              </div>
            )}
          </section>

          {/* Offline Cache Manager */}
          <section className="kn-settings-section">
            <div className="kn-settings-section-head">
              <span className="kn-settings-section-title">
                <HardDrive size={14} />
                مدیریت کش آفلاین
              </span>
              {!singleFile && (
                <button
                  type="button"
                  className="kn-act-btn"
                  style={{ padding: '4px 9px', fontSize: '11px' }}
                  onClick={() => void refreshStats()}
                  aria-label="بروزرسانی حجم کش"
                >
                  <RefreshCw size={12} />
                  بروزرسانی
                </button>
              )}
            </div>

            {singleFile ? (
              <div className="kn-storage-box">
                <p className="kn-tier-desc">
                  این نسخه، آرشیو تک‌فایلی است. برای دانلود مرحله‌ای بافت‌های 4K و نصب اپلیکیشن اندروید، از نسخه PWA چندفایلی استفاده کنید.
                </p>
              </div>
            ) : (
              <div className="kn-storage-box">
                <div className="kn-storage-stats">
                  <div className="kn-stat-cell">
                    <span className="kn-stat-label">هسته برنامه</span>
                    <span className="kn-stat-val">{formatBytesFa(stats?.shell.bytes ?? 0)}</span>
                  </div>
                  <div className="kn-stat-cell">
                    <span className="kn-stat-label">بافت Standard</span>
                    <span className="kn-stat-val">
                      {formatBytesFa(stats?.standard.bytes ?? 0)}
                    </span>
                  </div>
                  <div className="kn-stat-cell">
                    <span className="kn-stat-label">بافت Ultra</span>
                    <span className="kn-stat-val">{formatBytesFa(stats?.ultra.bytes ?? 0)}</span>
                  </div>
                </div>

                <div className="kn-progress-meta">
                  <span>
                    <Database size={12} style={{ verticalAlign: '-2px', marginLeft: '4px' }} />
                    جمع کش فعلی: <strong>{formatBytesFa(totalCachedBytes)}</strong>
                    {(stdExpectedCount > 0 || ultraExpectedCount > 0) && (
                      <>
                        {' '}
                        (Standard: {toFa(stdCachedCount)}/{toFa(stdExpectedCount)}
                        {ultraExpectedCount > 0
                          ? ` • Ultra: ${toFa(ultraCachedCount)}/${toFa(ultraExpectedCount)}`
                          : ''}
                        )
                      </>
                    )}
                  </span>
                  {stats?.quotaBytes && (
                    <span className="ltr">
                      {formatBytesFa(stats.usageBytes ?? totalCachedBytes)} /{' '}
                      {formatBytesFa(stats.quotaBytes)}
                    </span>
                  )}
                </div>

                {progress && (downloadingTier !== null || progress.done > 0) && (
                  <div className="kn-progress-wrap" aria-live="polite">
                    <div className="kn-progress-bar">
                      <div className="kn-progress-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                    <div className="kn-progress-meta">
                      <span>
                        {toFa(progress.done)} از {toFa(progress.total)} فایل ({toFa(progressPct)}٪)
                      </span>
                      <span>
                        {formatBytesFa(progress.bytesDone)} / {formatBytesFa(progress.bytesTotal)}
                      </span>
                    </div>
                  </div>
                )}

                <div className="kn-storage-actions">
                  {downloadingTier ? (
                    <button type="button" className="kn-act-btn danger" onClick={handleCancelDownload}>
                      توقف دانلود
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="kn-act-btn primary"
                        disabled={!standardManifest || stdComplete}
                        onClick={() => void handleDownloadPack('standard')}
                      >
                        <Download size={14} />
                        {stdComplete
                          ? 'بسته Standard کامل ذخیره شده'
                          : `ذخیره آفلاین Standard${stdTotal ? ` (${formatBytesFa(stdTotal)})` : ''}`}
                      </button>

                      {ultraManifest && (
                        <button
                          type="button"
                          className="kn-act-btn"
                          disabled={ultraComplete}
                          onClick={() => void handleDownloadPack('ultra')}
                        >
                          <Download size={14} />
                          {ultraComplete
                            ? 'بسته 4K Ultra کامل ذخیره شده'
                            : `دانلود 4K Ultra (${formatBytesFa(ultraManifest.totalBytes)})`}
                        </button>
                      )}
                    </>
                  )}

                  {!downloadingTier &&
                    ((stats?.standard.count ?? 0) > 0 || (stats?.ultra.count ?? 0) > 0) &&
                    (!confirmClear ? (
                      <button
                        type="button"
                        className="kn-act-btn danger"
                        onClick={() => setConfirmClear(true)}
                      >
                        <Trash2 size={14} />
                        پاک کردن کش
                      </button>
                    ) : (
                      <span className="kn-confirm-row">
                        <span>مطمئنی؟</span>
                        <button
                          type="button"
                          className="kn-act-btn danger"
                          disabled={busyClear}
                          onClick={() => void handleClearAssets()}
                        >
                          بله، پاک شود
                        </button>
                        <button
                          type="button"
                          className="kn-act-btn"
                          onClick={() => setConfirmClear(false)}
                        >
                          انصراف
                        </button>
                      </span>
                    ))}
                </div>

                {statusMessage && <div className="kn-tier-note">{statusMessage}</div>}
              </div>
            )}
          </section>

          {/* UX, Soundscape & Performance Monitor */}
          <section className="kn-settings-section">
            <div className="kn-settings-section-head">
              <span className="kn-settings-section-title">
                <Activity size={14} />
                تجربه لمسی، صدا و پایشگر عملکرد
              </span>
            </div>
            <div className="kn-storage-actions">
              <button
                type="button"
                className={`kn-act-btn ${soundEnabled ? 'primary' : ''}`}
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  setStoredSoundEnabled(next);
                  triggerHaptic(8);
                }}
              >
                <Volume2 size={14} />
                صدای کیهانی: {soundEnabled ? 'روشن' : 'خاموش'}
              </button>
              <button
                type="button"
                className={`kn-act-btn ${hapticsEnabled ? 'primary' : ''}`}
                onClick={() => {
                  const next = !hapticsEnabled;
                  setHapticsEnabled(next);
                  setStoredHapticsEnabled(next);
                  if (next) triggerHaptic(12);
                }}
              >
                <Vibrate size={14} />
                لرزش لمسی: {hapticsEnabled ? 'روشن' : 'خاموش'}
              </button>
              <button
                type="button"
                className={`kn-act-btn ${showFps ? 'primary' : ''}`}
                onClick={() => {
                  const next = !showFps;
                  setShowFps(next);
                  setStoredShowFps(next);
                  triggerHaptic(8);
                }}
              >
                <Activity size={14} />
                نمایشگر FPS: {showFps ? 'روشن' : 'خاموش'}
              </button>
            </div>
            <p className="kn-install-hint">
              در جهان 3D می‌توانید با <strong>دابل‌تپ (یا دابل‌کلیک)</strong> روی بوم، نرم به جرم هدف زوم کنید. صدای محیطی با Web Audio API ساخته می‌شود و هیچ فایل صوتی سنگینی دانلود نمی‌کند.
            </p>
          </section>

          {/* PWA Status & Install */}
          <section className="kn-settings-section">
            <div className="kn-settings-section-head">
              <span className="kn-settings-section-title">
                <Smartphone size={14} />
                وضعیت اپلیکیشن و نصب (PWA)
              </span>
            </div>

            <div className="kn-pwa-status-row">
              <span className={`kn-status-chip ${online ? 'ok' : 'warn'}`}>
                {online ? <Wifi size={13} /> : <WifiOff size={13} />}
                {online ? 'آنلاین' : 'حالت آفلاین'}
              </span>
              <span className={`kn-status-chip ${swActive || singleFile ? 'ok' : ''}`}>
                <ShieldCheck size={13} />
                {singleFile
                  ? 'آرشیو تک‌فایلی'
                  : swActive
                    ? 'سرویس‌ورکر فعال (آفلاین آماده)'
                    : 'سرویس‌ورکر در حال راه‌اندازی'}
              </span>
              {standalone && (
                <span className="kn-status-chip ok">
                  <CheckCircle2 size={13} />
                  نصب‌شده
                </span>
              )}
            </div>

            {!singleFile && !standalone && (
              installPrompt ? (
                <div>
                  <button
                    type="button"
                    className="kn-act-btn primary"
                    onClick={() => void handleInstall()}
                  >
                    <Download size={14} />
                    نصب کیهان‌نامه روی صفحه اصلی
                  </button>
                </div>
              ) : (
                <p className="kn-install-hint">
                  برای نصب روی اندروید یا دسکتاپ: از منوی مرورگر (⋮) گزینه{' '}
                  <strong>«افزودن به صفحه اصلی»</strong> یا <strong>«Install app»</strong> را انتخاب کنید.
                </p>
              )
            )}
          </section>
        </div>

        <div className="kn-settings-foot">
          <span>کیهان‌نامه — معماری چندفایلی PWA</span>
          <span className="mono-readout">BUILD v2.7</span>
        </div>
      </div>
    </div>
  );
}
