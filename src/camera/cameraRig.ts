import * as THREE from 'three';
import { OBSERVATORY_SITE } from '../sim/environmentFieldCpu';

export type CameraModeId = 'observatory' | 'command' | 'free' | 'cosmological';

export interface CameraSelectionBox {
  active: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class MultiScaleCameraRig {
  public mode: CameraModeId = 'observatory';
  public sensitivity = 1.0;
  public reducedMotion = false;
  public onManualInput?: () => void;

  public setSensitivity(mult: number): void {
    this.sensitivity = THREE.MathUtils.clamp(mult, 0.4, 2.0);
  }

  public setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
  }

  private activeTheater: 'sector-te' | 'pharos' | 'aureal-gate' = 'sector-te';
  private readonly obsAnchor = new THREE.Vector3(OBSERVATORY_SITE.x, OBSERVATORY_SITE.y + 8.5, OBSERVATORY_SITE.z - 41);

  // Observatory look state
  private obsYaw = 0.08;
  private obsPitch = 0.25;
  private obsFov = 58;

  // Command orbit/pan state
  private readonly cmdTarget = new THREE.Vector3(0, 1280, 120);
  private cmdYaw = 0.12;
  private cmdPitch = 0.52;
  private cmdDist = 2350;

  // Free flight 6-DOF state
  private readonly freePos = new THREE.Vector3(480, 1540, 1380);
  private freeYaw = 0.35;
  private freePitch = -0.06;

  // Cosmological Observation wide-scale orbit state
  private readonly cosmoTarget = new THREE.Vector3(0, 1240, -2800);
  private cosmoYaw = 0.38;
  private cosmoPitch = 0.24;
  private cosmoDist = 5200;

  public setTheater(theater: 'sector-te' | 'pharos' | 'aureal-gate', obsPos?: { x: number; y: number; z: number }): void {
    this.activeTheater = theater;
    const site = obsPos ?? OBSERVATORY_SITE;
    this.obsAnchor.set(site.x, site.y + 8.5, site.z - 41);
    if (theater === 'pharos') {
      this.obsYaw = 0.08;
      this.obsPitch = 0.05;
      this.obsFov = 62;
      this.cmdTarget.set(0, 1200, -420);
      this.cmdYaw = -0.22;
      this.cmdPitch = 0.36;
      this.cmdDist = 2550;
      this.freePos.set(760, 1460, 1380);
      this.freeYaw = 0.42;
      this.freePitch = -0.08;
      this.cosmoTarget.set(0, 1200, -420);
      this.cosmoYaw = -0.35;
      this.cosmoPitch = 0.22;
      this.cosmoDist = 4200;
    } else if (theater === 'aureal-gate') {
      this.obsYaw = 0.0;
      this.obsPitch = 0.01;
      this.obsFov = 58;
      this.cmdTarget.set(0, 1200, -380);
      this.cmdYaw = 0.24;
      this.cmdPitch = 0.34;
      this.cmdDist = 2600;
      this.freePos.set(680, 1520, 1480);
      this.freeYaw = 0.36;
      this.freePitch = -0.07;
      this.cosmoTarget.set(0, 1240, -2800);
      this.cosmoYaw = 0.38;
      this.cosmoPitch = 0.24;
      this.cosmoDist = 5200;
    } else {
      this.obsYaw = 0.08;
      this.obsPitch = 0.25;
      this.obsFov = 58;
      this.cmdTarget.set(0, 1280, 120);
      this.cmdYaw = 0.12;
      this.cmdPitch = 0.52;
      this.cmdDist = 2350;
      this.freePos.set(480, 1540, 1380);
      this.freeYaw = 0.35;
      this.freePitch = -0.06;
      this.cosmoTarget.set(0, 1320, -200);
      this.cosmoYaw = 0.22;
      this.cosmoPitch = 0.32;
      this.cosmoDist = 4200;
    }
    this.snapToMode(this.mode);
  }
  private freeSpeed = 620;
  private followTarget: THREE.Vector3 | null = null;
  private readonly followOffset = new THREE.Vector3(240, 110, 260);

  // Transition smoothing
  private transitionT = 1.0;
  private readonly transStartPos = new THREE.Vector3();
  private readonly transStartQuat = new THREE.Quaternion();
  private transStartFov = 58;

