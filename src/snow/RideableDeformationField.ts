import * as THREE from 'three'
import { getCourseHeight, sampleCourse } from '../course/courseMap'
import { applyCapped } from './brushCaps'
import {
  createDecaySchedule,
  RAISED_SNOW_DECAY_PER_SECOND,
  stepDecaySchedule,
} from './decaySchedule'
import { getReferenceFrameScale } from './simulationTiming'
import {
  MAX_DUG_UNITS,
  MAX_RAISED_UNITS,
  MAX_SLIDE_RATE,
  METRES_PER_BERM_UNIT,
  METRES_PER_DEPRESSION_UNIT,
  REFILL_FADE_FROM,
  REFILL_FADE_TO,
  slideStep,
} from './slide'
import {
  BANK_FADE_FROM,
  BANK_FADE_TO,
  evaluateShape,
  shapeReach,
  type ShapeSample,
  type SnowShape,
} from './snowShape'
import { TERRAIN_SIZE } from './terrainMath'

const DEFAULT_RESOLUTION = 257
const NO_SHAPES: readonly SnowShape[] = []
const WET_BERM_HEIGHT_BONUS = 1.4

export interface RideableDeformationBrush {
  readonly pos: THREE.Vector3
  readonly depth: number
  readonly berm: number
  readonly ice: number
  readonly wetness: number
  readonly affectsRide: boolean
  readonly maxDepression: number
  readonly maxBerm: number
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1
  const amount = clamp01((value - edge0) / (edge1 - edge0))
  return amount * amount * (3 - 2 * amount)
}

/**
 * CPU collision mirror for spell-authored GPU deformation.
 *
 * Reading a half-float render target back every XR frame would synchronize the
 * CPU and GPU. Instead, this lower-cost field applies the same brush equations
 * and exposes bilinear height/material samples to rider physics.
 */
export class RideableDeformationField {
  public readonly depression: Float32Array
  public readonly berm: Float32Array
  public readonly ice: Float32Array
  public readonly wetness: Float32Array
  public readonly scratch: Float32Array
  private decay = createDecaySchedule()
  private readonly shapeSample: ShapeSample = {
    raise: 0, dig: 0, clear: 0, fill: 0, ice: 0, packed: 0,
  }
  /** World z at the middle of the window. */
  public centreZ = 0
  /** Rows holding raised snow as of the last decay tick; empty when first > last. */
  private firstRaisedRow = 0
  private lastRaisedRow = -1

  public constructor(public readonly resolution = DEFAULT_RESOLUTION) {
    const length = resolution * resolution
    this.depression = new Float32Array(length)
    this.berm = new Float32Array(length)
    this.ice = new Float32Array(length)
    this.wetness = new Float32Array(length)
    this.scratch = new Float32Array(length)
  }

  /** Returns to untouched snow, matching a freshly created GPU field. */
  public clear(): void {
    this.depression.fill(0)
    this.berm.fill(0)
    this.ice.fill(0)
    this.wetness.fill(0)
    this.decay = createDecaySchedule()
  }

  /**
   * Slides the window along the run. Snow keeps its place in the world; rows
   * entering the window are untouched and rows leaving it are forgotten.
   * `centreZ` must be a whole number of cells from the last one.
   */
  public scrollTo(centreZ: number): void {
    const rows = Math.round(((centreZ - this.centreZ) / TERRAIN_SIZE) * (this.resolution - 1))
    this.centreZ = centreZ
    if (rows === 0) return
    if (Math.abs(rows) >= this.resolution) {
      this.clear()
      return
    }
    const moved = Math.abs(rows) * this.resolution
    for (const channel of [this.depression, this.berm, this.ice, this.wetness]) {
      // Row 0 is the downhill edge, so moving downhill pushes snow to higher rows.
      if (rows > 0) {
        channel.copyWithin(moved, 0, channel.length - moved)
        channel.fill(0, 0, moved)
      } else {
        channel.copyWithin(0, moved)
        channel.fill(0, channel.length - moved)
      }
    }
  }

  public update(
    deltaTime: number,
    brush: RideableDeformationBrush,
    windDecay: number,
    shapes: readonly SnowShape[] = NO_SHAPES,
  ): void {
    const dt = Math.max(0, Math.min(deltaTime, 0.05))
    stepDecaySchedule(this.decay, dt)
    // Raised snow falls due on the same frames or fewer, so one test covers both.
    if (this.decay.surfaceSeconds > 0 || this.decay.raisedSeconds > 0) {
      this.applyDecay(windDecay)
      if (this.firstRaisedRow <= this.lastRaisedRow) {
        slideStep(
          this,
          TERRAIN_SIZE / (this.resolution - 1),
          MAX_SLIDE_RATE,
          this.firstRaisedRow,
          this.lastRaisedRow,
        )
      }
    }

    for (const shape of shapes) this.applyShape(shape)
    if (!brush.affectsRide || brush.pos.z <= 0 || dt === 0) return
    this.applyBrush(brush, getReferenceFrameScale(dt))
  }

