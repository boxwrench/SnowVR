import type * as THREE from 'three'

/** Points closer than this are the same point, split only for the texture. */
const WELD = 1e-4
/** Loose parts, a bracelet or a sleeve, count as touching whatever is this near. */
const TOUCHING = 0.016

/** The model's surface as a net, so distances can be measured along the skin. */
export interface SkinNet {
  /** The welded point of each of the model's own. */
  readonly pointOf: Int32Array
  readonly at: Float32Array
  readonly count: number
  readonly links: readonly number[][]
}

const cell = (x: number, y: number, z: number, size: number) =>
  (Math.floor(x / size) + 4096) * 67108864 + (Math.floor(y / size) + 4096) * 8192 + Math.floor(z / size) + 4096

export function createSkinNet(geometry: THREE.BufferGeometry): SkinNet {
  const { position } = geometry.attributes
  const pointOf = new Int32Array(position.count)
  const known = new Map<number, number>()
  const at: number[] = []
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const key = Math.round((x + 1) / WELD) * 1.6e9 + Math.round((y + 1) / WELD) * 4e4 + Math.round((z + 1) / WELD)
    let point = known.get(key)
    if (point === undefined) {
      point = known.size
      known.set(key, point)
      at.push(x, y, z)
    }
    pointOf[i] = point
  }
  const count = known.size
  const links: number[][] = Array.from({ length: count }, () => [])
  const part = Int32Array.from({ length: count }, (_, i) => i)
  const find = (i: number) => {
    while (part[i] !== i) i = part[i] = part[part[i]]
    return i
  }
  const link = (a: number, b: number) => {
    links[a].push(b)
    links[b].push(a)
  }
  const corners = geometry.index?.count ?? position.count
  const corner = (i: number) => pointOf[geometry.index ? geometry.index.getX(i) : i]
  for (let i = 0; i < corners; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
    link(a, b)
    link(b, c)
    link(c, a)
    part[find(a)] = find(b)
    part[find(b)] = find(c)
  }
  // Loose parts are tied on where they touch.
  const nearby = new Map<number, number[]>()
  for (let i = 0; i < count; i += 1) {
    const key = cell(at[i * 3], at[i * 3 + 1], at[i * 3 + 2], TOUCHING)
    const list = nearby.get(key)
    if (list) list.push(i)
    else nearby.set(key, [i])
  }
  const main = new Map<number, number>()
  for (let i = 0; i < count; i += 1) main.set(find(i), (main.get(find(i)) ?? 0) + 1)
  const biggest = [...main].reduce((best, next) => (next[1] > best[1] ? next : best), [0, 0])[0]
  for (let i = 0; i < count; i += 1) {
    if (find(i) === biggest) continue
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]
    let best = -1
    let least = TOUCHING * TOUCHING
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) {
      for (const j of nearby.get(cell(x + dx * TOUCHING, y + dy * TOUCHING, z + dz * TOUCHING, TOUCHING)) ?? []) {
        if (find(j) === find(i)) continue
        const apart = (at[j * 3] - x) ** 2 + (at[j * 3 + 1] - y) ** 2 + (at[j * 3 + 2] - z) ** 2
        if (apart < least) [best, least] = [j, apart]
      }
    }
    if (best >= 0) link(i, best)
  }
  return { pointOf, at: Float32Array.from(at), count, links }
}

/** Distance along the skin from around a place to every point within `limit`; the rest are Infinity. */
export function reachFrom({ at, count, links }: SkinNet, [x, y, z]: readonly [number, number, number], around: number, limit: number): Float64Array {
  const far = new Float64Array(count).fill(Infinity)
  // A heap of [distance, point] pairs, nearest on top.
  const heap: [number, number][] = []
  const push = (distance: number, point: number) => {
    let i = heap.push([distance, point]) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (heap[up][0] <= heap[i][0]) break
      ;[heap[up], heap[i]] = [heap[i], heap[up]]
      i = up
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length === 0) return top
    heap[0] = last
    for (let i = 0; ;) {
      const [l, r] = [i * 2 + 1, i * 2 + 2]
      let least = i
      if (l < heap.length && heap[l][0] < heap[least][0]) least = l
      if (r < heap.length && heap[r][0] < heap[least][0]) least = r
      if (least === i) return top
      ;[heap[least], heap[i]] = [heap[i], heap[least]]
      i = least
    }
  }
  for (let i = 0; i < count; i += 1) {
    if (Math.hypot(at[i * 3] - x, at[i * 3 + 1] - y, at[i * 3 + 2] - z) > around) continue
    far[i] = 0
    push(0, i)
  }
  while (heap.length > 0) {
    const [distance, i] = pop()
    if (distance > far[i]) continue
    for (const j of links[i]) {
      const next = distance + Math.hypot(at[i * 3] - at[j * 3], at[i * 3 + 1] - at[j * 3 + 1], at[i * 3 + 2] - at[j * 3 + 2])
      if (next >= far[j] || next > limit) continue
      far[j] = next
      push(next, j)
    }
  }
  return far
}
