import * as THREE from 'three';
import type { EventBookmark, SimulationState } from '../sim/types';
import type { MultiScaleCameraRig } from './cameraRig';

/**
 * Live Cinematic Director that observes real simulation events and bookmarks
 * without mutating simulation state, yielding immediately on manual camera input.
 */
export class CinematicDirector {
  private enabled = false;
  private cooldownTimer = 0;
  private manualPauseTimer = 0;
  private lastFramedBookmarkId = 0;
  private currentLabel = 'Manual control';

  constructor(private readonly cameraRig: MultiScaleCameraRig) {}

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.cooldownTimer = 0.5;
      this.manualPauseTimer = 0;
      this.currentLabel = 'Observing live events';
    } else {
      this.currentLabel = 'Manual control';
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public notifyManualInput(): void {
    if (this.enabled) {
      this.manualPauseTimer = 5.0;
      this.currentLabel = 'Manual override active';
    }
  }

  public reset(): void {
    this.cooldownTimer = 0;
    this.manualPauseTimer = 0;
    this.lastFramedBookmarkId = 0;
    this.currentLabel = this.enabled ? 'Observing live events' : 'Manual control';
  }

  public getStatus(): { enabled: boolean; pausedByManual: boolean; currentLabel: string } {
    return {
      enabled: this.enabled,
      pausedByManual: this.manualPauseTimer > 0,
      currentLabel: this.currentLabel,
    };
  }

  public jumpToBookmark(bookmark: EventBookmark): void {
    const immediate = this.cameraRig.reducedMotion;
    const isCosmic =
      bookmark.kind === 'heliocide_collapse' || bookmark.kind === 'starsilk_weaponization';
    if (bookmark.theater === 'aureal-gate' && isCosmic) {
      this.cameraRig.setMode('cosmological', immediate);
      this.cameraRig.focusPoint(
        new THREE.Vector3(bookmark.position.x, bookmark.position.y + 120, bookmark.position.z + 1600),
        new THREE.Vector3(1400, 620, 2600),
      );
      if (immediate) this.cameraRig.snapToMode('cosmological');
    } else {
      this.cameraRig.setMode('free', immediate);
      this.cameraRig.focusPoint(
        new THREE.Vector3(bookmark.position.x, bookmark.position.y, bookmark.position.z),
        bookmark.kind === 'capital_fracture'
          ? new THREE.Vector3(240, 110, 320)
          : new THREE.Vector3(460, 180, 620),
      );
      if (immediate) this.cameraRig.snapToMode('free');
    }
    this.lastFramedBookmarkId = Math.max(this.lastFramedBookmarkId, bookmark.id);
    this.cooldownTimer = 6.5;
    this.currentLabel = bookmark.label;
  }

  public update(dt: number, state: SimulationState): void {
    if (this.manualPauseTimer > 0) {
      this.manualPauseTimer = Math.max(0, this.manualPauseTimer - dt);
    }
    if (!this.enabled || this.manualPauseTimer > 0) return;

    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
      return;
    }

    // Prefer newest unseen bookmark (fracture / weaponization / collapse / blossom)
    const unseen = [...state.bookmarks].reverse().find((b) => b.id > this.lastFramedBookmarkId && b.kind !== 'opening');
    if (unseen) {
      this.jumpToBookmark(unseen);
      return;
    }

    // Fallback: follow actively fracturing capital if any
    const fracCap = state.vessels.find(
      (v) => v.vesselClass === 'capital' && v.alive && (v.destructionStage === 'fracture' || v.destructionStage === 'localized_rupture'),
    );
    if (fracCap) {
      const immediate = this.cameraRig.reducedMotion;
      this.cameraRig.setMode('free', immediate);
      this.cameraRig.focusPoint(
        new THREE.Vector3(fracCap.position.x, fracCap.position.y, fracCap.position.z),
        new THREE.Vector3(280, 120, 360),
      );
      this.cooldownTimer = 6.5;
      this.currentLabel = `Tracking ${fracCap.callsign}`;
    }
  }
}
