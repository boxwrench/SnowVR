/** Somebody to ride as. Only data, so anyone can be renamed, recoloured or swapped. */
export interface Character {
  readonly id: string
  readonly name: string
  readonly style: string
  readonly perk: string
  /** Stars needed to unlock. */
  readonly stars: number
  /** File in `public/models`, one unit tall and facing +X; null until it is made. */
  readonly model: string | null
  /** Height on the board, in metres. */
  readonly height: number
  /** Board colours: the base, then stripes from widest to narrowest. */
  readonly board: readonly [string, string, string, string]
  /** How well they jump; 1 is as usual. */
  readonly spring?: number
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'penguin', name: 'Penguin', style: 'Neon ski star', perk: 'Good at everything', stars: 0,
    model: 'peng.glb', height: 1.55, board: ['#1e293b', '#db2777', '#0284c7', '#ca8a04'],
  },
  {
    id: 'hare', name: 'Snow Hare', style: 'Skater kid', perk: 'Jumps highest', stars: 2,
    model: 'hare.glb', height: 1.8, board: ['#16181d', '#8fd400', '#16181d', '#ff7a1a'], spring: 1.2,
  },
  {
    id: 'fox', name: 'Arctic Fox', style: 'Mall pop star', perk: 'Fastest', stars: 4,
    model: null, height: 1.6, board: ['#ffffff', '#ff8fc7', '#ffe27a', '#ffffff'],
  },
  {
    id: 'seal', name: 'Seal', style: 'Surfer dude', perk: 'Best on ice', stars: 6,
    model: null, height: 1.6, board: ['#12324a', '#ff7a4d', '#ffd23f', '#3fd6d0'],
  },
  {
    id: 'bear', name: 'Polar Bear', style: 'Grunge rocker', perk: 'Strongest Push', stars: 8,
    model: null, height: 1.6, board: ['#2a1a16', '#a5232b', '#16181d', '#e0a526'],
  },
  {
    id: 'owl', name: 'Snowy Owl', style: 'Computer whiz', perk: 'Points to the tape', stars: 10,
    model: null, height: 1.6, board: ['#14286b', '#2f5be0', '#e0322f', '#ffd93b'],
  },
]
