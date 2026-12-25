import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBJECTS_BY_ID } from '../data/catalog';
import { SCALE_TIERS, UNIVERSE_NODES, UNIVERSE_NODE_MAP } from '../data/universeCoords';
import type {
  ProjectedLabel,
  ScaleTierId,
  UniverseCallbacks,
  UniverseNode,
  UniverseSnapshot,
} from '../types/universe';
import { formatFaNumber } from '../utils/format';
import { createNodeVisual, type NodeVisual } from './v2/builders';
import {
  createDeepStarfield,
  createInterstellarClusters,
  createMilkyWayGalaxy,
  createSolarOrbitLines,
  type MilkyWayVisual,
} from './skyAndGalaxy';
import {
  acquireV2Texture,
  disposeAllV2Textures,
  releaseV2Texture,
} from './v2/assetManager';
import { ObservatoryComposer } from './v2/postProcessing';
import { disposeMoonTextureCache } from './v2/moonMaps';
import {
  disposeCachedSprites,
  getCrispStarTexture,
  getTextureQualityTier,
} from './v2/spriteMaps';

const GALACTIC_CENTER = new THREE.Vector3(0, 0, -1600);
const MILKY_WAY_FRAME_CENTER = new THREE.Vector3(0, 0, -1350);
const SOLAR_CENTER = new THREE.Vector3(0, 0, 0);

const LAUNCH_ZOOM = 6;
const MIN_CAMERA_DIST = 2.2;
const MAX_CAMERA_DIST = 26000;
const BASE_DESKTOP_FOV = 50;

const TAP_MAX_MOVE_PX = 8;
const TAP_MAX_DURATION_MS = 320;
const LABEL_THROTTLE_MS_DESKTOP = 95;
const LABEL_THROTTLE_MS_MOBILE = 135;
const SNAPSHOT_THROTTLE_MS = 115;
const BUILD_CHUNK_BUDGET_MS = 7;

/**
 * Piecewise exponential mapping between continuous UI zoom (0..100) and camera distance.
 * Matches SCALE_TIERS boundaries: 0..14, 14..38, 38..62, 62..82, 82..100.
 */
const ZOOM_ANCHORS: ReadonlyArray<{ z: number; d: number }> = [
  { z: 0, d: 5.0 },
  { z: 14, d: 22.0 },
  { z: 38, d: 260.0 },
  { z: 62, d: 1400.0 },
  { z: 82, d: 4800.0 },
  { z: 100, d: 22000.0 },
];

const HERO_LABEL_IDS = new Set<string>([
  'earth',
  'sun',
  'solar-system',
  'saturn',
  'jupiter',
  'sirius-a',
  'betelgeuse',
  'orion-nebula',
  'gaia-bh21',
  'gaia-bh3',
  'milky-way',
  'sagittarius-a',
  'crab-nebula',
  'pillars-of-creation',
  'cygnus-x1',
  'r136a1',
  'andromeda',
  'whirlpool-m51',
  'm87-star',
  'holmberg-15a',
  'phoenix-a',
  'ton-618',
  'j0148-triple',
]);

interface StandardOpacityBinding {
  kind: 'standard';
  material: THREE.Material & {
    opacity: number;
    transparent: boolean;
    depthWrite: boolean;
  };
  baseOpacity: number;
  baseTransparent: boolean;
  baseDepthWrite: boolean;
}

interface UniformOpacityBinding {
  kind: 'uniform';
  uniform: { value: number };
  baseValue: number;
}

type OpacityBinding = StandardOpacityBinding | UniformOpacityBinding;

interface NodeRuntime {
  node: UniverseNode;
  visual: NodeVisual;
  hitMesh: THREE.Mesh;
  worldPos: THREE.Vector3;
  prevWorldPos: THREE.Vector3;
  opacityBindings: OpacityBinding[];
  currentAlpha: number;
  wasFading: boolean;
  labelName: string;
}

interface OrbitLineBinding {
  material: THREE.LineBasicMaterial;
  baseOpacity: number;
}

interface FlightState {
  startTime: number;
  durationSec: number;
  startTarget: THREE.Vector3;
  startCamPos: THREE.Vector3;
  staticEndTarget: THREE.Vector3 | null;
  targetNodeId: string | null;
  endOffset: THREE.Vector3;
  arcLift: number;
  targetActiveId: string | null;
  isTierFlight: boolean;
}

interface LabelCandidate {
  id: string;
  name: string;
  x: number;
  y: number;
  halfW: number;
  halfH: number;
  tier: ScaleTierId;
  color: string;
  isActive: boolean;
  isHovered: boolean;
  opacity: number;
  priority: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function zoomToDistance(zoom: number): number {
  const z = clamp(zoom, 0, 100);
  for (let i = 0; i < ZOOM_ANCHORS.length - 1; i++) {
    const a = ZOOM_ANCHORS[i];
    const b = ZOOM_ANCHORS[i + 1];
    if (z <= b.z || i === ZOOM_ANCHORS.length - 2) {
      const t = clamp((z - a.z) / (b.z - a.z), 0, 1);
      return a.d * Math.pow(b.d / a.d, t);
    }
  }
  return ZOOM_ANCHORS[0].d;
}

function distanceToZoom(dist: number): number {
  const d = Math.max(dist, 0.001);
  if (d <= ZOOM_ANCHORS[0].d) return 0;
  const last = ZOOM_ANCHORS[ZOOM_ANCHORS.length - 1];
  if (d >= last.d) return 100;
  for (let i = 0; i < ZOOM_ANCHORS.length - 1; i++) {
    const a = ZOOM_ANCHORS[i];
    const b = ZOOM_ANCHORS[i + 1];
    if (d <= b.d) {
      const t = Math.log(d / a.d) / Math.log(b.d / a.d);
      return clamp(a.z + t * (b.z - a.z), 0, 100);
    }
  }
  return 100;
}

function zoomToTier(zoom: number): ScaleTierId {
  for (let i = 0; i < SCALE_TIERS.length; i++) {
    const tier = SCALE_TIERS[i];
    if (zoom < tier.zoomEnd || i === SCALE_TIERS.length - 1) {
      return tier.id;
    }
  }
  return 4;
}

function formatDistanceLabel(
  zoom: number,
  dist: number,
  activeNode: UniverseNode | undefined,
  isFocusedClose: boolean
): string {
  if (isFocusedClose && activeNode) {
    if (activeNode.id === 'earth') {
      const t = clamp((dist - 2.2) / (22 - 2.2), 0, 1);
      const km = 2800 * Math.pow(420000 / 2800, t);
      if (km >= 100000) {
        return `~${formatFaNumber(km / 1000, 0)} هزار کیلومتر از زمین`;
      }
      return `~${formatFaNumber(km, 0)} کیلومتر از زمین`;
    }
    if (activeNode.tier === 1 && activeNode.id !== 'sun' && activeNode.id !== 'solar-system') {
      const ratio = clamp(dist / Math.max(activeNode.displayRadius, 0.4), 1.4, 24);
      const km = Math.round(ratio * 48000);
      const name = OBJECTS_BY_ID.get(activeNode.id)?.name ?? activeNode.id;
      if (km >= 1000000) {
        return `~${formatFaNumber(km / 1000000, 1)} میلیون کیلومتر تا ${name}`;
      }
      return `~${formatFaNumber(km / 1000, 0)} هزار کیلومتر تا ${name}`;
    }
    if (activeNode.tier >= 2) {
      const catalogDist = OBJECTS_BY_ID.get(activeNode.id)?.distance.label;
      if (catalogDist) return catalogDist;
    }
  }

  if (zoom < 14) {
    const t = clamp((dist - 2.2) / (22 - 2.2), 0, 1);
    const km = 2800 * Math.pow(420000 / 2800, t);
    const ref = activeNode?.id === 'earth' ? ' از زمین' : '';
    if (km >= 100000) {
      return `~${formatFaNumber(km / 1000, 0)} هزار کیلومتر${ref}`;
    }
    return `~${formatFaNumber(km, 0)} کیلومتر${ref}`;
  }
  if (zoom < 38) {
    const t = clamp((dist - 22) / (260 - 22), 0, 1);
    const au = 0.25 * Math.pow(42 / 0.25, t);
    return `~${formatFaNumber(au, au < 10 ? 1 : 0)} واحد نجومی`;
  }
  if (zoom < 62) {
    const t = clamp(Math.log(Math.max(dist, 1) / 260) / Math.log(1400 / 260), 0, 1);
    const ly = 4 * Math.pow(2000 / 4, t);
    return `~${formatFaNumber(ly, ly < 10 ? 1 : 0)} سال نوری`;
  }
  if (zoom < 82) {
    const t = clamp(Math.log(Math.max(dist, 1) / 1400) / Math.log(4800 / 1400), 0, 1);
    const kly = 2 * Math.pow(100 / 2, t);
    return `~${formatFaNumber(kly, kly < 10 ? 1 : 0)} هزار سال نوری`;
  }
  const t = clamp(Math.log(Math.max(dist, 1) / 4800) / Math.log(22000 / 4800), 0, 1);
  const mly = 0.1 * Math.pow(13000 / 0.1, t);
  if (mly >= 1000) {
    return `~${formatFaNumber(mly / 1000, 1)} میلیارد سال نوری`;
  }
  return `~${formatFaNumber(mly, mly < 10 ? 2 : 0)} میلیون سال نوری`;
}

function getVisualRadiusMultiplier(archetype: UniverseNode['archetype']): number {
  switch (archetype) {
    case 'earth':
      return 1.14;
    case 'ringed-giant':
      return 1.2;
    case 'black-hole':
    case 'active-bh':
    case 'quasar':
    case 'triple-bh':
      return 1.45;
    case 'pulsar':
    case 'magnetar':
      return 1.35;
    case 'nebula':
    case 'supernova':
      return 1.28;
    case 'spiral-galaxy':
      return 1.15;
    default:
      return 1.12;
  }
}

function collectOpacityBindings(root: THREE.Object3D): OpacityBinding[] {
  const bindings: OpacityBinding[] = [];
  const seen = new Set<THREE.Material>();

  root.traverse((obj) => {
    const matOrList = (obj as THREE.Mesh).material;
    if (!matOrList) return;
    const list = Array.isArray(matOrList) ? matOrList : [matOrList];
    for (let i = 0; i < list.length; i++) {
      const mat = list[i];
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);

      if (mat instanceof THREE.ShaderMaterial) {
        const uOpacity = mat.uniforms?.uOpacity;
        if (uOpacity && typeof uOpacity.value === 'number') {
          bindings.push({
            kind: 'uniform',
            uniform: uOpacity as { value: number },
            baseValue: uOpacity.value,
          });
        }
        continue;
      }

      if ('opacity' in mat && typeof mat.opacity === 'number') {
        const stdMat = mat as THREE.Material & {
          opacity: number;
          transparent: boolean;
          depthWrite: boolean;
        };
        bindings.push({
          kind: 'standard',
          material: stdMat,
          baseOpacity: stdMat.opacity,
          baseTransparent: stdMat.transparent,
          baseDepthWrite: stdMat.depthWrite,
        });
      }
    }
  });

  return bindings;
}

/**
 * Strict anti-photobombing visibility across all 5 cosmic scale tiers.
 * Each scale tier cleanly owns its viewport without unrelated distant giants peeking in.
 */
