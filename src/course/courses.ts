/** Metres along the run: where something begins and ends. */
export type Stretch = readonly [number, number]
export type CourseId = 'mountain' | 'bowl' | 'woods' | 'canyon' | 'glacier' | 'monster'

export interface StrandedBird {
  /** From the riding line. */
  readonly x: number
  readonly z: number
  readonly heading: number
  /** Metres sunk into the snow. */
  readonly stuck: number
  /** z at which it comes along by itself. A lost one never does: go and get it. */
  readonly joinsAt: number | 'lost'
}

/** z, then horizon, zenith and shade colours. */
export type AirStop = readonly [number, string, string, string]

/**
 * One run, as data. Every course is the same length, so nothing on the graphics
 * card changes size when the player moves from one to another.
 */
export interface Course {
  readonly id: CourseId
  /** +Z is downhill. */
  readonly startZ: number
  readonly endZ: number
  readonly finishZ: number
  /** Deep unpacked snow. */
  readonly powders: readonly Stretch[]
  /** Snow across the way that Push can clear. Needs a canyon to hold it. */
  readonly walls: readonly Stretch[]
  /** Winding stretches of softer snow. */
  readonly gullies: readonly Stretch[]
  /** The gullies are packed hard, so they are ridden for the bends alone. */
  readonly firm?: boolean
  /** Rivers of slick ice along the riding line, where a carved groove grips and flies. Banked with deep snow. */
  readonly ice?: readonly Stretch[]
  readonly chasms: readonly Stretch[]
  /** Rock on both sides. At least 20 m apart, for the rock to end and begin. */
  readonly canyons: readonly Stretch[]
  /** Striped orange and purple cliffs in place of grey ones. */
  readonly desert?: boolean
  /** Blue ice cliffs and blocks in place of grey ones, under northern lights. */
  readonly glacier?: boolean
  /** Boulders that drop off a canyon's rim at z and roll on down the run, ending up at x beside the riding line. */
  readonly rollers?: readonly { readonly z: number; readonly x: number }[]
  /** A living avalanche hunts here: where it sleeps, the walls it bursts out behind, and where it says goodbye. */
  readonly monster?: {
    readonly sleeps: { readonly x: number; readonly z: number }
    /** z of the near side of each wall. */
    readonly bursts: readonly number[]
    readonly friend: { readonly x: number; readonly z: number }
  }
  /** Snow jumps, each with its lip at z. */
  readonly kickers: readonly { readonly z: number; readonly height: number }[]
  readonly birds: readonly StrandedBird[]
  /** The hidden cassette, from the riding line. */
  readonly tape: { readonly x: number; readonly z: number }
  readonly air: readonly AirStop[]
  readonly scenery: {
    readonly seed: number
    readonly pines: number
    /** Below this value of a noise field no pines grow; lower is denser. */
    readonly thicket: number
    /** No pines here at all. */
    readonly bare: Stretch | null
    /** No loose boulders here. */
    readonly tidy: Stretch | null
    /** z and size of ice arches over the run. */
    readonly arches: readonly (readonly [number, number])[]
    /** Boulders balancing on pillars: from the riding line, z and size. */
    readonly hoodoos?: readonly (readonly [number, number, number])[]
    /** z of lanterns, in pairs beside the run. */
    readonly lanterns: readonly number[]
    /** z of bunting, in pairs beside the run. */
    readonly bunting: readonly number[]
  }
}

const SIZE = { startZ: -60, endZ: 540, finishZ: 460 } as const

function bird(x: number, z: number, heading: number, stuck: number, joinsAt: number | 'lost'): StrandedBird {
  return { x, z, heading, stuck, joinsAt }
}

/** The first run, with an obstacle for every power. */
export const MOUNTAIN: Course = {
  ...SIZE,
  id: 'mountain',
  powders: [[70, 125]],
  walls: [[150, 158]],
  gullies: [[180, 290]],
  chasms: [[320, 342]],
  canyons: [[146, 298]],
  kickers: [],
  birds: [
    bird(3.6, 92, 2.6, 0.42, 125), bird(-4.2, 104, 2.9, 0.12, 125), bird(4.6, 113, 0.3, 0.12, 125),
    bird(-5, 144.5, 0.1, 0, 158), bird(-6.8, 143.4, 0.3, 0, 158), bird(5.6, 144, -0.2, 0, 158),
    bird(-5.4, 184, 0.4, 0, 290), bird(5, 236, -0.4, 0, 290), bird(-5, 281, 0.5, 0, 290),
    bird(-4.6, 317, 0, 0, 342), bird(-6, 316.4, 0.2, 0, 342), bird(5, 317, -0.1, 0, 342),
  ],
  tape: { x: 24, z: 384 },
  air: [
    [40, '#ffce8a', '#2f6cc0', '#7f9fd8'],
    [125, '#b4cbe6', '#235394', '#7a9fdc'],
    [260, '#9dbbe2', '#1c4586', '#7197d8'],
    [335, '#a5dde2', '#1f6f9c', '#6fb2d6'],
    [440, '#ffae78', '#4560b4', '#8c9ade'],
  ],
  scenery: {
    seed: 11,
    pines: 230,
    thicket: -0.06,
    bare: [308, 412],
    tidy: [130, 350],
    arches: [[350, 1], [362, 1.12], [375, 0.95], [389, 1.2], [404, 1]],
    lanterns: [],
    bunting: [],
  },
}

