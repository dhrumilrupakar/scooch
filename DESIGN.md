# Design rules

## Idea

Two rooms, each lit by what is playing. Scooch is a cinema lit by the film. OpenGarage is a garage lit by the sound. The interface is the furniture: dark, quiet, and out of the way.

What we learned from two Refero references: ORYZO keeps one warm accent and never puts it on a button; Raycast keeps main buttons neutral so color still means something.

## Color

Defined once in `app/globals.css`. `data-app="movies"` and `data-app="music"` switch the set.

| Role | Scooch | OpenGarage |
|---|---|---|
| Background | #0b0d12 | #0e0906 |
| Panel | #141822 | #1a120c |
| Raised | #1d222e | #271a11 |
| Text | #ffffff | #fff4e6 |
| Quiet text | #a0a7b4 | #bfa995 |
| Accent | #7c83ff | #ff9a3d |

- Main buttons are light with dark text. One per view.
- The accent marks progress, what is selected, and who is talking. Never a button, never a heading.
- Green, amber and red mean fine, careful and broken, always with words beside them.

## Type

- Mona Sans everywhere, set wide for headings in Scooch.
- Big Shoulders, like painted shop signs, for OpenGarage's names and titles only.
- Sentence case. No small capitals, no labels above headings.

## Shape

Controls 10px, panels 16px, pictures and screens 6px, people round. No outlines around everything: a change of surface separates things.

## The room

Same skeleton for both apps, so learning one teaches the other.

- **Top:** the room's name, how the connection is, invite, settings.
- **Middle:** the stage. It always gets the most space.
- **Bottom dock:** microphone, camera, reactions, panels, leave. Thumbs reach it on a phone.
- **Side panel:** queue, chat or people, one at a time. Slides up from the bottom on a phone.

## Movement

- Movement answers something a person did, or shows that something moved: a song climbing the queue, a panel opening.
- One showpiece per start page, none in rooms, where the film or the lights are the show.
- 150 to 300 ms. Everything stops for people who ask for reduced motion.

## Floor

Every control at least 40px, 44px on the dock. Visible keyboard focus. Contrast of 4.5 to 1 for text. Works at 360px wide.
