/** Your biggest leak (APP-1288): the Stats card, its detail and the round line. */
export const leakEn = {
	cardTitle: "Your biggest leak",
	lastRounds: "Last {n} rounds",
	bestRounds: "Your 5 best rounds",
	per18: "Per 18-hole round.",
	markedShots: "Only rounds with marked shots ({n} of {total}).",
	cost: "Costs you about {x} strokes per round",
	noLeak: "No clear leak: your game is balanced",
	noLeakBody:
		"No category costs you more than half a stroke per round over your 5 best rounds.",
	cardSpoken:
		"Your biggest leak: {name}, {rate} per round, in your 5 best rounds {base}. Costs you about {x} strokes per round. Open details.",
	cardNoLeakSpoken:
		"Your biggest leak: no clear leak, your game is balanced. Open details.",
	detailTitle: "Biggest leak",
	detailSub: "Per 18-hole round, from your last {n} rounds.",
	tileLast: "Last {n}",
	tileBest: "Your 5 best",
	tileCost: "Cost per round",
	perRound: "Per round",
	axisStart: "{n} rounds ago",
	axisEnd: "Latest round",
	legendBest: "Your 5 best rounds (dot)",
	legendOther: "Other rounds",
	legendAverage: "Average {x}",
	legendBaseline: "Best 5: {x}",
	chartFooter:
		"– A round without {field} recorded doesn't count. 9-hole rounds count double so they compare with 18 holes.",
	chartSpoken:
		"{name} per round over your last {n} rounds. Average {x}. In your 5 best rounds {y}.",
	chartSkipped: {
		one: "{count} round without {field} doesn't count.",
		other: "{count} rounds without {field} don't count.",
	},
	holes: "Where it costs you most",
	holeTitle: "Hole {n} · {course}",
	holePlayed: {
		one: "Par {par} · played in {count} round",
		other: "Par {par} · played in {count} rounds",
	},
	categories: "All categories · strokes per round vs your 5 best",
	categoryRow: "{rate} per round · best 5: {base}",
	categoryRowMarked: "From {n} of {total} rounds · {rate} · best 5: {base}",
	categorySpoken:
		"{name}, {rate} per round, best 5 {base}, {gap} strokes per round",
	categoriesFooter:
		"Your 5 best rounds are the ones with the lowest differential in your last {n}. A category only counts rounds where you recorded it.",
	roundLine: "Biggest leak",
	roundLeakSub: "Your 5 best rounds: {base} per round",
	roundNoLeak: "None: balanced",
	roundNoLeakSub:
		"Nothing cost you half a stroke more than in your 5 best rounds.",
	roundSpoken:
		"Biggest leak this round: {count}. In your 5 best rounds {base} per round. Open details.",
	roundNoLeakSpoken:
		"Biggest leak this round: none, your game was balanced. Open details.",
	names: {
		threePutts: "3-putts",
		penalties: "Penalty strokes",
		doubleBogeyPar3: "Double bogey+ on par 3",
		doubleBogeyPar4: "Double bogey+ on par 4",
		doubleBogeyPar5: "Double bogey+ on par 5",
		greenInside100: "Missed green from inside 100 m",
		fairwayLeft: "Fairway missed left",
		fairwayRight: "Fairway missed right",
	},
	counts: {
		threePutts: { one: "{count} 3-putt", other: "{count} 3-putts" },
		penalties: {
			one: "{count} penalty stroke",
			other: "{count} penalty strokes",
		},
		doubleBogeyPar3: {
			one: "{count} × double bogey+",
			other: "{count} × double bogey+",
		},
		doubleBogeyPar4: {
			one: "{count} × double bogey+",
			other: "{count} × double bogey+",
		},
		doubleBogeyPar5: {
			one: "{count} × double bogey+",
			other: "{count} × double bogey+",
		},
		greenInside100: {
			one: "{count} green missed",
			other: "{count} greens missed",
		},
		fairwayLeft: { one: "{count} × left", other: "{count} × left" },
		fairwayRight: { one: "{count} × right", other: "{count} × right" },
	},
	/** What a round must have recorded for the category to count. */
	fields: {
		threePutts: "putts",
		penalties: "penalties",
		doubleBogeyPar3: "scores",
		doubleBogeyPar4: "scores",
		doubleBogeyPar5: "scores",
		greenInside100: "marked shots",
		fairwayLeft: "tee shots",
		fairwayRight: "tee shots",
	},
};

