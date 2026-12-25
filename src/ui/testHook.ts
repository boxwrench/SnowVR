export interface SnowTestHook {
  /** Simulated seconds, so tests wait on progress rather than wall time. */
  gameTime(): number
  /** World x and z of the most recent snow brush. */
  brushPosition(): [number, number]
  /** Deformation height in metres as drawn (gpu) and as ridden (cpu). */
  sampleSnow(x: number, z: number): { gpu: number; cpu: number }
  /** Where a ground point appears, as fractions of the frame from the top left. */
  screenPosition(x: number, z: number): [number, number]
  /** Runs both snow simulations forward at 72 Hz without drawing frames. */
  settle(seconds: number): void
}

declare global {
  interface Window {
    __snowvr?: SnowTestHook
  }
}

/** Exposes snow state to the browser test. Active only with `?dev=1`. */
export function installTestHook(hook: SnowTestHook): () => void {
  if (new URLSearchParams(window.location.search).get('dev') !== '1') return () => {}
  window.__snowvr = hook
  return () => {
    if (window.__snowvr === hook) delete window.__snowvr
  }
}
