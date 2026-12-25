/** The three stars of every level. */
export const STARS = ['penguins', 'trick', 'tape'] as const
export type StarId = typeof STARS[number]
