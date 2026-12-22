import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { BlackHoleModal } from './components/BlackHoleModal';
import { ExploreView } from './components/ExploreView';
import { Header, type RouteTab } from './components/Header';
import { HomeView } from './components/HomeView';
import { LabView } from './components/LabView';
import { MobileNav } from './components/MobileNav';
import { NasaLiveView } from './components/NasaLiveView';
import { ObjectDetail } from './components/ObjectDetail';
import { TimelineView } from './components/TimelineView';
import { ALL_OBJECTS, OBJECTS_BY_ID } from './data/catalog';
import type { CategoryId } from './types/cosmos';
import { toFa } from './utils/format';

const STORAGE_KEY = 'keyhan-nameh-bookmarks-v1';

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

export default function App() {
  const [activeTab, setActiveTab] = useState<RouteTab>('home');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [exploreCategory, setExploreCategory] = useState<CategoryId | 'all' | 'saved'>('all');
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(loadBookmarks);
  const [simModalTitle, setSimModalTitle] = useState<string | null | undefined>(undefined);

  // Sync with browser hash for back/forward navigation
  useEffect(() => {
    const applyHash = () => {
      const h = window.location.hash.replace(/^#/, '');
      if (h.startsWith('object/')) {
        const id = h.slice('object/'.length);
        if (OBJECTS_BY_ID.has(id)) {
          setSelectedObjectId(id);
          window.scrollTo({ top: 0 });
          return;
        }
      }
      setSelectedObjectId(null);
      if (h === 'explore' || h === 'nasa' || h === 'lab' || h === 'timeline' || h === 'home') {
        setActiveTab(h);
      }
      window.scrollTo({ top: 0 });
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  const navigate = useCallback((tab: RouteTab) => {
    setSelectedObjectId(null);
    setActiveTab(tab);
    window.location.hash = tab;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const openCategory = useCallback((cat: CategoryId) => {
    setExploreCategory(cat);
    setSelectedObjectId(null);
    setActiveTab('explore');
    window.location.hash = 'explore';
    window.scrollTo({ top: 0 });
  }, []);

  const openBookmarks = useCallback(() => {
    setExploreCategory('saved');
    setSelectedObjectId(null);
    setActiveTab('explore');
    window.location.hash = 'explore';
    window.scrollTo({ top: 0 });
  }, []);

  const selectObject = useCallback((id: string) => {
    if (!OBJECTS_BY_ID.has(id)) return;
    setSelectedObjectId(id);
    window.location.hash = `object/${id}`;
    window.scrollTo({ top: 0 });
  }, []);

  const handleBackFromDetail = useCallback(() => {
    setSelectedObjectId(null);
    window.location.hash = activeTab;
    window.scrollTo({ top: 0 });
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

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onNavigate={navigate}
        onOpenBookmarks={openBookmarks}
        bookmarkCount={bookmarkedIds.size}
      />

      <main className="main-content">
        {selectedObject ? (
          <ObjectDetail
            object={selectedObject}
            isBookmarked={bookmarkedIds.has(selectedObject.id)}
            bookmarkedIds={bookmarkedIds}
            onBack={handleBackFromDetail}
            onToggleBookmark={toggleBookmark}
            onSelectObject={selectObject}
            onLaunch3D={(title) => setSimModalTitle(title)}
          />
        ) : activeTab === 'home' ? (
          <HomeView
            bookmarkedIds={bookmarkedIds}
            onNavigate={navigate}
            onSelectCategory={openCategory}
            onSelectObject={selectObject}
            onToggleBookmark={toggleBookmark}
            onLaunch3D={() => setSimModalTitle(null)}
          />
        ) : activeTab === 'explore' ? (
          <ExploreView
            initialCategory={exploreCategory}
            bookmarkedIds={bookmarkedIds}
            onCategoryChange={setExploreCategory}
            onSelectObject={selectObject}
            onToggleBookmark={toggleBookmark}
          />
        ) : activeTab === 'nasa' ? (
          <NasaLiveView />
        ) : activeTab === 'lab' ? (
          <LabView onLaunch3D={() => setSimModalTitle(null)} />
        ) : (
          <TimelineView onSelectObject={selectObject} />
        )}
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>
            <strong>کیهان‌نامه</strong> — {toFa(ALL_OBJECTS.length)} مدخل علمی تأییدشده • ویرایش دسامبر ۲۰۲۶
          </span>
          <span>
            منابع داده: NASA Exoplanet Archive • ESA Gaia DR4 • ESA/NASA JWST • Chandra • EHT
          </span>
        </div>
      </footer>

      <MobileNav activeTab={activeTab} onNavigate={navigate} />

      <BlackHoleModal
        open={simModalTitle !== undefined}
        title={simModalTitle ?? undefined}
        onClose={() => setSimModalTitle(undefined)}
      />
    </div>
  );
}
