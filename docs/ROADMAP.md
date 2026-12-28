# SnowVR roadmap

What comes next, in order. Nothing here is built yet. The reasons and the playtest questions are in
[PLAYTEST_NOTES.md](PLAYTEST_NOTES.md); what is already done is in the [changelog](../CHANGELOG.md).

**The question behind it:** will players go back up the hill because they can already picture another
line through the snow?

## Next

### 1. Ride 0.4.0 in the headset

A first headset ride reported no stutter at all, and slight vertigo on turning right round.
The menu's Comfort page now offers two gentler views, which have not been tried in a headset.

A baseline, before anything new is added. Use the table in the playtest notes.
[Playtest mode](DEVICE_TESTING.md#playtest-mode) goes straight to each part.

- [ ] Boulder Canyon, Glacier Gulch and The Snow Monster, which have not been checked on a Quest.
- [ ] The Big Mountain with all twelve penguins.
- [ ] Turning right round with Comfort set to Blink, then to Steady. Which should be the default?
- [ ] The [snow lab](DEVICE_TESTING.md#snow-lab): each idea alone, then together. Which are worth keeping,
      which cost frames, and does blowing snow bother anyone who gets queasy?
- [ ] Is the ice comfortable, are boulders seen in time, and is the monster exciting, not frightening?

### 2. A penguin wave

- [ ] After a landed flip or spin, wings go up along the line, one pair after another.
- [ ] Keep the ordinary cheer for other clean landings.
- [ ] Try it with two penguins and with twelve, on open snow, where they ride beside the player.

Keep it if players can say what the penguins did without having turned round.

### 3. The playground

A short stretch to ride again in seconds, with every power, no stars and nothing to unlock. The Big
Mountain stays as it is.

- [ ] A wide, shallow halfpipe, a gap with a generous landing and a way round, and flags high on the
      far bank. No marked route.
- [ ] **Ride again** keeps the player's snow. **Fresh snow** clears it.
- [ ] Tune each route with Kelly before the faster riders.

What the game cannot do yet:

- Moved snow is forgotten once it is left behind. In a test, a ramp survived a ride 40 m past it and
  back, and was gone after 50 m. Keep the playground within the 120 m snow window, and hold the
  window still.
- Ice bridges are kept apart from the snow and cleared on every restart. They must be kept too.
- Gaps cut right across the mountain, and there is no halfpipe. Both shapes are new.

Raised snow lasts well enough: a 5.7 m ramp was still 4.7 m high after three minutes.

Keep it if players retry without being asked, and find a second route.

## Later, if those work

- A much larger, optional gap in the playground.
- Penguins that duck as a boulder passes, then ones that hunker down near the Snow Monster. One at a
  time, and never at the cost of the monster's warning cues.
- New music, which the project's owner will generate personally. Play feedback comes first.
- A new demo video. The current one shows the single run from 0.3.0.

## Upkeep

- Move to a newer Vitest, whose current version has security warnings. It only runs the tests and is
  not part of the game.
