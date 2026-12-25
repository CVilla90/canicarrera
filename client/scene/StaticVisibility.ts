/** Temporary triangle BVH for shot planning; released once the plan is selected. */
import { InstancedMesh, Matrix4, Ray, Vector3, type Mesh } from 'three';

interface Node { bounds: number[]; start: number; end: number; left: number; right: number }
export class StaticVisibility {
  private readonly triangles: Float32Array;
  private readonly ids: Uint32Array;
  /** Three times the middle of each triangle, one stretch per axis. */
  private readonly centres: Float32Array;
  private readonly nodes: Node[] = [];
  private readonly ray = new Ray();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly hit = new Vector3();
  readonly triangleCount: number;
  /** Diagnostic identity of the first blocker on the most recent query. */
  lastBlocker: string | null = null;
  private readonly meshRanges: { start: number; end: number; name: string }[] = [];

  constructor(meshes: readonly Mesh[]) {
    let total = 0;
    for (const mesh of meshes) total += Math.floor((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3) * (mesh instanceof InstancedMesh ? mesh.count : 1);
    const triangles = new Float32Array(total * 9); let used = 0;
    const local = new Matrix4(), matrix = new Matrix4(), v = new Vector3();
    for (const mesh of meshes) {
      const start = used / 9;
      const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
      const instances = mesh instanceof InstancedMesh ? mesh.count : 1;
      for (let instance = 0; instance < instances; instance++) {
        if (mesh instanceof InstancedMesh) { mesh.getMatrixAt(instance, local); matrix.multiplyMatrices(mesh.matrixWorld, local); }
        else matrix.copy(mesh.matrixWorld);
        const count = index?.count ?? position.count;
        for (let i = 0; i + 2 < count; i += 3) for (let corner = 0; corner < 3; corner++) {
          v.fromBufferAttribute(position, index ? index.getX(i + corner) : i + corner).applyMatrix4(matrix);
          triangles[used++] = v.x; triangles[used++] = v.y; triangles[used++] = v.z;
        }
      }
      this.meshRanges.push({ start, end: used / 9, name: mesh.name || mesh.parent?.name || 'unnamed mesh' });
    }
    this.triangles = triangles;
    this.triangleCount = total;
    this.ids = Uint32Array.from({ length: total }, (_, i) => i);
    this.centres = new Float32Array(total * 3);
    for (let i = 0; i < total; i++) for (let axis = 0; axis < 3; axis++) this.centres[axis * total + i] = triangles[i * 9 + axis] + triangles[i * 9 + axis + 3] + triangles[i * 9 + axis + 6];
    if (this.ids.length) this.build(0, this.ids.length);
  }

  private build(start: number, end: number): number {
    const { triangles, ids } = this;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = start; i < end; i++) for (let at = ids[i] * 9, last = at + 9; at < last; at += 3) {
      const x = triangles[at], y = triangles[at + 1], z = triangles[at + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const bounds = [x0, y0, z0, x1, y1, z1];
    const id = this.nodes.length, node: Node = { bounds, start, end, left: -1, right: -1 };
    this.nodes.push(node);
    if (end - start <= 12) return id;
    let axis = 0;
    for (let i = 1; i < 3; i++) if (bounds[i + 3] - bounds[i] > bounds[axis + 3] - bounds[axis]) axis = i;
    const middle = (start + end) >>> 1;
    this.halve(start, end - 1, middle, axis * this.triangleCount);
    node.left = this.build(start, middle); node.right = this.build(middle, end);
    return id;
  }

  /**
   * Moves the smaller half of a stretch in front of `middle`. The halves need no
   * order of their own, which is what makes this several times faster than a sort.
   */
  private halve(low: number, high: number, middle: number, axis: number): void {
    const { ids, centres } = this;
    while (low < high) {
      const pivot = centres[axis + ids[(low + high) >>> 1]];
      let i = low, j = high;
      while (i <= j) {
        while (centres[axis + ids[i]] < pivot) i++;
        while (centres[axis + ids[j]] > pivot) j--;
        if (i <= j) { const swap = ids[i]; ids[i] = ids[j]; ids[j] = swap; i++; j--; }
      }
      if (middle <= j) high = j; else if (middle >= i) low = i; else return;
    }
  }

  blocked(from: Vector3, to: Vector3, endMargin = .01): boolean {
    this.lastBlocker = null;
    this.ray.origin.copy(from); this.ray.direction.subVectors(to, from);
    const distance = this.ray.direction.length(), far = distance - endMargin;
    if (far <= .001 || !this.nodes.length) return false;
    this.ray.direction.multiplyScalar(1 / distance);
    const stack = [0];
    while (stack.length) {
      const node = this.nodes[stack.pop()!];
      let near = .001, end = far;
      for (let axis = 0; axis < 3; axis++) {
        const origin = this.ray.origin.getComponent(axis), direction = this.ray.direction.getComponent(axis);
        if (Math.abs(direction) < 1e-12) {
          if (origin < node.bounds[axis] || origin > node.bounds[axis + 3]) { end = -1; break; }
        } else {
          const a = (node.bounds[axis] - origin) / direction, b = (node.bounds[axis + 3] - origin) / direction;
          near = Math.max(near, Math.min(a, b)); end = Math.min(end, Math.max(a, b));
        }
      }
      if (near > end) continue;
      if (node.left >= 0) { stack.push(node.left, node.right); continue; }
      for (let i = node.start; i < node.end; i++) {
        const offset = this.ids[i] * 9;
        this.a.fromArray(this.triangles, offset); this.b.fromArray(this.triangles, offset + 3); this.c.fromArray(this.triangles, offset + 6);
        if (this.ray.intersectTriangle(this.a, this.b, this.c, false, this.hit)) {
          const d = this.hit.distanceTo(from);
          if (d >= .001 && d < far) {
            const triangle = this.ids[i];
            this.lastBlocker = this.meshRanges.find(r => triangle >= r.start && triangle < r.end)?.name ?? 'unnamed mesh';
            return true;
          }
        }
      }
    }
    return false;
  }
}
