# Hole notes on Play · APP-1321

[First study](hole-notes_round1.html) · [Selected states](hole-notes_final.html)

The [hole view](hole-view_final.md) reserves the title line for notices. Keep
the menu hit area and add a small page glyph to its list symbol when a note
exists. Also mark the corresponding hole list rows, including repeated nines.
The first round menu action opens a local sheet with the keyboard ready.
Use the phone theme, FormScreen, a multiline field, scrolling at large text
and the English and Dutch strings in the Play catalog.

Offer creation only with live data. Done commits a changed note, clearing
the field changes Done to Delete. Cancel or Back asks before discarding a
draft. Block duplicate submissions, keep failed edits for retry and let the
golfer read the cached text offline. A missing copy leaves the map usable.

Resolve each reference through the course card. Store up to 280 characters
by authenticated owner, course and hole number. The course query returns
only numbers and text. Keep that small result in the account's existing
last-known cache. Export and purge through the owned table registry.

## Verification · 25 December 2026

Selected under the factory's Design policy. The existing hole list sheet
supplies the page presentation, and the scorecard action stays in the round
menu. TextAction keeps both action labels legible on dark Android surfaces.
A clean sheet can swipe away. With unsaved changes, Cancel or Back opens
an inline choice so the draft stays inside its own native modal.

The iPhone 17 Pro simulator ran the Play components with local sample data.
[Menu marker](https://github.com/AppElent/golf-app/blob/pr-assets/APP-1321/marker.png),
[editing](https://github.com/AppElent/golf-app/blob/pr-assets/APP-1321/editor.png),
[discard or resume](https://github.com/AppElent/golf-app/blob/pr-assets/APP-1321/discard.png),
[hole list](https://github.com/AppElent/golf-app/blob/pr-assets/APP-1321/list.png)
and [offline reading](https://github.com/AppElent/golf-app/blob/pr-assets/APP-1321/offline.png)
matched the intended states. The fixture omitted course imagery and used
in-memory saves. Convex tests cover persistence separately. Android and
a signed-in round on a deployed backend remain unverified here.