function computeNodeAlpha(
  node: UniverseNode,
  zoom: number,
  effectiveTier: ScaleTierId,
  isFocusedClose: boolean,
  isForcedVisible: boolean
): number {
  if (isForcedVisible) return 1;

  // When inspecting a single distant object closely, hide unrelated tiers cleanly
  if (isFocusedClose) {
    if (effectiveTier === 0 || effectiveTier === 1) {
      return node.tier <= 1 ? 1 : 0;
    }
    if (effectiveTier === 2) {
      if (node.tier === 2) return 1;
      if (node.id === 'solar-system' || node.id === 'sun') return 0.35;
      return 0;
    }
    if (effectiveTier === 3) {
      if (node.tier === 3) return 1;
      if (node.id === 'solar-system' || node.id === 'earth') return 0.28;
      return 0;
    }
    if (effectiveTier === 4) {
      if (node.tier === 4) return 1;
      if (node.id === 'milky-way') return 0.55;
      return 0;
    }
  }

  switch (node.tier) {
    case 0: {
      if (effectiveTier <= 1) return 1;
      if (effectiveTier === 2) return 0.55 * (1 - smoothstep(56, 63, zoom) * 0.55);
      if (effectiveTier === 3) return zoom < 80 ? 0.3 : 0;
      return 0;
    }
    case 1: {
      if (effectiveTier <= 1) return 1;
      if (node.id === 'sun' || node.id === 'solar-system') {
        if (effectiveTier === 2) return 0.5;
        if (effectiveTier === 3) return 0.28;
        return 0;
      }
      // Fade Solar System planets out cleanly upon entering Tier 2
      if (zoom >= 45) return 0;
      return 1 - smoothstep(38, 45, zoom);
    }
    case 2: {
      // Strictly hidden in Tier 0 (Earth) & Tier 1 (Solar System)
      if (effectiveTier <= 1 || zoom < 36) return 0;
      const fadeIn = smoothstep(36, 42, zoom);
      const fadeOut = 1 - smoothstep(61, 66, zoom);
      return clamp(fadeIn * fadeOut, 0, 1);
    }
    case 3: {
      // Strictly hidden in Tier 0, Tier 1, and Tier 2
      if (effectiveTier <= 2 || zoom < 58) return 0;
      const fadeIn = smoothstep(58, 63, zoom);
      if (node.id === 'milky-way') {
        return clamp(fadeIn * (1 - smoothstep(88, 100, zoom) * 0.25), 0, 1);
      }
      if (node.id === 'sagittarius-a') {
        return clamp(fadeIn * (1 - smoothstep(82, 87, zoom) * 0.72), 0, 1);
      }
      const fadeOut = 1 - smoothstep(81, 86, zoom);
      return clamp(fadeIn * fadeOut, 0, 1);
    }
    case 4: {
      // Strictly hidden below Tier 4 (no TON 618 / Holmberg 15A photobombing Milky Way!)
      if (effectiveTier <= 3 || zoom < 80) return 0;
      return smoothstep(80, 84, zoom);
    }
    default:
      return 1;
  }
}

function computeMilkyWayAlpha(
  zoom: number,
  effectiveTier: ScaleTierId,
  activeObjectId: string | null,
  isFocusedClose: boolean
): number {
  if (isFocusedClose && effectiveTier === 3) {
    // Dim galactic-bulge star particles sharply on Sgr A* close-up so none sit inside the black shadow
    if (activeObjectId === 'sagittarius-a') return 0.06;
    return activeObjectId === 'milky-way' ? 1.0 : 0.85;
  }
  if (effectiveTier <= 1) return 0;
  if (effectiveTier === 2) return smoothstep(55, 62, zoom) * 0.65;
  // Full glory in Tier 3, softly visible in Tier 4 Local Group
  const fadeIn = smoothstep(55, 63, zoom);
  const farDim = 1 - smoothstep(84, 100, zoom) * 0.18;
  return clamp(fadeIn * farDim, 0, 1);
}

function computeOrbitLinesAlpha(
  zoom: number,
  effectiveTier: ScaleTierId,
  isFocusedClose: boolean
): number {
  if (isFocusedClose && effectiveTier >= 2) return 0;
  if (effectiveTier >= 2 && zoom >= 43) return 0;
  if (zoom <= 36) return 1;
  if (zoom >= 43) return 0;
  return 1 - smoothstep(36, 43, zoom);
}

function estimatePillSize(text: string, isMobile: boolean): { halfW: number; halfH: number } {
  const charW = isMobile ? 6.4 : 7.0;
  const width = clamp(text.length * charW + 22, 54, isMobile ? 148 : 190);
  const height = isMobile ? 24 : 26;
  return { halfW: width * 0.5 + 6, halfH: height * 0.5 + 5 };
}

function computeResponsiveFov(aspect: number): number {
  if (aspect >= 1.0) return BASE_DESKTOP_FOV;
  const baseHalfRad = THREE.MathUtils.degToRad(BASE_DESKTOP_FOV * 0.5);
  const clampedAspect = clamp(aspect, 0.52, 1.0);
  const wideHalfRad = Math.atan(Math.tan(baseHalfRad * 0.96) / clampedAspect);
  return clamp(THREE.MathUtils.radToDeg(wideHalfRad * 2), BASE_DESKTOP_FOV, 74);
}

