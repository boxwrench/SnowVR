/** The part of EXT_disjoint_timer_query_webgl2 used here, which TypeScript does not know. */
interface TimerExtension {
  readonly TIME_ELAPSED_EXT: number
  readonly GPU_DISJOINT_EXT: number
}

/** Milliseconds the graphics chip spends on each frame. Some browsers will not say; then it stays null. */
export class GpuTimer {
  private readonly extension: TimerExtension | null
  private readonly waiting: WebGLQuery[] = []
  private running = false
  private total = 0
  private count = 0

  public constructor(private readonly gl: WebGL2RenderingContext) {
    this.extension = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  }

  public begin(): void {
    if (!this.extension || this.running || this.waiting.length > 8) return
    const query = this.gl.createQuery()
    if (!query) return
    this.gl.beginQuery(this.extension.TIME_ELAPSED_EXT, query)
    this.waiting.push(query)
    this.running = true
  }

  public end(): void {
    if (!this.extension) return
    if (this.running) this.gl.endQuery(this.extension.TIME_ELAPSED_EXT)
    this.running = false
    // Something else interrupted the chip, so none of these can be trusted.
    const spoiled = Boolean(this.gl.getParameter(this.extension.GPU_DISJOINT_EXT))
    while (this.waiting.length > 0 && this.gl.getQueryParameter(this.waiting[0], this.gl.QUERY_RESULT_AVAILABLE)) {
      const query = this.waiting.shift()!
      if (!spoiled) {
        this.total += this.gl.getQueryParameter(query, this.gl.QUERY_RESULT) / 1e6
        this.count += 1
      }
      this.gl.deleteQuery(query)
    }
  }

  /** The mean since it was last asked. */
  public take(): number | null {
    const mean = this.count > 0 ? this.total / this.count : null
    this.total = 0
    this.count = 0
    return mean
  }

  public dispose(): void {
    if (this.running && this.extension) this.gl.endQuery(this.extension.TIME_ELAPSED_EXT)
    for (const query of this.waiting.splice(0)) this.gl.deleteQuery(query)
    this.running = false
  }
}
