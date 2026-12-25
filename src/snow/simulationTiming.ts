export const REFERENCE_REFRESH_RATE = 72

export function getReferenceFrameScale(deltaTime: number): number {
  return Math.max(0, Math.min(deltaTime, 0.05)) * REFERENCE_REFRESH_RATE
}
