/** The score sheet, the scorecard and the handicap table. */
export const scoreEn = {
	title: "Hole {n}",
	strokes: "Strokes",
	putts: "Putts",
	penalties: "Penalties",
	bunker: "Bunker",
	yes: "Yes",
	no: "No",
	teeShot: "Tee shot",
	teeShots: { left: "Left", fairway: "Fairway", right: "Right" },
	teeClub: "Tee club",
	noClub: "No club",
	flight: "Flight",
	results: {
		albatross: "Albatross",
		eagle: "Eagle",
		birdie: "Birdie",
		par: "Par",
		bogey: "Bogey",
		double: "Double bogey",
		triple: "Triple bogey",
	},
	points: "{n} pt",
	net: "net {n}",
	/** Handicap strokes on this hole: "+1 stroke". */
	strokesReceived: {
		one: "{sign}{count} stroke",
		other: "{sign}{count} strokes",
	},
	more: "More",
	otherFor: "Other score or picked up for {name}",
	pickedUp: "Picked up",
	undoPickedUp: "Not picked up",
	pickedUpHint: "Long press: picked up, no score on this hole",
	clearHint: "Tap again to clear the score",
	save: "Save",
	saving: "Saving…",
	saveError: "Score not saved. Check your connection and try again.",
	strokesFor: "Strokes for {name}",
	noRound: "This round has finished.",
};

export const scorecardEn = {
	title: "Scorecard",
	hole: "Hole",
	par: "Par",
	out: "Out",
	in: "In",
	total: "Total",
	points: "{n} pts",
	finish: "Finish round",
	finishTitle: "Finish this round?",
	finishMessage: "Totals and your handicap differential are stored.",
	finishPlainMessage: "Totals are stored.",
	finishSimulationMessage: "This ends the simulation. Nothing is saved.",
	finishSimulationMissing: {
		one: "{count} hole has no score.",
		other: "{count} holes have no score.",
	},
	/** The finish button and confirm label when some holes are not complete. */
	finishWith: {
		one: "Finish with {count} hole",
		other: "Finish with {count} holes",
	},
	finishEarlyTitle: "Finish with {n} of {total} holes?",
	finishEarlyMessage:
		"The other holes count as not played. Your differential fills them with your expected score.",
	finishTooShort:
		"Under 9 holes the round is saved, but it doesn't count toward your handicap.",
	finishEarlyPlain: "The other holes count as not played.",
	finishTeamMessage:
		"Totals are stored. A scramble doesn't count toward your handicap or stats.",
	finishEarlyTeamMessage:
		"The other holes count as not played. A scramble doesn't count toward your handicap or stats.",
	finishError: "Could not finish the round. Check your connection.",
	abandon: "Discard round",
	abandonTitle: "Discard this round?",
	abandonMessage: {
		one: "Deletes {count} scored hole.",
		other: "Deletes {count} scored holes.",
	},
	abandonNothing: "No holes are scored yet.",
	abandonError: "Could not discard the round. Check your connection.",
	editHole: "Edit hole {n}",
	missing: "{name}: no score",
	/** The line above a nine at the large text sizes: "Out · par 36". */
	nineLine: "{nine} · par {par}",
	/** The Total column when Out and In are on the same row (landscape). */
	totalShort: "Tot",
	/** The stat rows' names, in a column 42 pt wide. */
	stats: {
		toPar: "+/−",
		putts: "Putts",
		fairway: "FIR",
		green: "GIR",
		bunker: "Sand",
		penalties: "Pen.",
	},
	/** VoiceOver, one side's nine: "Eric, Out 44: hole 1: 5 strokes, 2 putts; hole 2: 6 strokes". */
	rowSpoken: "{name}, {nine}: {holes}",
	holeSpoken: "hole {n}: {score}",
	strokesSpoken: { one: "{count} stroke", other: "{count} strokes" },
	statsSpoken: {
		running: {
			even: "even overall",
			over: "{count} over overall",
			under: "{count} under overall",
		},
		putts: { one: "{count} putt", other: "{count} putts" },
		fairway: {
			hit: "fairway hit",
			left: "fairway missed left",
			right: "fairway missed right",
			miss: "fairway missed",
		},
		green: { hit: "green in regulation", miss: "green missed" },
		bunker: "in a bunker",
		penalties: { one: "{count} penalty", other: "{count} penalties" },
	},
	pickedUp: "picked up",
	notPlayed: "not played",
};

export const handicapTableEn = {
	title: "Strokes per hole",
	subtitle: "Tee {tee} · {count} holes",
	strokeIndex: "HCP",
	strokes: { one: "{count} stroke", other: "{count} strokes" },
	givesBack: {
		one: "gives {count} stroke back",
		other: "gives {count} strokes back",
	},
	footer:
		"● = one extra stroke on that hole. Stableford and net scores use this.",
	noStrokeIndexes: "This course has no stroke index per hole.",
};

