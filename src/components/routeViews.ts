import { lazy } from 'react';

export const UniverseView = lazy(() =>
  import('./UniverseView').then((m) => ({ default: m.UniverseView }))
);
export const NasaLiveView = lazy(() =>
  import('./NasaLiveView').then((m) => ({ default: m.NasaLiveView }))
);
export const LabView = lazy(() =>
  import('./LabView').then((m) => ({ default: m.LabView }))
);
export const TimelineView = lazy(() =>
  import('./TimelineView').then((m) => ({ default: m.TimelineView }))
);
