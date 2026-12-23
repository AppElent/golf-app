---
type: record
kind: research
description: Read for the evidence behind which course-data sources the catalog may use, as of 2026-12-23.
version: 1.0.0
date: 2026-12-23
---

# Course-data sources and their terms

Supports: [Course catalog](../runbooks/course-catalog.md#sources-and-terms).
Question: [APP-2059](https://linear.app/appelent/issue/APP-2059), step 0 of
[APP-1245](https://linear.app/appelent/issue/APP-1245). Read from each source's
own terms pages on 2026-12-23. This is a reading of published terms, not legal
advice.

## NGF course-rating tables (bulk)

- The NGF rates Dutch courses and gives each club its tables: "Vervolgens worden
  de officiële Baanhandicaptabellen vervaardigd en aan de baan/club verstrekt."
  ([Wegwijs in course rating](https://www.ngf.nl/caddie/handicapping/course-en-slope-rating/wegwijs-in-course-rating), 1 Feb 2022).
  Ratings sit in the NGF course database and the GOLF.NL app. No public bulk
  table, open licence, API or supplier data agreement was found on ngf.nl.
- [ngf.nl/disclaimer](https://www.ngf.nl/disclaimer): "Het is niet toegestaan
  informatie op deze Website over te kopiëren, te downloaden of op enigerlei
  wijze openbaar te maken, te verspreiden of te verveelvoudigen zonder
  voorafgaande schriftelijke toestemming van de NGF". Printing or downloading is
  allowed "voor eigen persoonlijk gebruik".
- [golf.nl copyrights](https://www.golf.nl/contact/redactie-golfnl/copyrights)
  (25 Mar 2015): "De inhoud van deze website mag alleen worden gebruikt voor
  persoonlijk gebruik." The [golf.nl disclaimer](https://www.golf.nl/contact/redactie-golfnl/disclaimer)
  repeats the NGF clause.
- The WHS database ([ncrdb.usga.org](https://ncrdb.usga.org)) refused automated
  access (HTTP 403); its terms were not read. Third-party lists such as
  [Puttatlas](https://puttatlas.nl/golfbanen-nederland/) show CR and slope but name
  no source and no licence.

Verdict: not cleared. Bulk use needs the NGF's written permission. A whole-table
extraction would also touch the NGF's database right (Databankenwet), whatever
the terms page says.

## Club scorecards (public PDFs, websites)

- The numbers on a card (par, stroke index, lengths, CR and slope) are facts.
  The card itself, and the club's rating table that the NGF made, are the club's
  and the NGF's publications, and club sites carry their own terms.
- This repository is public, so a catalog file republishes the whole card's data.

Verdict: a club's card is the source for its data, used only with that club's
written consent. The 4 courses already in the catalog (Oosterhoutse 18 holes and
par 3, Welderen 18 holes and par 3) came from their clubs' public PDFs before
this gate and need the same consent.

## A club's written consent (per club)

An email from the club (secretary, manager or board) that says Fairway may show
its course data (tees with CR and slope for men and women, par, stroke index,
lengths) in the app and publish it in this public repository. It clears that
club's card and rating table. Draft text is in the Helm hands item linked from
APP-2059.

Verdict: cleared, per club.

## OpenStreetMap geometry (ODbL 1.0)

- [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright): "You
  are free to copy, distribute, transmit and adapt our data, as long as you
  credit OpenStreetMap and its contributors."
- [Attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)
  (adopted 2021-06-25): "© OpenStreetMap contributors" is acceptable; a map's
  credit belongs near it, with access to the licence. A database must include
  "attribution to OpenStreetMap and either the text of the ODbL or a link to it".
- [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 4.4(a): "Any
  Derivative Database that You Publicly Use must be only under the terms of:
  i. This License"; 4.4(c): a Derivative Database is Publicly Used "if a Produced
  Work created from the Derivative Database is Publicly Used"; 4.6: offer
  recipients "the entire Derivative Database" or "a file containing all of the
  alterations made to the Database or the method of making the alterations",
  free of charge over the internet.
- `convex/catalog/geometry/*.json` is OSM data normalised by `normalizeCourse`
  and corrected by `scripts/course-data/overrides/`, so it is a Derivative
  Database. The app's map is a Produced Work of it.

Verdict: cleared, with attribution and share-alike (see the runbook).

## PDOK aerial imagery (for overrides)

[PDOK Luchtfoto RGB (Open)](https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-):
"Deze luchtfotoservices zijn voor iedereen kosteloos en vrij beschikbaar voor
alle toepassingen, onder een CC-BY licentie." Only the open RGB and infrared
services; "Landelijke Voorziening Beeldmateriaal (Gesloten)" is not open.

Verdict: cleared for tracing, crediting "Beeldmateriaal Nederland / PDOK".

## Launch floor

No bulk source cleared, so APP-1245 uses the **consent-only** floor: at least 10
clubs live, including every beta tester's home club, and
[APP-1251](https://linear.app/appelent/issue/APP-1251) shipped. If the NGF grants
bulk permission later, the floor becomes 30 clubs.
