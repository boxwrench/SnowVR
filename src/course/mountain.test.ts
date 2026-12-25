import { describe, expect, it } from 'vitest'
import { createFlock } from '../penguins/flock'
import { createLayout } from '../scenery/sceneryLayout'
import { createCourseMap } from './courseMap'

function fingerprint(values: ArrayLike<number>): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < values.length; i += 1) {
    hash = Math.imul(hash ^ Math.round(values[i] * 1000), 0x01000193)
  }
  return (hash >>> 0).toString(16)
}

/** The first mountain is loved as it is: making room for more levels must not move it. */
describe('The Big Mountain', () => {
  it('has not changed by a millimetre', () => {
    expect(fingerprint(createCourseMap())).toMatchInlineSnapshot(`"9c80023f"`)
    const things = createLayout().flatMap(({ kind, x, z, scale, turn }) => [kind.length, x, z, scale, turn])
    expect(fingerprint(things)).toMatchInlineSnapshot(`"a908776a"`)
    const homes = createFlock(() => 0).birds.flatMap(({ position, heading }) => [...position.toArray(), heading])
    expect(fingerprint(homes)).toMatchInlineSnapshot(`"1b7a081"`)
  })
})
