import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  List,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  Tag,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { ALL_OBJECTS, OBJECTS_BY_ID } from '../data/catalog';
import { CATEGORIES } from '../data/categories';
import {
  getObjectChapterLabel,
  TOUR_ROUTES,
  TOUR_ROUTES_BY_ID,
} from '../data/tours';
import { SCALE_TIERS, UNIVERSE_NODE_MAP } from '../data/universeCoords';
import type { CategoryId } from '../types/cosmos';
import type { ProjectedLabel, ScaleTierId, UniverseSnapshot } from '../types/universe';
import { UniverseEngine } from '../universe/UniverseEngine';
import { registerUltraAssetMap } from '../universe/v2/assetManager';
import { getStoredAssetTier, probeUltraPackManifest } from '../utils/assetTier';
import {
  cosmicAudio,
  getStoredShowFps,
  getStoredSoundEnabled,
  setStoredSoundEnabled,
  triggerHaptic,
} from '../utils/cosmicAudio';
import { getObjectAccent, hexWithAlpha } from '../utils/accent';
import { formatLightTravel, toFa } from '../utils/format';
import './UniverseView.css';

interface UniverseViewProps {
  initialObjectId?: string | null;
  bookmarkedIds: Set<string>;
  onBack: () => void;
  onOpenObjectDetail: (id: string) => void;
  onOpenExplore: () => void;
  onToggleBookmark: (id: string) => void;
  onObjectChange?: (id: string | null) => void;
}

type DrawerFilter = CategoryId | 'all' | 'saved';
type QualityMode = 'auto' | 'high' | 'ultra';

interface SavedTourProgress {
  routeId: string;
  index: number;
}

const SPEED_STEPS = [0.5, 1, 3] as const;
const TOUR_SPEED_STEPS = [12, 7, 4] as const;
const TOUR_STORAGE_KEY = 'keyhan-nameh-tour-progress-v1';

const BLACK_HOLE_DISK_TEMP_MAP: Record<string, string> = {
  'sagittarius-a': '۱۰ میلیارد K (پلاسمای رادیویی/فروسرخ)',
  'm87-star': '۶ تا ۱۰ میلیارد K (پلاسمای نسبیتی)',
  'cygnus-x1': '۱۵ تا ۲۰ میلیون K (دیسک پرتو ایکس)',
  'ton-618': '۵۰٬۰۰۰ تا میلیون‌ها K (کوازار فراپرجرم)',
  'phoenix-a': 'ده‌ها هزار تا میلیون‌ها K (کوازار فعال)',
  'holmberg-15a': 'کم‌فعالیت / غبار سرد کهربایی',
  'j0148-triple': 'میلیون‌ها K (سه‌گانه در حال ادغام)',
  'gaia-bh1': 'خفته (بدون دیسک برافزایشی)',
  'gaia-bh3': 'خفته (بدون دیسک برافزایشی)',
  'gaia-bh21': 'خفته (بدون دیسک برافزایشی)',
};

const QUALITY_STEPS: ReadonlyArray<{ id: QualityMode; label: string }> = [
  { id: 'auto', label: 'خودکار' },
  { id: 'high', label: 'بالا' },
  { id: 'ultra', label: 'حداکثر' },
];

const CHAPTER_SHORT_LABELS: Record<number, string> = {
  0: 'منظومه',
  1: 'همسایگی',
  2: 'راه شیری',
  3: 'کهکشان‌ها',
  4: 'کیهان دور',
};

function loadSavedTourProgress(): SavedTourProgress | null {
  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedTourProgress>;
    if (typeof parsed.routeId !== 'string' || typeof parsed.index !== 'number') return null;
    const route = TOUR_ROUTES_BY_ID.get(parsed.routeId);
    if (!route || route.objectIds.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(route.objectIds.length - 1, Math.floor(parsed.index)));
    return { routeId: route.id, index: safeIdx };
  } catch {
    return null;
  }
}

function saveTourProgress(progress: SavedTourProgress | null): void {
  try {
    if (!progress) {
      window.localStorage.removeItem(TOUR_STORAGE_KEY);
    } else {
      window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(progress));
    }
  } catch {
    // ignore storage errors in private/sandboxed WebViews
  }
}

const TIER_SHORT_LABELS: Record<ScaleTierId, string> = {
  0: 'زمین',
  1: 'منظومه شمسی',
  2: 'همسایگی',
  3: 'راه شیری',
  4: 'کیهان دور',
};

const TIER_TICK_STOPS = [14, 38, 62, 82];

function formatSpeedFa(speed: number): string {
  if (speed === 0.5) return '۰.۵×';
  return `${toFa(speed)}×`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isDesktopViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth >= 900;
}

function isCompactMobile(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < 640;
}

interface LabelsLayerProps {
  listenerRef: RefObject<((next: ProjectedLabel[]) => void) | null>;
  onSelect: (id: string) => void;
}

