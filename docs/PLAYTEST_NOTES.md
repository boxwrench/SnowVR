# SnowVR playtest notes · December 26, 2026

Proposals for the next playtest, based on the 0.4.0 code review. The question I'd like to answer is **will players go back up the hill because they can already picture another line through the snow?**

## Give players a hill to experiment on

[The Big Mountain](../src/levels/levels.ts) already lends players every power. For a first playground prototype, give them a short stretch they can ride again in seconds. Keep the existing mountain and its stars intact.

Start with a wide, shallow halfpipe that opens onto a gap with a generous landing and a ride-around. Put a pair of flags high on the far bank where they're visible from the start. Leave the approach unmarked. A rider could Raise a kicker to reach the flags, Freeze a crossing, or Carve a high line around the bowl. Playtest each route with Kelly before tuning for faster riders.

Give players two quick ways back to the top. **Ride again** keeps their snow so they can refine a ramp. **Fresh snow** clears it so they can start over. Use the existing fade for both. Check that a saved ramp still launches the board where it appears on screen after returning to the top.

**Watch the second attempt.** Give a new player the controls and let them explore without suggesting a route. What did they change on the next pass? If everyone takes the same line, move the flags or reshape the bank before adding instructions. Once the small gap works, try a much larger optional one.

## Let the penguins react to the ride

[The flock](../src/penguins/flock.ts) already cheers a clean landing after more than 0.8 seconds in the air. Start by making that moment easier to see. Try a wave of wing lifts down the line after a landed trick, with each follower starting a beat after the one ahead. Keep the ordinary landing cheer for comparison.

If players notice the wave, try two more reactions, one at a time.

- After a close pass by a boulder, the nearest followers tuck their wings, then pop upright once clear.
- When the Snow Monster closes in, the flock hunkers down. Let them relax when the rider opens the gap again. Keep the monster's existing warning cues easy to hear.

Use the [instanced bodies and wings](../src/penguins/Penguins.tsx). Keep the reactions visual at first, leave rescue counts and follow paths alone, and let each reaction finish before starting another.

**Check the view from the board.** Try one follower and all twelve. Ask what the penguins did after the landing. If players have to turn around to see it, try the reaction on birds waiting beside the landing before adding more animation.

## Measure comfort on Quest 3 from the start

Run the [native device checks](DEVICE_TESTING.md) on the current build first. The existing notes record a smooth ride on The Big Mountain. The other courses still need their own headset passes. Repeat the same route with each prototype enabled separately, then together.

| Ride | What to watch |
| --- | --- |
| The Big Mountain with all twelve followers | Land a trick while the whole flock is visible. Check for a hitch as the cheer starts. |
| Playground | Paint continuously with Freeze or Carve, launch from a raised ramp, then retry several times. Watch for camera snaps, unexpected landings and changes in frame pacing. |
| Boulder Canyon and Glacier Gulch | Compare a close pass and a fast icy turn. Check that the next obstacle stays readable in both eyes. |
| The Snow Monster | Cast as the avalanche closes in. Check whether the flock distracts from the escape route or the warning cues. |
| Village and level change | Watch the fade, loading transition and first few frames of the next ride. |

At 72 Hz a frame lasts about **13.9 ms**. Use the headset's `?dev=1` panel to record actual refresh rate, FPS and p95 frame interval. Note individual hitches and what triggered them, since a brief stall can disappear from p95. Repeat the busiest section near the start and end of the existing ten-minute soak to catch slowdowns as the headset warms up.

Copy this row for each comparison. Leave unmeasured values blank.

| Build and feature | Route and rider | Session minute | Hz | FPS | p95 ms | Hitch or discomfort and trigger |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

Keep the playground if players voluntarily retry and invent another route. Keep the reactions they can describe while looking downhill. If either change introduces a repeatable hitch or discomfort, isolate it on the same stretch before expanding the prototype.
