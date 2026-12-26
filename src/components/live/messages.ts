import { useEffect, useSyncExternalStore } from "react";

/**
 * Copy of the public live scoring pages (APP-1731), in the browser's
 * language: Dutch when the browser prefers it, English otherwise. The rest of
 * the web stays English (CODING_STANDARDS.md, i18n); these pages are opened by
 * golfers without the app, so they follow the visitor.
 */

export type LiveLocale = "en" | "nl";

const en = {
	appName: "Fairway",
	live: "Live",
	final: "Final",
	offline: "No connection",
	offlineBoard: "No connection. The last standing stays on screen.",
	loading: "Loading…",
	stableford: "Stableford",
	stroke: "Strokeplay",
	net: "net",
	gross: "gross",
	codeTitle: "Follow a competition",
	codeHelp: "Type the 6-character code from the organiser.",
	codeLabel: "Code",
	open: "Open",
	codeInvalid: "A code has 6 letters and digits.",
	notFoundTitle: "This competition does not exist",
	notFoundBody: "Check the code, or ask the organiser for a new link.",
	position: "#",
	player: "Player",
	holes: "Holes",
	thru: "Thru",
	vsHandicap: "Hcp ±",
	points: "Points",
	strokes: "Strokes",
	finished: "Done",
	flight: "Flight",
	hcp: "hcp",
	noPlayersTitle: "Nobody has signed up yet",
	noPlayersBody: "One player per flight keeps the score.",
	registerFlight: "Sign up my flight",
	registerOther: "Sign up another flight",
	continueFlight: (flight: number, hole: string) =>
		`Continue with flight ${flight} · hole ${hole}`,
	finishedNote: "The organiser has finished the competition.",
	signupClosedTitle: "Sign-up is closed",
	signupClosedBody:
		"The organiser no longer takes new flights. You can still follow the standing.",
	toBoard: "To the leaderboard",
	viewBoard: "View leaderboard",
	playerName: "Name",
	handicapIndex: "Handicap index",
	handicapOptional: "Optional",
	tee: "Tee",
	addPlayer: "Add player",
	removePlayer: (name: string) => `Remove ${name || "player"}`,
	startHole: "Start hole",
	hole: (n: string) => `Hole ${n}`,
	registerNote:
		"No handicap? Leave it empty and the gross score counts. Everyone with the code sees names, handicaps and scores.",
	register: "Sign up flight",
	registering: "Signing up…",
	nameRequired: "Every player needs a name.",
	leaveSignUpTitle: "Leave without signing up?",
	leaveSignUpMessage: "The players you entered are lost.",
	leaveCardTitle: "Leave without saving this hole?",
	leaveCardMessage: "The strokes you changed here are not saved.",
	leave: "Leave",
	stay: "Stay",
	handicapInvalid: "Type an index like 18.4, or leave it empty.",
	otherDeviceTitle: "This card belongs to another device",
	otherDeviceBody:
		"Ask the organiser to send your flight's score link again. It brings you back here.",
	parSi: (par: number, si: number) => `Par ${par} · stroke index ${si}`,
	prevHole: "Previous hole",
	nextHole: "Next hole",
	holeFilled: (n: string) => `Hole ${n}, filled in`,
	fewer: (name: string) => `Fewer strokes for ${name}`,
	more: (name: string) => `More strokes for ${name}`,
	pickedUp: "Picked up",
	enterStrokes: "Enter strokes after all",
	received: (n: number) =>
		n === 1 ? "1 stroke received" : `${n} strokes received`,
	pointsShort: (n: number) => (n === 1 ? "1 point" : `${n} points`),
	saveNext: (n: string) => `Save and go to hole ${n}`,
	saveBoard: "Save and view leaderboard",
	unsent: (n: number) =>
		n === 1
			? "1 hole not sent yet. Keep this page open."
			: `${n} holes not sent yet. Keep this page open.`,
	allSent: "Everything is on the leaderboard.",
	saveFailed: (n: string) =>
		`Hole ${n} was not saved. Your input is still here.`,
	retry: "Try again",
	leaveWarning: "Some holes have not been sent yet.",
	round: {
		title: "Live round",
		stoppedTitle: "This round is no longer shared",
		stoppedBody:
			"The player stopped sharing it, or deleted the round. Ask them for a new link.",
		unnamed: (n: number) => `Player ${n}`,
		formats: {
			stroke: "Strokeplay",
			stableford: "Stableford",
			match: "Match play",
			skins: "Skins",
			sixes: "Sixes",
			scramble: "Scramble",
		},
		nowOn: "Now on",
		hole: (n: string) => `Hole ${n}`,
		par: (par: number) => `Par ${par}`,
		si: (si: number) => `SI ${si}`,
		standings: "Standings",
		scorecard: "Scorecard",
		total: "Total",
		out: "Out",
		in: "In",
		picked: "Picked up",
		noScoresYet: "No scores yet. They appear here as soon as they are saved.",
		allSquare: "All square",
		up: (leader: string, up: number) => `${leader} ${up} up`,
		won: (winner: string, up: number, left: number) =>
			`${winner} wins ${left > 0 ? `${up}&${left}` : `${up} up`}`,
		halved: "Match halved",
		toPlay: (n: number) => (n === 1 ? "1 to play" : `${n} to play`),
		carried: (n: number) => (n === 1 ? "1 skin carried" : `${n} skins carried`),
		skins: (n: number) => (n === 1 ? "1 skin" : `${n} skins`),
		readOnly: "Read-only · updates live",
	},
	errors: {
		notFound: "This competition does not exist.",
		signupClosed: "Sign-up is closed.",
		busy: "Many flights are signing up. Try again in 10 seconds.",
		full: "This competition is full.",
		finished: "The organiser has finished the competition.",
		wrongKey: "This card belongs to another device.",
		invalid: "Check what you typed.",
		unknown: "Something went wrong. Try again.",
	},
};

