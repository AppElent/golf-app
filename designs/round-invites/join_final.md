# Joining an active round · APP-2037

Eric selected starter confirmation on 28 December 2026 in [Helm](https://helm.appelent.nl/i/js75pkzz1vz8m74trpzffc7phd8mt8g7). [Alternatives](join_round1.html). [Flow](flows.html) · [phone states and Dutch copy](join_final.html). The QR is an inert example. Use the existing live-share sheet for QR and native sharing, the round setup inset rows for player choices and Fairway's mobile theme tokens. Keep “Deel live” separate.

## Who gets earlier scores?

A shared QR proves possession of an invitation. It cannot establish which account belongs to a name on a scorecard. Direct claims save a tap and work while the starter is busy. Owner confirmation prevents a forwarded invitation from immediately disclosing a guest's scores or taking their place. Once disclosed, scores cannot be recalled. Prefer confirmation for existing names. New players start empty and can join directly. No card copies here. APP-2207 owns copies and setup codes, APP-2208 covers finished cards.

## Proposed contract

- Only the signed-in starter can create or stop an invitation from the online round menu. “Link maken” shows the visibility warning before creation. “Uitnodiging stoppen” asks for confirmation and cancels pending requests. Existing members keep their live view until finish. A new link has a fresh random token. Only active real rounds qualify.
- Use an independent HTTPS invite path, a web fallback that opens Fairway, and the existing in-memory pending link across sign-in on Expo 58. No participant details on the web. Keep tokens out of diagnostics. A stopped or invalid link returns the same generic state. Closing a sheet returns to play, Back leaves the join screen without writing.
- A signed-in invite preview shows only display names and availability. No accounts, scores or handicap data. Reserve index zero for the starter. A round membership binds a Fairway user to a stable player index. Index by round and player, and by round and user. Keep identifiers off the public and owner round payloads. Validate invite, round state, account, availability and capacity together in each Convex mutation. Repeat joins return the existing seat.
- In the proposed flow, a pending request reserves the guest temporarily. Show “In afwachting” until accepted, refused, withdrawn or timed out. Reject a second request with fresh choices. Recheck the reservation and caller on approval. Refusal returns the requester to the list. Never rewrite a guest or their hole scores. An approved member subscribes to a restricted live projection. Only the starter scores, as in APP-2207. No shot locations, notes or private course records.
- Append new players up to the setup limit of four where the format allows it. Keep fixed sides and team assignments intact. Full or fixed rosters still offer available guest names. With none left, offer Home. Preserve the current selection on network failure, disable duplicate submissions and show progress on the action. Reopening as a member returns to the live view. A finished round rejects writes even from stale screens.
- Delete invitations and memberships with the round. Account deletion clears the member binding without erasing scores. Exclude credentials and other accounts' identifiers from export. Reverting the feature closes new access while leaving the owner's existing scores intact.

## Verification still required

Compare iOS and Android against the study in light and dark, larger text and both locales. Exercise sign-in return, offline retry, two devices racing, stale approvals, spectator isolation, read-only membership, account removal and finish while joining. These illustrations are design evidence only.
