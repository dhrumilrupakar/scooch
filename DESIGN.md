# Design rules

## Idea

Liquid light in the dark, seen through glass. Every page is almost black, with one body of slow, glossy light in it. Controls are glass floating over that light. Scooch's light is cool, OpenGarage's is warm, and both run into the same lavender. Once a film or a song plays, it becomes the light.

Seven references set the direction, and none is copied: monopo saigon (one liquid picture per page, thin large words, patient movement), Auros (deep teal, a single bright gradient for the main action, pale lavender numbers), Fey (pill controls in a floating dock, color only as a signal), Featurebase (panels lit from the edge), Basedash (a calm, dark dashboard), SoundCloud (the music's own picture carries the color), Apple (see-through controls over film).

## The light

`lib/liquid.js`, shown by `components/Light.jsx`. Written for this project, no libraries.

- One per page. It leans away from the pointer, and on the front page it flows towards the door you lean to.
- Anything marked `data-lens` in the same page becomes a real pane: the light bends at its edges. Four at most.
- 30 pictures a second, coarser on slower computers, paused when out of sight, still for people who ask for reduced motion.
- Never behind a playing film. There the film's own colors light the room.
- In OpenGarage rooms the same liquid is a scene that follows the music (`liquid` in `lib/music/shaders.js`), with glowing drops as an effect.

## Color

Defined once in `app/globals.css`. `data-app="movies"` and `data-app="music"` switch the set.

| Role | Scooch | OpenGarage |
|---|---|---|
| Background | #030a0a | #0b0406 |
| Panel | #081716 | #1b0d0c |
| Text | #f3fffe | #fff7f1 |
| Quiet text | #a5bab8 | #c8b0a8 |
| Accent | #7ff0e4 | #ffad69 |
| Main gradient | aqua, white, lavender | peach, white, lavender |

- The main gradient belongs to the main action, whatever is switched on, and progress. Nothing else.
- Green, amber and red mean fine, careful and broken, always with words beside them.
- Charts: #0fa79d for Scooch, #e0703a for OpenGarage. Checked for color blindness.

## Glass

- `.glass` for panes that sit on darkness. `.glass-deep` for anything with text in it: it dims what shows through, so words stay readable over a white film.
- `.pane` with `data-lens` for panes over the light.
- `.shade` goes between the light and any words that sit straight on it. Text keeps 4.5 to 1 wherever the light flows.
- People who ask for less transparency get solid panels.

## Type

Mona Sans everywhere. Large words are thin and close together (`.display`), wide for Scooch and narrow for OpenGarage. Controls are semibold so they never get lost. Sentence case, no labels above headings.

## Shape

Controls are pills. Panes 26 to 32px, film 22px, pictures 14 to 20px, text fields 14px or pills, people round.

## The room

Same skeleton for both apps, so learning one teaches the other.

- **Top:** the room's name, how the connection is, invite, settings.
- **Middle:** the stage. It always gets the most space.
- **Dock:** two glass capsules. Your microphone, camera, reactions and leave in one, the panels in the other.
- **Side panel:** queue, chat or people, one at a time. Slides up from the bottom on a phone.

## Movement

- Slow and gliding: `cubic-bezier(0.19, 1, 0.22, 1)`, 300 to 700 ms for what answers a hand, and the light itself barely hurries.
- Movement answers something a person did, or shows that something moved.
- Everything stops for people who ask for reduced motion.

## Floor

Every control at least 40px. Visible keyboard focus. Works at 360px wide. A decoration that makes a film stutter goes.
