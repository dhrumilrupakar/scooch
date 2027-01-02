# Design rules

## Idea

Dark liquid, like oil at night. Every page is almost black, with one slow gradient moving through it. Nothing glows for show. Once a film or a song plays, it is the brightest thing there.

The test for anything new: if it looks like a template or asks to be noticed, leave it out. That means no rainbow buttons, no glowing dots, no gloss, no neon.

Seven references set the direction, and none is copied: monopo saigon, Auros, Fey, Featurebase, Basedash, SoundCloud and Apple.

## The liquid

`lib/liquid.js`, shown by `components/Light.jsx`. Written for this project, no libraries.

- One per page. Petrol for Scooch, tobacco for OpenGarage, and both on the front page, where it drifts towards the side you lean to.
- Never bright: the lightest point is a soft sheen along a fold.
- Anything marked `data-lens` in the same page becomes a pane that bends it slightly at the edges. Four at most.
- 30 pictures a second, coarser on slower computers, paused when out of sight, still for people who ask for reduced motion.
- Never behind a playing film. There the film's own colors light the room, faintly.
- In OpenGarage rooms the same liquid is the place a room opens in, and it follows the music. Effects start switched off.

## Color

Defined once in `app/globals.css`. `data-app="movies"` and `data-app="music"` switch the set.

| Role | Scooch | OpenGarage |
|---|---|---|
| Background | #050809 | #090605 |
| Panel | #0b1012 | #120d0a |
| Text | #ece9e2 | #efe7dc |
| Quiet text | #98a1a2 | #a89a8e |
| Accent | #8fb5b8 | #c9a07c |

- Main buttons and whatever is switched on are bone with dark text. Never a gradient.
- The accent marks progress and who is talking.
- Green, amber and red mean fine, careful and broken, always with words beside them.
- Charts: #119aa6 for Scooch, #c4703a for OpenGarage. Checked for color blindness.

## Glass

- Dark and thin, with one hairline. `.glass` for panes on darkness, `.glass-deep` for anything with text in it: it dims what shows through.
- `.shade` goes between the liquid and words that sit straight on it. Text keeps 4.5 to 1.
- People who ask for less transparency get solid panels.

## Type

Mona Sans everywhere, regular weight, close together when large (`.display`). Slightly wide for Scooch, narrow for OpenGarage. Sentence case, no labels above headings.

## Shape

Buttons are pills. Panes 20 to 24px, film 16px, pictures 14px, text fields 12px, people round. On the front page a hairline does the work of a box.

## The front page

Strangers meet `Front.jsx`, people with an account meet `Doors.jsx`. The front page has one thing to remember: three screens that answer one play button (`Together.jsx`). The film on them is painted in code (`lib/ferry.js`), so it belongs to us. Everything around it stays quiet.

`Foot.jsx` says whose site it is, on every page that isn't a room. ™ goes on Scooch only, never ®, and never on OpenGarage: that name also belongs to an unrelated product.

## The room

Same skeleton for both apps, so learning one teaches the other.

- **Top:** the room's name, how the connection is, invite, settings.
- **Middle:** the stage. It always gets the most space.
- **Cameras beside, never on top.** They get a side of their own and the video takes what is left. A panel with tabs keeps one size, whichever tab is open.
- **Dock:** two glass capsules. Your microphone, camera, reactions and leave in one, the panels in the other.
- **Side panel:** queue, chat or people, one at a time. Slides up from the bottom on a phone.

## Movement

- Slow and gliding: `cubic-bezier(0.19, 1, 0.22, 1)`, 300 to 700 ms for what answers a hand, and the light itself barely hurries.
- Movement answers something a person did, or shows that something moved.
- Everything stops for people who ask for reduced motion.

## The admin side

- Sentences first, numbers second, charts third. Each sentence says what happened, why it probably did, and where to go. It stays quiet until there are enough numbers behind it.
- Petrol and tobacco belong to the two apps. New and returning visitors are violet #8b7bd8 and ochre #a8892f. Everything else is petrol alone. Red is only for what failed.
- Every chart is a card that can be moved. Anything that reaches other people asks first.

## Floor

Every control at least 40px. Visible keyboard focus. Works at 360px wide. A decoration that makes a film stutter goes.