  public readonly getHeight = (x: number, z: number): number => (
    getCourseHeight(x, z) + this.getHeightOffset(x, z)
  )

  public getHeightOffset(x: number, z: number): number {
    const depression = this.sampleChannel(this.depression, x, z)
    const berm = this.sampleChannel(this.berm, x, z)
    const wetness = this.sampleChannel(this.wetness, x, z)
    return -depression * METRES_PER_DEPRESSION_UNIT
      + berm * (METRES_PER_BERM_UNIT + wetness * WET_BERM_HEIGHT_BONUS)
  }

  public getIce(x: number, z: number): number {
    // Below zero the channel records packed snow.
    return Math.max(0, this.sampleChannel(this.ice, x, z))
  }

  /** 1 where a power has pressed the snow firm. */
  public getPacked(x: number, z: number): number {
    return Math.max(0, -this.sampleChannel(this.ice, x, z))
  }

  public getWetness(x: number, z: number): number {
    return this.sampleChannel(this.wetness, x, z)
  }

  public getNormal(x: number, z: number, target: THREE.Vector3): THREE.Vector3 {
    const eps = TERRAIN_SIZE / (this.resolution - 1)
    const dx = (this.getHeight(x + eps, z) - this.getHeight(x - eps, z)) / (2 * eps)
    const dz = (this.getHeight(x, z + eps) - this.getHeight(x, z - eps)) / (2 * eps)
    return target.set(-dx, 1, -dz).normalize()
  }

  /** Mirrors applyShape in snowShape.ts. */
  private applyShape(shape: SnowShape): void {
    const cell = TERRAIN_SIZE / (this.resolution - 1)
    const reach = shapeReach(shape)
    const centreColumn = (shape.x / TERRAIN_SIZE + 0.5) * (this.resolution - 1)
    const centreRow = (0.5 - (shape.z - this.centreZ) / TERRAIN_SIZE) * (this.resolution - 1)
    const cells = Math.ceil(reach / cell)
    const firstColumn = Math.max(0, Math.floor(centreColumn) - cells)
    const lastColumn = Math.min(this.resolution - 1, Math.ceil(centreColumn) + cells)
    const firstRow = Math.max(0, Math.floor(centreRow) - cells)
    const lastRow = Math.min(this.resolution - 1, Math.ceil(centreRow) + cells)
    const sample = this.shapeSample
    for (let row = firstRow; row <= lastRow; row += 1) {
      const z = this.centreZ + (0.5 - row / (this.resolution - 1)) * TERRAIN_SIZE
      for (let column = firstColumn; column <= lastColumn; column += 1) {
        const x = (column / (this.resolution - 1) - 0.5) * TERRAIN_SIZE
        const i = row * this.resolution + column
        evaluateShape(shape, x, z, sampleCourse(1, x, z), sample, Math.max(0, -sampleCourse(3, x, z)))
        if (shape.kind === 'carve') {
          sample.raise *= 1 - smoothstep(BANK_FADE_FROM, BANK_FADE_TO, this.depression[i])
        }
        this.berm[i] = Math.max(
          Math.min(this.berm[i], MAX_RAISED_UNITS * (1 - sample.clear)),
          sample.raise / METRES_PER_BERM_UNIT,
        )
        this.depression[i] = Math.max(
          Math.min(this.depression[i], MAX_DUG_UNITS * (1 - sample.fill)),
          sample.dig / METRES_PER_DEPRESSION_UNIT,
        )
        this.ice[i] = Math.max(Math.min(this.ice[i], 1 - 2 * sample.packed), 2 * sample.ice - 1)
      }
    }
  }