export const leakNl: typeof leakEn = {
	cardTitle: "Je grootste lek",
	lastRounds: "Laatste {n} rondes",
	bestRounds: "Je 5 beste rondes",
	per18: "Per ronde van 18 holes.",
	markedShots: "Alleen rondes met gemarkeerde slagen ({n} van {total}).",
	cost: "Kost je zo'n {x} slag per ronde",
	noLeak: "Geen duidelijk lek: je spel is in balans",
	noLeakBody:
		"Geen categorie kost je meer dan een halve slag per ronde dan in je 5 beste rondes.",
	cardSpoken:
		"Je grootste lek: {name}, {rate} per ronde, in je 5 beste rondes {base}. Kost je zo'n {x} slag per ronde. Open details.",
	cardNoLeakSpoken:
		"Je grootste lek: geen duidelijk lek, je spel is in balans. Open details.",
	detailTitle: "Grootste lek",
	detailSub: "Per ronde van 18 holes, uit je laatste {n} rondes.",
	tileLast: "Laatste {n}",
	tileBest: "Je 5 beste",
	tileCost: "Kost per ronde",
	perRound: "Per ronde",
	axisStart: "{n} rondes geleden",
	axisEnd: "Laatste ronde",
	legendBest: "Je 5 beste rondes (stip)",
	legendOther: "Andere rondes",
	legendAverage: "Gemiddeld {x}",
	legendBaseline: "Beste 5: {x}",
	chartFooter:
		"– Ronde zonder bijgehouden {field} telt niet mee. 9-holes rondes tellen dubbel, zodat ze met 18 holes te vergelijken zijn.",
	chartSpoken:
		"{name} per ronde over je laatste {n} rondes. Gemiddeld {x}. In je 5 beste rondes {y}.",
	chartSkipped: {
		one: "{count} ronde zonder {field} telt niet mee.",
		other: "{count} rondes zonder {field} tellen niet mee.",
	},
	holes: "Waar het je het meest kost",
	holeTitle: "Hole {n} · {course}",
	holePlayed: {
		one: "Par {par} · in {count} ronde gespeeld",
		other: "Par {par} · in {count} rondes gespeeld",
	},
	categories: "Alle categorieën · slagen per ronde t.o.v. je 5 beste",
	categoryRow: "{rate} per ronde · beste 5: {base}",
	categoryRowMarked: "Uit {n} van {total} rondes · {rate} · beste 5: {base}",
	categorySpoken:
		"{name}, {rate} per ronde, beste 5 {base}, {gap} slag per ronde",
	categoriesFooter:
		"Je 5 beste rondes zijn die met het laagste differential uit je laatste {n}. Een categorie telt alleen rondes waarin je dat bijhield.",
	roundLine: "Grootste lek",
	roundLeakSub: "Je 5 beste rondes: {base} per ronde",
	roundNoLeak: "Geen: in balans",
	roundNoLeakSub:
		"Niets kostte je een halve slag meer dan in je 5 beste rondes.",
	roundSpoken:
		"Grootste lek deze ronde: {count}. In je 5 beste rondes {base} per ronde. Open details.",
	roundNoLeakSpoken:
		"Grootste lek deze ronde: geen, je spel was in balans. Open details.",
	names: {
		threePutts: "Drie-putts",
		penalties: "Strafslagen",
		doubleBogeyPar3: "Dubbel bogey+ op par 3",
		doubleBogeyPar4: "Dubbel bogey+ op par 4",
		doubleBogeyPar5: "Dubbel bogey+ op par 5",
		greenInside100: "Green gemist van binnen 100 m",
		fairwayLeft: "Fairway gemist links",
		fairwayRight: "Fairway gemist rechts",
	},
	counts: {
		threePutts: { one: "{count} drie-putt", other: "{count} drie-putts" },
		penalties: { one: "{count} strafslag", other: "{count} strafslagen" },
		doubleBogeyPar3: {
			one: "{count} × dubbel bogey+",
			other: "{count} × dubbel bogey+",
		},
		doubleBogeyPar4: {
			one: "{count} × dubbel bogey+",
			other: "{count} × dubbel bogey+",
		},
		doubleBogeyPar5: {
			one: "{count} × dubbel bogey+",
			other: "{count} × dubbel bogey+",
		},
		greenInside100: {
			one: "{count} green gemist",
			other: "{count} greens gemist",
		},
		fairwayLeft: { one: "{count} × links", other: "{count} × links" },
		fairwayRight: { one: "{count} × rechts", other: "{count} × rechts" },
	},
	fields: {
		threePutts: "putts",
		penalties: "strafslagen",
		doubleBogeyPar3: "scores",
		doubleBogeyPar4: "scores",
		doubleBogeyPar5: "scores",
		greenInside100: "gemarkeerde slagen",
		fairwayLeft: "afslagen",
		fairwayRight: "afslagen",
	},
};
