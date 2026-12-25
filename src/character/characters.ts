/** Somebody to ride as. Only data, so anyone can be renamed, recoloured or swapped. */
export interface Character {
  readonly id: string
  readonly name: string
  readonly style: string
  readonly perk: string
  /** Stars needed to unlock. */
  readonly stars: number
  /** False until there is a model to ride as. */
  readonly ready: boolean
}

export const CHARACTERS: readonly Character[] = [
  { id: 'penguin', name: 'Penguin', style: 'Neon ski star', perk: 'Good at everything', stars: 0, ready: true },
  { id: 'hare', name: 'Snow Hare', style: 'Skater kid', perk: 'Jumps highest', stars: 2, ready: false },
  { id: 'fox', name: 'Arctic Fox', style: 'Mall pop star', perk: 'Fastest', stars: 4, ready: false },
  { id: 'seal', name: 'Seal', style: 'Surfer dude', perk: 'Best on ice', stars: 6, ready: false },
  { id: 'bear', name: 'Polar Bear', style: 'Grunge rocker', perk: 'Strongest Push', stars: 8, ready: false },
  { id: 'owl', name: 'Snowy Owl', style: 'Computer whiz', perk: 'Points to the tape', stars: 10, ready: false },
]
