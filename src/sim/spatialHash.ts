import type { VesselState } from './types';

export class SpatialHashGrid {
  private readonly cells = new Map<number, number[]>();

  constructor(private readonly cellSize = 180) {}

  private key(ix: number, iy: number, iz: number): number {
    // Deterministic 3D integer hash with large primes (safe within 53-bit JS integer range).
    const hx = (ix + 512) & 1023;
    const hy = (iy + 512) & 1023;
    const hz = (iz + 512) & 1023;
    return hx + hy * 1024 + hz * 1048576;
  }

  public clear(): void {
    for (const bucket of this.cells.values()) {
      bucket.length = 0;
    }
  }

  public rebuild(vessels: readonly VesselState[]): void {
    this.clear();
    const inv = 1 / this.cellSize;
    for (let i = 0; i < vessels.length; i++) {
      const v = vessels[i];
      if (!v.alive || v.evacuated) continue;
      const ix = Math.floor(v.position.x * inv);
      const iy = Math.floor(v.position.y * inv);
      const iz = Math.floor(v.position.z * inv);
      const k = this.key(ix, iy, iz);
      let bucket = this.cells.get(k);
      if (!bucket) {
        bucket = [];
        this.cells.set(k, bucket);
      }
      bucket.push(i);
    }
  }

  public queryRadius(x: number, y: number, z: number, radius: number, outIndices: number[]): number {
    outIndices.length = 0;
    const inv = 1 / this.cellSize;
    const minX = Math.floor((x - radius) * inv);
    const maxX = Math.floor((x + radius) * inv);
    const minY = Math.floor((y - radius) * inv);
    const maxY = Math.floor((y + radius) * inv);
    const minZ = Math.floor((z - radius) * inv);
    const maxZ = Math.floor((z + radius) * inv);

    for (let ix = minX; ix <= maxX; ix++) {
      for (let iy = minY; iy <= maxY; iy++) {
        for (let iz = minZ; iz <= maxZ; iz++) {
          const bucket = this.cells.get(this.key(ix, iy, iz));
          if (!bucket || bucket.length === 0) continue;
          for (let j = 0; j < bucket.length; j++) {
            outIndices.push(bucket[j]);
          }
        }
      }
    }
    return outIndices.length;
  }
}
