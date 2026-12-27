/** What somebody does with their board when a jump is big enough to take it off. */
export type SignatureId = 'belly' | 'twirl' | 'kickflip' | 'guitar' | 'handstand' | 'helicopter'

/** Somebody to ride as. Only data, so anyone can be renamed, recoloured or swapped. */
export interface Character {
  readonly id: string
  /** A first name from the age of neon. */
  readonly name: string
  readonly kind: string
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
  readonly signature: SignatureId
  /** How well they jump; 1 is as usual. */
  readonly spring?: number
  /** How fast they ride; 1 is as usual. */
  readonly pace?: number
  /** How far and wide their Push goes; 1 is as usual. */
  readonly muscle?: number
  /** How fast they ride on ice; 1 is as usual. */
  readonly glide?: number
  /** Whether an arrow shows them the way to the hidden tape. */
  readonly finder?: boolean
}

export const CHARACTERS: readonly Character[] = [
  {
    id: 'penguin', name: 'Kelly', kind: 'Penguin', style: 'Neon ski star', perk: 'Good at everything', stars: 0,
    model: 'peng.glb', height: 1.55, board: ['#1e293b', '#db2777', '#0284c7', '#ca8a04'], signature: 'belly',
  },
  {
    id: 'fox', name: 'Tiffany', kind: 'Arctic Fox', style: 'Mall pop star', perk: 'Fastest', stars: 2,
    model: 'fox.glb', height: 1.75, board: ['#ffffff', '#ff8fc7', '#ffe27a', '#ffffff'], signature: 'twirl', pace: 1.1,
  },
  {
    id: 'hare', name: 'Cody', kind: 'Snow Hare', style: 'Skater kid', perk: 'Jumps highest', stars: 4,
    model: 'hare.glb', height: 1.8, board: ['#16181d', '#8fd400', '#16181d', '#ff7a1a'], signature: 'kickflip', spring: 1.2,
  },
  {
    id: 'bear', name: 'Travis', kind: 'Polar Bear', style: 'Grunge rocker', perk: 'Strongest Push', stars: 6,
    model: 'bear.glb', height: 1.8, board: ['#2a1a16', '#a5232b', '#16181d', '#e0a526'], signature: 'guitar', muscle: 1.4,
  },
  {
    id: 'seal', name: 'Chad', kind: 'Seal', style: 'Surfer dude', perk: 'Best on ice', stars: 8,
    model: 'seal.glb', height: 1.75, board: ['#12324a', '#ff6a1f', '#ffd23f', '#18b4f5'], signature: 'handstand', glide: 1.25,
  },
  {
    id: 'owl', name: 'Kevin', kind: 'Snowy Owl', style: 'Computer whiz', perk: 'Points to the tape', stars: 10,
    model: 'owl.glb', height: 1.7, board: ['#14286b', '#2f5be0', '#e0322f', '#ffd93b'], signature: 'helicopter', finder: true,
  },
]