  private readonly keys = new Set<string>();
  private dragButton = -1;
  private dragMoved = false;
  private lastX = 0;
  private lastY = 0;
  private touchDist = 0;

  public readonly marquee: CameraSelectionBox = { active: false, x0: 0, y0: 0, x1: 0, y1: 0 };
  public onMarqueeSelect?: (rect: { x0: number; y0: number; x1: number; y1: number }, additive: boolean) => void;
  public onClickSelect?: (nx: number, ny: number, additive: boolean) => void;
  public onRightOrder?: (nx: number, ny: number) => void;

  private readonly domListeners: Array<() => void> = [];

  constructor(
    public readonly camera: THREE.PerspectiveCamera,
    private readonly domElement: HTMLElement,
  ) {
    this.snapToMode('observatory');
    this.bindInputs();
  }

  private getObservatoryPose(): { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number } {
    const pos = this.obsAnchor.clone();
    const euler = new THREE.Euler(this.obsPitch, this.obsYaw, 0, 'YXZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    return { pos, quat, fov: this.obsFov };
  }

  private getCommandPose(): { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number } {
    const cosP = Math.cos(this.cmdPitch);
    const sinP = Math.sin(this.cmdPitch);
    const pos = new THREE.Vector3(
      this.cmdTarget.x + Math.sin(this.cmdYaw) * cosP * this.cmdDist,
      this.cmdTarget.y + sinP * this.cmdDist,
      this.cmdTarget.z + Math.cos(this.cmdYaw) * cosP * this.cmdDist,
    );
    const m = new THREE.Matrix4().lookAt(pos, this.cmdTarget, new THREE.Vector3(0, 1, 0));
    const quat = new THREE.Quaternion().setFromRotationMatrix(m);
    return { pos, quat, fov: 48 };
  }

  private getFreePose(): { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number } {
    if (this.followTarget) {
      this.freePos.copy(this.followTarget).add(this.followOffset);
    }
    const euler = new THREE.Euler(this.freePitch, this.freeYaw, 0, 'YXZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    return { pos: this.freePos.clone(), quat, fov: 54 };
  }

  private getCosmologicalPose(): { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number } {
    const cosP = Math.cos(this.cosmoPitch);
    const sinP = Math.sin(this.cosmoPitch);
    const pos = new THREE.Vector3(
      this.cosmoTarget.x + Math.sin(this.cosmoYaw) * cosP * this.cosmoDist,
      this.cosmoTarget.y + sinP * this.cosmoDist,
      this.cosmoTarget.z + Math.cos(this.cosmoYaw) * cosP * this.cosmoDist,
    );
    const m = new THREE.Matrix4().lookAt(pos, this.cosmoTarget, new THREE.Vector3(0, 1, 0));
    const quat = new THREE.Quaternion().setFromRotationMatrix(m);
    return { pos, quat, fov: 66 };
  }

  public setMode(mode: CameraModeId, immediate = false): void {
    if (this.mode === mode && !immediate) return;
    if (immediate || this.reducedMotion) {
      this.snapToMode(mode);
      return;
    }
    this.transStartPos.copy(this.camera.position);
    this.transStartQuat.copy(this.camera.quaternion);
    this.transStartFov = this.camera.fov;
    this.transitionT = 0;
    this.mode = mode;
    if (mode !== 'free') this.followTarget = null;
  }

  public snapToMode(mode: CameraModeId): void {
    this.mode = mode;
    this.transitionT = 1.0;
    const pose =
      mode === 'observatory'
        ? this.getObservatoryPose()
        : mode === 'command'
          ? this.getCommandPose()
          : mode === 'cosmological'
            ? this.getCosmologicalPose()
            : this.getFreePose();
    this.camera.position.copy(pose.pos);
    this.camera.quaternion.copy(pose.quat);
    this.camera.fov = pose.fov;
    this.camera.updateProjectionMatrix();
  }

  public focusPoint(target: THREE.Vector3, offset = new THREE.Vector3(380, 160, 440)): void {
    this.followTarget = null;
    if (this.mode === 'observatory') {
      const dir = target.clone().sub(this.obsAnchor).normalize();
      this.obsYaw = Math.atan2(-dir.x, -dir.z);
      this.obsPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.5, 1.1));
    } else if (this.mode === 'command') {
      this.cmdTarget.copy(target);
      this.cmdDist = Math.min(1800, offset.length() * 1.4);
    } else if (this.mode === 'cosmological') {
      this.cosmoTarget.copy(target);
      this.cosmoDist = Math.max(1800, Math.min(6800, offset.length() * 2.2));
    } else {
      this.freePos.copy(target).add(offset);
      const dir = target.clone().sub(this.freePos).normalize();
      this.freeYaw = Math.atan2(-dir.x, -dir.z);
      this.freePitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1.35, 1.35));
    }
  }

  public recenter(): void {
    this.followTarget = null;
    if (this.mode === 'observatory') {
      if (this.activeTheater === 'pharos') {
        this.obsYaw = 0.08;
        this.obsPitch = 0.05;
        this.obsFov = 62;
      } else if (this.activeTheater === 'aureal-gate') {
        this.obsYaw = 0.0;
        this.obsPitch = 0.01;
        this.obsFov = 58;
      } else {
        this.obsYaw = 0.08;
        this.obsPitch = 0.25;
        this.obsFov = 58;
      }
    } else if (this.mode === 'command') {
      if (this.activeTheater === 'pharos') {
        this.cmdTarget.set(0, 1200, -420);
        this.cmdYaw = -0.22;
        this.cmdPitch = 0.36;
        this.cmdDist = 2550;
      } else if (this.activeTheater === 'aureal-gate') {
        this.cmdTarget.set(0, 1200, -380);
        this.cmdYaw = 0.24;
        this.cmdPitch = 0.34;
        this.cmdDist = 2600;
      } else {
        this.cmdTarget.set(0, 1280, 120);
        this.cmdYaw = 0.12;
        this.cmdPitch = 0.52;
        this.cmdDist = 2350;
      }
    } else if (this.mode === 'cosmological') {
      if (this.activeTheater === 'aureal-gate') {
        this.cosmoTarget.set(0, 1240, -2800);
        this.cosmoYaw = 0.38;
        this.cosmoPitch = 0.24;
        this.cosmoDist = 5200;
      } else if (this.activeTheater === 'pharos') {
        this.cosmoTarget.set(0, 1200, -420);
        this.cosmoYaw = -0.35;
        this.cosmoPitch = 0.22;
        this.cosmoDist = 4200;
      } else {
        this.cosmoTarget.set(0, 1320, -200);
        this.cosmoYaw = 0.22;
        this.cosmoPitch = 0.32;
        this.cosmoDist = 4200;
      }
    } else {
      if (this.activeTheater === 'pharos') {
        this.freePos.set(760, 1460, 1380);
        this.freeYaw = 0.42;
        this.freePitch = -0.08;
      } else if (this.activeTheater === 'aureal-gate') {
        this.freePos.set(680, 1520, 1480);
        this.freeYaw = 0.36;
        this.freePitch = -0.07;
      } else {
        this.freePos.set(480, 1540, 1380);
        this.freeYaw = 0.35;
        this.freePitch = -0.06;
      }
    }
  }

  public setObservatoryAngles(yaw: number, pitch: number, fov = 58): void {
    this.obsYaw = yaw;
    this.obsPitch = pitch;
    this.obsFov = fov;
    if (this.mode === 'observatory') this.snapToMode('observatory');
  }

  public update(dt: number): void {
    // Keyboard movement (active even when simulation is paused)
    if (
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('KeyE') ||
      this.keys.has('KeyQ') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight')
    ) {
      this.onManualInput?.();
    }
    const moveSpeed = (this.mode === 'free' ? this.freeSpeed : 1100) * dt;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    if (this.mode === 'command') {
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) fwd.normalize();
      right.y = 0;
      if (right.lengthSq() > 1e-6) right.normalize();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.cmdTarget.addScaledVector(fwd, moveSpeed);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.cmdTarget.addScaledVector(fwd, -moveSpeed);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.cmdTarget.addScaledVector(right, moveSpeed);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.cmdTarget.addScaledVector(right, -moveSpeed);
    } else if (this.mode === 'cosmological') {
      const cosmoSpeed = 1650 * dt;
      fwd.y = 0;
      if (fwd.lengthSq() > 1e-6) fwd.normalize();
      right.y = 0;
      if (right.lengthSq() > 1e-6) right.normalize();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.cosmoTarget.addScaledVector(fwd, cosmoSpeed);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.cosmoTarget.addScaledVector(fwd, -cosmoSpeed);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.cosmoTarget.addScaledVector(right, cosmoSpeed);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.cosmoTarget.addScaledVector(right, -cosmoSpeed);
    } else if (this.mode === 'free') {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
        this.followTarget = null;
        this.freePos.addScaledVector(fwd, moveSpeed);
      }
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
        this.followTarget = null;
        this.freePos.addScaledVector(fwd, -moveSpeed);
      }
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
        this.followTarget = null;
        this.freePos.addScaledVector(right, moveSpeed);
      }
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
        this.followTarget = null;
        this.freePos.addScaledVector(right, -moveSpeed);
      }
      if (this.keys.has('KeyE')) {
        this.followTarget = null;
        this.freePos.y += moveSpeed * 0.7;
      }
      if (this.keys.has('KeyQ')) {
        this.followTarget = null;
        this.freePos.y -= moveSpeed * 0.7;
      }
    }

    const desired =
      this.mode === 'observatory'
        ? this.getObservatoryPose()
        : this.mode === 'command'
          ? this.getCommandPose()
          : this.mode === 'cosmological'
            ? this.getCosmologicalPose()
            : this.getFreePose();

    if (this.transitionT < 1.0) {
      this.transitionT = Math.min(1.0, this.transitionT + dt / 0.65);
      const u = 1 - Math.pow(1 - this.transitionT, 3);
      this.camera.position.lerpVectors(this.transStartPos, desired.pos, u);
      this.camera.quaternion.slerpQuaternions(this.transStartQuat, desired.quat, u);
      this.camera.fov = THREE.MathUtils.lerp(this.transStartFov, desired.fov, u);
      this.camera.updateProjectionMatrix();
    } else {
      this.camera.position.copy(desired.pos);
      this.camera.quaternion.copy(desired.quat);
      if (Math.abs(this.camera.fov - desired.fov) > 0.05) {
        this.camera.fov = desired.fov;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private bindInputs(): void {
    const el = this.domElement;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };
    const onMouseDown = (e: MouseEvent) => {
      this.dragButton = e.button;
      this.dragMoved = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      if (this.mode === 'command' && e.button === 0) {
        this.marquee.active = true;
        this.marquee.x0 = e.clientX;
        this.marquee.y0 = e.clientY;
        this.marquee.x1 = e.clientX;
        this.marquee.y1 = e.clientY;
      }
    };
    const onMouseMove = (e: MouseEvent) => {
      if (this.dragButton === -1) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.dragMoved = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;

      if (this.mode === 'command' && this.dragButton === 0 && this.marquee.active) {
        this.marquee.x1 = e.clientX;
        this.marquee.y1 = e.clientY;
        return;
      }

      const sens = 0.0042 * this.sensitivity;
      if (this.dragMoved) this.onManualInput?.();
      if (this.mode === 'observatory') {
        this.obsYaw -= dx * sens;
        this.obsPitch = THREE.MathUtils.clamp(this.obsPitch - dy * sens, -0.35, 1.15);
      } else if (this.mode === 'command' && (this.dragButton === 2 || this.dragButton === 1)) {
        this.cmdYaw -= dx * sens;
        this.cmdPitch = THREE.MathUtils.clamp(this.cmdPitch + dy * sens, 0.14, 1.38);
      } else if (this.mode === 'cosmological') {
        this.cosmoYaw -= dx * sens;
        this.cosmoPitch = THREE.MathUtils.clamp(this.cosmoPitch + dy * sens, -0.55, 1.25);
      } else if (this.mode === 'free') {
        this.freeYaw -= dx * sens;
        this.freePitch = THREE.MathUtils.clamp(this.freePitch - dy * sens, -1.42, 1.42);
      }
    };
    const onMouseUp = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      if (this.mode === 'command' && e.button === 0 && this.marquee.active) {
        const w = Math.abs(this.marquee.x1 - this.marquee.x0);
        const h = Math.abs(this.marquee.y1 - this.marquee.y0);
        this.marquee.active = false;
        if (w > 10 && h > 10) {
          this.onMarqueeSelect?.(
            {
              x0: Math.min(this.marquee.x0, this.marquee.x1),
              y0: Math.min(this.marquee.y0, this.marquee.y1),
              x1: Math.max(this.marquee.x0, this.marquee.x1),
              y1: Math.max(this.marquee.y0, this.marquee.y1),
            },
            e.shiftKey,
          );
        } else {
          const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          this.onClickSelect?.(nx, ny, e.shiftKey);
        }
      } else if (this.mode === 'command' && e.button === 2 && !this.dragMoved) {
        const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.onRightOrder?.(nx, ny);
      }
      this.dragButton = -1;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.onManualInput?.();
      if (this.mode === 'observatory') {
        this.obsFov = THREE.MathUtils.clamp(this.obsFov + e.deltaY * 0.03, 22, 78);
      } else if (this.mode === 'command') {
        this.cmdDist = THREE.MathUtils.clamp(this.cmdDist * (1 + e.deltaY * 0.0009), 420, 4800);
      } else if (this.mode === 'cosmological') {
        this.cosmoDist = THREE.MathUtils.clamp(this.cosmoDist * (1 + e.deltaY * 0.0009), 1200, 8500);
      } else {
        this.freeSpeed = THREE.MathUtils.clamp(this.freeSpeed * (1 - e.deltaY * 0.0007), 120, 2200);
      }
    };
    const onContext = (e: MouseEvent) => e.preventDefault();

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        this.dragButton = 0;
        this.dragMoved = false;
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        this.touchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1 && this.dragButton !== -1) {
        const dx = e.touches[0].clientX - this.lastX;
        const dy = e.touches[0].clientY - this.lastY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.dragMoved = true;
        if (this.dragMoved) this.onManualInput?.();
        this.lastX = e.touches[0].clientX;
        this.lastY = e.touches[0].clientY;
        const sens = 0.0045 * this.sensitivity;
        if (this.mode === 'observatory') {
          this.obsYaw -= dx * sens;
          this.obsPitch = THREE.MathUtils.clamp(this.obsPitch - dy * sens, -0.35, 1.15);
        } else if (this.mode === 'command') {
          this.cmdYaw -= dx * sens;
          this.cmdPitch = THREE.MathUtils.clamp(this.cmdPitch + dy * sens, 0.14, 1.38);
        } else if (this.mode === 'cosmological') {
          this.cosmoYaw -= dx * sens;
          this.cosmoPitch = THREE.MathUtils.clamp(this.cosmoPitch + dy * sens, -0.55, 1.25);
        } else {
          this.freeYaw -= dx * sens;
          this.freePitch = THREE.MathUtils.clamp(this.freePitch - dy * sens, -1.42, 1.42);
        }
      } else if (e.touches.length === 2) {
        const nd = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY,
        );
        const delta = this.touchDist - nd;
        this.touchDist = nd;
        if (this.mode === 'command') {
          this.cmdDist = THREE.MathUtils.clamp(this.cmdDist * (1 + delta * 0.003), 420, 4800);
        } else if (this.mode === 'cosmological') {
          this.cosmoDist = THREE.MathUtils.clamp(this.cosmoDist * (1 + delta * 0.003), 1200, 8500);
        } else if (this.mode === 'observatory') {
          this.obsFov = THREE.MathUtils.clamp(this.obsFov + delta * 0.08, 22, 78);
        }
      }
    };
    const onTouchEnd = () => {
      this.dragButton = -1;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('contextmenu', onContext);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: true });
    el.addEventListener('touchend', onTouchEnd);

    this.domListeners.push(
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => el.removeEventListener('mousedown', onMouseDown),
      () => window.removeEventListener('mousemove', onMouseMove),
      () => window.removeEventListener('mouseup', onMouseUp),
      () => el.removeEventListener('wheel', onWheel),
      () => el.removeEventListener('contextmenu', onContext),
      () => el.removeEventListener('touchstart', onTouchStart),
      () => el.removeEventListener('touchmove', onTouchMove),
      () => el.removeEventListener('touchend', onTouchEnd),
    );
  }

  public dispose(): void {
    this.domListeners.forEach((fn) => fn());
    this.domListeners.length = 0;
  }
}