/** Level 1: jumps to play on, and two gaps to clear with a ramp. */
export const BOWL: Course = {
  ...SIZE,
  id: 'bowl',
  powders: [],
  walls: [],
  gullies: [],
  chasms: [[172, 184], [322, 334]],
  canyons: [],
  kickers: [{ z: 48, height: 1.5 }, { z: 104, height: 2 }, { z: 232, height: 2 }, { z: 276, height: 2.2 }, { z: 386, height: 2.2 }],
  birds: [
    bird(4.4, 70, 2.8, 0.12, 95), bird(-4.6, 78, 2.6, 0, 95), bird(29, 122, -1.8, 0.12, 'lost'),
    bird(-5, 168, 0.1, 0, 184), bird(5.2, 168.6, -0.2, 0, 184), bird(-6.6, 167.4, 0.3, 0, 184),
    bird(4.8, 206, 2.9, 0.12, 225), bird(-4.8, 214, 2.7, 0, 225), bird(-31, 256, 1.7, 0.12, 'lost'),
    bird(-5, 318, 0, 0, 334), bird(5.4, 317.6, -0.2, 0, 334), bird(30, 362, -1.7, 0, 'lost'),
  ],
  tape: { x: -38, z: 142 },
  air: [
    [30, '#ffd6a0', '#3b86d6', '#86a6e0'],
    [240, '#ffc98c', '#2f74c8', '#83a2de'],
    [440, '#ff9f7a', '#5560bc', '#9099de'],
  ],
  scenery: {
    seed: 23,
    pines: 170,
    thicket: 0.02,
    bare: null,
    tidy: null,
    arches: [],
    lanterns: [],
    bunting: [30, 86, 214, 258, 368],
  },
}

/** Level 2: deep snow between the trees, and two rivers to freeze over. */
export const WOODS: Course = {
  ...SIZE,
  id: 'woods',
  powders: [[52, 118], [352, 400]],
  walls: [],
  gullies: [[196, 296]],
  chasms: [[150, 172], [318, 340]],
  canyons: [],
  kickers: [{ z: 28, height: 1.3 }],
  birds: [
    bird(3.8, 72, 2.6, 0.42, 118), bird(-4.4, 88, 2.9, 0.42, 118), bird(-30, 104, 1.6, 0.12, 'lost'),
    bird(-4.8, 146.6, 0.1, 0, 172), bird(5.2, 146.2, -0.2, 0, 172), bird(-6.6, 145.6, 0.3, 0, 172),
    bird(-5, 208, 0.4, 0, 296), bird(5, 262, -0.4, 0, 296), bird(31, 240, -1.6, 0.12, 'lost'),
    bird(-5, 314.4, 0, 0, 340), bird(5, 314.4, -0.1, 0, 340), bird(-29, 372, 1.8, 0.42, 'lost'),
  ],
  tape: { x: 38, z: 196 },
  air: [
    [40, '#f2a6c6', '#43409c', '#8f8cdd'],
    [230, '#cf92d6', '#2c2f80', '#7f83d6'],
    [330, '#9fb6e6', '#25357f', '#7690da'],
    [440, '#ff9c84', '#4a3f9c', '#928ddc'],
  ],
  scenery: {
    seed: 37,
    pines: 260,
    thicket: -0.4,
    bare: null,
    tidy: [140, 350],
    arches: [],
    lanterns: [16, 44, 74, 104, 132, 184, 214, 244, 276, 302, 350, 382],
    bunting: [],
  },
}

/** Level 3: a gorge closed by walls of snow, a sunny bowl, then a winding gorge with boulders rolling down it. */
export const CANYON: Course = {
  ...SIZE,
  id: 'canyon',
  powders: [],
  walls: [[82, 90], [114, 122], [366, 374]],
  gullies: [[200, 290]],
  firm: true,
  chasms: [[322, 334]],
  canyons: [[78, 134], [200, 290], [362, 402]],
  rollers: [{ z: 220, x: -1.6 }, { z: 235, x: 1.8 }, { z: 249, x: -0.6 }, { z: 263, x: 1.4 }, { z: 392, x: -1 }],
  desert: true,
  kickers: [{ z: 32, height: 1.5 }, { z: 170, height: 2.2 }],
  birds: [
    bird(30, 50, -1.8, 0.12, 'lost'),
    bird(-5, 76.5, 0.1, 0, 90), bird(5.6, 76, -0.2, 0, 90), bird(5, 108, -0.3, 0, 122),
    bird(-31, 176, 1.7, 0.12, 'lost'), bird(31, 184, -1.6, 0.12, 'lost'),
    bird(-5.4, 196.5, 0.1, 0, 216), bird(5.4, 196, -0.2, 0, 216), bird(5, 232, -0.3, 0, 256), bird(-5, 268, 0.3, 0, 290),
    bird(5.4, 317.6, -0.2, 0, 334), bird(-5, 360, 0.1, 0, 374),
  ],
  tape: { x: 38, z: 170 },
  air: [
    [40, '#ffc98a', '#3a70cc', '#8f9ce4'],
    [170, '#ffb980', '#3f63c4', '#9695e0'],
    [300, '#ff9f86', '#4a4fb0', '#9a8cdc'],
    [440, '#ff8f8a', '#5a449f', '#a08fdc'],
  ],
  scenery: {
    seed: 53,
    pines: 160,
    thicket: 0,
    bare: null,
    tidy: null,
    arches: [],
    hoodoos: [
      [-15, 66, 1.25], [17, 70, 1], [-18, 156, 1.1], [17, 191, 1.3], [-17, 190, 0.95],
      [18, 308, 1.05], [-17, 309, 1.25], [16, 350, 1.15], [-18, 351, 0.95],
    ],
    lanterns: [],
    bunting: [14, 412],
  },
}

