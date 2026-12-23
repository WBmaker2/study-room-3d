import * as THREE from 'three';

export const CAMERA_LIMITS = {
  yawDeg: 40,
  minElevDeg: 20,
  maxElevDeg: 60,
  minZoom: 1,
  maxZoom: 2.2,
} as const;

const DEFAULT_ELEV = 37;
const DEFAULT_YAW = 0;
const DEFAULT_ZOOM = 1;
const BASE_DISTANCE = 12.6;
const TARGET = new THREE.Vector3(0, 0.85, 0.3);
const DEG = Math.PI / 180;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 제한된 궤도 카메라: 좌우 ±40°, 상하 20~60°, 줌 1~2.2배 */
export class ClassroomCamera {
  private yaw = DEFAULT_YAW;
  private elev = DEFAULT_ELEV;
  private zoom = DEFAULT_ZOOM;
  private targetYaw = DEFAULT_YAW;
  private targetElev = DEFAULT_ELEV;
  private targetZoom = DEFAULT_ZOOM;
  /** 화면이 세로로 길면(좁으면) 교실 전체가 보이도록 카메라를 뒤로 뺀다 */
  private fitScale = 1;

  setAspect(aspect: number): void {
    const safe = Math.max(0.45, aspect);
    this.fitScale = Math.max(1, Math.min(1.9, 1.35 / safe));
  }

  get values() {
    return { yaw: this.yaw, elev: this.elev, zoom: this.zoom };
  }

  /** 드래그는 즉시 반영한다. dx/dy는 픽셀 */
  rotateDrag(dxPx: number, dyPx: number): void {
    this.targetYaw = clamp(this.targetYaw - dxPx * 0.22, -CAMERA_LIMITS.yawDeg, CAMERA_LIMITS.yawDeg);
    this.targetElev = clamp(
      this.targetElev + dyPx * 0.18,
      CAMERA_LIMITS.minElevDeg,
      CAMERA_LIMITS.maxElevDeg,
    );
    this.yaw = this.targetYaw;
    this.elev = this.targetElev;
  }

  rotateBy(yawDeltaDeg: number, elevDeltaDeg = 0, instant = false): void {
    this.targetYaw = clamp(
      this.targetYaw + yawDeltaDeg,
      -CAMERA_LIMITS.yawDeg,
      CAMERA_LIMITS.yawDeg,
    );
    this.targetElev = clamp(
      this.targetElev + elevDeltaDeg,
      CAMERA_LIMITS.minElevDeg,
      CAMERA_LIMITS.maxElevDeg,
    );
    if (instant) {
      this.yaw = this.targetYaw;
      this.elev = this.targetElev;
    }
  }

  zoomBy(factor: number, instant = false): void {
    this.setZoom(this.targetZoom * factor, instant);
  }

  setZoom(zoom: number, instant = false): void {
    this.targetZoom = clamp(zoom, CAMERA_LIMITS.minZoom, CAMERA_LIMITS.maxZoom);
    if (instant) this.zoom = this.targetZoom;
  }

  reset(instant = false): void {
    this.targetYaw = DEFAULT_YAW;
    this.targetElev = DEFAULT_ELEV;
    this.targetZoom = DEFAULT_ZOOM;
    if (instant) {
      this.yaw = this.targetYaw;
      this.elev = this.targetElev;
      this.zoom = this.targetZoom;
    }
  }

  /** 목표값으로 부드럽게 이동. 값이 바뀌었으면 true */
  update(dtSec: number): boolean {
    const k = 1 - Math.exp(-Math.min(Math.max(dtSec, 0), 0.1) * 13);
    const prevY = this.yaw;
    const prevE = this.elev;
    const prevZ = this.zoom;
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.elev += (this.targetElev - this.elev) * k;
    this.zoom += (this.targetZoom - this.zoom) * k;
    if (Math.abs(this.targetYaw - this.yaw) < 0.01) this.yaw = this.targetYaw;
    if (Math.abs(this.targetElev - this.elev) < 0.01) this.elev = this.targetElev;
    if (Math.abs(this.targetZoom - this.zoom) < 0.0005) this.zoom = this.targetZoom;
    return (
      Math.abs(prevY - this.yaw) > 1e-4 ||
      Math.abs(prevE - this.elev) > 1e-4 ||
      Math.abs(prevZ - this.zoom) > 1e-5
    );
  }

  apply(camera: THREE.PerspectiveCamera): void {
    const dist = (BASE_DISTANCE * this.fitScale) / this.zoom;
    const yaw = this.yaw * DEG;
    const elev = this.elev * DEG;
    camera.position.set(
      TARGET.x + dist * Math.cos(elev) * Math.sin(yaw),
      TARGET.y + dist * Math.sin(elev),
      TARGET.z + dist * Math.cos(elev) * Math.cos(yaw),
    );
    camera.lookAt(TARGET);
  }
}
