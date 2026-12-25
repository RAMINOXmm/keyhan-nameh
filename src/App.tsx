import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LabView, NasaLiveView, TimelineView, UniverseView } from '@routeViews';
import './App.css';
import './observatory.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { Header, type RouteTab } from './components/Header';
import { HomeView } from './components/HomeView';
import { MobileNav } from './components/MobileNav';
import { ObjectDetail } from './components/ObjectDetail';
import { SettingsModal } from './components/SettingsModal';
import { ALL_OBJECTS, OBJECTS_BY_ID } from './data/catalog';
import type { CategoryId } from './types/cosmos';
import type { BeforeInstallPromptEvent } from './utils/assetTier';
import { toFa } from './utils/format';

function RouteLoadingFallback({ label, fullscreen = false }: { label: string; fullscreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '14px',
        minHeight: fullscreen ? '100vh' : '50vh',
        background: '#020305',
        color: '#f5f6f8',
        padding: '24px',
        textAlign: 'center',
      }}
    >
      <div
        aria-hidden="true"
        style={{
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: '2px solid rgba(255,255,255,0.14)',
          borderTopColor: '#f5f6f8',
          animation: 'spin 0.8s linear infinite',
        }}
      />
      <div style={{ fontSize: '13.5px', color: '#a8b1c0' }}>{label}</div>
    </div>
  );
}

export const APP_BUILD_TAG = 'v2.2';

const STORAGE_KEY = 'keyhan-nameh-bookmarks-v1';

type NonUniverseTab = Exclude<RouteTab, 'universe'>;

function loadBookmarks(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return new Set(parsed.filter((x) => typeof x === 'string'));
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function safeScrollTop(): void {
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  } catch {
    try {
      window.scrollTo(0, 0);
    } catch {
      // ignore scroll errors in restricted WebViews
    }
  }
}

function safePushHash(hash: string): void {
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  try {
    if (window.location.hash !== target) {
      window.history.pushState(null, '', target);
    }
  } catch {
    try {
      if (window.location.hash !== target) {
        window.location.hash = target.slice(1);
      }
    } catch {
      // ignore opaque-origin / sandboxed WebView restrictions; React state handles navigation
    }
  }
}