export const scoreNl: typeof scoreEn = {
	title: "Hole {n}",
	strokes: "Slagen",
	putts: "Putts",
	penalties: "Straf",
	bunker: "Bunker",
	yes: "Ja",
	no: "Nee",
	teeShot: "Afslag",
	teeShots: { left: "Links", fairway: "Fairway", right: "Rechts" },
	teeClub: "Club bij afslag",
	noClub: "Geen club",
	flight: "Flight",
	results: {
		albatross: "Albatros",
		eagle: "Eagle",
		birdie: "Birdie",
		par: "Par",
		bogey: "Bogey",
		double: "Dubbel bogey",
		triple: "Tripel bogey",
	},
	points: "{n} pt",
	net: "netto {n}",
	strokesReceived: { one: "{sign}{count} slag", other: "{sign}{count} slagen" },
	more: "Meer",
	otherFor: "Andere score of opgeraapt voor {name}",
	pickedUp: "Opgeraapt",
	undoPickedUp: "Niet opgeraapt",
	pickedUpHint: "Lang indrukken: opgeraapt, geen score op deze hole",
	clearHint: "Tik nogmaals om de score te wissen",
	save: "Opslaan",
	saving: "Opslaan…",
	saveError:
		"Score niet opgeslagen. Controleer je verbinding en probeer opnieuw.",
	strokesFor: "Slagen voor {name}",
	noRound: "Deze ronde is afgelopen.",
};

export const scorecardNl: typeof scorecardEn = {
	title: "Scorekaart",
	hole: "Hole",
	par: "Par",
	out: "Uit",
	in: "In",
	total: "Totaal",
	points: "{n} ptn",
	finish: "Ronde afronden",
	finishTitle: "Deze ronde afronden?",
	finishMessage: "Totalen en je handicapdifferential worden opgeslagen.",
	finishPlainMessage: "De totalen worden opgeslagen.",
	finishSimulationMessage:
		"Hiermee stopt de simulatie. Er wordt niets opgeslagen.",
	finishSimulationMissing: {
		one: "{count} hole heeft geen score.",
		other: "{count} holes hebben geen score.",
	},
	finishWith: {
		one: "Afronden met {count} hole",
		other: "Afronden met {count} holes",
	},
	finishEarlyTitle: "Afronden met {n} van {total} holes?",
	finishEarlyMessage:
		"De andere holes tellen als niet gespeeld. Je differential vult ze aan met je verwachte score.",
	finishTooShort:
		"Onder de 9 holes wordt de ronde bewaard, maar telt hij niet mee voor je handicap.",
	finishEarlyPlain: "De andere holes tellen als niet gespeeld.",
	finishTeamMessage:
		"De totalen worden opgeslagen. Een scramble telt niet mee voor je handicap en statistieken.",
	finishEarlyTeamMessage:
		"De andere holes tellen als niet gespeeld. Een scramble telt niet mee voor je handicap en statistieken.",
	finishError: "Ronde afronden mislukt. Controleer je verbinding.",
	abandon: "Ronde verwijderen",
	abandonTitle: "Deze ronde verwijderen?",
	abandonMessage: {
		one: "Verwijdert {count} gescoorde hole.",
		other: "Verwijdert {count} gescoorde holes.",
	},
	abandonNothing: "Er is nog geen hole gescoord.",
	abandonError: "Ronde verwijderen mislukt. Controleer je verbinding.",
	editHole: "Hole {n} bewerken",
	missing: "{name}: geen score",
	nineLine: "{nine} · par {par}",
	totalShort: "Tot",
	stats: {
		toPar: "+/−",
		putts: "Putts",
		fairway: "FW",
		green: "GIR",
		bunker: "Bunker",
		penalties: "Straf",
	},
	rowSpoken: "{name}, {nine}: {holes}",
	holeSpoken: "hole {n}: {score}",
	strokesSpoken: { one: "{count} slag", other: "{count} slagen" },
	statsSpoken: {
		running: {
			even: "totaal gelijk",
			over: "totaal {count} boven",
			under: "totaal {count} onder",
		},
		putts: { one: "{count} putt", other: "{count} putts" },
		fairway: {
			hit: "fairway geraakt",
			left: "fairway links gemist",
			right: "fairway rechts gemist",
			miss: "fairway gemist",
		},
		green: { hit: "green in regulation", miss: "green gemist" },
		bunker: "in een bunker",
		penalties: { one: "{count} strafslag", other: "{count} strafslagen" },
	},
	pickedUp: "opgeraapt",
	notPlayed: "niet gespeeld",
};

export const handicapTableNl: typeof handicapTableEn = {
	title: "Slagen per hole",
	subtitle: "Tee {tee} · {count} holes",
	strokeIndex: "HCP",
	strokes: { one: "{count} slag", other: "{count} slagen" },
	givesBack: {
		one: "geeft {count} slag terug",
		other: "geeft {count} slagen terug",
	},
	footer:
		"● = één slag extra op die hole. Stableford en netto scores rekenen hiermee.",
	noStrokeIndexes: "Deze baan heeft geen handicapvolgorde per hole.",
};
