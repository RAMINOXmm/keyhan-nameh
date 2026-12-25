import { toFa } from './format';

export type AssetTier = 'standard' | 'ultra';

export const TIER_STORAGE_KEY = 'keyhan-nameh-asset-tier-v1';
export const ULTRA_MAP_STORAGE_KEY = 'keyhan-nameh-ultra-map-v1';
export const CACHE_VERSION = 'v2.5';
export const SHELL_CACHE = `kn-shell-${CACHE_VERSION}`;
export const STANDARD_CACHE = `kn-assets-standard-${CACHE_VERSION}`;
export const ULTRA_CACHE = `kn-assets-ultra-${CACHE_VERSION}`;

export interface AssetPackFile {
  path: string;
  size: number;
}

export interface AssetPackManifest {
  version: string;
  tier: AssetTier;
  count: number;
  totalBytes: number;
  assetMap?: Record<string, string>;
  files: AssetPackFile[];
}

export interface SingleCacheStat {
  count: number;
  bytes: number;
}

export interface CacheStats {
  shell: SingleCacheStat;
  standard: SingleCacheStat;
  ultra: SingleCacheStat;
  quotaBytes: number | null;
  usageBytes: number | null;
  cacheSupported: boolean;
}

export interface PrefetchProgress {
  done: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  failed: number;
  currentPath: string;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isSingleFileBuild(): boolean {
  try {
    return typeof __IS_SINGLEFILE__ !== 'undefined' && __IS_SINGLEFILE__;
  } catch {
    return false;
  }
}

export function getStoredAssetTier(): AssetTier {
  try {
    const val = localStorage.getItem(TIER_STORAGE_KEY);
    if (val === 'ultra') return 'ultra';
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export function setStoredAssetTier(tier: AssetTier): void {
  try {
    localStorage.setItem(TIER_STORAGE_KEY, tier);
  } catch {
    // ignore storage errors
  }
  try {
    window.dispatchEvent(new CustomEvent('kn-asset-tier-change', { detail: tier }));
  } catch {
    // ignore event errors
  }
}

export function formatBytesFa(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰ کیلوبایت';
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    const fixed = mb >= 100 ? mb.toFixed(0) : mb.toFixed(1);
    return `${toFa(fixed)} مگابایت`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${toFa(kb)} کیلوبایت`;
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export function isServiceWorkerSupported(): boolean {
  return (
    !isSingleFileBuild() &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window.caches !== 'undefined'
  );
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isServiceWorkerSupported() || !import.meta.env.PROD) return null;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return reg;
  } catch {
    return null;
  }
}

async function measureCacheDirect(name: string): Promise<SingleCacheStat> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { count: 0, bytes: 0 };
  }
  try {
    const exists = await caches.has(name);
    if (!exists) return { count: 0, bytes: 0 };
    const cache = await caches.open(name);
    const keys = await cache.keys();
    let bytes = 0;
    for (const req of keys) {
      const res = await cache.match(req);
      if (!res) continue;
      const len = res.headers.get('content-length');
      if (len && Number.isFinite(Number(len))) {
        bytes += Number(len);
      } else {
        try {
          const blob = await res.clone().blob();
          bytes += blob.size;
        } catch {
          // ignore unreadable entry
        }
      }
    }
    return { count: keys.length, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

export async function getCacheStats(): Promise<CacheStats> {
  const cacheSupported = !isSingleFileBuild() && typeof window !== 'undefined' && 'caches' in window;
  if (!cacheSupported) {
    return {
      shell: { count: 0, bytes: 0 },
      standard: { count: 0, bytes: 0 },
      ultra: { count: 0, bytes: 0 },
      quotaBytes: null,
      usageBytes: null,
      cacheSupported: false,
    };
  }

  let shell: SingleCacheStat = { count: 0, bytes: 0 };
  let standard: SingleCacheStat = { count: 0, bytes: 0 };
  let ultra: SingleCacheStat = { count: 0, bytes: 0 };

  const swStats = await querySw<{
    shell: SingleCacheStat;
    standard: SingleCacheStat;
    ultra: SingleCacheStat;
  }>({ type: 'GET_CACHE_STATS' });

  if (swStats) {
    shell = swStats.shell;
    standard = swStats.standard;
    ultra = swStats.ultra;
  } else {
    [shell, standard, ultra] = await Promise.all([
      measureCacheDirect(SHELL_CACHE),
      measureCacheDirect(STANDARD_CACHE),
      measureCacheDirect(ULTRA_CACHE),
    ]);
  }

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  try {
    if (navigator.storage && typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
    }
  } catch {
    // ignore storage estimate failures
  }

  return { shell, standard, ultra, quotaBytes, usageBytes, cacheSupported: true };
}

function querySw<T>(message: Record<string, unknown>): Promise<T | null> {
  if (!isServiceWorkerSupported()) return Promise.resolve(null);
  const controller = navigator.serviceWorker.controller;
  if (!controller) return Promise.resolve(null);

  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(null), 4000);
    channel.port1.onmessage = (event) => {
      window.clearTimeout(timer);
      resolve(event.data as T);
    };
    try {
      controller.postMessage(message, [channel.port2]);
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

export async function clearTierCache(tier: 'standard' | 'ultra' | 'all'): Promise<boolean> {
  if (isSingleFileBuild() || typeof window === 'undefined' || !('caches' in window)) {
    return false;
  }
  const swReply = await querySw<{ ok: boolean }>({ type: 'CLEAR_CACHE', tier });
  if (swReply?.ok) return true;

  const targets =
    tier === 'all'
      ? [SHELL_CACHE, STANDARD_CACHE, ULTRA_CACHE]
      : tier === 'ultra'
        ? [ULTRA_CACHE]
        : [STANDARD_CACHE];
  await Promise.all(targets.map((name) => caches.delete(name).catch(() => false)));
  return true;
}

export async function fetchStandardPackManifest(): Promise<AssetPackManifest | null> {
  if (isSingleFileBuild()) return null;
  try {
    const res = await fetch('/asset-pack-standard.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    const data = (await res.json()) as AssetPackManifest;
    if (!data || !Array.isArray(data.files)) return null;
    return data;
  } catch {
    return null;
  }
}

export function saveUltraAssetMap(map: Record<string, string>): void {
  try {
    localStorage.setItem(ULTRA_MAP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export async function probeUltraPackManifest(): Promise<AssetPackManifest | null> {
  if (isSingleFileBuild()) return null;
  try {
    const res = await fetch('/assets/v2/ultra/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    const data = (await res.json()) as AssetPackManifest;
    if (!data || !Array.isArray(data.files) || data.files.length === 0) return null;
    if (data.assetMap) saveUltraAssetMap(data.assetMap);
    return data;
  } catch {
    return null;
  }
}

export async function prefetchAssetPack(
  manifest: AssetPackManifest,
  onProgress: (p: PrefetchProgress) => void,
  signal: AbortSignal
): Promise<{ completed: number; failed: number; aborted: boolean }> {
  if (isSingleFileBuild() || typeof window === 'undefined' || !('caches' in window)) {
    return { completed: 0, failed: manifest.files.length, aborted: false };
  }

  const cacheName = manifest.tier === 'ultra' ? ULTRA_CACHE : STANDARD_CACHE;
  const cache = await caches.open(cacheName);
  const total = manifest.files.length;
  const bytesTotal = manifest.totalBytes;

  let done = 0;
  let bytesDone = 0;
  let failed = 0;
  let cursor = 0;
  const concurrency = 4;

  const emit = (currentPath: string) => {
    onProgress({ done, total, bytesDone, bytesTotal, failed, currentPath });
  };

  emit('');

  async function worker() {
    while (cursor < total && !signal.aborted) {
      const idx = cursor++;
      const file = manifest.files[idx];
      try {
        const existing = await cache.match(file.path);
        if (existing) {
          done += 1;
          bytesDone += file.size;
          emit(file.path);
          continue;
        }
        const res = await fetch(file.path, { signal });
        if (res.ok && res.status === 200) {
          await cache.put(file.path, res.clone());
          done += 1;
          bytesDone += file.size;
        } else {
          failed += 1;
          done += 1;
        }
      } catch (err) {
        if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          break;
        }
        failed += 1;
        done += 1;
      }
      emit(file.path);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
  return { completed: done - failed, failed, aborted: signal.aborted };
}
