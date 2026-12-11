# Club distances, round 1 (APP-1447)

Round 1 of the club distances study. The live boards are on the Design canvas:
https://claude.ai/artifact/LBTAbSuuJ8jnrau2dxCEq8#page-app1447

- `shots/`: each board rendered at 1.5×, light and dark side by side.
- `project/`: the canvas source (`canvas.json` and the `.dc.html` boards) as published.
- `gen.mjs` writes `project/`; `shoot.mjs` renders `shots/` with Playwright
  (`PLAYWRIGHT=<repo>/node_modules/@playwright/test/index.mjs node shoot.mjs`).

Rounds stay on the canvas per the design-studies standard. Once a round is approved,
the final study and its companion go to `designs/profile/club-distances_final/` and
`club-distances_final.md`, and this folder can be dropped.
