import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { isMobileDevice } from './spriteMaps';

/**
 * Real HDR-aware post-processing pipeline (`EffectComposer` + `UnrealBloomPass` + `OutputPass`).
 * Gracefully falls back to direct `renderer.render()` on older mobile GPUs or WebGL1 contexts
 * that lack half-float render target support.
 */
export class ObservatoryComposer {
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private enabled = false;
  private disposed = false;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.init(width, height);
  }

  private init(width: number, height: number): void {
    const mobile = isMobileDevice();
    try {
      const safeW = Math.max(1, width);
      const safeH = Math.max(1, height);
      const pixelRatio = this.renderer.getPixelRatio();
      const rtW = Math.max(1, Math.floor(safeW * pixelRatio));
      const rtH = Math.max(1, Math.floor(safeH * pixelRatio));

      const rt = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: this.renderer.capabilities.isWebGL2
          ? THREE.HalfFloatType
          : THREE.UnsignedByteType,
        samples: 0,
      });

      const composer = new EffectComposer(this.renderer, rt);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(safeW, safeH);

      const renderPass = new RenderPass(this.scene, this.camera);
      composer.addPass(renderPass);

      // Calibrated observatory bloom: crisp highlights only (Sun corona, photon rings, jets)
      // Higher threshold & tighter radius keep black hole event horizons pitch black (#000000).
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(safeW * (mobile ? 0.5 : 0.75))), Math.max(1, Math.floor(safeH * (mobile ? 0.5 : 0.75)))),
        mobile ? 0.16 : 0.20, // strength
        mobile ? 0.18 : 0.22, // radius — tight optical glow, zero haze over BH shadows
        1.02 // threshold — strictly HDR highlights only
      );
      composer.addPass(bloomPass);

      const outputPass = new OutputPass();
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.enabled = true;
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.enabled = false;
    }
  }

  public isEnabled(): boolean {
    return this.enabled && !this.disposed && this.composer !== null;
  }

  public setBloomStrength(strength: number): void {
    if (this.bloomPass) {
      this.bloomPass.strength = strength;
    }
  }

  public setBloomEnabled(enabled: boolean): void {
    if (this.bloomPass) {
      this.bloomPass.enabled = enabled;
    }
  }

  public isBloomEnabled(): boolean {
    return this.bloomPass ? this.bloomPass.enabled : false;
  }

  public setSize(width: number, height: number): void {
    if (!this.composer || this.disposed) return;
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const mobile = isMobileDevice();
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(safeW, safeH);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(safeW * (mobile ? 0.5 : 0.75))),
        Math.max(1, Math.floor(safeH * (mobile ? 0.5 : 0.75)))
      );
    }
  }

  public render(): void {
    if (this.disposed) return;
    if (this.enabled && this.composer) {
      try {
        this.composer.render();
        return;
      } catch {
        // Fallback permanently if GPU/driver drops composer framebuffer
        this.enabled = false;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;
    if (this.bloomPass) {
      try {
        this.bloomPass.dispose();
      } catch {
        // ignore dispose errors on lost context
      }
      this.bloomPass = null;
    }
    if (this.composer) {
      try {
        this.composer.renderTarget1?.dispose();
        this.composer.renderTarget2?.dispose();
        this.composer.dispose();
      } catch {
        // ignore dispose errors on lost context
      }
      this.composer = null;
    }
  }
}