/** Level 4: two winding rivers of ice, the second between glacier walls. Slide, or carve a groove and fly. */
export const GLACIER: Course = {
  ...SIZE,
  id: 'glacier',
  powders: [],
  walls: [[366, 374]],
  gullies: [[48, 156], [226, 338]],
  firm: true,
  ice: [[48, 156], [226, 338]],
  chasms: [[196, 208]],
  canyons: [[226, 336], [362, 400]],
  glacier: true,
  kickers: [{ z: 28, height: 1.5 }, { z: 412, height: 2 }],
  birds: [
    bird(3.5, 44, 2.8, 0.12, 60), bird(-3.8, 45, 2.6, 0, 60), bird(8, 88, -0.8, 0.12, 110),
    bird(32, 108, -1.8, 0.12, 'lost'), bird(-33, 130, 1.7, 0.12, 'lost'),
    bird(-5, 191.5, 0.1, 0, 208), bird(5.4, 191, -0.2, 0, 208),
    bird(31, 164, -1.6, 0.12, 'lost'),
    bird(7, 262, -0.4, 0, 286), bird(-7, 300, 0.4, 0, 338),
    bird(-5, 359.5, 0.1, 0, 374), bird(5.4, 359, -0.2, 0, 374),
  ],
  tape: { x: -37, z: 166 },
  air: [
    [40, '#3d62a8', '#130d42', '#6f93e0'],
    [200, '#4a55a4', '#150b40', '#7b8ce0'],
    [320, '#2f689c', '#0e0b38', '#6a92dc'],
    [440, '#8a62b4', '#1c1250', '#8a8ae0'],
  ],
  scenery: {
    seed: 71,
    pines: 170,
    thicket: 0,
    bare: null,
    tidy: null,
    arches: [[54, 1.6], [102, 1.75], [150, 1.6], [347, 1.4]],
    lanterns: [],
    bunting: [10, 402],
  },
}

/** Level 5: one obstacle after another for every power, with a living avalanche behind. */
export const MONSTER: Course = {
  ...SIZE,
  id: 'monster',
  powders: [[66, 94]],
  walls: [[202, 210], [370, 378]],
  gullies: [[208, 296]],
  chasms: [[122, 134], [328, 340]],
  canyons: [[194, 300], [362, 402]],
  monster: { sleeps: { x: 15, z: 48 }, bursts: [202, 370], friend: { x: 9, z: 476 } },
  kickers: [{ z: 26, height: 1.4 }, { z: 161, height: 2.2 }],
  birds: [
    bird(-29, 34, 1.8, 0.12, 'lost'), bird(25, 57, -1.6, 0.12, 'lost'),
    bird(4.2, 76, 2.6, 0.42, 94), bird(-4.6, 86, 2.9, 0.12, 94),
    bird(-5, 118, 0.1, 0, 134), bird(5.4, 117.6, -0.2, 0, 134),
    bird(30, 166, -1.6, 0.12, 'lost'),
    bird(-5.4, 196.5, 0.1, 0, 210), bird(5.4, 196, -0.2, 0, 210), bird(5, 250, -0.4, 0, 296),
    bird(-5, 324, 0, 0, 340), bird(5.4, 364, -0.1, 0, 378),
  ],
  tape: { x: -36, z: 172 },
  air: [
    [30, '#c9a2e6', '#3a3a9e', '#8f93e2'],
    [90, '#a78be6', '#2b2a86', '#8286dc'],
    [200, '#8f86e0', '#23246f', '#7a82d8'],
    [330, '#8aa6e6', '#252a7c', '#7c8cdc'],
    [440, '#ff9fae', '#5a4bb4', '#9c93e0'],
  ],
  scenery: {
    seed: 71,
    pines: 190,
    thicket: -0.02,
    bare: null,
    tidy: [120, 350],
    arches: [],
    lanterns: [],
    bunting: [412],
  },
}

export const COURSES: Record<CourseId, Course> = { mountain: MOUNTAIN, bowl: BOWL, woods: WOODS, canyon: CANYON, glacier: GLACIER, monster: MONSTER }
