# Plays-like distances: height and wind

Decisions for [APP-237](https://linear.app/appelent/issue/APP-237). This follows the aiming design in [aiming_final.md](aiming_final.md). The screenshot is [plays-like_final/ios-390.png](plays-like_final/ios-390.png).

## What the player sees

- **The aim label** shows the real distance and the club as before. When the plays-like distance differs by 2 m or more, a second line reads "speelt 172" in the target colour. The club suggestion follows the plays-like distance.
- **The top bar** shows the wind after the hole meta: an arrow showing where the wind blows, relative to the hole (tee at the bottom, green at the top: an arrow pointing down blows into the player's face), and the speed in km/h, or mph when the user's units are yards. VoiceOver reads "Wind 17 kilometer per uur, tegen."
- **The map credit** adds "Weer: Open-Meteo.com" whenever conditions are on screen, as CC BY 4.0 requires.
- **A round-menu switch**, "Speelt als (hoogte en wind)", is on by default and saved on the phone. Rule 4.3a does not allow plays-like help in competitions, so the player can turn it off.

## Model

These are rules of thumb, not a ball-flight simulation:

- Each metre of rise adds a metre, and each metre of drop takes one off.
- Headwind adds 2.2% of the distance per m/s. Tailwind takes off 1.1% per m/s. Crosswind is ignored.
- Height comes from a grid along the hole: every 30 m on the hole line, plus points 40 m to either side, at most 100 points. The height at a point is the inverse-distance-weighted average of the 3 nearest samples.

## Data

- **Provider.** Open-Meteo is free and needs no key. The phone calls the forecast API (current 10 m wind) and the elevation API directly.
- **Privacy.** Only course points are sent: the hole's grid and the green. The player's own position is never sent.
- **Caching.** Heights are cached per hole for the app session. Wind is cached per ~1 km square for 15 minutes, and it is asked for again when its entry goes stale.
- **Failure.** If either the heights or the wind fail, the plain distance shows. Half the conditions would still move the club.
- **Offline.** No calls are made while offline, including when the signal drops mid-round, and the real distance shows.
- **Licence assumption.** Open-Meteo's free tier is for non-commercial use. Fairway is free, with no ads or purchases. If that changes, move to WeatherKit or a paid Open-Meteo plan.

## Out of scope

- The Watch and the Live Activity still show the real distance.
- Pin placement and lay-up targets (G-6).