export type LiveText = typeof en;

const nl: LiveText = {
	appName: "Fairway",
	live: "Live",
	final: "Eindstand",
	offline: "Geen verbinding",
	offlineBoard: "Geen verbinding. De laatste stand blijft staan.",
	loading: "Laden…",
	stableford: "Stableford",
	stroke: "Strokeplay",
	net: "netto",
	gross: "bruto",
	codeTitle: "Volg een wedstrijd",
	codeHelp: "Typ de code van 6 tekens van de organisator.",
	codeLabel: "Code",
	open: "Openen",
	codeInvalid: "Een code heeft 6 letters en cijfers.",
	notFoundTitle: "Deze wedstrijd bestaat niet",
	notFoundBody:
		"Controleer de code of vraag de organisator om een nieuwe link.",
	position: "#",
	player: "Speler",
	holes: "Holes",
	thru: "Holes",
	vsHandicap: "Hcp ±",
	points: "Punten",
	strokes: "Slagen",
	finished: "Klaar",
	flight: "Flight",
	hcp: "hcp",
	noPlayersTitle: "Nog niemand aangemeld",
	noPlayersBody: "Eén speler per flight houdt de score bij.",
	registerFlight: "Mijn flight aanmelden",
	registerOther: "Andere flight aanmelden",
	continueFlight: (flight, hole) =>
		`Verder met flight ${flight} · hole ${hole}`,
	finishedNote: "De organisator heeft de wedstrijd afgerond.",
	signupClosedTitle: "Aanmelden is gesloten",
	signupClosedBody:
		"De organisator neemt geen nieuwe flights meer aan. Je kunt de stand wel volgen.",
	toBoard: "Naar het scorebord",
	viewBoard: "Scorebord bekijken",
	playerName: "Naam",
	handicapIndex: "Handicap",
	handicapOptional: "Optioneel",
	tee: "Tee",
	addPlayer: "Speler toevoegen",
	removePlayer: (name) => `${name || "Speler"} verwijderen`,
	startHole: "Starthole",
	hole: (n) => `Hole ${n}`,
	registerNote:
		"Geen handicap? Laat het veld leeg, dan telt de brutoscore. Iedereen met de code ziet de namen, handicaps en scores.",
	register: "Flight aanmelden",
	registering: "Aanmelden…",
	nameRequired: "Elke speler heeft een naam nodig.",
	leaveSignUpTitle: "Weggaan zonder aan te melden?",
	leaveSignUpMessage: "De spelers die je invulde gaan verloren.",
	leaveCardTitle: "Weggaan zonder deze hole op te slaan?",
	leaveCardMessage: "De slagen die je hier wijzigde zijn niet opgeslagen.",
	leave: "Weggaan",
	stay: "Blijven",
	handicapInvalid: "Typ een handicap zoals 18,4, of laat het leeg.",
	otherDeviceTitle: "Deze kaart hoort bij een ander toestel",
	otherDeviceBody:
		"Vraag de organisator om de scorelink van je flight. Daarmee ga je hier verder.",
	parSi: (par, si) => `Par ${par} · stroke index ${si}`,
	prevHole: "Vorige hole",
	nextHole: "Volgende hole",
	holeFilled: (n) => `Hole ${n}, ingevuld`,
	fewer: (name) => `Minder slagen voor ${name}`,
	more: (name) => `Meer slagen voor ${name}`,
	pickedUp: "Opgepakt",
	enterStrokes: "Toch slagen invullen",
	received: (n) => (n === 1 ? "1 slag mee" : `${n} slagen mee`),
	pointsShort: (n) => (n === 1 ? "1 punt" : `${n} punten`),
	saveNext: (n) => `Opslaan en naar hole ${n}`,
	saveBoard: "Opslaan en scorebord bekijken",
	unsent: (n) =>
		n === 1
			? "1 hole nog niet verzonden. Houd deze pagina open."
			: `${n} holes nog niet verzonden. Houd deze pagina open.`,
	allSent: "Alles staat op het scorebord.",
	saveFailed: (n) => `Hole ${n} is niet opgeslagen. Je invoer staat er nog.`,
	retry: "Opnieuw proberen",
	leaveWarning: "Er zijn nog holes niet verzonden.",
	round: {
		title: "Live ronde",
		stoppedTitle: "Deze ronde wordt niet meer gedeeld",
		stoppedBody:
			"De speler is gestopt met delen of heeft de ronde verwijderd. Vraag om een nieuwe link.",
		unnamed: (n: number) => `Speler ${n}`,
		formats: {
			stroke: "Strokeplay",
			stableford: "Stableford",
			match: "Matchplay",
			skins: "Skins",
			sixes: "Sixes",
			scramble: "Scramble",
		},
		nowOn: "Nu op",
		hole: (n: string) => `Hole ${n}`,
		par: (par: number) => `Par ${par}`,
		si: (si: number) => `SI ${si}`,
		standings: "Stand",
		scorecard: "Scorekaart",
		total: "Totaal",
		out: "Uit",
		in: "In",
		picked: "Opgeraapt",
		noScoresYet:
			"Nog geen scores. Ze verschijnen hier zodra ze zijn opgeslagen.",
		allSquare: "All square",
		up: (leader: string, up: number) => `${leader} ${up} up`,
		won: (winner: string, up: number, left: number) =>
			`${winner} wint ${left > 0 ? `${up}&${left}` : `${up} up`}`,
		halved: "Match gelijk geëindigd",
		toPlay: (n: number) => `nog ${n} te spelen`,
		carried: (n: number) =>
			n === 1 ? "1 skin doorgeschoven" : `${n} skins doorgeschoven`,
		skins: (n: number) => (n === 1 ? "1 skin" : `${n} skins`),
		readOnly: "Alleen lezen · live bijgewerkt",
	},
	errors: {
		notFound: "Deze wedstrijd bestaat niet.",
		signupClosed: "Aanmelden is gesloten.",
		busy: "Veel flights melden zich tegelijk aan. Probeer het over 10 seconden opnieuw.",
		full: "Deze wedstrijd is vol.",
		finished: "De organisator heeft de wedstrijd afgerond.",
		wrongKey: "Deze kaart hoort bij een ander toestel.",
		invalid: "Controleer wat je hebt ingevuld.",
		unknown: "Er ging iets mis. Probeer het opnieuw.",
	},
};

