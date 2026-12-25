import { afterEach } from 'vitest'

// Long simulations never pause by themselves, and the runner gives up on a file
// it has not heard from for a minute. This lets it catch up between tests.
afterEach(() => new Promise<void>((resolve) => { setTimeout(resolve) }))