function safeReplaceHash(hash: string): void {
  const target = hash.startsWith('#') ? hash : `#${hash}`;
  try {
    if (window.location.hash !== target) {
      window.history.replaceState(null, '', target);
    }
  } catch {
    // ignore opaque-origin / sandboxed WebView restrictions
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<RouteTab>('home');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [universeTargetId, setUniverseTargetId] = useState<string | null>(null);
  const [exploreCategory, setExploreCategory] = useState<CategoryId | 'all' | 'saved'>('all');
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(loadBookmarks);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [appInstalled, setAppInstalled] = useState(false);

  // Capture Android/Chromium PWA install prompt when available
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstallPrompt(null);
      setAppInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // Remembers where to return when closing the full-screen 3D Universe Explorer
  const returnTargetRef = useRef<{ tab: NonUniverseTab; objectId: string | null }>({
    tab: 'home',
    objectId: null,
  });
  const lastUniverseObjectRef = useRef<string | null>('earth');

  // Sync with browser hash for bookmarkable routes & back/forward navigation
  useEffect(() => {
    const applyHash = () => {
      let h = '';
      try {
        h = window.location.hash.replace(/^#/, '');
      } catch {
        return;
      }
      if (h.startsWith('object/')) {
        const id = h.slice('object/'.length);
        if (OBJECTS_BY_ID.has(id)) {
          setSelectedObjectId(id);
          safeScrollTop();
          return;
        }
      }
      if (h === 'universe' || h.startsWith('universe/')) {
        const rawId = h.startsWith('universe/') ? h.slice('universe/'.length) : '';
        const validId = rawId && OBJECTS_BY_ID.has(rawId) ? rawId : null;
        setSelectedObjectId(null);
        setActiveTab('universe');
        setUniverseTargetId(validId);
        if (validId) {
          lastUniverseObjectRef.current = validId;
        }
        safeScrollTop();
        return;
      }
      setSelectedObjectId(null);
      if (h === 'explore' || h === 'nasa' || h === 'lab' || h === 'timeline' || h === 'home') {
        setActiveTab(h);
        returnTargetRef.current = { tab: h, objectId: null };
      }
      safeScrollTop();
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    window.addEventListener('popstate', applyHash);
    return () => {
      window.removeEventListener('hashchange', applyHash);
      window.removeEventListener('popstate', applyHash);
    };
  }, []);

  const navigate = useCallback((tab: RouteTab) => {
    if (tab === 'universe') {
      if (activeTab === 'universe' && !selectedObjectId) return;
      if (activeTab !== 'universe') {
        returnTargetRef.current = {
          tab: activeTab,
          objectId: selectedObjectId,
        };
      }
      setSelectedObjectId(null);
      setActiveTab('universe');
      setUniverseTargetId(null);
      safePushHash('#universe');
      safeScrollTop();
      return;
    }
    returnTargetRef.current = { tab, objectId: null };
    setSelectedObjectId(null);
    setActiveTab(tab);
    safePushHash(`#${tab}`);
    safeScrollTop();
  }, [activeTab, selectedObjectId]);

  const openUniverse = useCallback((objectId?: string) => {
    if (activeTab !== 'universe') {
      returnTargetRef.current = {
        tab: activeTab,
        objectId: selectedObjectId,
      };
    }
    const validId = objectId && OBJECTS_BY_ID.has(objectId) ? objectId : null;
    if (validId) {
      lastUniverseObjectRef.current = validId;
    }
    setSelectedObjectId(null);
    setUniverseTargetId(validId);
    setActiveTab('universe');
    safePushHash(validId ? `#universe/${validId}` : '#universe');
    safeScrollTop();
  }, [activeTab, selectedObjectId]);

  const exitUniverse = useCallback(() => {
    const prev = returnTargetRef.current;
    if (prev.objectId && OBJECTS_BY_ID.has(prev.objectId)) {
      setActiveTab(prev.tab);
      setSelectedObjectId(prev.objectId);
      safePushHash(`#object/${prev.objectId}`);
      safeScrollTop();
      return;
    }
    setSelectedObjectId(null);
    setActiveTab(prev.tab);
    safePushHash(`#${prev.tab}`);
    safeScrollTop();
  }, []);

  const handleUniverseObjectChange = useCallback((id: string | null) => {
    lastUniverseObjectRef.current = id;
    safeReplaceHash(id && OBJECTS_BY_ID.has(id) ? `#universe/${id}` : '#universe');
  }, []);

  const openCategory = useCallback((cat: CategoryId) => {
    setExploreCategory(cat);
    returnTargetRef.current = { tab: 'explore', objectId: null };
    setSelectedObjectId(null);
    setActiveTab('explore');
    safePushHash('#explore');
    safeScrollTop();
  }, []);

  const openBookmarks = useCallback(() => {
    setExploreCategory('saved');
    returnTargetRef.current = { tab: 'explore', objectId: null };
    setSelectedObjectId(null);
    setActiveTab('explore');
    safePushHash('#explore');
    safeScrollTop();
  }, []);

  const selectObject = useCallback((id: string) => {
    if (!OBJECTS_BY_ID.has(id)) return;
    setSelectedObjectId(id);
    safePushHash(`#object/${id}`);
    safeScrollTop();
  }, []);

  const handleBackFromDetail = useCallback(() => {
    setSelectedObjectId(null);
    if (activeTab === 'universe') {
      const targetId = lastUniverseObjectRef.current;
      setUniverseTargetId(targetId && OBJECTS_BY_ID.has(targetId) ? targetId : null);
      safePushHash(targetId ? `#universe/${targetId}` : '#universe');
    } else {
      safePushHash(`#${activeTab}`);
    }
    safeScrollTop();
  }, [activeTab]);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const selectedObject = selectedObjectId ? OBJECTS_BY_ID.get(selectedObjectId) ?? null : null;
  const isUniverseFullscreen = activeTab === 'universe' && !selectedObject;

  if (isUniverseFullscreen) {
    return (
      <ErrorBoundary
        scope="جهان 3D"
        onReset={exitUniverse}
        resetLabel="بازگشت به کیهان‌نامه"
      >
        <Suspense fallback={<RouteLoadingFallback label="در حال بارگذاری موتور جهان 3D..." fullscreen />}>
          <UniverseView
            initialObjectId={universeTargetId}
            bookmarkedIds={bookmarkedIds}
            onBack={exitUniverse}
            onOpenObjectDetail={selectObject}
            onOpenExplore={() => navigate('explore')}
            onToggleBookmark={toggleBookmark}
            onObjectChange={handleUniverseObjectChange}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary scope="کیهان‌نامه" onReset={() => navigate('home')} resetLabel="بازگشت به خانه">
      <div className="app-shell">
        <Header
          activeTab={activeTab}
          onNavigate={navigate}
          onOpenBookmarks={openBookmarks}
          onOpenSettings={() => setSettingsOpen(true)}
          bookmarkCount={bookmarkedIds.size}
        />

        <main className="main-content">
          {selectedObject ? (
            <ObjectDetail
              key={selectedObject.id}
              object={selectedObject}
              isBookmarked={bookmarkedIds.has(selectedObject.id)}
              bookmarkedIds={bookmarkedIds}
              onBack={handleBackFromDetail}
              onToggleBookmark={toggleBookmark}
              onSelectObject={selectObject}
              onOpenUniverse={openUniverse}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              bookmarkedIds={bookmarkedIds}
              onNavigate={navigate}
              onSelectCategory={openCategory}
              onSelectObject={selectObject}
              onToggleBookmark={toggleBookmark}
              onOpenUniverse={openUniverse}
            />
          ) : activeTab === 'explore' ? (
            <ExploreView
              initialCategory={exploreCategory}
              bookmarkedIds={bookmarkedIds}
              onCategoryChange={setExploreCategory}
              onSelectObject={selectObject}
              onToggleBookmark={toggleBookmark}
              onOpenUniverse={openUniverse}
            />
          ) : activeTab === 'nasa' ? (
            <Suspense fallback={<RouteLoadingFallback label="در حال بارگذاری آرشیو ناسا..." />}>
              <NasaLiveView />
            </Suspense>
          ) : activeTab === 'lab' ? (
            <Suspense fallback={<RouteLoadingFallback label="در حال بارگذاری آزمایشگاه..." />}>
              <LabView onOpenUniverse={openUniverse} />
            </Suspense>
          ) : (
            <Suspense fallback={<RouteLoadingFallback label="در حال بارگذاری خط زمانی..." />}>
              <TimelineView onSelectObject={selectObject} />
            </Suspense>
          )}
        </main>

        <footer className="site-footer">
          <div className="container footer-inner">
            <span>
              <strong>کیهان‌نامه</strong> — {toFa(ALL_OBJECTS.length)} مدخل علمی تأییدشده • ویرایش دسامبر ۲۰۲۶ • <span className="ltr">{APP_BUILD_TAG}</span>
            </span>
            <span>
              منابع داده: NASA Exoplanet Archive • ESA Gaia DR4 • ESA/NASA JWST • Chandra • EHT
            </span>
          </div>
        </footer>

        <MobileNav activeTab={activeTab} onNavigate={navigate} />

        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            installPrompt={installPrompt}
            onInstallPromptUsed={() => setInstallPrompt(null)}
            isInstalled={appInstalled}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