export function localeFrom(languages: readonly string[]): LiveLocale {
	for (const lang of languages) {
		const base = lang.toLowerCase().split("-")[0];
		if (base === "nl") return "nl";
		if (base === "en") return "en";
	}
	return "en";
}

const subscribe = (notify: () => void) => {
	window.addEventListener("languagechange", notify);
	return () => window.removeEventListener("languagechange", notify);
};

/** The visitor's locale; English while rendering on the server. */
export function useLiveLocale(): LiveLocale {
	return useSyncExternalStore(
		subscribe,
		() => localeFrom(navigator.languages ?? [navigator.language]),
		() => "en",
	);
}

export function liveText(locale: LiveLocale): LiveText {
	return locale === "nl" ? nl : en;
}

export function useLiveText(): { t: LiveText; locale: LiveLocale } {
	const locale = useLiveLocale();
	// The shell renders lang="en"; a Dutch page says so to screen readers.
	useEffect(() => {
		const previous = document.documentElement.lang;
		document.documentElement.lang = locale;
		return () => {
			document.documentElement.lang = previous;
		};
	}, [locale]);
	return { t: liveText(locale), locale };
}

/** A Convex refusal's code as copy. */
export function errorText(t: LiveText, error: unknown): string {
	const data = (error as { data?: { code?: string } } | null)?.data;
	const code = data?.code as keyof LiveText["errors"] | undefined;
	return code && code in t.errors ? t.errors[code] : t.errors.unknown;
}

/** "18,4" in Dutch, "18.4" in English; "+1,2" for a plus handicap. */
export function formatIndex(value: number, locale: LiveLocale): string {
	const text = value < 0 ? `+${Math.abs(value).toFixed(1)}` : value.toFixed(1);
	return locale === "nl" ? text.replace(".", ",") : text;
}

/** "za 19 dec" / "Sat 19 Dec" from a moment, in the visitor's timezone. */
export function formatMoment(ms: number, locale: LiveLocale): string {
	return new Intl.DateTimeFormat(locale === "nl" ? "nl-NL" : "en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
	}).format(new Date(ms));
}

/** "za 19 dec" / "Sat 19 Dec" from YYYY-MM-DD, without a timezone shift. */
export function formatDay(date: string, locale: LiveLocale): string {
	const [y, m, d] = date.split("-").map(Number);
	return new Intl.DateTimeFormat(locale === "nl" ? "nl-NL" : "en-GB", {
		weekday: "short",
		day: "numeric",
		month: "short",
		timeZone: "UTC",
	}).format(new Date(Date.UTC(y, m - 1, d)));
}
