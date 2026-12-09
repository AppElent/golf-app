# APP-1287 Stats trend · ronde 1

Nog niet goedgekeurd. Dezelfde borden staan op het [canvas](https://claude.ai/artifact/Jgn4oew8xuPNXr9Sg869aj#page-tr), pagina `APP-1287 Stats trend`.

## 1. Plek: A, in de handicapkaart (aanbevolen)

![Variant A, licht en donker](TR-Stats.png)

## 1. Plek: B, eigen blok onder het lek

![Variant B, licht en donker](TR-AltB.png)

## 3. Richting: laag onderin (alternatief)

![As omgekeerd](TR-Axis.png)

## Per par

![Per par, licht en donker](TR-Par.png)

![Per par: onder par, precies par, leeg, hoge scores](TR-ParStates.png)

## Staten: 0, 2, 3, 8 en 25 rondes

![Staten](TR-States.png)

## Kleine en grote telefoon

![iPhone SE en Pro Max](TR-Sizes.png)

## Grote tekst en laden

![Grote tekst en laden](TR-Large.png)

---

`node designs/stats/trend_round1/gen.mjs` writes the artboards from one data set (WHS rule as in `packages/core/src/handicap.ts`); `shoot.mjs` screenshots them. This folder goes away when the approved design lands in `designs/stats/trend_final/`.
