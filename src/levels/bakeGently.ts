import { type BakedCourse, bakeCourse } from '../course/courseMap'
import type { Course } from '../course/courses'

/** Milliseconds of work between breaths: short enough that a headset never misses a frame for long. */
const SLICE = 6

/** Prepares a course while the game goes on. Timers, unlike animation frames, still run in VR. */
export async function bakeGently(course: Course): Promise<BakedCourse> {
  const work = bakeCourse(course)
  for (;;) {
    const end = performance.now() + SLICE
    while (performance.now() < end) {
      const step = work.next()
      if (step.done) return step.value
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}