const LabelsLayer = memo(function LabelsLayer({ listenerRef, onSelect }: LabelsLayerProps) {
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  useEffect(() => {
    listenerRef.current = setLabels;
    return () => {
      listenerRef.current = null;
    };
  }, [listenerRef]);

  return (
    <div className="uv-labels-layer" aria-hidden={false}>
      {labels.map((lbl) => {
        if (lbl.opacity <= 0.04) return null;
        return (
          <button
            key={lbl.id}
            type="button"
            className={`uv-label-pill ${lbl.isActive ? 'is-active' : ''} ${
              lbl.isHovered ? 'is-hovered' : ''
            }`}
            style={{
              transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -135%)`,
              opacity: lbl.opacity,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(lbl.id);
            }}
          >
            <span
              className="uv-label-dot"
              style={{ backgroundColor: lbl.color, color: lbl.color }}
            />
            <span>{lbl.name}</span>
          </button>
        );
      })}
    </div>
  );
});

export function UniverseView({
  initialObjectId = null,
  bookmarkedIds,
  onBack,
  onOpenObjectDetail,
  onOpenExplore,
  onToggleBookmark,
  onObjectChange,
}: UniverseViewProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<UniverseEngine | null>(null);
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);
  const isDraggingSliderRef = useRef(false);
  const initialMountTargetRef = useRef<string | null>(initialObjectId ?? 'earth');
  const onObjectChangeRef = useRef(onObjectChange);
  useEffect(() => {
    onObjectChangeRef.current = onObjectChange;
  }, [onObjectChange]);

  const [snapshot, setSnapshot] = useState<UniverseSnapshot>(() => ({
    activeObjectId: initialObjectId && OBJECTS_BY_ID.has(initialObjectId) ? initialObjectId : 'earth',
    activeTier: 0,
    zoomLevel: 6,
    distanceLabel: 'زمین و ماه',
    isPaused: false,
    speed: 1,
    showLabels: true,
    bloomEnabled: true,
    fps: 60,
  }));
  const labelsListenerRef = useRef<((next: ProjectedLabel[]) => void) | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [initStage, setInitStage] = useState('در حال بررسی گرافیک دستگاه...');
  const [retryToken, setRetryToken] = useState(0);
  const [contextError, setContextError] = useState<string | null>(null);

  const [uiHidden, setUiHidden] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerFilter, setDrawerFilter] = useState<DrawerFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [qualityMode, setQualityMode] = useState<QualityMode>('auto');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getStoredSoundEnabled);
  const [showFps, setShowFps] = useState<boolean>(getStoredShowFps);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fsNotice, setFsNotice] = useState<string | null>(null);
  const [viewportH, setViewportH] = useState<number | null>(null);
  const fsNoticeTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ t: number; x: number; y: number }>({ t: 0, x: 0, y: 0 });
  const [tourMenuOpen, setTourMenuOpen] = useState(false);
  const [tourRouteId, setTourRouteId] = useState<string | null>(null);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [tourPlaying, setTourPlaying] = useState(false);
  const [tourSpeedSec, setTourSpeedSec] = useState<number>(7);
  const [tourAutoPaused, setTourAutoPaused] = useState(false);
  const [savedTour, setSavedTour] = useState<SavedTourProgress | null>(() =>
    loadSavedTourProgress()
  );

  const activeTourRoute = useMemo(
    () => (tourRouteId ? TOUR_ROUTES_BY_ID.get(tourRouteId) ?? null : null),
    [tourRouteId]
  );

  // Desktop/tablet (>=640px) opens expanded; narrow phones (<640px) keep sleek 1-row pill bar until expanded
  const [dismissedObjectId, setDismissedObjectId] = useState<string | null>(null);
  const [cardExpanded, setCardExpanded] = useState<boolean>(() => !isCompactMobile());

  const [hintVisible, setHintVisible] = useState(true);
  const dismissHint = useCallback(() => {
    setHintVisible((prev) => (prev ? false : prev));
  }, []);

  // Prevent body scroll bounce while the full-viewport 3D canvas is active
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Ensure Ultra 4K asset overrides are registered when user chose Ultra tier
  useEffect(() => {
    if (getStoredAssetTier() !== 'ultra') return;
    void probeUltraPackManifest().then((m) => {
      if (m?.assetMap) registerUltraAssetMap(m.assetMap);
    });
  }, []);

  // Sync user preferences (soundscape / FPS monitor) from SettingsModal
  useEffect(() => {
    const syncPrefs = () => {
      const nextSound = getStoredSoundEnabled();
      setSoundEnabled(nextSound);
      setShowFps(getStoredShowFps());
      if (nextSound) cosmicAudio.startAmbient();
      else cosmicAudio.stopAmbient();
    };
    window.addEventListener('kn-prefs-change', syncPrefs);
    return () => {
      window.removeEventListener('kn-prefs-change', syncPrefs);
      cosmicAudio.dispose();
    };
  }, []);

  // Track real visible viewport height & fullscreen state (prevents Android 3-button nav clipping)
  useEffect(() => {
    const updateViewport = () => {
      const vv = window.visualViewport;
      const h = Math.round(vv?.height ?? window.innerHeight);
      if (h > 100) setViewportH(h);
    };
    const updateFs = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
      window.setTimeout(updateViewport, 80);
    };
    updateViewport();
    updateFs();
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    window.visualViewport?.addEventListener('resize', updateViewport);
    document.addEventListener('fullscreenchange', updateFs);
    document.addEventListener('webkitfullscreenchange', updateFs);
    return () => {
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      document.removeEventListener('fullscreenchange', updateFs);
      document.removeEventListener('webkitfullscreenchange', updateFs);
      if (fsNoticeTimerRef.current !== null) window.clearTimeout(fsNoticeTimerRef.current);
    };
  }, []);

  // Gently fade out first-load gesture hint after 10 seconds
  useEffect(() => {
    if (isInitializing) return;
    const timer = window.setTimeout(() => setHintVisible(false), 10000);
    return () => window.clearTimeout(timer);
  }, [isInitializing]);

  // Mount / unmount the Three.js UniverseEngine with pre-flight WebGL check, error trap & watchdog
  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const startId = initialMountTargetRef.current;
    let cancelled = false;
    let initialized = false;

    const failInit = (msg: string) => {
      if (cancelled) return;
      initialized = true;
      setIsInitializing(false);
      setContextError(msg);
    };

    const onWindowError = (ev: ErrorEvent) => {
      if (!initialized && !cancelled) {
        failInit(`خطای اجرا: ${ev.message || 'Unknown error'}`);
      }
    };
    const onUnhandled = (ev: PromiseRejectionEvent) => {
      if (!initialized && !cancelled) {
        const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason ?? 'Promise error');
        failInit(`خطای غیرهمگام: ${reason}`);
      }
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onUnhandled);

    const watchdogTimer = window.setTimeout(() => {
      if (!cancelled && !initialized) {
        failInit(`زمان آماده‌سازی سه‌بعدی بیش از حد طول کشید (مرحله: ${startId ?? 'earth'}). احتمالاً WebGL2 در WebView اندروید متوقف شده است.`);
      }
    }, 9000);

    setInitStage('در حال بررسی پشتیبانی WebGL2...');

    const startTimer = window.setTimeout(() => {
      if (cancelled) return;

      // Pre-flight probe so we surface a clear diagnostic instead of a blank black screen
      try {
        const probe = document.createElement('canvas');
        const gl2 =
          probe.getContext('webgl2', { antialias: false, alpha: false }) ||
          probe.getContext('webgl2');
        if (!gl2) {
          const gl1 = probe.getContext('webgl') || probe.getContext('experimental-webgl');
          if (gl1) {
            failInit(
              'WebView این دستگاه فقط از WebGL 1 پشتیبانی می‌کند، اما موتور Three.js نسخه ۱۸۸ به WebGL 2 نیاز دارد. لطفاً فایل را در مرورگر Chrome باز کنید.'
            );
          } else {
            failInit('گرافیک WebGL در این مرورگر یا WebView غیرفعال است.');
          }
          return;
        }
      } catch (probeErr) {
        failInit(probeErr instanceof Error ? `خطا در بررسی WebGL: ${probeErr.message}` : 'خطا در بررسی WebGL');
        return;
      }

      setInitStage('در حال ساخت زمین و آسمان...');
      let engine: UniverseEngine | null = null;
      try {
        engine = new UniverseEngine(
          container,
          {
            onSelect: (id: string | null) => {
              if (cancelled) return;
              if (id && OBJECTS_BY_ID.has(id)) {
                initialMountTargetRef.current = id;
                setDismissedObjectId(null);
                setCardExpanded(!isCompactMobile());
                dismissHint();
                try {
                  onObjectChangeRef.current?.(id);
                } catch {
                  // ignore host history errors
                }
              } else if (id === null) {
                initialMountTargetRef.current = null;
                try {
                  onObjectChangeRef.current?.(null);
                } catch {
                  // ignore host history errors
                }
              }
            },
            onStateChange: (snap: UniverseSnapshot) => {
              if (cancelled) return;
              setSnapshot((prev) => {
                const nextZoom = isDraggingSliderRef.current ? prev.zoomLevel : snap.zoomLevel;
                if (
                  prev.activeObjectId === snap.activeObjectId &&
                  prev.activeTier === snap.activeTier &&
                  Math.round(prev.zoomLevel) === Math.round(nextZoom) &&
                  prev.distanceLabel === snap.distanceLabel &&
                  prev.isPaused === snap.isPaused &&
                  prev.speed === snap.speed &&
                  prev.showLabels === snap.showLabels
                ) {
                  return prev;
                }
                return { ...snap, zoomLevel: nextZoom };
              });
            },
            onLabelsUpdate: (nextLabels: ProjectedLabel[]) => {
              if (cancelled) return;
              labelsListenerRef.current?.(nextLabels);
            },
            onContextError: (msg: string) => {
              failInit(msg);
            },
            onUserInteract: () => {
              if (cancelled) return;
              setTourPlaying((prev) => {
                if (prev) {
                  setTourAutoPaused(true);
                  return false;
                }
                return prev;
              });
            },
          },
          startId
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'خطا در راه‌اندازی WebGL';
        failInit(msg);
        return;
      }

      if (cancelled) {
        engine.dispose();
        return;
      }

      initialized = true;
      window.clearTimeout(watchdogTimer);
      engineRef.current = engine;
      setSnapshot(engine.getSnapshot());
      setIsInitializing(false);

      if (startId && OBJECTS_BY_ID.has(startId)) {
        try {
          onObjectChangeRef.current?.(startId);
        } catch {
          // ignore host history errors
        }
      }
    }, 24);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      window.clearTimeout(watchdogTimer);
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onUnhandled);
      if (engineRef.current) {
        engineRef.current.dispose();
        engineRef.current = null;
      }
    };
  }, [dismissHint, retryToken]);

  // Fly to updated initialObjectId if prop changes while mounted
  useEffect(() => {
    if (!engineRef.current) return;
    if (!initialObjectId || initialObjectId === initialMountTargetRef.current) return;
    if (!OBJECTS_BY_ID.has(initialObjectId)) return;
    initialMountTargetRef.current = initialObjectId;
    engineRef.current.flyToObject(initialObjectId);
  }, [initialObjectId]);

  // Escape key closes tour menu or drawer first, then restores hidden UI
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tourMenuOpen) {
          setTourMenuOpen(false);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        } else if (uiHidden) {
          setUiHidden(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourMenuOpen, drawerOpen, uiHidden]);

  const flyToObject = useCallback(
    (
      id: string,
      options?: { closeDrawer?: boolean; preserveExpanded?: boolean; showTrail?: boolean }
    ) => {
      if (!OBJECTS_BY_ID.has(id)) return;
      const closeDrawer = options?.closeDrawer ?? true;
      const preserveExpanded = options?.preserveExpanded ?? false;
      dismissHint();
      setDismissedObjectId(null);
      if (!preserveExpanded) {
        setCardExpanded(!isCompactMobile());
      }
      if (closeDrawer) {
        setDrawerOpen(false);
      }
      initialMountTargetRef.current = id;
      engineRef.current?.flyToObject(id, { showTrail: options?.showTrail });
      onObjectChangeRef.current?.(id);
    },
    [dismissHint]
  );

  const handleGoToTier = useCallback(
    (tier: ScaleTierId) => {
      dismissHint();
      if (tier === 0) {
        setDismissedObjectId(null);
        setCardExpanded(!isCompactMobile());
        initialMountTargetRef.current = 'earth';
        onObjectChangeRef.current?.('earth');
      }
      engineRef.current?.goToTier(tier);
    },
    [dismissHint]
  );

  const handleResetToEarth = useCallback(() => {
    dismissHint();
    setDismissedObjectId(null);
    setCardExpanded(!isCompactMobile());
    initialMountTargetRef.current = 'earth';
    engineRef.current?.resetToEarth();
    onObjectChangeRef.current?.('earth');
  }, [dismissHint]);

  const handleTogglePause = useCallback(() => {
    const next = !snapshot.isPaused;
    engineRef.current?.setPaused(next);
    setSnapshot((prev) => ({ ...prev, isPaused: next }));
  }, [snapshot.isPaused]);

  const handleCycleSpeed = useCallback(() => {
    const idx = SPEED_STEPS.findIndex((s) => Math.abs(s - snapshot.speed) < 0.01);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    engineRef.current?.setSpeed(next);
    setSnapshot((prev) => ({ ...prev, speed: next }));
  }, [snapshot.speed]);

  const handleToggleLabels = useCallback(() => {
    const next = !snapshot.showLabels;
    engineRef.current?.setShowLabels(next);
    setSnapshot((prev) => ({ ...prev, showLabels: next }));
  }, [snapshot.showLabels]);

  const handleToggleBloom = useCallback(() => {
    const next = !snapshot.bloomEnabled;
    engineRef.current?.setBloomEnabled(next);
    setSnapshot((prev) => ({ ...prev, bloomEnabled: next }));
    triggerHaptic(8);
  }, [snapshot.bloomEnabled]);

  const handleToggleSound = useCallback(() => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setStoredSoundEnabled(next);
    if (next) {
      cosmicAudio.startAmbient();
      cosmicAudio.playSelectChime();
    } else {
      cosmicAudio.stopAmbient();
    }
    triggerHaptic(8);
  }, [soundEnabled]);

  const handleToggleFullscreen = useCallback(async () => {
    triggerHaptic(8);
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: (opts?: FullscreenOptions) => Promise<void> | void;
    };
    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
        return;
      }
      if (typeof root.requestFullscreen === 'function') {
        await root.requestFullscreen({ navigationUI: 'hide' });
        return;
      }
      if (typeof root.webkitRequestFullscreen === 'function') {
        await root.webkitRequestFullscreen({ navigationUI: 'hide' });
        return;
      }
      throw new Error('fullscreen unavailable');
    } catch {
      setFsNotice('این نمایشگر اجازه تمام‌صفحه نمی‌دهد؛ برای تمام‌صفحه کامل فایل را در Google Chrome باز کنید.');
      if (fsNoticeTimerRef.current !== null) window.clearTimeout(fsNoticeTimerRef.current);
      fsNoticeTimerRef.current = window.setTimeout(() => setFsNotice(null), 4600);
    }
  }, []);

  const handleCanvasPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const now = performance.now();
    const prev = lastTapRef.current;
    const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
    if (now - prev.t < 290 && dist < 28) {
      lastTapRef.current = { t: 0, x: 0, y: 0 };
      engineRef.current?.toggleDoubleTapZoom();
      cosmicAudio.playHopTone();
      triggerHaptic([10, 20, 10]);
    } else {
      lastTapRef.current = { t: now, x: e.clientX, y: e.clientY };
    }
  }, []);

  const handleCycleQuality = useCallback(() => {
    const idx = QUALITY_STEPS.findIndex((q) => q.id === qualityMode);
    const next = QUALITY_STEPS[(idx + 1) % QUALITY_STEPS.length].id;
    setQualityMode(next);
    engineRef.current?.setQualityMode(next);
  }, [qualityMode]);

  const handleToggleTourMenu = useCallback(() => {
    setDrawerOpen(false);
    dismissHint();
    setTourMenuOpen((prev) => !prev);
  }, [dismissHint]);

  const handleStartTour = useCallback(
    (routeId: string, startIndex = 0) => {
      const route = TOUR_ROUTES_BY_ID.get(routeId);
      if (!route || route.objectIds.length === 0) return;
      const safeIdx = clamp(startIndex, 0, route.objectIds.length - 1);
      setDrawerOpen(false);
      setTourMenuOpen(false);
      dismissHint();
      setTourRouteId(route.id);
      setTourIndex(safeIdx);
      setTourPlaying(true);
      setTourAutoPaused(false);
      const progress: SavedTourProgress = { routeId: route.id, index: safeIdx };
      setSavedTour(progress);
      saveTourProgress(progress);
      flyToObject(route.objectIds[safeIdx], {
        closeDrawer: true,
        preserveExpanded: true,
        showTrail: true,
      });
    },
    [dismissHint, flyToObject]
  );

  const handleJumpTourIndex = useCallback(
    (nextIndex: number) => {
      if (!activeTourRoute || activeTourRoute.objectIds.length === 0) return;
      const safeIdx = clamp(nextIndex, 0, activeTourRoute.objectIds.length - 1);
      setTourIndex(safeIdx);
      setTourAutoPaused(false);
      const progress: SavedTourProgress = { routeId: activeTourRoute.id, index: safeIdx };
      setSavedTour(progress);
      saveTourProgress(progress);
      flyToObject(activeTourRoute.objectIds[safeIdx], {
        closeDrawer: true,
        preserveExpanded: true,
        showTrail: true,
      });
    },
    [activeTourRoute, flyToObject]
  );

  const handleStepTour = useCallback(
    (delta: -1 | 1) => {
      if (!activeTourRoute || tourIndex === null) return;
      const len = activeTourRoute.objectIds.length;
      if (len === 0) return;
      const next = (tourIndex + delta + len) % len;
      handleJumpTourIndex(next);
    },
    [activeTourRoute, tourIndex, handleJumpTourIndex]
  );

  const handleToggleTourPlay = useCallback(() => {
    if (!activeTourRoute || tourIndex === null) return;
    if (tourPlaying) {
      setTourPlaying(false);
      return;
    }
    setTourAutoPaused(false);
    // If already at the final stop, restart cleanly from station 1
    if (tourIndex >= activeTourRoute.objectIds.length - 1) {
      handleJumpTourIndex(0);
    }
    setTourPlaying(true);
  }, [activeTourRoute, tourIndex, tourPlaying, handleJumpTourIndex]);

  const handleCycleTourSpeed = useCallback(() => {
    setTourSpeedSec((prev) => {
      const idx = TOUR_SPEED_STEPS.indexOf(prev as (typeof TOUR_SPEED_STEPS)[number]);
      return TOUR_SPEED_STEPS[(idx + 1) % TOUR_SPEED_STEPS.length];
    });
  }, []);

  const handleCloseTour = useCallback(() => {
    setTourPlaying(false);
    setTourAutoPaused(false);
    setTourRouteId(null);
    setTourIndex(null);
    engineRef.current?.setTourOrbit(false);
  }, []);

  // Keep engine's gentle orbit synced with active auto-playing tour
  useEffect(() => {
    const shouldOrbit = Boolean(
      activeTourRoute &&
        tourIndex !== null &&
        tourPlaying &&
        !tourMenuOpen &&
        !drawerOpen &&
        !uiHidden &&
        !contextError
    );
    engineRef.current?.setTourOrbit(shouldOrbit);
  }, [activeTourRoute, tourIndex, tourPlaying, tourMenuOpen, drawerOpen, uiHidden, contextError]);

  // Auto-advance timer during guided tour (pauses gracefully on final stop or user interaction)
  useEffect(() => {
    if (
      !activeTourRoute ||
      tourIndex === null ||
      !tourPlaying ||
      tourMenuOpen ||
      drawerOpen ||
      uiHidden ||
      contextError
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const next = tourIndex + 1;
      if (next >= activeTourRoute.objectIds.length) {
        setTourPlaying(false);
        return;
      }
      handleJumpTourIndex(next);
    }, tourSpeedSec * 1000);
    return () => window.clearTimeout(timer);
  }, [
    activeTourRoute,
    tourIndex,
    tourPlaying,
    tourSpeedSec,
    tourMenuOpen,
    drawerOpen,
    uiHidden,
    contextError,
    handleJumpTourIndex,
  ]);

  const activeQualityLabel =
    QUALITY_STEPS.find((q) => q.id === qualityMode)?.label ?? 'خودکار';

  // Continuous Zoom Slider (horizontal RTL on mobile, vertical bottom-to-top on desktop)
  const applyZoomFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const track = sliderTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const vertical = rect.height > rect.width;
      const ratio = vertical
        ? clamp((rect.bottom - clientY) / Math.max(rect.height, 1), 0, 1)
        : clamp((rect.right - clientX) / Math.max(rect.width, 1), 0, 1);
      const nextZoom = Math.round(ratio * 1000) / 10;
      dismissHint();
      setSnapshot((prev) => ({ ...prev, zoomLevel: nextZoom }));
      engineRef.current?.setZoomLevel(nextZoom);
    },
    [dismissHint]
  );

  const handleSliderPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      isDraggingSliderRef.current = true;
      applyZoomFromPointer(e.clientX, e.clientY);
    },
    [applyZoomFromPointer]
  );

  const handleSliderPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!isDraggingSliderRef.current) return;
      applyZoomFromPointer(e.clientX, e.clientY);
    },
    [applyZoomFromPointer]
  );

  const handleSliderPointerEnd = useCallback(() => {
    isDraggingSliderRef.current = false;
  }, []);

  const handleSliderKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      let delta = 0;
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') delta = 2;
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') delta = -2;
      else if (e.key === 'Home') delta = -100;
      else if (e.key === 'End') delta = 100;
      else return;
      e.preventDefault();
      dismissHint();
      const nextZoom = clamp(snapshot.zoomLevel + delta, 0, 100);
      setSnapshot((prev) => ({ ...prev, zoomLevel: nextZoom }));
      engineRef.current?.setZoomLevel(nextZoom);
    },
    [dismissHint, snapshot.zoomLevel]
  );

  // Filter all 64 catalog objects for the destination drawer
  const filteredObjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_OBJECTS.filter((obj) => {
      if (drawerFilter === 'saved' && !bookmarkedIds.has(obj.id)) return false;
      if (drawerFilter !== 'all' && drawerFilter !== 'saved' && obj.category !== drawerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        obj.name.toLowerCase().includes(q) ||
        obj.englishName.toLowerCase().includes(q) ||
        obj.subtype.toLowerCase().includes(q) ||
        obj.shortDesc.toLowerCase().includes(q) ||
        (obj.catalogId ? obj.catalogId.toLowerCase().includes(q) : false) ||
        obj.discovery.by.toLowerCase().includes(q)
      );
    });
  }, [drawerFilter, searchQuery, bookmarkedIds]);

  const activeObject = useMemo(
    () => (snapshot.activeObjectId ? OBJECTS_BY_ID.get(snapshot.activeObjectId) ?? null : null),
    [snapshot.activeObjectId]
  );

  // Travel sequence for Prev / Next buttons on the floating object info card
  const travelList = useMemo(() => {
    if (activeObject && filteredObjects.some((o) => o.id === activeObject.id)) {
      return filteredObjects;
    }
    return ALL_OBJECTS;
  }, [activeObject, filteredObjects]);

  const activeTravelIndex = activeObject
    ? travelList.findIndex((o) => o.id === activeObject.id)
    : -1;

  const handleHop = useCallback(
    (step: -1 | 1) => {
      if (travelList.length === 0) return;
      const baseIdx = activeTravelIndex >= 0 ? activeTravelIndex : 0;
      const nextIdx = (baseIdx + step + travelList.length) % travelList.length;
      flyToObject(travelList[nextIdx].id, { closeDrawer: false, preserveExpanded: true });
    },
    [activeTravelIndex, flyToObject, travelList]
  );

  const activeTierMeta =
    SCALE_TIERS.find((t) => t.id === snapshot.activeTier) ?? SCALE_TIERS[0];

  const showStatusObject = Boolean(
    activeObject && activeObject.name.trim() !== activeTierMeta.name.trim()
  );

  const statusDistance = activeObject
    ? activeObject.distance.lightYears <= 0
      ? snapshot.distanceLabel === activeTierMeta.name
        ? activeObject.distance.label
        : snapshot.distanceLabel
      : activeObject.distance.label
    : snapshot.distanceLabel;

  const desktopOrderedTiers = useMemo(
    () => [...SCALE_TIERS].sort((a, b) => a.id - b.id),
    []
  );
  const [isDesktop, setIsDesktop] = useState<boolean>(() => isDesktopViewport());
  useEffect(() => {
    const onResize = () => setIsDesktop(isDesktopViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const displayedTierOrder = isDesktop ? [...desktopOrderedTiers].reverse() : desktopOrderedTiers;
  const zoomPct = clamp(snapshot.zoomLevel, 0, 100);
  const showInfoCard = Boolean(
    activeObject &&
      tourIndex === null &&
      !tourMenuOpen &&
      dismissedObjectId !== activeObject.id &&
      !uiHidden &&
      !contextError &&
      !(drawerOpen && !isDesktop)
  );

  const uvAccent = getObjectAccent(activeObject);
  const uvRootStyle = {
    '--uv-accent': uvAccent,
    '--uv-accent-soft': hexWithAlpha(uvAccent, 0.14),
    '--uv-accent-border': hexWithAlpha(uvAccent, 0.48),
    ...(viewportH ? { '--uv-vh': `${viewportH}px` } : {}),
  } as CSSProperties;

  return (
    <div
      className={`uv-root ${isFullscreen ? 'is-fullscreen' : ''}`}
      style={uvRootStyle}
      role="region"
      aria-label="کاوشگر سه‌بعدی کیهان"
    >
      {/* Three.js WebGL canvas host */}
      <div
        ref={hostRef}
        className="uv-canvas-host"
        onPointerDown={dismissHint}
        onPointerUp={handleCanvasPointerUp}
        onWheel={dismissHint}
        onTouchStart={dismissHint}
      />

      {showFps && !contextError && !isInitializing && (
        <div className="uv-fps-pill mono-readout" aria-live="off">
          {snapshot.fps} FPS
        </div>
      )}

      {fsNotice && (
        <div className="uv-fs-toast" role="status" aria-live="polite">
          {fsNotice}
        </div>
      )}

      {/* Projected clickable 3D object labels (isolated memo layer — zero parent re-renders) */}
      {!uiHidden && !contextError && snapshot.showLabels && (
        <LabelsLayer listenerRef={labelsListenerRef} onSelect={flyToObject} />
      )}

      {/* Instant Frame-0 loading overlay (painted before WebGL init starts) */}
      {isInitializing && !contextError && (
        <div className="uv-loading-overlay" role="status" aria-live="polite">
          <div className="uv-loading-card">
            <div className="uv-loading-orbit" aria-hidden="true">
              <div className="uv-loading-core" />
            </div>
            <div className="uv-loading-title">در حال آماده‌سازی جهان 3D...</div>
            <div className="uv-loading-sub">
              {initStage}
            </div>
            <div className="uv-loading-bar" aria-hidden="true">
              <div className="uv-loading-bar-fill" />
            </div>
            <button type="button" className="uv-loading-cancel" onClick={onBack}>
              بازگشت به کیهان‌نامه
            </button>
            <div className="mono-readout" style={{ fontSize: '10px', color: 'var(--text-muted)', opacity: 0.72 }}>
              BUILD v3.1 // KEYHAN-NAMEH
            </div>
          </div>
        </div>
      )}

      {/* Restore button when HUD is hidden */}
      {uiHidden && !contextError && (
        <button
          type="button"
          className="uv-restore-ui-btn uv-glass"
          onClick={() => setUiHidden(false)}
          aria-label="نمایش کنترل‌ها"
        >
          <Eye size={15} />
          <span>نمایش کنترل‌ها</span>
        </button>
      )}

      {/* Floating minimal top bar */}
      {!uiHidden && (
        <header className="uv-topbar">
          <div className="uv-topbar-row">
            <button
              type="button"
              className="uv-back-btn uv-glass"
              onClick={onBack}
              aria-label="بازگشت به کیهان‌نامه"
            >
              <ArrowRight size={15} />
              <span className="uv-back-text-full">بازگشت به کیهان‌نامه</span>
              <span className="uv-back-text-short">بازگشت</span>
            </button>

            {/* Compact mobile controls sit inline with Back button */}
            {!isDesktop && (
              <div className="uv-topbar-actions uv-glass" role="toolbar" aria-label="ابزارهای کاوشگر">
                <button
                  type="button"
                  className="uv-icon-btn is-blue"
                  onClick={handleResetToEarth}
                  title="بازگشت به زمین"
                  aria-label="بازگشت به زمین"
                >
                  <Globe size={15} />
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${drawerOpen ? 'active' : ''}`}
                  onClick={() => {
                    setTourMenuOpen(false);
                    setDrawerOpen((o) => !o);
                  }}
                  title="لیست مقاصد سفر"
                  aria-label="لیست مقاصد سفر"
                >
                  <Compass size={15} />
                  <span className="uv-count-chip">{toFa(ALL_OBJECTS.length)}</span>
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${snapshot.isPaused ? 'active' : ''}`}
                  onClick={handleTogglePause}
                  title={snapshot.isPaused ? 'ادامه حرکت' : 'توقف حرکت'}
                  aria-label={snapshot.isPaused ? 'ادامه حرکت' : 'توقف حرکت'}
                >
                  {snapshot.isPaused ? <Play size={14} /> : <Pause size={14} />}
                </button>
                <button
                  type="button"
                  className="uv-icon-btn"
                  onClick={handleCycleSpeed}
                  title="تغییر سرعت شبیه‌سازی"
                  aria-label={`سرعت شبیه‌سازی ${formatSpeedFa(snapshot.speed)}`}
                >
                  <span className="uv-speed-text">{formatSpeedFa(snapshot.speed)}</span>
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${snapshot.showLabels ? 'active' : ''}`}
                  onClick={handleToggleLabels}
                  title="نمایش یا پنهان‌کردن برچسب‌ها"
                  aria-label="برچسب‌ها"
                >
                  <Tag size={14} />
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${tourMenuOpen || activeTourRoute !== null ? 'active' : ''}`}
                  onClick={handleToggleTourMenu}
                  title="تورهای هدایت‌شده کیهانی"
                  aria-label="تور کیهانی"
                >
                  <Sparkles size={14} />
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${soundEnabled ? 'active' : ''}`}
                  onClick={handleToggleSound}
                  title={soundEnabled ? 'خاموش کردن صدای کیهانی' : 'روشن کردن صدای کیهانی'}
                  aria-label={soundEnabled ? 'خاموش کردن صدا' : 'روشن کردن صدا'}
                >
                  {soundEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${snapshot.bloomEnabled ? 'active' : ''}`}
                  onClick={handleToggleBloom}
                  title={snapshot.bloomEnabled ? 'خاموش کردن درخشش انتخابی (Bloom)' : 'روشن کردن درخشش انتخابی (Bloom)'}
                  aria-label={snapshot.bloomEnabled ? 'خاموش کردن Bloom' : 'روشن کردن Bloom'}
                >
                  <SunMedium size={13} />
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${isFullscreen ? 'active' : ''}`}
                  onClick={() => void handleToggleFullscreen()}
                  title={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
                  aria-label={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
                >
                  {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                </button>
                <button
                  type="button"
                  className={`uv-icon-btn ${qualityMode !== 'auto' ? 'active' : ''}`}
                  onClick={handleCycleQuality}
                  title={`کیفیت گرافیک: ${activeQualityLabel}`}
                  aria-label={`کیفیت گرافیک ${activeQualityLabel}`}
                >
                  <SlidersHorizontal size={13} />
                </button>
                <button
                  type="button"
                  className="uv-icon-btn"
                  onClick={() => {
                    setDrawerOpen(false);
                    setUiHidden(true);
                  }}
                  title="مخفی‌کردن کنترل‌ها"
                  aria-label="مخفی‌کردن کنترل‌ها"
                >
                  <EyeOff size={14} />
                </button>
              </div>
            )}

            {/* Desktop Tier & Distance badge right beside Back */}
            {isDesktop && (
              <div className="uv-tier-badge uv-glass" aria-live="polite">
                <span className="uv-tier-dot" aria-hidden="true" />
                <span className="uv-tier-name">{activeTierMeta.name}</span>
                {showStatusObject && activeObject && (
                  <>
                    <span className="uv-tier-sep">•</span>
                    <span className="uv-tier-obj">{activeObject.name}</span>
                  </>
                )}
                <span className="uv-tier-sep">•</span>
                <span className="uv-tier-dist">{statusDistance}</span>
              </div>
            )}
          </div>

          {/* Mobile compact Tier & Distance chip on second line */}
          {!isDesktop && (
            <div className="uv-tier-badge uv-glass" aria-live="polite">
              <span className="uv-tier-dot" aria-hidden="true" />
              <span className="uv-tier-name">{activeTierMeta.name}</span>
              {showStatusObject && activeObject && (
                <>
                  <span className="uv-tier-sep">•</span>
                  <span className="uv-tier-obj">{activeObject.name}</span>
                </>
              )}
              <span className="uv-tier-sep">•</span>
              <span className="uv-tier-dist">{statusDistance}</span>
            </div>
          )}

          {/* Desktop compact action cluster on left (end in RTL) */}
          {isDesktop && (
            <div className="uv-topbar-actions uv-glass" role="toolbar" aria-label="ابزارهای کاوشگر">
              <button
                type="button"
                className="uv-icon-btn is-blue"
                onClick={handleResetToEarth}
                title="بازگشت به زمین"
                aria-label="بازگشت به زمین"
              >
                <Globe size={15} />
                <span className="uv-btn-label-desk">زمین</span>
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${drawerOpen ? 'active' : ''}`}
                onClick={() => {
                  setTourMenuOpen(false);
                  setDrawerOpen((o) => !o);
                }}
                title="لیست مقاصد سفر"
                aria-label="لیست مقاصد سفر"
              >
                <Compass size={15} />
                <span className="uv-btn-label-desk">مقاصد سفر</span>
                <span className="uv-count-chip">{toFa(ALL_OBJECTS.length)}</span>
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${snapshot.isPaused ? 'active' : ''}`}
                onClick={handleTogglePause}
                title={snapshot.isPaused ? 'ادامه حرکت' : 'توقف حرکت'}
                aria-label={snapshot.isPaused ? 'ادامه حرکت' : 'توقف حرکت'}
              >
                {snapshot.isPaused ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button
                type="button"
                className="uv-icon-btn"
                onClick={handleCycleSpeed}
                title="تغییر سرعت شبیه‌سازی"
                aria-label={`سرعت شبیه‌سازی ${formatSpeedFa(snapshot.speed)}`}
              >
                <Gauge size={14} />
                <span className="uv-speed-text">{formatSpeedFa(snapshot.speed)}</span>
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${snapshot.showLabels ? 'active' : ''}`}
                onClick={handleToggleLabels}
                title="نمایش یا پنهان‌کردن برچسب‌ها"
                aria-label="برچسب‌ها"
              >
                <Tag size={14} />
                <span className="uv-btn-label-desk">برچسب‌ها</span>
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${tourMenuOpen || activeTourRoute !== null ? 'active' : ''}`}
                onClick={handleToggleTourMenu}
                title="تورهای هدایت‌شده کیهانی"
                aria-label="تور کیهانی"
              >
                <Sparkles size={14} />
                <span className="uv-btn-label-desk">تور کیهانی</span>
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${soundEnabled ? 'active' : ''}`}
                onClick={handleToggleSound}
                title={soundEnabled ? 'خاموش کردن صدای کیهانی' : 'روشن کردن صدای کیهانی'}
                aria-label={soundEnabled ? 'خاموش کردن صدا' : 'روشن کردن صدا'}
              >
                {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${snapshot.bloomEnabled ? 'active' : ''}`}
                onClick={handleToggleBloom}
                title={snapshot.bloomEnabled ? 'خاموش کردن درخشش انتخابی (Bloom)' : 'روشن کردن درخشش انتخابی (Bloom)'}
                aria-label={snapshot.bloomEnabled ? 'خاموش کردن Bloom' : 'روشن کردن Bloom'}
              >
                <SunMedium size={14} />
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${isFullscreen ? 'active' : ''}`}
                onClick={() => void handleToggleFullscreen()}
                title={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
                aria-label={isFullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
              >
                {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <button
                type="button"
                className={`uv-icon-btn ${qualityMode !== 'auto' ? 'active' : ''}`}
                onClick={handleCycleQuality}
                title={`کیفیت گرافیک: ${activeQualityLabel}`}
                aria-label={`کیفیت گرافیک ${activeQualityLabel}`}
              >
                <SlidersHorizontal size={14} />
                <span className="uv-btn-label-desk">{activeQualityLabel}</span>
              </button>
              <button
                type="button"
                className="uv-icon-btn"
                onClick={() => {
                  setDrawerOpen(false);
                  setTourMenuOpen(false);
                  setUiHidden(true);
                }}
                title="مخفی‌کردن کنترل‌ها"
                aria-label="مخفی‌کردن کنترل‌ها"
              >
                <EyeOff size={15} />
              </button>
            </div>
          )}
        </header>
      )}

      {/* Unified bottom flex stack on mobile (display: contents on desktop) so cards & zoom never overlap */}
      <div className="uv-bottom-stack">
      {/* Subtle first-load gesture hint */}
      {!uiHidden && !contextError && (
        <div
          className={`uv-hint ${showInfoCard ? 'with-card' : ''} ${
            !hintVisible || drawerOpen || tourMenuOpen || activeTourRoute !== null ? 'is-hidden' : ''
          }`}
          role="status"
        >
          بکشید تا بچرخد • نیشگون بگیرید یا اسکرول کنید تا از زمین تا کیهان دور شوید • روی هر جرم بزنید
        </div>
      )}

      {/* Floating Scale-Zoom Dock (Vertical rail on desktop left, horizontal bar at mobile bottom) */}
      {!uiHidden && !contextError && (
        <nav className="uv-scale-dock uv-glass" aria-label="کنترل مقیاس و زوم پیوسته">
          <div className="uv-scale-pills">
            {displayedTierOrder.map((tier) => (
              <button
                key={tier.id}
                type="button"
                className={`uv-scale-pill ${snapshot.activeTier === tier.id ? 'active' : ''}`}
                onClick={() => handleGoToTier(tier.id)}
                title={tier.subtitle}
              >
                {tier.id === 1 ? (
                  <>
                    <span className="uv-pill-full">{TIER_SHORT_LABELS[tier.id]}</span>
                    <span className="uv-pill-short">منظومه</span>
                  </>
                ) : (
                  TIER_SHORT_LABELS[tier.id]
                )}
              </button>
            ))}
          </div>

          <div className="uv-zoom-row">
            <span className="uv-zoom-caption">{toFa(Math.round(zoomPct))}٪</span>
            <div
              ref={sliderTrackRef}
              className="uv-zoom-track"
              role="slider"
              tabIndex={0}
              aria-label="اسلایدر زوم پیوسته از زمین تا کیهان دور"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(zoomPct)}
              aria-valuetext={`${activeTierMeta.name} — ${toFa(Math.round(zoomPct))} درصد`}
              onPointerDown={handleSliderPointerDown}
              onPointerMove={handleSliderPointerMove}
              onPointerUp={handleSliderPointerEnd}
              onPointerCancel={handleSliderPointerEnd}
              onKeyDown={handleSliderKeyDown}
            >
              <div className="uv-zoom-rail">
                <div
                  className="uv-zoom-fill"
                  style={isDesktop ? { height: `${zoomPct}%` } : { width: `${zoomPct}%` }}
                />
                {TIER_TICK_STOPS.map((stop) => (
                  <span
                    key={stop}
                    className={`uv-zoom-tick ${zoomPct >= stop ? 'passed' : ''}`}
                    style={isDesktop ? { bottom: `${stop}%` } : { right: `${stop}%` }}
                  />
                ))}
                <span
                  className="uv-zoom-thumb"
                  style={isDesktop ? { bottom: `${zoomPct}%` } : { right: `${zoomPct}%` }}
                />
              </div>
            </div>
          </div>
        </nav>
      )}

      {/* Synced Floating Object Info Card (bottom-right desktop, compact collapsible bar mobile) */}
      {showInfoCard && activeObject && (
        <aside
          className={`uv-info-card uv-glass ${cardExpanded ? 'is-expanded' : 'is-collapsed'}`}
          aria-label={`اطلاعات ${activeObject.name}`}
        >
          <div
            className="uv-info-compact-bar"
            onClick={() => setCardExpanded((prev) => !prev)}
            role="button"
            tabIndex={0}
            aria-expanded={cardExpanded}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setCardExpanded((prev) => !prev);
              }
            }}
          >
            <img
              className="uv-info-thumb"
              src={activeObject.image}
              alt={activeObject.name}
            />
            <div className="uv-info-head-text">
              <div className="uv-info-title-line">
                <span className="uv-info-name">{activeObject.name}</span>
                <span className="uv-info-en ltr">{activeObject.englishName}</span>
              </div>
              <div className="uv-info-sub">{activeObject.subtype}</div>
            </div>
            <div className="uv-info-head-btns" onClick={(e) => e.stopPropagation()}>
              {!cardExpanded && (
                <button
                  type="button"
                  className="uv-card-icon-btn is-gold"
                  onClick={() => onOpenObjectDetail(activeObject.id)}
                  title="ورود به مقاله کامل"
                  aria-label="ورود به مقاله کامل"
                >
                  <BookOpen size={13} />
                </button>
              )}
              <button
                type="button"
                className="uv-card-icon-btn"
                onClick={() => setCardExpanded((prev) => !prev)}
                title={cardExpanded ? 'جمع‌کردن کارت' : 'گسترش کارت'}
                aria-label={cardExpanded ? 'جمع‌کردن کارت' : 'گسترش کارت'}
              >
                {cardExpanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
              </button>
              <button
                type="button"
                className="uv-card-icon-btn"
                onClick={() => setDismissedObjectId(activeObject.id)}
                title="بستن کارت"
                aria-label="بستن کارت"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {cardExpanded && (
            <div className="uv-info-body">
              <div className="uv-info-meta-grid">
                <div className="uv-info-meta-cell">
                  <span className="uv-info-meta-label">کشف / مأموریت</span>
                  <span className="uv-info-meta-val" title={`${activeObject.discovery.year} • ${activeObject.discovery.by}`}>
                    {activeObject.discovery.year} • {activeObject.discovery.by}
                  </span>
                </div>
                <div className="uv-info-meta-cell">
                  <span className="uv-info-meta-label">
                    {activeObject.category === 'blackHoles' ? 'دمای دیسک برافزایشی' : 'فاصله / سفر نور'}
                  </span>
                  <span
                    className="uv-info-meta-val"
                    title={
                      activeObject.category === 'blackHoles'
                        ? BLACK_HOLE_DISK_TEMP_MAP[activeObject.id] ?? activeObject.specs.temperature
                        : `${activeObject.distance.label} (${formatLightTravel(activeObject.distance.lightYears)})`
                    }
                  >
                    {activeObject.category === 'blackHoles'
                      ? BLACK_HOLE_DISK_TEMP_MAP[activeObject.id] ?? activeObject.specs.temperature
                      : activeObject.distance.lightYears <= 0
                        ? activeObject.distance.label
                        : `${activeObject.distance.label} • ${formatLightTravel(activeObject.distance.lightYears)}`}
                  </span>
                </div>
              </div>

              <p className="uv-info-desc">{activeObject.shortDesc}</p>

              <div className="uv-info-actions">
                <button
                  type="button"
                  className="uv-info-cta"
                  onClick={() => onOpenObjectDetail(activeObject.id)}
                >
                  <BookOpen size={14} />
                  ورود به مقاله کامل
                </button>
                <button
                  type="button"
                  className={`uv-bookmark-btn ${bookmarkedIds.has(activeObject.id) ? 'active' : ''}`}
                  onClick={() => onToggleBookmark(activeObject.id)}
                  title={bookmarkedIds.has(activeObject.id) ? 'حذف از نشان‌شده‌ها' : 'افزودن به نشان‌شده‌ها'}
                  aria-label="نشان‌کردن جرم"
                >
                  <Bookmark
                    size={16}
                    fill={bookmarkedIds.has(activeObject.id) ? 'currentColor' : 'none'}
                  />
                </button>
              </div>

              <div className="uv-info-nav-row">
                <button type="button" className="uv-hop-btn" onClick={() => handleHop(-1)}>
                  <ChevronRight size={14} />
                  قبلی
                </button>
                <span className="uv-hop-index">
                  {activeTravelIndex >= 0 ? toFa(activeTravelIndex + 1) : '۱'} /{' '}
                  {toFa(travelList.length)}
                </span>
                <button type="button" className="uv-hop-btn" onClick={() => handleHop(1)}>
                  بعدی
                  <ChevronLeft size={14} />
                </button>
              </div>
            </div>
          )}
        </aside>
      )}
      </div>

      {/* Searchable 64-Object Destination Drawer */}
      {!uiHidden && drawerOpen && !contextError && (
        <>
          <div
            className="uv-drawer-scrim"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="uv-drawer uv-glass" aria-label="لیست مقاصد سفر کیهانی">
            <div className="uv-sheet-handle" aria-hidden="true" />
            <div className="uv-drawer-head">
              <div className="uv-drawer-title">
                <Compass size={16} style={{ color: 'var(--gold)' }} />
                <span>مقاصد سفر کیهانی</span>
                <span className="uv-count-chip">{toFa(filteredObjects.length)}</span>
              </div>
              <button
                type="button"
                className="uv-card-icon-btn"
                onClick={() => setDrawerOpen(false)}
                aria-label="بستن لیست مقاصد"
              >
                <X size={15} />
              </button>
            </div>

            <div className="uv-drawer-search">
              <Search size={15} className="uv-search-icon" />
              <input
                type="search"
                className="uv-drawer-input"
                placeholder="جستجوی نام فارسی، انگلیسی یا کاتالوگ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="جستجو در مقاصد سفر"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="uv-drawer-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="پاک‌کردن جستجو"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="uv-drawer-filters" role="tablist" aria-label="فیلتر دسته‌ها">
              <button
                type="button"
                className={`uv-cat-pill ${drawerFilter === 'all' ? 'active' : ''}`}
                onClick={() => setDrawerFilter('all')}
              >
                همه
              </button>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`uv-cat-pill ${drawerFilter === cat.id ? 'active' : ''}`}
                  onClick={() => setDrawerFilter(cat.id)}
                >
                  {cat.shortName}
                </button>
              ))}
              <button
                type="button"
                className={`uv-cat-pill ${drawerFilter === 'saved' ? 'active' : ''}`}
                onClick={() => setDrawerFilter('saved')}
              >
                <Bookmark size={11} fill={drawerFilter === 'saved' ? 'currentColor' : 'none'} />
                نشان‌شده‌ها
              </button>
            </div>

            <div className="uv-drawer-list">
              {filteredObjects.length === 0 ? (
                <div className="uv-drawer-empty">
                  {drawerFilter === 'saved' && bookmarkedIds.size === 0
                    ? 'هنوز هیچ جرمی را نشان نکرده‌اید.'
                    : 'جرمی با این فیلتر یا جستجو پیدا نشد.'}
                </div>
              ) : (
                filteredObjects.map((obj) => {
                  const node = UNIVERSE_NODE_MAP.get(obj.id);
                  const isActive = snapshot.activeObjectId === obj.id;
                  const isSaved = bookmarkedIds.has(obj.id);
                  return (
                    <button
                      key={obj.id}
                      type="button"
                      className={`uv-dest-item ${isActive ? 'active' : ''}`}
                      onClick={() => flyToObject(obj.id, { closeDrawer: true })}
                    >
                      <img
                        className="uv-dest-thumb"
                        src={obj.image}
                        alt=""
                        loading="lazy"
                        style={node ? { borderColor: node.color } : undefined}
                      />
                      <div className="uv-dest-main">
                        <div className="uv-dest-name-row">
                          <span className="uv-dest-name">{obj.name}</span>
                          {isSaved && (
                            <Bookmark
                              size={11}
                              style={{ color: 'var(--gold)', flexShrink: 0 }}
                              fill="currentColor"
                            />
                          )}
                        </div>
                        <div className="uv-dest-sub">
                          <span className="ltr">{obj.englishName}</span>
                          <span> • {obj.distance.label}</span>
                        </div>
                      </div>
                      {node && (
                        <span className="uv-dest-tier">{TIER_SHORT_LABELS[node.tier]}</span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </>
      )}

      {/* Multi-Route Cosmic Tour Selector Sheet */}
      {!uiHidden && !contextError && !drawerOpen && tourMenuOpen && (() => {
        const coreRoutes = TOUR_ROUTES.filter((r) => r.kind === 'core');
        const chipRoutes = TOUR_ROUTES.filter((r) => r.kind === 'chip');
        const savedRoute = savedTour ? TOUR_ROUTES_BY_ID.get(savedTour.routeId) ?? null : null;
        return (
          <>
            <div
              className="uv-drawer-scrim"
              onClick={() => setTourMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="uv-tour-sheet uv-glass" aria-label="انتخاب مسیر تور کیهانی">
              <div className="uv-sheet-handle" aria-hidden="true" />
              <div className="uv-drawer-head">
                <div className="uv-drawer-title">
                  <Sparkles size={16} style={{ color: 'var(--gold)' }} />
                  <span>تورهای هدایت‌شده کیهانی</span>
                </div>
                <button
                  type="button"
                  className="uv-card-icon-btn"
                  onClick={() => setTourMenuOpen(false)}
                  aria-label="بستن منوی تور"
                >
                  <X size={15} />
                </button>
              </div>

              {savedRoute && savedTour && (
                <button
                  type="button"
                  className="uv-tour-resume"
                  onClick={() => handleStartTour(savedRoute.id, savedTour.index)}
                >
                  <div className="uv-tour-resume-info">
                    <RotateCcw size={14} style={{ color: 'var(--gold)', flexShrink: 0 }} />
                    <span>
                      ادامه سفر قبلی: <strong>{savedRoute.title}</strong>
                    </span>
                  </div>
                  <span className="uv-tour-resume-step">
                    ایستگاه {toFa(savedTour.index + 1)} از {toFa(savedRoute.objectIds.length)}
                  </span>
                </button>
              )}

              <div className="uv-tour-grid">
                {coreRoutes.map((route) => {
                  const isCurrent = tourRouteId === route.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      className={`uv-tour-option ${isCurrent ? 'active' : ''}`}
                      onClick={() => handleStartTour(route.id, 0)}
                    >
                      <div className="uv-tour-option-top">
                        <span
                          className="uv-tour-dot"
                          style={{ backgroundColor: route.accent, boxShadow: `0 0 8px ${route.accent}` }}
                        />
                        <span className="uv-tour-option-title">{route.title}</span>
                        <span className="uv-tour-option-count">
                          {toFa(route.objectIds.length)} ایستگاه
                        </span>
                      </div>
                      <p className="uv-tour-option-sub">{route.subtitle}</p>
                    </button>
                  );
                })}
              </div>

              <div className="uv-tour-chip-label">تور سریع بر اساس دسته</div>
              <div className="uv-tour-chips">
                {chipRoutes.map((route) => {
                  const isCurrent = tourRouteId === route.id;
                  return (
                    <button
                      key={route.id}
                      type="button"
                      className={`uv-tour-chip ${isCurrent ? 'active' : ''}`}
                      onClick={() => handleStartTour(route.id, 0)}
                    >
                      <span
                        className="uv-tour-chip-dot"
                        style={{ backgroundColor: route.accent }}
                      />
                      <span>{route.shortTitle}</span>
                      <span className="uv-tour-chip-count">{toFa(route.objectIds.length)}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </>
        );
      })()}

      {/* Minimal Floating Documentary Tour Mini-Player */}
      {!uiHidden && !contextError && !drawerOpen && !tourMenuOpen && activeTourRoute && tourIndex !== null && (() => {
        const stopId = activeTourRoute.objectIds[tourIndex];
        const stopObj = OBJECTS_BY_ID.get(stopId);
        if (!stopObj) return null;
        const total = activeTourRoute.objectIds.length;
        const isLastStop = tourIndex >= total - 1;
        const activeChapter = activeTourRoute.chapters.find(
          (ch) => tourIndex >= ch.startIndex && tourIndex <= ch.endIndex
        );
        const chapterTag = activeChapter
          ? `فصل ${toFa(activeChapter.index + 1)}: ${activeChapter.label}`
          : getObjectChapterLabel(stopObj.id) || activeTourRoute.shortTitle;

        return (
          <aside className="uv-tour-player uv-glass" aria-label={`تور ${activeTourRoute.title}`}>
            <div className="uv-tp-top">
              <div className="uv-tp-meta">
                <span
                  className="uv-tour-dot"
                  style={{
                    backgroundColor: activeTourRoute.accent,
                    boxShadow: `0 0 8px ${activeTourRoute.accent}`,
                  }}
                />
                <span className="uv-tp-route">{chapterTag}</span>
                <span className="uv-tp-sep">•</span>
                <span className="uv-tp-dist">
                  {stopObj.id === 'earth' ? 'مبنای فاصله‌ها' : stopObj.distance.label}
                </span>
              </div>
              <div className="uv-tp-top-right">
                <span className="uv-tp-step">
                  {toFa(tourIndex + 1)} / {toFa(total)}
                </span>
                <button
                  type="button"
                  className="uv-tp-icon-btn"
                  onClick={() => setTourMenuOpen(true)}
                  title="تغییر مسیر تور"
                  aria-label="تغییر مسیر تور"
                >
                  <List size={13} />
                </button>
                <button
                  type="button"
                  className="uv-tp-icon-btn"
                  onClick={handleCloseTour}
                  title="بستن تور"
                  aria-label="بستن تور"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            <div className="uv-tp-main">
              <img
                className="uv-tp-thumb"
                src={stopObj.image}
                alt={stopObj.name}
              />
              <div className="uv-tp-text-col">
                <div className="uv-tp-title-row">
                  <span className="uv-tp-title">{stopObj.name}</span>
                  {tourAutoPaused && !tourPlaying && (
                    <span className="uv-tp-paused-pill">توقف برای تماشا</span>
                  )}
                </div>
                <p className="uv-tp-desc">{stopObj.shortDesc}</p>
              </div>
            </div>

            {activeTourRoute.chapters.length > 1 && (
              <div className="uv-tp-chapters" role="tablist" aria-label="فصل‌های سفر کامل">
                {activeTourRoute.chapters.map((ch) => {
                  const active = activeChapter?.index === ch.index;
                  return (
                    <button
                      key={ch.index}
                      type="button"
                      className={`uv-tp-ch-pill ${active ? 'active' : ''}`}
                      onClick={() => handleJumpTourIndex(ch.startIndex)}
                      title={`پرش به ${ch.label}`}
                    >
                      {toFa(ch.index + 1)}. {CHAPTER_SHORT_LABELS[ch.index] ?? ch.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="uv-tp-controls">
              <div className="uv-tp-transport">
                <button
                  type="button"
                  className="uv-tp-ctrl-btn"
                  onClick={() => handleStepTour(-1)}
                  title="ایستگاه قبلی"
                  aria-label="ایستگاه قبلی"
                >
                  <ChevronRight size={15} />
                </button>
                <button
                  type="button"
                  className={`uv-tp-play-btn ${tourPlaying ? 'is-playing' : ''}`}
                  onClick={handleToggleTourPlay}
                  title={tourPlaying ? 'توقف موقت' : isLastStop ? 'پخش از ابتدا' : 'پخش خودکار'}
                  aria-label={tourPlaying ? 'توقف موقت' : 'پخش خودکار'}
                >
                  {tourPlaying ? (
                    <>
                      <Pause size={13} />
                      <span>توقف</span>
                    </>
                  ) : (
                    <>
                      {isLastStop ? <RotateCcw size={13} /> : <Play size={13} />}
                      <span>{isLastStop ? 'دوباره' : 'پخش'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="uv-tp-ctrl-btn"
                  onClick={() => handleStepTour(1)}
                  title="ایستگاه بعدی"
                  aria-label="ایستگاه بعدی"
                >
                  <ChevronLeft size={15} />
                </button>
              </div>

              <div className="uv-tp-secondary">
                <button
                  type="button"
                  className="uv-tp-speed-btn"
                  onClick={handleCycleTourSpeed}
                  title="تغییر زمان توقف روی هر جرم"
                  aria-label={`زمان توقف ${toFa(tourSpeedSec)} ثانیه`}
                >
                  {toFa(tourSpeedSec)}ث
                </button>
                <button
                  type="button"
                  className="uv-tp-detail-btn"
                  onClick={() => {
                    setTourPlaying(false);
                    onOpenObjectDetail(stopObj.id);
                  }}
                >
                  <BookOpen size={13} />
                  <span>جزئیات</span>
                </button>
              </div>
            </div>

            <div className="uv-tp-progress-track" aria-hidden="true">
              {tourPlaying ? (
                <div
                  key={`${activeTourRoute.id}-${tourIndex}-${tourSpeedSec}`}
                  className="uv-tp-progress-fill"
                  style={{ animationDuration: `${tourSpeedSec}s` }}
                />
              ) : (
                <div
                  className="uv-tp-progress-static"
                  style={{ width: `${((tourIndex + 1) / total) * 100}%` }}
                />
              )}
            </div>
          </aside>
        );
      })()}

      {/* WebGL fallback error banner */}
      {contextError && (
        <div className="uv-error-wrap" role="alert">
          <div className="uv-error-card uv-glass">
            <div className="uv-error-icon">
              <AlertTriangle size={22} />
            </div>
            <h2 className="uv-error-title">خطا در نمایش گرافیک سه‌بعدی (WebGL)</h2>
            <p className="uv-error-msg">
              مرورگر یا WebView اندروید نتوانست شتاب گرافیکی WebGL را فعال یا حفظ کند. می‌توانید دوباره تلاش کنید، یا با مرورگر کروم باز کنید و از نسخه دایره‌المعارف استفاده نمایید.
            </p>
            <div className="uv-error-tech ltr">{contextError}</div>
            <div className="uv-error-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setContextError(null);
                  setIsInitializing(true);
                  setRetryToken((t) => t + 1);
                }}
              >
                تلاش دوباره
              </button>
              <button type="button" className="btn-secondary" onClick={onBack}>
                بازگشت به کیهان‌نامه
              </button>
              <button type="button" className="btn-secondary" onClick={onOpenExplore}>
                مرور فهرست {toFa(ALL_OBJECTS.length)} جرم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
