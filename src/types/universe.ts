export type ScaleTierId = 0 | 1 | 2 | 3 | 4;

export interface ScaleTierMeta {
  id: ScaleTierId;
  name: string;
  subtitle: string;
  zoomStart: number;
  zoomEnd: number;
}

export type VisualArchetype =
  | 'earth'
  | 'sun'
  | 'rocky'
  | 'gas-giant'
  | 'ringed-giant'
  | 'ice-giant'
  | 'dwarf'
  | 'ocean-exo'
  | 'lava-exo'
  | 'star-red'
  | 'star-yellow'
  | 'star-blue'
  | 'supergiant-red'
  | 'white-dwarf'
  | 'pulsar'
  | 'magnetar'
  | 'supernova'
  | 'nebula'
  | 'black-hole'
  | 'active-bh'
  | 'quasar'
  | 'triple-bh'
  | 'solar-system'
  | 'exo-system'
  | 'spiral-galaxy';

export interface UniverseNode {
  id: string;
  tier: ScaleTierId;
  archetype: VisualArchetype;
  position: [number, number, number];
  displayRadius: number;
  color: string;
  secondaryColor?: string;
  orbit?: {
    centerId: string;
    radius: number;
    speed: number;
    initialAngle: number;
    tilt?: number;
  };
  cameraDist: number;
  showInZoomOut: boolean;
}

export interface UniverseSnapshot {
  activeObjectId: string | null;
  activeTier: ScaleTierId;
  zoomLevel: number;
  distanceLabel: string;
  isPaused: boolean;
  speed: number;
  showLabels: boolean;
  bloomEnabled: boolean;
  fps: number;
}

export interface ProjectedLabel {
  id: string;
  name: string;
  x: number;
  y: number;
  tier: ScaleTierId;
  color: string;
  isActive: boolean;
  isHovered: boolean;
  opacity: number;
}

export interface UniverseCallbacks {
  onSelect?: (id: string | null) => void;
  onHover?: (id: string | null) => void;
  onStateChange?: (snap: UniverseSnapshot) => void;
  onLabelsUpdate?: (labels: ProjectedLabel[]) => void;
  onContextError?: (msg: string) => void;
  onUserInteract?: () => void;
}