export class UniverseEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: UniverseCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;

  private readonly deepStarfield: THREE.Group;
  private readonly interstellarClusters: THREE.Group;
  private skyDome: THREE.Mesh | null = null;
  private skyDomeMat: THREE.MeshBasicMaterial | null = null;
  private composer: ObservatoryComposer | null = null;
  private milkyWay: MilkyWayVisual | null = null;
  private solarOrbitLines: THREE.Group | null = null;
  private readonly orbitLineBindings: OrbitLineBinding[] = [];
  private asteroidBelt: THREE.Object3D | null = null;

  private readonly isMobileDevice: boolean;
  private readonly maxAnisotropy: number;
  private currentDprCap: number;
  private readonly maxResidentNodes: number;
  private emaFrameMs = 16.6;
  private lastDprCheckMs = 0;
  private pageHidden = false;
  private readonly buildQueue: Array<
    { kind: 'node'; node: UniverseNode } | { kind: 'orbits' } | { kind: 'milky-way' }
  > = [];
  private buildTimerId: number | null = null;
  private orbitLinesBuilt = false;
  private milkyWayBuilt = false;
  private locatorPoints: THREE.Points | null = null;
  private locatorGeo: THREE.BufferGeometry | null = null;
  private locatorMat: THREE.PointsMaterial | null = null;
  private locatorPositions: Float32Array | null = null;

  private readonly nodeRuntimes: NodeRuntime[] = [];
  private readonly runtimeMap = new Map<string, NodeRuntime>();
  private readonly hitMeshes: THREE.Mesh[] = [];
  private readonly hitGeo: THREE.SphereGeometry;
  private readonly hitMat: THREE.MeshBasicMaterial;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver | null = null;

  private viewportWidth = 1;
  private viewportHeight = 1;
  private disposed = false;
  private contextLost = false;
  private rafId: number | null = null;

  private lastFrameMs = 0;
  private simTime = 0;
  private visualTime = 0;
  private lastSnapshotEmitMs = 0;
  private lastSnapshotSig = '';
  private lastLabelEmitMs = 0;
  private lastLabelsSig = '';

  private isPaused = false;
  private speed = 1;
  private showLabels = true;
  private bloomEnabled = true;
  private tourOrbitEnabled = false;
  private tourTrailLine: THREE.Line | null = null;
  private tourTrailGeo: THREE.BufferGeometry | null = null;
  private tourTrailMat: THREE.LineBasicMaterial | null = null;
  private tourTrailStartMs = 0;
  private tourTrailDurationSec = 2.6;
  private readonly tourTrailPositions = new Float32Array(40 * 3);
  private activeObjectId: string | null = 'earth';
  private anchorNodeId: string | null = 'earth';
  private hoveredObjectId: string | null = null;
  private lastDist = zoomToDistance(LAUNCH_ZOOM);
  private lastEffectiveTier: ScaleTierId = 0;
  private lastFocusedClose = true;
  private zoomEaseTimer = 0;
  private activeFlight: FlightState | null = null;

  private activePointerId: number | null = null;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pointerDownMs = 0;
  private lastHoverCheckMs = 0;

  // Scratch vectors to avoid per-frame GC churn
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpDesiredTarget = new THREE.Vector3();
  private readonly tmpOffset = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();

  private readonly boundContextLost: (e: Event) => void;
  private readonly boundContextRestored: () => void;
  private readonly boundContextCreationError: (e: Event) => void;
  private readonly boundVisibilityChange: () => void;
  private readonly boundPointerDown: (e: PointerEvent) => void;
  private readonly boundPointerUp: (e: PointerEvent) => void;
  private readonly boundPointerMove: (e: PointerEvent) => void;
  private readonly boundPointerLeave: () => void;
  private readonly boundControlsStart: () => void;
  private readonly boundWindowResize: () => void;

  constructor(
    container: HTMLElement,
    callbacks: UniverseCallbacks,
    initialObjectId?: string | null
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.viewportWidth = Math.max(
      container.clientWidth || document.documentElement.clientWidth || window.innerWidth || 360,
      1
    );
    this.viewportHeight = Math.max(
      container.clientHeight || document.documentElement.clientHeight || window.innerHeight || 640,
      1
    );
    const aspect = this.viewportWidth / this.viewportHeight;

    const minWinDim = Math.min(
      window.innerWidth || this.viewportWidth,
      window.innerHeight || this.viewportHeight
    );
    this.isMobileDevice =
      this.viewportWidth < 768 ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && minWinDim < 900);

    const qualityTier = getTextureQualityTier();
    this.currentDprCap =
      qualityTier === 'high' ? 2 : qualityTier === 'medium' ? 1.75 : 1.25;
    this.maxResidentNodes = this.isMobileDevice ? 18 : 38;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#020305');

    this.camera = new THREE.PerspectiveCamera(
      computeResponsiveFov(aspect),
      aspect,
      0.1,
      95000
    );

    this.hitGeo = new THREE.SphereGeometry(1, 10, 8);
    this.hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    this.boundContextLost = this.handleContextLost.bind(this);
    this.boundContextRestored = this.handleContextRestored.bind(this);
    this.boundContextCreationError = this.handleContextCreationError.bind(this);
    this.boundVisibilityChange = this.handleVisibilityChange.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerLeave = this.handlePointerLeave.bind(this);
    this.boundControlsStart = this.handleControlsStart.bind(this);
    this.boundWindowResize = this.handleResize.bind(this);

    // Initialize WebGL renderer with graceful fallback attribute profiles for Android WebView drivers
    let renderer: THREE.WebGLRenderer | null = null;
    let lastErr: unknown = null;
    const attrAttempts: THREE.WebGLRendererParameters[] = [
      {
        antialias: qualityTier !== 'low',
        alpha: false,
        powerPreference: this.isMobileDevice ? 'default' : 'high-performance',
        stencil: false,
      },
      {
        antialias: false,
        alpha: false,
        stencil: false,
      },
      {},
    ];
    for (let i = 0; i < attrAttempts.length; i++) {
      try {
        renderer = new THREE.WebGLRenderer(attrAttempts[i]);
        break;
      } catch (err) {
        lastErr = err;
      }
    }
    if (!renderer) {
      const msg =
        lastErr instanceof Error
          ? `خطا در ایجاد محیط سه‌بعدی WebGL2: ${lastErr.message}`
          : 'مرورگر یا دستگاه شما از WebGL 2 پشتیبانی نمی‌کند.';
      this.callbacks.onContextError?.(msg);
      throw lastErr instanceof Error ? lastErr : new Error(msg);
    }

    this.renderer = renderer;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.currentDprCap));
    renderer.setSize(this.viewportWidth, this.viewportHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(renderer.domElement);

    this.maxAnisotropy =
      qualityTier === 'low'
        ? 2
        : Math.min(renderer.capabilities.getMaxAnisotropy() || 4, 8);

    // OrbitControls tuned for smooth multi-scale navigation
    const controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 1.15;
    controls.panSpeed = 0.75;
    controls.minDistance = MIN_CAMERA_DIST;
    controls.maxDistance = MAX_CAMERA_DIST;
    controls.addEventListener('start', this.boundControlsStart);

    // Key lighting: decay=0 Sun PointLight gives crisp uniform phases across Mercury..Pluto
    const sunLight = new THREE.PointLight('#fff0d2', 3.05, 0, 0);
    sunLight.position.copy(SOLAR_CENTER);
    this.scene.add(sunLight);

    const hemiLight = new THREE.HemisphereLight('#96bef5', '#2c251d', 0.56);
    this.scene.add(hemiLight);

    const ambientLight = new THREE.AmbientLight('#71829a', 0.34);
    this.scene.add(ambientLight);

    // Real 360° Milky Way equirectangular sky dome behind all 3D stars & objects
    const skyGeo = new THREE.SphereGeometry(1800, 40, 28);
    const skyMat = new THREE.MeshBasicMaterial({
      color: '#a8c0e4',
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    const skyTex = acquireV2Texture('milky_way_sky', this.maxAnisotropy, (decoded) => {
      if (this.skyDomeMat) {
        this.skyDomeMat.map = decoded;
        this.skyDomeMat.needsUpdate = true;
      }
    });
    skyMat.map = skyTex;
    this.skyDomeMat = skyMat;
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -1000;
    skyDome.frustumCulled = false;
    this.skyDome = skyDome;
    this.scene.add(skyDome);

    // Fast sky starfield renders immediately on frame 0
    this.deepStarfield = createDeepStarfield();
    this.scene.add(this.deepStarfield);
    this.interstellarClusters = createInterstellarClusters();
    this.scene.add(this.interstellarClusters);

    // Real HDR EffectComposer + UnrealBloomPass + OutputPass (safe auto-fallback)
    this.composer = new ObservatoryComposer(
      renderer,
      this.scene,
      this.camera,
      this.viewportWidth,
      this.viewportHeight
    );

    // 1-draw-call Locator Dots layer for ALL unbuilt distant catalog nodes
    this.initLocatorPoints();

    // True Tier-on-Demand launch: build ONLY the Sun + launch object (e.g. Earth & Moon)!
    const startId =
      initialObjectId && UNIVERSE_NODE_MAP.has(initialObjectId)
        ? initialObjectId
        : 'earth';
    const startNode = UNIVERSE_NODE_MAP.get(startId);
    this.activeObjectId = startId;
    this.anchorNodeId = startId;

    this.ensureNodeBuilt('sun');
    this.ensureNodeBuilt(startId);

    // Queue ONLY the launch object's active tier (never all 64 objects upfront!)
    if (startNode && startNode.tier > 0) {
      this.ensureTierQueued(startNode.tier);
    }

    // Sync initial exact orbital positions (time = 0)
    this.updateOrbitPositions(0);

    this.updateCameraFramingOffset();
    this.placeCameraAtNode(startId);
    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
    }

    this.lastDist = this.camera.position.distanceTo(controls.target);
    this.updateClipPlanes(this.lastDist);
    this.applyTierVisibility(distanceToZoom(this.lastDist), true);

    // Event bindings
    const dom = renderer.domElement;
    dom.addEventListener('webglcontextlost', this.boundContextLost, false);
    dom.addEventListener('webglcontextrestored', this.boundContextRestored, false);
    dom.addEventListener('webglcontextcreationerror', this.boundContextCreationError, false);
    document.addEventListener('visibilitychange', this.boundVisibilityChange, false);
    dom.addEventListener('pointerdown', this.boundPointerDown, { passive: true });
    dom.addEventListener('pointerup', this.boundPointerUp, { passive: true });
    dom.addEventListener('pointermove', this.boundPointerMove, { passive: true });
    dom.addEventListener('pointerleave', this.boundPointerLeave, { passive: true });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.boundWindowResize, { passive: true });
    }

    // Render crisp Earth/launch frame immediately; guard against WebGL driver errors
    this.lastFrameMs = performance.now();
    this.lastDprCheckMs = this.lastFrameMs;
    this.updateNodeVisuals(0, 0.016);
    this.updateProjectedLabels(true);
    try {
      this.composer.render();
    } catch (renderErr) {
      const msg =
        renderErr instanceof Error
          ? `خطا در رندر فریم اول WebGL: ${renderErr.message}`
          : 'خطا در رندر فریم اول WebGL';
      this.callbacks.onContextError?.(msg);
      throw renderErr;
    }
    this.emitSnapshot(true);

    this.rafId = requestAnimationFrame(this.loop);
    if (this.buildQueue.length > 0) {
      this.scheduleNextBuildChunk(this.isMobileDevice ? 48 : 20);
    }
  }

  private initLocatorPoints(): void {
    const count = UNIVERSE_NODES.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const n = UNIVERSE_NODES[i];
      positions[i * 3] = 9e8;
      positions[i * 3 + 1] = 9e8;
      positions[i * 3 + 2] = 9e8;
      tmpColor.set(n.color || '#d8e6ff');
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: this.isMobileDevice ? 14 : 16,
      sizeAttenuation: false,
      map: getCrispStarTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 2;
    this.locatorGeo = geo;
    this.locatorMat = mat;
    this.locatorPositions = positions;
    this.locatorPoints = pts;
    this.scene.add(pts);
  }

  private syncLocatorPoints(effectiveTier: ScaleTierId): void {
    if (!this.locatorPositions || !this.locatorGeo) return;
    const posArr = this.locatorPositions;
    for (let i = 0; i < UNIVERSE_NODES.length; i++) {
      const n = UNIVERSE_NODES[i];
      const built = this.runtimeMap.has(n.id);
      const showMarker =
        !built &&
        (n.tier === effectiveTier ||
          (effectiveTier >= 3 && n.id === 'earth') ||
          (effectiveTier === 4 && n.id === 'milky-way'));
      if (showMarker) {
        posArr[i * 3] = n.position[0];
        posArr[i * 3 + 1] = n.position[1];
        posArr[i * 3 + 2] = n.position[2];
      } else {
        posArr[i * 3] = 9e8;
        posArr[i * 3 + 1] = 9e8;
        posArr[i * 3 + 2] = 9e8;
      }
    }
    const attr = this.locatorGeo.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private ensureTierQueued(tier: ScaleTierId): void {
    if (this.disposed) return;
    const alreadyQueued = new Set<string>();
    let hasOrbits = this.orbitLinesBuilt;
    let hasMw = this.milkyWayBuilt;
    for (let i = 0; i < this.buildQueue.length; i++) {
      const item = this.buildQueue[i];
      if (item.kind === 'node') alreadyQueued.add(item.node.id);
      else if (item.kind === 'orbits') hasOrbits = true;
      else if (item.kind === 'milky-way') hasMw = true;
    }

    const pushNode = (node: UniverseNode): void => {
      if (this.runtimeMap.has(node.id) || alreadyQueued.has(node.id)) return;
      if (node.orbit?.centerId) {
        const parent = UNIVERSE_NODE_MAP.get(node.orbit.centerId);
        if (parent && !this.runtimeMap.has(parent.id) && !alreadyQueued.has(parent.id)) {
          alreadyQueued.add(parent.id);
          this.buildQueue.push({ kind: 'node', node: parent });
        }
      }
      alreadyQueued.add(node.id);
      this.buildQueue.push({ kind: 'node', node });
    };

    if (tier === 1 && !hasOrbits) {
      this.buildQueue.push({ kind: 'orbits' });
    }
    if (tier >= 3 && !hasMw) {
      this.buildQueue.push({ kind: 'milky-way' });
    }
    for (let i = 0; i < UNIVERSE_NODES.length; i++) {
      const n = UNIVERSE_NODES[i];
      if (n.tier === tier) pushNode(n);
    }

    if (this.buildQueue.length > 0) {
      this.prioritizeTierInQueue(tier);
      this.scheduleNextBuildChunk(this.isMobileDevice ? 30 : 14);
    }
  }

  private evictFarTiers(effectiveTier: ScaleTierId): void {
    if (this.nodeRuntimes.length <= this.maxResidentNodes) return;

    // Protect anchor, active target, orbit parents of kept nodes, and Sun/Earth anchors
    const protectedIds = new Set<string>(['sun', 'earth']);
    if (this.activeObjectId) protectedIds.add(this.activeObjectId);
    if (this.anchorNodeId) protectedIds.add(this.anchorNodeId);
    if (this.hoveredObjectId) protectedIds.add(this.hoveredObjectId);
    if (this.activeFlight?.targetNodeId) protectedIds.add(this.activeFlight.targetNodeId);

    for (const id of Array.from(protectedIds)) {
      const n = UNIVERSE_NODE_MAP.get(id);
      if (n?.orbit?.centerId) protectedIds.add(n.orbit.centerId);
    }

    // Evict farthest tiers first until comfortably under resident cap
    for (const minDistTier of [2, 1]) {
      for (let i = this.nodeRuntimes.length - 1; i >= 0; i--) {
        if (this.nodeRuntimes.length <= this.maxResidentNodes) break;
        const rt = this.nodeRuntimes[i];
        if (protectedIds.has(rt.node.id)) continue;
        if (Math.abs(rt.node.tier - effectiveTier) < minDistTier) continue;
        // Never evict a node that is another built node's orbital center
        let isParent = false;
        for (let k = 0; k < this.nodeRuntimes.length; k++) {
          if (this.nodeRuntimes[k].node.orbit?.centerId === rt.node.id) {
            isParent = true;
            break;
          }
        }
        if (isParent) continue;

        this.scene.remove(rt.visual.group);
        this.scene.remove(rt.hitMesh);
        rt.visual.dispose();
        const hitIdx = this.hitMeshes.indexOf(rt.hitMesh);
        if (hitIdx >= 0) this.hitMeshes.splice(hitIdx, 1);
        this.nodeRuntimes.splice(i, 1);
        this.runtimeMap.delete(rt.node.id);
      }
    }

    // Also drop Solar orbit lines when deep in Tier 4 to free extra draw calls/buffers
    if (effectiveTier === 4 && this.solarOrbitLines && this.isMobileDevice) {
      this.scene.remove(this.solarOrbitLines);
      this.disposeObjectTree(this.solarOrbitLines);
      this.solarOrbitLines = null;
      this.orbitLineBindings.length = 0;
      this.asteroidBelt = null;
      this.orbitLinesBuilt = false;
    }

    this.syncLocatorPoints(effectiveTier);
  }

  private scheduleNextBuildChunk(delayMs: number): void {
    if (this.disposed || this.buildQueue.length === 0) return;
    if (this.buildTimerId !== null) return;
    this.buildTimerId = window.setTimeout(() => {
      this.buildTimerId = null;
      this.processBuildChunk();
    }, delayMs);
  }

  private processBuildChunk(): void {
    if (this.disposed || this.contextLost) return;
    const chunkStart = performance.now();
    let builtCount = 0;

    while (this.buildQueue.length > 0) {
      const task = this.buildQueue.shift();
      if (!task) break;

      if (task.kind === 'node') {
        this.ensureNodeBuilt(task.node.id);
      } else if (task.kind === 'orbits') {
        this.ensureOrbitLinesBuilt();
      } else {
        this.ensureMilkyWayBuilt();
      }
      builtCount++;

      // Dedicated chunk after heavy assets, or once time budget elapsed (always >= 1 item)
      if (
        task.kind === 'milky-way' ||
        task.kind === 'orbits' ||
        (this.isMobileDevice && builtCount >= 1) ||
        performance.now() - chunkStart >= BUILD_CHUNK_BUDGET_MS
      ) {
        break;
      }
    }

    if (this.buildQueue.length > 0) {
      this.scheduleNextBuildChunk(this.isMobileDevice ? 26 : 12);
    }
  }

  private ensureOrbitLinesBuilt(): void {
    if (this.orbitLinesBuilt || this.disposed) return;
    this.orbitLinesBuilt = true;
    const orbits = createSolarOrbitLines(UNIVERSE_NODES);
    this.solarOrbitLines = orbits;
    orbits.traverse((obj) => {
      if (obj.name === 'asteroid-belt') {
        this.asteroidBelt = obj;
      } else if (
        obj instanceof THREE.LineLoop &&
        obj.material instanceof THREE.LineBasicMaterial
      ) {
        this.orbitLineBindings.push({
          material: obj.material,
          baseOpacity: obj.material.opacity,
        });
      }
    });
    const zoom = distanceToZoom(this.lastDist);
    const { isFocusedClose, effectiveTier } = this.getFocusContext(zoom, this.lastDist);
    const orbitAlpha = computeOrbitLinesAlpha(zoom, effectiveTier, isFocusedClose);
    orbits.visible = orbitAlpha > 0.02;
    this.scene.add(orbits);
  }

  private ensureMilkyWayBuilt(): void {
    if (this.milkyWayBuilt || this.disposed) return;
    this.milkyWayBuilt = true;
    const mw = createMilkyWayGalaxy([
      GALACTIC_CENTER.x,
      GALACTIC_CENTER.y,
      GALACTIC_CENTER.z,
    ]);
    this.milkyWay = mw;
    const zoom = distanceToZoom(this.lastDist);
    const { isFocusedClose, effectiveTier } = this.getFocusContext(zoom, this.lastDist);
    const mwAlpha = computeMilkyWayAlpha(
      zoom,
      effectiveTier,
      this.activeObjectId,
      isFocusedClose
    );
    mw.group.visible = mwAlpha > 0.02;
    if (mw.group.visible) mw.setOpacity(mwAlpha);
    this.scene.add(mw.group);
  }

  private prioritizeTierInQueue(tier: ScaleTierId): void {
    if (this.buildQueue.length === 0) return;
    const front: typeof this.buildQueue = [];
    const rest: typeof this.buildQueue = [];
    for (let i = 0; i < this.buildQueue.length; i++) {
      const item = this.buildQueue[i];
      const match =
        (item.kind === 'node' && item.node.tier === tier) ||
        (item.kind === 'orbits' && tier === 1) ||
        (item.kind === 'milky-way' && tier === 3);
      if (match) front.push(item);
      else rest.push(item);
    }
    this.buildQueue.length = 0;
    for (let i = 0; i < front.length; i++) this.buildQueue.push(front[i]);
    for (let i = 0; i < rest.length; i++) this.buildQueue.push(rest[i]);
  }

  private ensureNodeBuilt(id: string): NodeRuntime | undefined {
    const existing = this.runtimeMap.get(id);
    if (existing) return existing;
    const node = UNIVERSE_NODE_MAP.get(id);
    if (!node || this.disposed) return undefined;

    if (node.orbit?.centerId) {
      this.ensureNodeBuilt(node.orbit.centerId);
    }

    const visual = createNodeVisual(node, this.maxAnisotropy);
    const startPos = new THREE.Vector3(node.position[0], node.position[1], node.position[2]);

    // Immediately sync orbiting position to live simTime so newly streamed planets never pop
    if (node.orbit) {
      const parent = this.runtimeMap.get(node.orbit.centerId);
      if (parent) {
        const angle = node.orbit.initialAngle + this.simTime * node.orbit.speed;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const tilt = node.orbit.tilt ?? 0;
        startPos.set(
          parent.worldPos.x + node.orbit.radius * cosA,
          parent.worldPos.y - node.orbit.radius * sinA * Math.sin(tilt),
          parent.worldPos.z + node.orbit.radius * sinA * Math.cos(tilt)
        );
      }
    }

    visual.group.position.copy(startPos);

    const hitMesh = new THREE.Mesh(this.hitGeo, this.hitMat);
    hitMesh.position.copy(startPos);
    hitMesh.scale.setScalar(Math.max(node.displayRadius * 1.35, 1));
    hitMesh.userData.nodeId = node.id;

    const meta = OBJECTS_BY_ID.get(node.id);
    const runtime: NodeRuntime = {
      node,
      visual,
      hitMesh,
      worldPos: startPos.clone(),
      prevWorldPos: startPos.clone(),
      opacityBindings: collectOpacityBindings(visual.group),
      currentAlpha: -1,
      wasFading: false,
      labelName: meta?.name ?? node.id,
    };

    // Set initial visibility immediately so off-tier nodes don't trigger GPU shader compiles!
    const zoom = distanceToZoom(this.lastDist);
    const { isFocusedClose, effectiveTier } = this.getFocusContext(zoom, this.lastDist);
    const isForced =
      node.id === this.activeObjectId ||
      node.id === this.hoveredObjectId ||
      node.id === this.activeFlight?.targetNodeId;
    const alpha = computeNodeAlpha(node, zoom, effectiveTier, isFocusedClose, isForced);
    this.applyRuntimeAlpha(runtime, alpha, true);

    this.scene.add(visual.group);
    this.scene.add(hitMesh);
    this.hitMeshes.push(hitMesh);
    this.nodeRuntimes.push(runtime);
    this.runtimeMap.set(node.id, runtime);
    this.syncLocatorPoints(effectiveTier);
    return runtime;
  }

  public setTourOrbit(enabled: boolean): void {
    this.tourOrbitEnabled = enabled;
  }

  private showFlightTrail(start: THREE.Vector3, end: THREE.Vector3, lift: number, flightSec: number): void {
    const dist = start.distanceTo(end);
    if (dist < 1.5) return;

    if (!this.tourTrailLine) {
      this.tourTrailGeo = new THREE.BufferGeometry();
      this.tourTrailGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(this.tourTrailPositions, 3)
      );
      this.tourTrailMat = new THREE.LineBasicMaterial({
        color: '#e5b567',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      });
      this.tourTrailLine = new THREE.Line(this.tourTrailGeo, this.tourTrailMat);
      this.tourTrailLine.frustumCulled = false;
      this.tourTrailLine.renderOrder = 15;
      this.tourTrailLine.visible = false;
      this.scene.add(this.tourTrailLine);
    }

    const midX = (start.x + end.x) * 0.5;
    const midY = (start.y + end.y) * 0.5 + (lift > 0 ? lift * 0.48 : Math.min(dist * 0.14, 18));
    const midZ = (start.z + end.z) * 0.5;
    const count = 40;
    const arr = this.tourTrailPositions;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const inv = 1 - t;
      arr[i * 3] = inv * inv * start.x + 2 * inv * t * midX + t * t * end.x;
      arr[i * 3 + 1] = inv * inv * start.y + 2 * inv * t * midY + t * t * end.y;
      arr[i * 3 + 2] = inv * inv * start.z + 2 * inv * t * midZ + t * t * end.z;
    }
    if (this.tourTrailGeo) {
      (this.tourTrailGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    this.tourTrailStartMs = performance.now();
    this.tourTrailDurationSec = flightSec + 1.4;
    this.tourTrailLine.visible = true;
    if (this.tourTrailMat) this.tourTrailMat.opacity = 0.08;
  }

  public flyToObject(id: string, options?: { showTrail?: boolean }): void {
    if (this.disposed) return;
    const runtime = this.ensureNodeBuilt(id);
    if (!runtime || !this.controls) return;

    this.activeObjectId = id;
    this.anchorNodeId = id;
    this.zoomEaseTimer = 0;

    const targetPos = runtime.worldPos.clone();
    const desiredDist = this.getPreferredDistanceForNode(runtime.node);
    const endOffset = this.getPreferredViewOffset(runtime.node, desiredDist);

    const startTarget = this.controls.target.clone();
    const startCamPos = this.camera.position.clone();
    const travelDist = startTarget.distanceTo(targetPos) + startCamPos.distanceTo(this.tmpVecA.copy(targetPos).add(endOffset)) * 0.25;

    const durationSec = clamp(1.35 + Math.log10(1 + travelDist) * 0.16, 1.35, 2.05);
    const arcLift = travelDist > 60 ? clamp(travelDist * 0.22, 22, 2600) : 0;

    if (options?.showTrail) {
      this.showFlightTrail(startTarget, targetPos, arcLift, durationSec);
    }

    this.activeFlight = {
      startTime: performance.now(),
      durationSec,
      startTarget,
      startCamPos,
      staticEndTarget: null,
      targetNodeId: id,
      endOffset,
      arcLift,
      targetActiveId: id,
      isTierFlight: false,
    };

    this.emitSnapshot(true);
  }

  public goToTier(tier: ScaleTierId): void {
    if (this.disposed || !this.controls) return;
    this.ensureTierQueued(tier);

    if (tier === 0) {
      this.resetToEarth();
      return;
    }

    const startTarget = this.controls.target.clone();
    const startCamPos = this.camera.position.clone();
    const aspectBoost =
      this.viewportWidth < this.viewportHeight
        ? clamp(0.96 / Math.max(this.viewportWidth / this.viewportHeight, 0.54), 1, 1.45)
        : 1;

    const endTarget = new THREE.Vector3();
    let dist = 175;
    let elevationDeg = 34;
    let azimuthDeg = 28;
    let targetNodeId: string | null = null;
    let nextActiveId: string | null = null;

    if (tier === 1) {
      endTarget.copy(SOLAR_CENTER);
      dist = clamp(152 * aspectBoost, 152, 222);
      elevationDeg = 34;
      azimuthDeg = 24;
      this.anchorNodeId = 'sun';
      nextActiveId = 'solar-system';
    } else if (tier === 2) {
      endTarget.copy(SOLAR_CENTER);
      dist = clamp(740 * aspectBoost, 740, 1080);
      elevationDeg = 26;
      azimuthDeg = 42;
      this.anchorNodeId = 'sun';
      nextActiveId = null;
    } else if (tier === 3) {
      endTarget.copy(MILKY_WAY_FRAME_CENTER);
      // Strictly inside Tier 3 (1400..4800 -> zoom ~73.5..75.8 even on portrait mobile!)
      dist = clamp(2900 * Math.min(aspectBoost, 1.16), 2900, 3360);
      elevationDeg = this.viewportWidth < 640 ? 48 : 42;
      azimuthDeg = 18;
      this.anchorNodeId = 'milky-way';
      nextActiveId = 'milky-way';
    } else {
      endTarget.copy(SOLAR_CENTER);
      dist = clamp(13400 * Math.min(aspectBoost, 1.24), 13400, 16600);
      elevationDeg = 28;
      azimuthDeg = 32;
      this.anchorNodeId = null;
      nextActiveId = null;
    }

    dist = clamp(dist, MIN_CAMERA_DIST, MAX_CAMERA_DIST);
    const el = THREE.MathUtils.degToRad(elevationDeg);
    const az = THREE.MathUtils.degToRad(azimuthDeg);
    const endOffset = new THREE.Vector3(
      dist * Math.cos(el) * Math.sin(az),
      dist * Math.sin(el),
      dist * Math.cos(el) * Math.cos(az)
    );

    const travelDist = startTarget.distanceTo(endTarget) + Math.abs(this.camera.position.distanceTo(startTarget) - dist);
    this.activeObjectId = nextActiveId;
    this.zoomEaseTimer = 0;

    this.activeFlight = {
      startTime: performance.now(),
      durationSec: clamp(1.15 + Math.log10(1 + travelDist) * 0.14, 1.15, 1.75),
      startTarget,
      startCamPos,
      staticEndTarget: endTarget,
      targetNodeId,
      endOffset,
      arcLift: 0,
      targetActiveId: nextActiveId,
      isTierFlight: true,
    };

    this.emitSnapshot(true);
  }

  public setZoomLevel(level: number): void {
    if (this.disposed || !this.controls) return;
    this.activeFlight = null;
    this.zoomEaseTimer = 0;

    const z = clamp(level, 0, 100);
    const targetDist = clamp(zoomToDistance(z), MIN_CAMERA_DIST, MAX_CAMERA_DIST);

    // Keep current view direction cleanly
    this.tmpOffset.subVectors(this.camera.position, this.controls.target);
    const curLen = this.tmpOffset.length();
    if (curLen < 1e-4) {
      this.tmpOffset.set(0.7, 0.35, 0.85).normalize();
    } else {
      this.tmpOffset.divideScalar(curLen);
    }

    this.computeDesiredCenter(targetDist, this.tmpDesiredTarget);
    // Smoothly shift target directly so dragging the continuous slider feels 1:1 immediate
    this.controls.target.copy(this.tmpDesiredTarget);
    this.camera.position.copy(this.controls.target).addScaledVector(this.tmpOffset, targetDist);
    this.controls.update();

    this.lastDist = targetDist;
    this.updateClipPlanes(targetDist);
    this.applyTierVisibility(z, false);
    this.emitSnapshot(false);
  }

  public resetToEarth(): void {
    if (this.disposed || !this.controls) return;
    const earth = this.ensureNodeBuilt('earth');
    if (!earth) return;

    this.activeObjectId = 'earth';
    this.anchorNodeId = 'earth';
    this.zoomEaseTimer = 0;

    const startTarget = this.controls.target.clone();
    const startCamPos = this.camera.position.clone();
    const dist = this.getPreferredDistanceForNode(earth.node);
    const endOffset = this.getPreferredViewOffset(earth.node, dist);
    const travelDist = startTarget.distanceTo(earth.worldPos) + Math.abs(this.lastDist - dist);

    this.activeFlight = {
      startTime: performance.now(),
      durationSec: clamp(1.25 + Math.log10(1 + travelDist) * 0.16, 1.25, 1.95),
      startTarget,
      startCamPos,
      staticEndTarget: null,
      targetNodeId: 'earth',
      endOffset,
      arcLift: travelDist > 80 ? clamp(travelDist * 0.18, 20, 2200) : 0,
      targetActiveId: 'earth',
      isTierFlight: false,
    };

    this.emitSnapshot(true);
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    this.emitSnapshot(true);
  }

  public setSpeed(speed: number): void {
    this.speed = clamp(speed, 0.1, 10);
    this.emitSnapshot(true);
  }

  public setShowLabels(show: boolean): void {
    this.showLabels = show;
    this.lastLabelsSig = '';
    if (!show) {
      this.callbacks.onLabelsUpdate?.([]);
    } else {
      this.updateProjectedLabels(true);
    }
    this.emitSnapshot(true);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.composer?.setBloomEnabled(enabled);
    this.emitSnapshot(true);
  }

  /** Smoothly zooms in (or resets if already very close) on the active target on double-tap. */
  public toggleDoubleTapZoom(): void {
    if (this.disposed || !this.controls) return;
    const targetId = this.activeObjectId ?? 'earth';
    const node = UNIVERSE_NODE_MAP.get(targetId);
    if (!node) return;

    const startTarget = this.controls.target.clone();
    const startCamPos = this.camera.position.clone();
    const offset = startCamPos.clone().sub(startTarget);
    const curDist = offset.length();
    if (curDist < 1e-4) {
      offset.set(0.7, 0.35, 0.85).normalize();
    } else {
      offset.divideScalar(curDist);
    }

    const closeDist = Math.max(node.displayRadius * 2.15, node.cameraDist * 0.56);
    const nextDist = curDist <= closeDist * 1.28 ? node.cameraDist : closeDist;
    const endOffset = offset.multiplyScalar(nextDist);
    const staticEndTarget = startTarget.clone();

    this.activeFlight = {
      startTime: performance.now(),
      durationSec: 0.62,
      startTarget,
      startCamPos,
      staticEndTarget,
      targetNodeId: this.runtimeMap.has(targetId) ? targetId : null,
      endOffset,
      arcLift: 0,
      targetActiveId: targetId,
      isTierFlight: false,
    };
  }

  public setQualityMode(mode: 'auto' | 'high' | 'ultra'): void {
    if (this.disposed || !this.renderer) return;
    const qTier = getTextureQualityTier();
    if (mode === 'ultra') {
      this.currentDprCap = 2;
    } else if (mode === 'high') {
      this.currentDprCap = 1.5;
    } else {
      this.currentDprCap =
        qTier === 'high' ? 2 : qTier === 'medium' ? 1.5 : 1.25;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.currentDprCap));
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    if (this.composer) {
      this.composer.setSize(this.viewportWidth, this.viewportHeight);
      this.composer.setBloomStrength(mode === 'ultra' ? 0.24 : mode === 'high' ? 0.20 : this.isMobileDevice ? 0.16 : 0.20);
    }
    this.emaFrameMs = 16.6;
    this.lastDprCheckMs = performance.now();
    this.updateProjectedLabels(true);
  }

  private getFocusContext(zoom: number, dist: number): {
    activeNode: UniverseNode | undefined;
    isFocusedClose: boolean;
    effectiveTier: ScaleTierId;
  } {
    const activeNode = this.activeObjectId ? UNIVERSE_NODE_MAP.get(this.activeObjectId) : undefined;
    const isFocusedClose = Boolean(
      activeNode && dist <= Math.max(activeNode.cameraDist * 2.2, 20)
    );
    const effectiveTier = isFocusedClose && activeNode ? activeNode.tier : zoomToTier(zoom);
    return { activeNode, isFocusedClose, effectiveTier };
  }

  public getSnapshot(): UniverseSnapshot {
    const dist = this.controls
      ? this.camera.position.distanceTo(this.controls.target)
      : this.lastDist;
    const zoom = clamp(distanceToZoom(dist), 0, 100);
    const { activeNode, isFocusedClose, effectiveTier } = this.getFocusContext(zoom, dist);
    return {
      activeObjectId: this.activeObjectId,
      activeTier: effectiveTier,
      zoomLevel: zoom,
      distanceLabel: formatDistanceLabel(zoom, dist, activeNode, isFocusedClose),
      isPaused: this.isPaused,
      speed: this.speed,
      showLabels: this.showLabels,
      bloomEnabled: this.bloomEnabled,
      fps: Math.round(clamp(1000 / Math.max(4, this.emaFrameMs), 1, 144)),
    };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.buildTimerId !== null) {
      window.clearTimeout(this.buildTimerId);
      this.buildTimerId = null;
    }
    this.buildQueue.length = 0;

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    } else {
      window.removeEventListener('resize', this.boundWindowResize);
    }

    if (this.tourTrailLine) {
      this.scene.remove(this.tourTrailLine);
      this.tourTrailLine = null;
    }
    this.tourTrailGeo?.dispose();
    this.tourTrailGeo = null;
    this.tourTrailMat?.dispose();
    this.tourTrailMat = null;

    if (this.controls) {
      this.controls.removeEventListener('start', this.boundControlsStart);
      this.controls.dispose();
      this.controls = null;
    }

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('webglcontextlost', this.boundContextLost);
      dom.removeEventListener('webglcontextrestored', this.boundContextRestored);
      dom.removeEventListener('webglcontextcreationerror', this.boundContextCreationError);
      document.removeEventListener('visibilitychange', this.boundVisibilityChange);
      dom.removeEventListener('pointerdown', this.boundPointerDown);
      dom.removeEventListener('pointerup', this.boundPointerUp);
      dom.removeEventListener('pointermove', this.boundPointerMove);
      dom.removeEventListener('pointerleave', this.boundPointerLeave);
      if (dom.parentNode === this.container) {
        this.container.removeChild(dom);
      }
    }

    if (this.locatorPoints) {
      this.scene.remove(this.locatorPoints);
      this.locatorPoints = null;
    }
    if (this.locatorGeo) {
      this.locatorGeo.dispose();
      this.locatorGeo = null;
    }
    if (this.locatorMat) {
      this.locatorMat.dispose();
      this.locatorMat = null;
    }
    this.locatorPositions = null;

    // Dispose all node visuals
    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      this.nodeRuntimes[i].visual.dispose();
    }
    this.nodeRuntimes.length = 0;
    this.runtimeMap.clear();
    this.hitMeshes.length = 0;

    this.hitGeo.dispose();
    this.hitMat.dispose();

    // Dispose deep starfield, sky dome, Milky Way galaxy, Solar orbit lines & Asteroid Belt
    this.disposeObjectTree(this.deepStarfield);
    this.disposeObjectTree(this.interstellarClusters);
    if (this.skyDome) {
      this.scene.remove(this.skyDome);
      this.skyDome.geometry.dispose();
      this.skyDome = null;
    }
    if (this.skyDomeMat) {
      this.skyDomeMat.dispose();
      this.skyDomeMat = null;
      releaseV2Texture('milky_way_sky');
    }
    if (this.milkyWay) {
      this.milkyWay.dispose();
      this.milkyWay = null;
    }
    if (this.solarOrbitLines) {
      this.disposeObjectTree(this.solarOrbitLines);
      this.solarOrbitLines = null;
    }
    this.orbitLineBindings.length = 0;
    this.asteroidBelt = null;

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }

    // Clear shared optical sprites & v2 photographic texture cache (safe for React StrictMode remounts)
    disposeCachedSprites();
    disposeMoonTextureCache();
    disposeAllV2Textures();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }

  private disposeObjectTree(root: THREE.Object3D): void {
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    root.traverse((obj) => {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo instanceof THREE.BufferGeometry) geos.add(geo);
      const matOrList = (obj as THREE.Mesh).material;
      if (matOrList) {
        const list = Array.isArray(matOrList) ? matOrList : [matOrList];
        for (let i = 0; i < list.length; i++) {
          if (list[i]) mats.add(list[i]);
        }
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  }

  private updateCameraFramingOffset(): void {
    const w = this.viewportWidth;
    const h = this.viewportHeight;
    if (w < 640) {
      // Shift view window slightly downward (+y) so heroes frame cleanly in the upper-center
      // clear of the mobile bottom scale dock and collapsed info pill with zero orbit wobble!
      const offsetY = Math.round(h * 0.095);
      this.camera.setViewOffset(w, h, 0, offsetY, w, h);
    } else {
      this.camera.clearViewOffset();
    }
  }

  private getPreferredDistanceForNode(node: UniverseNode): number {
    const isNarrowMobile = this.viewportWidth < 640;
    if (node.id === 'earth') {
      return isNarrowMobile ? 12.6 : zoomToDistance(LAUNCH_ZOOM);
    }
    if (node.id === 'milky-way') {
      return isNarrowMobile ? 3250 : 2950;
    }
    const base = clamp(node.cameraDist, MIN_CAMERA_DIST, MAX_CAMERA_DIST);
    if (
      isNarrowMobile &&
      (node.archetype === 'ringed-giant' ||
        node.archetype === 'spiral-galaxy' ||
        node.archetype === 'quasar' ||
        node.archetype === 'active-bh' ||
        node.archetype === 'triple-bh')
    ) {
      return clamp(base * 1.18, MIN_CAMERA_DIST, MAX_CAMERA_DIST);
    }
    return base;
  }

  private getPreferredViewOffset(node: UniverseNode, dist: number): THREE.Vector3 {
    const runtime = this.runtimeMap.get(node.id);
    const pos = runtime ? runtime.worldPos : this.tmpVecB.set(node.position[0], node.position[1], node.position[2]);

    if (node.id === 'earth' || (node.tier === 1 && node.orbit?.centerId === 'sun')) {
      // Three-quarter sunlit terminator angle: ~60% illuminated dayside, ~40% twilight/city-lights nightside!
      const toSun = this.tmpVecC.copy(SOLAR_CENTER).sub(pos);
      if (toSun.lengthSq() < 1e-4) {
        toSun.set(-0.85, 0, -0.5);
      } else {
        toSun.normalize();
      }

      let yaw = node.id === 'earth' ? 0.98 : 0.85; // ~56 deg off sunward vector
      if (node.id === 'earth') {
        // Pick whichever yaw side keeps Saturn & Jupiter furthest from behind Earth's shoulder
        const saturnPos =
          this.runtimeMap.get('saturn')?.worldPos ?? UNIVERSE_NODE_MAP.get('saturn')?.position;
        const jupiterPos =
          this.runtimeMap.get('jupiter')?.worldPos ?? UNIVERSE_NODE_MAP.get('jupiter')?.position;
        const blockerCoords: Array<{ x: number; z: number }> = [];
        for (const bp of [saturnPos, jupiterPos]) {
          if (!bp) continue;
          if (Array.isArray(bp)) {
            blockerCoords.push({ x: bp[0], z: bp[2] });
          } else {
            blockerCoords.push({ x: bp.x, z: bp.z });
          }
        }
        const scoreYaw = (candYaw: number): number => {
          const c = Math.cos(candYaw);
          const s = Math.sin(candYaw);
          const viewX = -(toSun.x * c - toSun.z * s);
          const viewZ = -(toSun.x * s + toSun.z * c);
          let worst = -1;
          for (let i = 0; i < blockerCoords.length; i++) {
            const b = blockerCoords[i];
            const bx = b.x - pos.x;
            const bz = b.z - pos.z;
            const bLen = Math.hypot(bx, bz);
            if (bLen > 1e-3) {
              const dot = (viewX * bx + viewZ * bz) / bLen;
              if (dot > worst) worst = dot;
            }
          }
          return worst;
        };
        if (scoreYaw(-yaw) < scoreYaw(yaw)) {
          yaw = -yaw;
        }
      }

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const rx = toSun.x * cosY - toSun.z * sinY;
      const rz = toSun.x * sinY + toSun.z * cosY;
      const elev = node.archetype === 'ringed-giant' ? 0.38 : 0.27;
      return new THREE.Vector3(rx, elev, rz).normalize().multiplyScalar(dist);
    }

    if (node.id === 'milky-way') {
      return new THREE.Vector3(0.3, 0.76, 0.58).normalize().multiplyScalar(dist);
    }

    if (
      node.archetype === 'black-hole' ||
      node.archetype === 'active-bh' ||
      node.archetype === 'quasar' ||
      node.archetype === 'triple-bh'
    ) {
      // Dramatic oblique tilt revealing accretion disk, Doppler asymmetry, and lensing arches
      return new THREE.Vector3(0.68, 0.34, 0.65).normalize().multiplyScalar(dist);
    }

    if (node.archetype === 'spiral-galaxy') {
      return new THREE.Vector3(0.42, 0.56, 0.71).normalize().multiplyScalar(dist);
    }

    return new THREE.Vector3(0.65, 0.34, 0.68).normalize().multiplyScalar(dist);
  }

  private placeCameraAtNode(id: string, explicitDist?: number): void {
    const runtime = this.runtimeMap.get(id);
    if (!runtime || !this.controls) return;
    const dist = clamp(
      explicitDist ?? this.getPreferredDistanceForNode(runtime.node),
      MIN_CAMERA_DIST,
      MAX_CAMERA_DIST
    );
    const offset = this.getPreferredViewOffset(runtime.node, dist);
    this.controls.target.copy(runtime.worldPos);
    this.camera.position.copy(runtime.worldPos).add(offset);
    this.controls.update();
  }

  /**
   * Computes the ideal orbit target for a given camera distance so zooming out from Earth
   * (or any orbiting planet/local object) seamlessly glides to Solar System [0,0,0],
   * frames the Milky Way sweeping around the Orion Arm, and centers the deep cosmos at [0,0,0].
   */
  private computeDesiredCenter(dist: number, out: THREE.Vector3): number {
    const anchor = this.anchorNodeId ? this.runtimeMap.get(this.anchorNodeId) : undefined;
    if (!anchor) {
      // No specific anchor: blend cleanly between Solar System, Milky Way frame, and Deep Cosmos
      const toGal = smoothstep(1150, 2500, dist) * (1 - smoothstep(4400, 7400, dist));
      return out.copy(SOLAR_CENTER).lerp(MILKY_WAY_FRAME_CENTER, toGal), 1;
    }

    const node = anchor.node;

    // Global center shift across Tier 2 -> Tier 3 -> Tier 4
    const globalCenter = this.tmpVecB.copy(SOLAR_CENTER);
    const galWeight = smoothstep(1150, 2500, dist) * (1 - smoothstep(4400, 7400, dist));
    globalCenter.lerp(MILKY_WAY_FRAME_CENTER, galWeight);

    if (node.tier === 0 || (node.tier === 1 && node.id !== 'sun' && node.id !== 'solar-system')) {
      const startBlend = Math.max(node.cameraDist * 2.1, 18);
      const endBlend = Math.max(node.cameraDist * 6.0, 68);
      const blend = smoothstep(startBlend, endBlend, dist);
      out.copy(anchor.worldPos).lerp(globalCenter, blend);
      return blend;
    }

    if (node.id === 'sun' || node.id === 'solar-system') {
      const blend = smoothstep(200, 1200, dist);
      out.copy(SOLAR_CENTER).lerp(globalCenter, blend);
      return blend;
    }

    if (node.tier === 2) {
      const blend = smoothstep(220, 900, dist);
      out.copy(anchor.worldPos).lerp(globalCenter, blend);
      return blend;
    }

    if (node.id === 'milky-way') {
      const toGlobal = smoothstep(4400, 7600, dist);
      out.copy(MILKY_WAY_FRAME_CENTER).lerp(SOLAR_CENTER, toGlobal);
      return toGlobal;
    }

    if (node.tier === 3) {
      const toGal = smoothstep(400, 1750, dist);
      const toGlobal = smoothstep(4400, 7600, dist);
      out.copy(anchor.worldPos).lerp(MILKY_WAY_FRAME_CENTER, toGal).lerp(SOLAR_CENTER, toGlobal);
      return Math.max(toGal, toGlobal);
    }

    // Tier 4 extragalactic nodes smoothly pull back to the cosmos center on wide zoom-out
    const startBlend = Math.max(node.cameraDist * 2.2, 2200);
    const endBlend = Math.max(node.cameraDist * 5.8, 6800);
    const blend = smoothstep(startBlend, endBlend, dist);
    out.copy(anchor.worldPos).lerp(SOLAR_CENTER, blend);
    return blend;
  }

  private updateOrbitPositions(time: number): void {
    // Pass 1: static nodes (keep prevWorldPos synced)
    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      const rt = this.nodeRuntimes[i];
      if (!rt.node.orbit) {
        rt.prevWorldPos.copy(rt.worldPos);
      }
    }

    // Pass 2: orbiting nodes synced EXACTLY with createSolarOrbitLines tilt math (rotation.x = tilt)
    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      const rt = this.nodeRuntimes[i];
      const orbit = rt.node.orbit;
      if (!orbit) continue;

      rt.prevWorldPos.copy(rt.worldPos);
      const parent = this.runtimeMap.get(orbit.centerId);
      if (!parent) continue;

      const angle = orbit.initialAngle + time * orbit.speed;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const tilt = orbit.tilt ?? 0;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      rt.worldPos.set(
        parent.worldPos.x + orbit.radius * cosA,
        parent.worldPos.y - orbit.radius * sinA * sinT,
        parent.worldPos.z + orbit.radius * sinA * cosT
      );

      rt.visual.group.position.copy(rt.worldPos);
      rt.hitMesh.position.copy(rt.worldPos);
    }
  }

  private updateClipPlanes(dist: number): void {
    // Dynamic near/far prevents z-fighting and near-clip slicing on both close planets and 20k galaxies
    const desiredNear = clamp(dist * 0.008, 0.06, 50);
    const desiredFar = Math.max(95000, dist * 7 + 50000);
    if (
      Math.abs(this.camera.near - desiredNear) / Math.max(this.camera.near, 0.01) > 0.05 ||
      Math.abs(this.camera.far - desiredFar) / this.camera.far > 0.1
    ) {
      this.camera.near = desiredNear;
      this.camera.far = desiredFar;
      this.camera.updateProjectionMatrix();
    }
  }

  private applyRuntimeAlpha(rt: NodeRuntime, alpha: number, force: boolean): void {
    if (!force && Math.abs(alpha - rt.currentAlpha) < 0.008) return;
    rt.currentAlpha = alpha;

    const visible = alpha > 0.02;
    rt.visual.group.visible = visible;
    rt.hitMesh.visible = alpha > 0.12;
    if (!visible) return;

    const isFading = alpha < 0.985;
    for (let j = 0; j < rt.opacityBindings.length; j++) {
      const b = rt.opacityBindings[j];
      if (b.kind === 'uniform') {
        b.uniform.value = b.baseValue * alpha;
      } else {
        if (isFading) {
          if (!rt.wasFading) {
            b.material.transparent = true;
            b.material.depthWrite = false;
          }
          b.material.opacity = b.baseOpacity * alpha;
        } else {
          if (rt.wasFading) {
            b.material.transparent = b.baseTransparent;
            b.material.depthWrite = b.baseDepthWrite;
          }
          b.material.opacity = b.baseOpacity;
        }
      }
    }
    rt.wasFading = isFading;
  }

  private applyTierVisibility(zoom: number, force: boolean): void {
    const dist = this.controls
      ? this.camera.position.distanceTo(this.controls.target)
      : this.lastDist;
    const { isFocusedClose, effectiveTier } = this.getFocusContext(zoom, dist);
    const tierChanged =
      effectiveTier !== this.lastEffectiveTier || isFocusedClose !== this.lastFocusedClose;
    this.lastEffectiveTier = effectiveTier;
    this.lastFocusedClose = isFocusedClose;
    const shouldForce = force || tierChanged;

    if (shouldForce) {
      if (effectiveTier > 0) {
        this.ensureTierQueued(effectiveTier);
      }
      this.evictFarTiers(effectiveTier);
      this.syncLocatorPoints(effectiveTier);
    }

    // Milky Way barred spiral galaxy (lazily constructed when first needed!)
    const mwAlpha = computeMilkyWayAlpha(
      zoom,
      effectiveTier,
      this.activeObjectId,
      isFocusedClose
    );
    if (mwAlpha > 0.02 && !this.milkyWay && effectiveTier >= 3) {
      this.ensureMilkyWayBuilt();
    }
    if (this.milkyWay) {
      this.milkyWay.group.visible = mwAlpha > 0.02;
      if (this.milkyWay.group.visible) {
        this.milkyWay.setOpacity(mwAlpha);
      }
    }

    // Solar System hairline orbits + Asteroid Belt (lazily constructed when Tier >= 1!)
    const orbitAlpha = computeOrbitLinesAlpha(zoom, effectiveTier, isFocusedClose);
    if (orbitAlpha > 0.02 && !this.solarOrbitLines && effectiveTier === 1) {
      this.ensureOrbitLinesBuilt();
    }
    if (this.solarOrbitLines) {
      this.solarOrbitLines.visible = orbitAlpha > 0.02;
      if (this.solarOrbitLines.visible) {
        for (let i = 0; i < this.orbitLineBindings.length; i++) {
          const b = this.orbitLineBindings[i];
          b.material.opacity = b.baseOpacity * orbitAlpha;
        }
        if (this.asteroidBelt) {
          this.asteroidBelt.visible = orbitAlpha > 0.14;
        }
      }
    }

    // Update all currently built catalog nodes
    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      const rt = this.nodeRuntimes[i];
      const isForced =
        rt.node.id === this.activeObjectId ||
        rt.node.id === this.hoveredObjectId ||
        rt.node.id === this.activeFlight?.targetNodeId;
      const alpha = computeNodeAlpha(
        rt.node,
        zoom,
        effectiveTier,
        isFocusedClose,
        isForced
      );
      this.applyRuntimeAlpha(rt, alpha, shouldForce);
    }
  }

  private updateNodeVisuals(elapsed: number, dt: number): void {
    const camPos = this.camera.position;
    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      const rt = this.nodeRuntimes[i];
      if (!rt.visual.group.visible) continue;
      rt.visual.update(elapsed, dt, camPos);
    }
    if (this.milkyWay?.group.visible) {
      this.milkyWay.update(elapsed);
    }
  }

  private updateHitSphereScales(): void {
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    // Target minimum ~28px touch radius so small stars/black holes are effortless to tap on mobile
    const pxPerHalfH = Math.max(this.viewportHeight * 0.5, 1);
    const minAngularFactor = (28 / pxPerHalfH) * halfFovTan;
    const camPos = this.camera.position;

    for (let i = 0; i < this.nodeRuntimes.length; i++) {
      const rt = this.nodeRuntimes[i];
      if (!rt.hitMesh.visible) continue;
      const dist = camPos.distanceTo(rt.worldPos);
      const r = Math.max(rt.node.displayRadius * 1.35, dist * minAngularFactor);
      rt.hitMesh.scale.setScalar(r);
    }
  }

  private pickNodeAtClient(clientX: number, clientY: number): string | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.updateHitSphereScales();
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;

    const currentZoom = distanceToZoom(this.lastDist);
    let bestId: string | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < Math.min(hits.length, 6); i++) {
      const hit = hits[i];
      const id = hit.object.userData.nodeId as string | undefined;
      if (!id) continue;
      const rt = this.runtimeMap.get(id);
      if (!rt) continue;

      // Prefer exact ray-center proximity, resolving sun vs solar-system cleanly by zoom
      const rayDist = this.raycaster.ray.distanceToPoint(rt.worldPos);
      let bias = 1.0;
      if (id === 'solar-system' && currentZoom < 28) bias = 2.6;
      if (id === 'sun' && currentZoom >= 30) bias = 2.0;
      if (id === 'milky-way' && currentZoom < 62) bias = 1.8;

      const score = (rayDist / Math.max(hit.distance, 1)) * bias;
      if (score < bestScore) {
        bestScore = score;
        bestId = id;
      }
    }

    return bestId;
  }

  private updateProjectedLabels(force = false): void {
    if (!this.showLabels || !this.callbacks.onLabelsUpdate) return;
    const now = performance.now();
    const minInterval = this.isMobileDevice ? LABEL_THROTTLE_MS_MOBILE : LABEL_THROTTLE_MS_DESKTOP;
    if (!force && now - this.lastLabelEmitMs < minInterval) return;
    this.lastLabelEmitMs = now;

    const w = this.viewportWidth;
    const h = this.viewportHeight;
    const isDesktop = w >= 900;
    const isMobile = w < 640;
    const maxLabels = isMobile ? 10 : 20;

    const dist = this.controls
      ? this.camera.position.distanceTo(this.controls.target)
      : this.lastDist;
    const zoom = distanceToZoom(dist);
    const { isFocusedClose, effectiveTier } = this.getFocusContext(zoom, dist);
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const camPos = this.camera.position;

    // UI chrome safe zones (accounting for CSS transform: translate(-50%, -135%))
    // Pill height ≈ 25px, so pillTop = sy - 34 and pillBottom = sy - 9.
    const topSafeY = 80;
    const bottomSafeY = isDesktop ? h - 22 : h - 168;
    const leftSafeX = isDesktop ? 185 : 64;
    const rightSafeX = w - 64;

    const candidates: LabelCandidate[] = [];

    for (let i = 0; i < UNIVERSE_NODES.length; i++) {
      const node = UNIVERSE_NODES[i];
      const rt = this.runtimeMap.get(node.id);
      const isActive = node.id === this.activeObjectId;
      const isHovered = node.id === this.hoveredObjectId;

      if (rt) {
        if (!rt.visual.group.visible && !isActive && !isHovered) continue;
      } else {
        if (node.tier !== effectiveTier && !isActive && !(effectiveTier === 4 && node.id === 'milky-way')) {
          continue;
        }
      }

      const isTier3Overview =
        effectiveTier === 3 && (!isFocusedClose || this.activeObjectId === 'milky-way');

      // Strict anti-photobombing label filtering per scale tier
      if (!isActive && !isHovered) {
        if (effectiveTier === 0) {
          if (node.tier !== 0) continue;
        } else if (effectiveTier === 1) {
          if (node.tier > 1) continue;
          if (node.id === 'solar-system' && zoom < 28) continue;
          if (node.id === 'sun' && zoom >= 34) continue;
        } else if (effectiveTier === 2) {
          if (node.tier !== 2 && node.id !== 'solar-system') continue;
        } else if (effectiveTier === 3) {
          if (isTier3Overview) {
            // Show Orion Arm Earth/Sun marker instead of duplicate solar-system pill
            if (node.tier !== 3 && node.id !== 'earth') continue;
          } else {
            if (node.tier !== 3) continue;
          }
        } else {
          if (isFocusedClose && node.tier !== 4) continue;
          if (!isFocusedClose && node.tier !== 4 && node.id !== 'milky-way') continue;
        }
      }

      const rawLabelName = rt ? rt.labelName : OBJECTS_BY_ID.get(node.id)?.name ?? node.id;
      const displayName =
        node.id === 'earth' && effectiveTier === 3 ? 'زمین / خورشید' : rawLabelName;

      const worldPos = rt
        ? rt.worldPos
        : this.tmpVecA.set(node.position[0], node.position[1], node.position[2]);

      this.tmpProj.copy(worldPos).project(this.camera);
      if (this.tmpProj.z < -1 || this.tmpProj.z > 1) continue;

      const sx = (this.tmpProj.x * 0.5 + 0.5) * w;
      const syRaw = (-this.tmpProj.y * 0.5 + 0.5) * h;

      const size = estimatePillSize(displayName, isMobile);

      // Cull against horizontal viewport & left desktop scale dock safe zones
      if (sx < leftSafeX || sx > rightSafeX) continue;
      if (sx - size.halfW < 14 || sx + size.halfW > w - 14) continue;
      if (syRaw < -60 || syRaw > h + 60) continue;

      // Offset strictly ABOVE object's projected visual silhouette (sphere / rings / lensing arch!)
      const nodeCamDist = Math.max(camPos.distanceTo(worldPos), 0.1);
      const pxRadius = rt
        ? (node.displayRadius / (nodeCamDist * halfFovTan)) * (h * 0.5)
        : 6;
      const clearancePx = pxRadius * getVisualRadiusMultiplier(node.archetype) + 8;

      const syAbove = syRaw - clearancePx;
      const syBelow = syRaw + clearancePx + 36;
      let sy = syAbove;

      if (syAbove - 34 < topSafeY) {
        if (syBelow - 9 <= bottomSafeY && syBelow - 34 >= topSafeY) {
          // Place cleanly below when hero reaches up near the top bar
          sy = syBelow;
        } else {
          // Neither above nor below fits clear of the object silhouette -> skip rather than covering it!
          continue;
        }
      } else if (syAbove - 9 > bottomSafeY) {
        continue;
      }

      // Cull against desktop bottom-right info card safe zone (for non-active pills;
      // the card already shows the active object's title/details)
      const pillBottom = sy - 9;
      if (isDesktop && sx + size.halfW > w - 404 && pillBottom > h - 340) {
        continue;
      }

      let labelOpacity = node.tier === effectiveTier ? 0.96 : 0.65;
      if (node.id === 'earth' && isTier3Overview) {
        labelOpacity = 0.94;
      } else if (rt && rt.currentAlpha >= 0) {
        labelOpacity *= clamp(rt.currentAlpha * 1.15, 0.35, 1);
      } else if (!rt) {
        labelOpacity *= 0.85;
      }
      if (isActive || isHovered) labelOpacity = 1;

      let priority = node.tier === effectiveTier ? 480 : 220;
      if (node.showInZoomOut) priority += 90;
      if (HERO_LABEL_IDS.has(node.id)) priority += 220;
      if (isTier3Overview && node.id === 'earth') priority = 860;
      if (
        effectiveTier === 4 &&
        (node.id === 'andromeda' || node.id === 'm87-star' || node.id === 'ton-618' || node.id === 'milky-way')
      ) {
        priority = Math.max(priority, 850);
      }
      if (isHovered) priority = 900;
      if (isActive) priority = 1000;

      candidates.push({
        id: node.id,
        name: displayName,
        x: sx,
        y: sy,
        halfW: size.halfW,
        halfH: size.halfH,
        tier: node.tier,
        color: node.color,
        isActive,
        isHovered,
        opacity: Math.round(labelOpacity * 100) / 100,
        priority,
      });
    }

    candidates.sort((a, b) => b.priority - a.priority);

    const accepted: LabelCandidate[] = [];
    const output: ProjectedLabel[] = [];

    for (let i = 0; i < candidates.length && output.length < maxLabels; i++) {
      const c = candidates[i];
      let overlaps = false;
      for (let j = 0; j < accepted.length; j++) {
        const p = accepted[j];
        if (
          Math.abs(c.x - p.x) < c.halfW + p.halfW &&
          Math.abs(c.y - p.y) < c.halfH + p.halfH
        ) {
          overlaps = true;
          break;
        }
      }
      if (overlaps && !c.isActive && !c.isHovered) continue;

      accepted.push(c);
      output.push({
        id: c.id,
        name: c.name,
        x: Math.round(c.x * 10) / 10,
        y: Math.round(c.y * 10) / 10,
        tier: c.tier,
        color: c.color,
        isActive: c.isActive,
        isHovered: c.isHovered,
        opacity: c.opacity,
      });
    }

    let sig = '';
    for (let i = 0; i < output.length; i++) {
      const o = output[i];
      sig += `${o.id}:${Math.round(o.x)}:${Math.round(o.y)}:${o.isActive ? 1 : 0}${o.isHovered ? 1 : 0}:${o.opacity}|`;
    }
    if (!force && sig === this.lastLabelsSig) return;
    this.lastLabelsSig = sig;
    this.callbacks.onLabelsUpdate(output);
  }

  private emitSnapshot(force: boolean): void {
    if (!this.callbacks.onStateChange) return;
    const now = performance.now();
    if (!force && now - this.lastSnapshotEmitMs < SNAPSHOT_THROTTLE_MS) return;
    const snap = this.getSnapshot();
    const sig = `${snap.activeObjectId ?? ''}|${snap.activeTier}|${Math.round(snap.zoomLevel * 2)}|${snap.distanceLabel}|${snap.isPaused ? 1 : 0}|${snap.speed}|${snap.showLabels ? 1 : 0}|${snap.bloomEnabled ? 1 : 0}|${Math.round(snap.fps / 2)}`;
    if (!force && sig === this.lastSnapshotSig) return;
    this.lastSnapshotSig = sig;
    this.lastSnapshotEmitMs = now;
    this.callbacks.onStateChange(snap);
  }

  private handleControlsStart(): void {
    // Cancel automatic flight instantly when user grabs, drags, pinches, or scrolls
    if (this.activeFlight) {
      this.activeFlight = null;
    }
    this.callbacks.onUserInteract?.();
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.activePointerId !== null && this.activePointerId !== e.pointerId) {
      // Multi-touch pinch started; cancel tap tracking
      this.activePointerId = null;
      return;
    }
    this.activePointerId = e.pointerId;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.pointerDownMs = performance.now();
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;

    const dx = e.clientX - this.pointerDownX;
    const dy = e.clientY - this.pointerDownY;
    const dt = performance.now() - this.pointerDownMs;

    if (Math.hypot(dx, dy) < TAP_MAX_MOVE_PX && dt < TAP_MAX_DURATION_MS) {
      const picked = this.pickNodeAtClient(e.clientX, e.clientY);
      if (picked) {
        this.flyToObject(picked);
        this.callbacks.onSelect?.(picked);
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    if (this.activePointerId !== null) return; // dragging
    const now = performance.now();
    if (now - this.lastHoverCheckMs < 65) return;
    this.lastHoverCheckMs = now;

    const picked = this.pickNodeAtClient(e.clientX, e.clientY);
    if (picked !== this.hoveredObjectId) {
      this.hoveredObjectId = picked;
      if (this.renderer) {
        this.renderer.domElement.style.cursor = picked ? 'pointer' : 'grab';
      }
      this.callbacks.onHover?.(picked);
      this.applyTierVisibility(distanceToZoom(this.lastDist), false);
    }
  }

  private handlePointerLeave(): void {
    if (this.hoveredObjectId !== null) {
      this.hoveredObjectId = null;
      if (this.renderer) {
        this.renderer.domElement.style.cursor = 'grab';
      }
      this.callbacks.onHover?.(null);
    }
  }

  private handleContextLost(e: Event): void {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextError?.(
      'ارتباط گرافیکی WebGL موقتاً قطع شد. در حال تلاش برای بازیابی…'
    );
  }

  private handleContextCreationError(e: Event): void {
    const detail = (e as WebGLContextEvent).statusMessage || 'WebGL2 context creation failed';
    this.callbacks.onContextError?.(`خطا در ایجاد محیط سه‌بعدی WebGL2: ${detail}`);
  }

  private handleVisibilityChange(): void {
    this.pageHidden = typeof document !== 'undefined' && document.hidden;
    if (this.pageHidden) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.buildTimerId !== null) {
        window.clearTimeout(this.buildTimerId);
        this.buildTimerId = null;
      }
    } else if (!this.disposed && !this.contextLost) {
      this.lastFrameMs = performance.now();
      this.lastDprCheckMs = this.lastFrameMs;
      if (this.rafId === null) {
        this.rafId = requestAnimationFrame(this.loop);
      }
      if (this.buildQueue.length > 0) {
        this.scheduleNextBuildChunk(30);
      }
    }
  }

  private handleContextRestored(): void {
    this.contextLost = false;
    this.lastFrameMs = performance.now();
    this.lastDprCheckMs = this.lastFrameMs;
    this.applyTierVisibility(distanceToZoom(this.lastDist), true);
    if (this.buildQueue.length > 0) {
      this.scheduleNextBuildChunk(30);
    }
  }

  private handleResize(): void {
    if (this.disposed || !this.renderer) return;
    const width = Math.max(
      this.container.clientWidth || document.documentElement.clientWidth || window.innerWidth || 360,
      1
    );
    const height = Math.max(
      this.container.clientHeight || document.documentElement.clientHeight || window.innerHeight || 640,
      1
    );
    if (width === this.viewportWidth && height === this.viewportHeight) return;

    this.viewportWidth = width;
    this.viewportHeight = height;
    const aspect = width / height;

    this.camera.fov = computeResponsiveFov(aspect);
    this.camera.aspect = aspect;
    this.updateCameraFramingOffset();
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.currentDprCap));
    this.renderer.setSize(width, height);
    this.composer?.setSize(width, height);
    this.updateProjectedLabels(true);
  }

  private readonly loop = (nowMs: number): void => {
    if (this.disposed || this.pageHidden) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);

    if (this.contextLost || !this.renderer || !this.controls) return;

    const rawFrameMs = nowMs - this.lastFrameMs;
    const dt = clamp(rawFrameMs / 1000, 0.001, 0.05);
    this.lastFrameMs = nowMs;

    // Smoothly lower pixel ratio ONLY if sustained real-world frames lag (>44ms)
    if (rawFrameMs > 2 && rawFrameMs < 250) {
      this.emaFrameMs = this.emaFrameMs * 0.9 + rawFrameMs * 0.1;
      if (nowMs - this.lastDprCheckMs > 1800) {
        this.lastDprCheckMs = nowMs;
        const devDpr = window.devicePixelRatio || 1;
        if (this.emaFrameMs > 44 && this.currentDprCap > 1.0 && devDpr > 1.0) {
          this.currentDprCap = Math.max(1.0, this.currentDprCap - 0.25);
          this.renderer.setPixelRatio(Math.min(devDpr, this.currentDprCap));
          this.renderer.setSize(this.viewportWidth, this.viewportHeight);
          this.composer?.setSize(this.viewportWidth, this.viewportHeight);
        }
      }
    }

    // Advance subtle visual clock always (for star granulation / plasma / black hole swirls)
    this.visualTime += dt * (this.isPaused ? 0.15 : 1.0);
    if (!this.isPaused) {
      this.simTime += dt * this.speed;
    }

    // Update all orbiting bodies first (synced 1:1 with Solar orbit lines)
    this.updateOrbitPositions(this.simTime);

    const prevDist = this.lastDist;

    if (this.activeFlight) {
      const f = this.activeFlight;
      const elapsedSec = (nowMs - f.startTime) / 1000;
      const rawT = clamp(elapsedSec / f.durationSec, 0, 1);
      const easeT = easeInOutCubic(rawT);

      const endTarget = this.tmpVecA;
      if (f.targetNodeId) {
        const destRuntime = this.runtimeMap.get(f.targetNodeId);
        if (destRuntime) {
          endTarget.copy(destRuntime.worldPos);
        } else {
          endTarget.copy(f.startTarget);
        }
      } else if (f.staticEndTarget) {
        endTarget.copy(f.staticEndTarget);
      } else {
        endTarget.copy(SOLAR_CENTER);
      }

      this.controls.target.lerpVectors(f.startTarget, endTarget, easeT);
      const endCamPos = this.tmpVecB.copy(endTarget).add(f.endOffset);
      this.camera.position.lerpVectors(f.startCamPos, endCamPos, easeT);

      if (f.arcLift > 0) {
        // Gentle pull-back arc keeps mid-flight clear of the Sun and adds cinematic depth
        const lift = Math.sin(Math.PI * easeT) * f.arcLift;
        this.camera.position.y += lift * 0.65;
        this.tmpOffset.subVectors(this.camera.position, this.controls.target);
        if (this.tmpOffset.lengthSq() > 1e-4) {
          this.tmpOffset.normalize();
          this.camera.position.addScaledVector(this.tmpOffset, lift * 0.55);
        }
      }

      this.camera.lookAt(this.controls.target);

      if (rawT >= 1) {
        this.controls.target.copy(endTarget);
        this.camera.position.copy(endCamPos);
        this.activeObjectId = f.targetActiveId;
        this.activeFlight = null;
        this.controls.update();
        this.emitSnapshot(true);
      }
    } else {
      // Smoothly let OrbitControls damp user drag/wheel/pinch
      this.controls.update();

      const curDist = this.camera.position.distanceTo(this.controls.target);
      const logDelta = Math.abs(Math.log(Math.max(curDist, 0.1) / Math.max(prevDist, 0.1)));
      if (logDelta > 0.0007) {
        this.zoomEaseTimer = 0.75;
      } else if (this.zoomEaseTimer > 0) {
        this.zoomEaseTimer = Math.max(0, this.zoomEaseTimer - dt);
      }

      // Compute anchor orbital ride-along AND seamless zoom-out target blending
      const anchor = this.anchorNodeId ? this.runtimeMap.get(this.anchorNodeId) : undefined;
      const blendToGlobal = this.computeDesiredCenter(curDist, this.tmpDesiredTarget);

      // Ride along with orbiting planet (e.g., Earth!) when zoomed close to it
      if (anchor?.node.orbit && blendToGlobal < 0.995) {
        const rideWeight = 1 - blendToGlobal;
        const dx = (anchor.worldPos.x - anchor.prevWorldPos.x) * rideWeight;
        const dy = (anchor.worldPos.y - anchor.prevWorldPos.y) * rideWeight;
        const dz = (anchor.worldPos.z - anchor.prevWorldPos.z) * rideWeight;
        this.controls.target.x += dx;
        this.controls.target.y += dy;
        this.controls.target.z += dz;
        this.camera.position.x += dx;
        this.camera.position.y += dy;
        this.camera.position.z += dz;
      }

      // Smoothly transition target between focused planet -> Solar System -> Milky Way -> Deep Cosmos
      if (this.zoomEaseTimer > 0) {
        const pullAlpha = 1 - Math.exp(-5.8 * dt);
        const shiftX = (this.tmpDesiredTarget.x - this.controls.target.x) * pullAlpha;
        const shiftY = (this.tmpDesiredTarget.y - this.controls.target.y) * pullAlpha;
        const shiftZ = (this.tmpDesiredTarget.z - this.controls.target.z) * pullAlpha;
        this.controls.target.x += shiftX;
        this.controls.target.y += shiftY;
        this.controls.target.z += shiftZ;
        // Shift camera equally so user's exact viewing angle & distance never jump
        this.camera.position.x += shiftX;
        this.camera.position.y += shiftY;
        this.camera.position.z += shiftZ;
      }

      // Gentle cinematic azimuth orbit while parked on a tour stop
      if (this.tourOrbitEnabled && !this.isPaused && this.zoomEaseTimer <= 0) {
        const ox = this.camera.position.x - this.controls.target.x;
        const oz = this.camera.position.z - this.controls.target.z;
        const ang = 0.085 * dt;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        this.camera.position.x = this.controls.target.x + ox * c - oz * s;
        this.camera.position.z = this.controls.target.z + ox * s + oz * c;
        this.camera.lookAt(this.controls.target);
      }
    }

    // Animate subtle golden travel arc trail during and briefly after tour hops
    if (this.tourTrailLine && this.tourTrailLine.visible && this.tourTrailMat) {
      const elapsed = (nowMs - this.tourTrailStartMs) / 1000;
      if (elapsed >= this.tourTrailDurationSec) {
        this.tourTrailLine.visible = false;
        this.tourTrailMat.opacity = 0;
      } else {
        const t = elapsed / this.tourTrailDurationSec;
        const fade = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
        this.tourTrailMat.opacity = fade * 0.42;
      }
    }

    const curDist = this.camera.position.distanceTo(this.controls.target);
    const curZoom = distanceToZoom(curDist);
    const distChanged = Math.abs(Math.log(Math.max(curDist, 0.1) / Math.max(prevDist, 0.1))) > 0.0012;
    this.lastDist = curDist;

    this.updateClipPlanes(curDist);
    this.applyTierVisibility(curZoom, false);
    this.updateNodeVisuals(this.visualTime, dt);

    if (this.showLabels) {
      this.updateProjectedLabels(false);
    }

    if (distChanged || this.activeFlight) {
      this.emitSnapshot(false);
    }

    if (this.disposed || !this.renderer) return;
    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
    }
    try {
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    } catch (renderErr) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.contextLost = true;
      const msg =
        renderErr instanceof Error
          ? `خطا در رندر سه‌بعدی WebGL: ${renderErr.message}`
          : 'خطا در رندر سه‌بعدی WebGL';
      this.callbacks.onContextError?.(msg);
    }
  };
}
