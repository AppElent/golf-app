---
type: record
kind: verification
description: Read for the APP-1447 device checks of saved carry, total distance and club history.
version: 1.0.0
date: 2026-12-15
---

# Club history on the phone

[APP-1447](https://linear.app/appelent/issue/APP-1447) · [PR #286](https://github.com/AppElent/golf-app/pull/286) · [Approved study](../../../designs/profile/club-distances_final.md) · [Earlier validation and offline checks](../2026-12-15-club-distances/README.md)

Fairway Dev used the isolated PR backend deployed from `2abc165`. Metro served that mobile revision with the history column and unit wrapping adjustment included in this PR. The floating cog belongs to the Expo development client.

## iPhone SE

On iOS 27 in Dutch at 375 × 667, I created a 7i with 150 m carry and 162 m total. I reopened the club, changed only Total to 164 m and saved. My bag showed 150 m and 164 m. The [editor preview](1447-se-preview.png) and full history showed both states with the same date, newest first. Saving again without changing the distances kept the count at two.

[Light appearance](1447-se-history.png) and [dark appearance](1447-se-dark.png) show the 2 m increase and the original distances. With [extra-extra-extra-large text](1447-se-large.png), the values move below each date. The history rows repeat the labels for carry and total.

## Android

The original Android startup path tried to create an iOS Live Activity and crashed before reaching My bag. The Android run used a fresh debug build with the widget loaded only on iOS. The iPhone captures above predate this change.

On the Pixel 9 Pro XL emulator running Android 17 in English, I added a 6i with 160 m carry and 172 m total. I changed only Total to 175 m and restarted the app. My bag still showed the 6i and the 7i saved on iOS. The [editor preview](1447-android-preview.png) showed both 6i entries. The full history in [light](1447-android-history.png) and [dark](1447-android-dark.png) showed the 3 m increase above the original entry, both dated 15 December.
