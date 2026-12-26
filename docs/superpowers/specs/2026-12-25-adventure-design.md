# SnowVR: Adventure — Design

Status: approved 2026-12-25. Size: a project in three parts. This document covers
part 1 in full. Items marked **(my call)** were chosen by Claude.

## Intent

The owner's daughter plays the game and asked for more levels, quests,
characters to unlock, powers earned along the way, and a title screen. New
characters are 90s-stereotype snow animals. She may change characters later, so
they are data: name, colours, perk, model.

## Levels

| | Level | Teaches | Part |
|---|---|---|---|
| 1 | Powder Bowl | Raise | 1 |
| 2 | Pillow Woods | Freeze | 1 |
| 3 | Boulder Canyon | Push | 3 |
| 4 | Glacier Gulch | Carve | 3 |
| 5 | The Snow Monster | all four | 3 |
| | The Big Mountain | all four, always open | today's run |

The Big Mountain stays exactly as it is, so nothing already loved is taken away. (my call)
Reaching the village finishes a level and opens the next. A level can always be
finished with the powers learned so far.

## Quests

Three stars per level: every penguin, a named trick, a hidden cassette tape.
In new levels most penguins still join by themselves; three are lost off to the
side and need a detour. (my call) Stars are kept the moment they are earned.
Progress is saved in the browser of each device.

## Title screen

The hero card, with Play, Levels and Characters. Locked characters are dark
silhouettes. A page on a computer; a floating panel to point at in a headset.
Escape, or X or Y on the left controller, opens it during a run.

## How it is built

- Every course has the same length, so the snow window, GPU textures and buffers
  never change size. Starting a level writes new contents into the same arrays.
  Nothing heavy is rebuilt and a VR session is never interrupted.
- Course functions take the course as an optional last argument, so the next
  level is prepared in small slices while the current one is still on screen.
- `COURSE` is the course being ridden, replaced only by `commitCourse`.

## Parts 2 and 3

Characters (one 3D model shown to the owner first), then levels 3 to 5.

## Added while building: Boulder Canyon

Three gorges with open bowls between them, so lost penguins still have somewhere to be lost.
The owner asked for levels that play differently, not only look different, so each gorge does
its own thing: the first is closed by two snow walls, the second winds and has boulders rolling
down it, the last has one of each. One chasm for Raise or Freeze, with a straight run-up.
Boulders stuck in the walls fly off when their snow goes; they are for show and nobody collides
with them. The rolling ones are real: Push sends them flying, and hitting one halves the rider's
speed but never makes them fall. A course may be
`desert`, which stripes its cliffs orange and purple.

## Added while building: Glacier Gulch

Its own way of riding is the ice itself. Two winding rivers of it, the second between glacier
cliffs, grip and push so weakly that a board slides wide in every bend. Carve cuts a groove that
holds the board and pulls it along: almost half the time through each river. Nobody is ever
stuck without it, and speed is lost gradually, for comfort in a headset. Grooves are shallow here;
full-depth ones threw riders into the air. A chasm for Raise or Freeze and a wall for Push come
after the ice, each with a straight run-up. Night sky, northern lights, ice blocks for rocks.

## Added while building: The Snow Monster

The level is a chase, so its rules are about distance (`src/monster/chase.ts`). The monster's
speed grows with the gap: a steady rider always escapes, and one who stops is caught in about
five seconds. It lunges now and then, and trips over anything a power has shaped. It goes
easier on a rider after each catch, and never sets off again until they are moving.

The camera looks downhill and never turns by itself, so the chaser is shown in front: its
shadow with two glowing eyes creeps past the rider, the arms of the wave curl in at both
edges, and there is a rumble and a heartbeat in the controllers. Twice it dives, and rises
behind a snow wall. There it can be blasted with Push, and it does not chase, so there is time to think.

Being caught costs a second and a snowball round the rider, not progress. In the village
the monster turns out to have wanted company.

## Added while building: jump

The user's daughter asked for a jump. A on the right controller, J on a keyboard; pressing just
before landing counts. It gives enough air for one flip or spin and works on any level.
The faster the board, the lower the jump, and steep faces give none. Both rules, and the tests
that hold jump all the way to the wall and the chasm, come from Roberto Montalti's pull request. It
never clears a chasm meant for Raise or Freeze, not even at full speed with every penguin.