  private applyBrush(brush: RideableDeformationBrush, frameScale: number): void {
    const radius = brush.pos.z
    const outerRadius = brush.depth >= 0 ? radius * 1.6 : radius
    const cellsPerMetre = (this.resolution - 1) / TERRAIN_SIZE
    const centerColumn = (brush.pos.x / TERRAIN_SIZE + 0.5) * (this.resolution - 1)
    const centerRow = (0.5 - (brush.pos.y - this.centreZ) / TERRAIN_SIZE) * (this.resolution - 1)
    const cellRadius = Math.ceil(outerRadius * cellsPerMetre)
    const minColumn = Math.max(0, Math.floor(centerColumn) - cellRadius)
    const maxColumn = Math.min(this.resolution - 1, Math.ceil(centerColumn) + cellRadius)
    const minRow = Math.max(0, Math.floor(centerRow) - cellRadius)
    const maxRow = Math.min(this.resolution - 1, Math.ceil(centerRow) + cellRadius)

    for (let row = minRow; row <= maxRow; row += 1) {
      const worldZ = this.centreZ + (0.5 - row / (this.resolution - 1)) * TERRAIN_SIZE
      for (let column = minColumn; column <= maxColumn; column += 1) {
        const worldX = (column / (this.resolution - 1) - 0.5) * TERRAIN_SIZE
        const distance = Math.hypot(worldX - brush.pos.x, worldZ - brush.pos.y)
        const stamp = 1 - smoothstep(0, radius, distance)
        const bermRing = smoothstep(radius * 0.2, radius * 0.75, distance)
          * (1 - smoothstep(radius * 0.85, radius * 1.6, distance))
        if (stamp <= 0 && bermRing <= 0) continue

        const index = row * this.resolution + column
        if (brush.depth >= 0) {
          this.depression[index] = applyCapped(
            this.depression[index],
            stamp * brush.depth * 0.45 * frameScale,
            brush.maxDepression,
          )
          this.berm[index] = applyCapped(
            this.berm[index],
            bermRing * brush.depth * brush.berm * 0.55 * frameScale,
            brush.maxBerm,
          )
        } else {
          const buildHeight = -brush.depth
          this.berm[index] = applyCapped(
            this.berm[index],
            stamp * buildHeight * 0.6 * frameScale,
            brush.maxBerm,
          )
          this.depression[index] = Math.max(
            0,
            this.depression[index] - stamp * buildHeight * 0.5 * frameScale,
          )
        }

        this.ice[index] = Math.min(1, this.ice[index] + stamp * brush.ice * 0.6 * frameScale)
        this.wetness[index] = clamp01(
          this.wetness[index] + stamp * brush.wetness * 0.6 * frameScale,
        )
      }
    }
  }

  private applyDecay(windDecay: number): void {
    const { surfaceSeconds, raisedSeconds } = this.decay
    this.firstRaisedRow = this.resolution
    this.lastRaisedRow = -1
    const windDepressionDecay = Math.max(0, windDecay) * 0.04 * surfaceSeconds
    const windBermDecay = Math.max(0, windDecay) * RAISED_SNOW_DECAY_PER_SECOND * raisedSeconds

    for (let index = 0; index < this.depression.length; index += 1) {
      const shallow = 1 - smoothstep(REFILL_FADE_FROM, REFILL_FADE_TO, this.depression[index])
      this.depression[index] = Math.max(
        0,
        this.depression[index] - (this.depression[index] * 0.15 * surfaceSeconds
          + windDepressionDecay) * shallow,
      )
      this.berm[index] = Math.max(
        0,
        this.berm[index] - windBermDecay,
      )
      this.wetness[index] = Math.max(0, this.wetness[index] - surfaceSeconds * 0.08)
      if (this.berm[index] > 0) {
        // Cells are visited in row order, so the first hit is the first row.
        const row = Math.floor(index / this.resolution)
        if (this.lastRaisedRow < 0) this.firstRaisedRow = row
        this.lastRaisedRow = row
      }
    }
  }

  private sampleChannel(channel: Float32Array, x: number, z: number): number {
    const u = x / TERRAIN_SIZE + 0.5
    const v = 0.5 - (z - this.centreZ) / TERRAIN_SIZE
    if (u < 0 || u > 1 || v < 0 || v > 1) return 0
    const gridX = u * (this.resolution - 1)
    const gridY = v * (this.resolution - 1)
    const left = Math.min(Math.floor(gridX), this.resolution - 2)
    const top = Math.min(Math.floor(gridY), this.resolution - 2)
    const fractionX = gridX - left
    const fractionY = gridY - top
    const topLeft = channel[top * this.resolution + left]
    const topRight = channel[top * this.resolution + left + 1]
    const bottomLeft = channel[(top + 1) * this.resolution + left]
    const bottomRight = channel[(top + 1) * this.resolution + left + 1]
    const upper = topLeft + (topRight - topLeft) * fractionX
    const lower = bottomLeft + (bottomRight - bottomLeft) * fractionX
    return upper + (lower - upper) * fractionY
  }
}
