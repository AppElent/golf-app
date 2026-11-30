/** Rounds history, round detail, stats and profile. */
export const roundsEn = {
	title: "Rounds",
	empty: "No rounds yet",
	emptyHint: "Finished rounds show up here with their scorecard.",
	holes: "{n} holes",
	delete: "Delete round",
	deleteTitle: "Delete this round?",
	deleteMessage:
		"Its scores and marked shots are removed. This can't be undone.",
	deleteError: "Round not deleted. Check your connection and try again.",
	notFound: "This round no longer exists.",
	detailTitle: "Round",
	score: "Score",
	toPar: "To par",
	points: "Points",
	differential: "Differential",
	differentialNine: "Est. differential",
	putts: "Putts",
	fairways: "Fairways",
	greens: "Greens",
	inProgress: "In progress",
	net: "Net",
	recap: "How it went",
	bestHole: "Best hole",
	toughestHole: "Toughest hole",
	holeResult: "{result} on hole {hole}",
	eagle: "Eagle",
	birdie: "Birdie",
	par: "Par",
	markShort: {
		eagle: "Eagle+",
		birdie: "Birdie",
		par: "Par",
		bogey: "Bogey",
		double: "Double+",
	},
	share: "Share",
	shareFooter: "Scored with Fairway",
};

export const roundsNl: typeof roundsEn = {
	title: "Rondes",
	empty: "Nog geen rondes",
	emptyHint: "Afgeronde rondes verschijnen hier met hun scorekaart.",
	holes: "{n} holes",
	delete: "Ronde verwijderen",
	deleteTitle: "Deze ronde verwijderen?",
	deleteMessage:
		"De scores en gemarkeerde slagen worden verwijderd. Dit kan niet ongedaan worden.",
	deleteError:
		"Ronde niet verwijderd. Controleer je verbinding en probeer opnieuw.",
	notFound: "Deze ronde bestaat niet meer.",
	detailTitle: "Ronde",
	score: "Score",
	toPar: "T.o.v. par",
	points: "Punten",
	differential: "Differential",
	differentialNine: "Geschatte differential",
	putts: "Putts",
	fairways: "Fairways",
	greens: "Greens",
	inProgress: "Bezig",
	net: "Netto",
	recap: "Zo ging het",
	bestHole: "Beste hole",
	toughestHole: "Lastigste hole",
	holeResult: "{result} op hole {hole}",
	eagle: "Eagle",
	birdie: "Birdie",
	par: "Par",
	markShort: {
		eagle: "Eagle+",
		birdie: "Birdie",
		par: "Par",
		bogey: "Bogey",
		double: "Dubbel+",
	},
	share: "Delen",
	shareFooter: "Bijgehouden met Fairway",
};

export const statsEn = {
	title: "Stats",
	empty: "No stats yet",
	emptyHint: "Finish a round and your averages show up here.",
	wouldBe: "Would-be handicap",
	wouldBeHint: "From your last {count} rounds. Not an official index.",
	wouldBeNeeds: "Needs 3 finished rounds",
	averages: "Averages",
	/** Stats cover the latest finished rounds only (the WHS window). */
	averagesWindow: "Last {n} rounds",
	rounds: "Rounds",
	avgScore: "Score (18 holes)",
	avgToPar: "To par (18 holes)",
	avgScore9: "Score (9 holes)",
	avgToPar9: "To par (9 holes)",
	puttsPer18: "Putts per 18",
	fairways: "Fairways hit",
	fairwayMisses: "Missed: {left} left · {right} right",
	greens: "Greens in regulation",
	parTypes: "By par",
	parN: "Par {n}",
	distribution: "Scoring",
	eagle: "Eagle or better",
	birdie: "Birdies",
	par: "Pars",
	bogey: "Bogeys",
	double: "Double or worse",
	clubs: "Club distances",
	clubsHint: "Learned from shots you mark on the course.",
	noBag: "Set up your bag",
	noBagHint: "Add your clubs for distances and club suggestions on the course.",
	clubShots: { one: "{count} shot", other: "{count} shots" },
	typical: "Typically {low}–{high}",
	trend: "Would-be index after each round",
};

export const statsNl: typeof statsEn = {
	title: "Statistieken",
	empty: "Nog geen statistieken",
	emptyHint: "Rond een ronde af en je gemiddelden verschijnen hier.",
	wouldBe: "Indicatieve handicap",
	wouldBeHint: "Uit je laatste {count} rondes. Geen officiële handicap.",
	wouldBeNeeds: "Vanaf 3 afgeronde rondes",
	averages: "Gemiddelden",
	averagesWindow: "Laatste {n} rondes",
	rounds: "Rondes",
	avgScore: "Score (18 holes)",
	avgToPar: "T.o.v. par (18 holes)",
	avgScore9: "Score (9 holes)",
	avgToPar9: "T.o.v. par (9 holes)",
	puttsPer18: "Putts per 18",
	fairways: "Fairways geraakt",
	fairwayMisses: "Gemist: {left} links · {right} rechts",
	greens: "Greens in regulation",
	parTypes: "Per par",
	parN: "Par {n}",
	distribution: "Scores",
	eagle: "Eagle of beter",
	birdie: "Birdies",
	par: "Pars",
	bogey: "Bogeys",
	double: "Dubbel of slechter",
	clubs: "Clubafstanden",
	clubsHint: "Geleerd van slagen die je op de baan markeert.",
	noBag: "Stel je tas samen",
	noBagHint: "Voeg je clubs toe voor afstanden en clubadvies op de baan.",
	clubShots: { one: "{count} slag", other: "{count} slagen" },
	typical: "Meestal {low}–{high}",
	trend: "Indicatieve handicap na elke ronde",
};

export const profileEn = {
	title: "Profile",
	golf: "Golf",
	handicap: "Handicap index",
	handicapUnset: "Not set",
	handicapInvalid: "Enter an index between -10 and 54.",
	units: "Distances",
	meters: "Meters",
	yards: "Yards",
	homeCourse: "Home course",
	homeCourseNone: "None",
	clubs: "My bag",
	clubsCount: { one: "{count} club", other: "{count} clubs" },
	app: "App",
	appearance: "Appearance",
	appearanceSystem: "Auto",
	appearanceLight: "Light",
	appearanceDark: "Dark",
	language: "Language",
	locationLocked: "GPS while locked",
	locationLockedHint:
		"Keeps your position up to date during a round when the phone is locked: the Lock Screen shows the hole and the distances to the green, and they are ready the moment you look. Needs location access set to Always.",
	locationLockedDenied:
		"Allow location access 'Always' for Fairway in Settings to use this.",
	privacy: "Privacy policy",
	opensInBrowser: "Opens in the browser",
	browserFailed: "This page could not be opened. Try again in a moment.",
	report: "Report a problem",
	reportUnavailable:
		"Problem reports aren't available in this build yet. Please tell us at the club or by email.",
	handicapHint:
		"Your official WHS index, used for playing handicaps and Stableford points.",
	handicapPlaceholder: "18.4",
	account: "Account",
	signOut: "Sign out",
	exportData: "Export my data",
	exportError: "Export failed. Check your connection and try again.",
	deleteAccount: "Delete account",
	deleteIntro:
		"Gather, Foundry, Fairway and Arcade Club share one AppElent login. Choose what to delete.",
	deleteAppOnly: "Delete Fairway data only",
	deleteAppOnlyHint:
		"Your rounds, scores, shots, clubs, settings, course copies and suggestions are deleted, and you're signed out on this phone. Your AppElent login stays, so Gather, Foundry and Arcade Club keep working.",
	deleteWhole: "Delete my whole AppElent account",
	deleteWholeHint:
		"Also deletes your AppElent login and your data in Gather, Foundry, Fairway and Arcade Club. You can't sign in to any of them with it again.",
	deleteAppTitle: "Delete your Fairway data?",
	deleteAppMessage:
		"Your Fairway data is deleted and you're signed out here. Your login keeps working in the other AppElent apps. This can't be undone.",
	deleteAppConfirm: "Delete Fairway data",
	deleteWholeTitle: "Delete your whole AppElent account?",
	deleteWholeMessage:
		"Your AppElent login and your data in Gather, Foundry, Fairway and Arcade Club are deleted. This can't be undone.",
	deleteWholeConfirm: "Delete AppElent account",
	deleteAppDoneTitle: "Your Fairway data is deleted",
	deleteAppDoneMessage:
		"Your AppElent login still works in Gather, Foundry and Arcade Club. Signing in here again starts a fresh, empty Fairway profile.",
	deleteSignInTitle: "Sign in again to delete",
	deleteSignInMessage:
		"For your safety, deleting needs a sign-in from the last few minutes. Nothing was deleted. Sign out, sign in again, then delete.",
	deleteSignInConfirm: "Sign out",
	deleteCheckError:
		"Couldn't check your sign-in. Nothing was deleted. Check your connection and try again.",
	deleteFinishTitle: "Sign in again to finish",
	deleteFinishMessage:
		"Deleting your Fairway data already started, and nothing more was deleted. Sign out, sign in again, then delete again to finish.",
	deleteFinishCheckError:
		"Couldn't check your sign-in. Deleting your Fairway data already started, and nothing more was deleted. Check your connection and try again to finish.",
	deleteChangedError:
		"Another account is signed in now, so nothing more was deleted. Don't delete again unless you mean that account.",
	deleteError:
		"Couldn't finish deleting your Fairway data. Your login wasn't touched. Check your connection and try again.",
	deleteSignOutError:
		"Your Fairway data is deleted, but signing out failed. Sign out to finish.",
	deleteLoginError:
		"Your Fairway data is deleted, but your AppElent login isn't. Try again to finish.",
	saveError: "Not saved. Check your connection and try again.",
	version: "Version {v}",
	noUpdate: "no update",
};

export const profileNl: typeof profileEn = {
	title: "Profiel",
	golf: "Golf",
	handicap: "Handicap",
	handicapUnset: "Niet ingesteld",
	handicapInvalid: "Vul een handicap in tussen -10 en 54.",
	units: "Afstanden",
	meters: "Meters",
	yards: "Yards",
	homeCourse: "Thuisbaan",
	homeCourseNone: "Geen",
	clubs: "Mijn tas",
	clubsCount: { one: "{count} club", other: "{count} clubs" },
	app: "App",
	appearance: "Weergave",
	appearanceSystem: "Auto",
	appearanceLight: "Licht",
	appearanceDark: "Donker",
	language: "Taal",
	locationLocked: "GPS bij vergrendeld scherm",
	locationLockedHint:
		"Houdt je positie bij tijdens een ronde als je telefoon vergrendeld is: het toegangsscherm toont de hole en de afstanden tot de green, en ze staan meteen klaar. Vereist locatietoegang 'Altijd'.",
	locationLockedDenied:
		"Sta locatietoegang 'Altijd' toe voor Fairway in Instellingen om dit te gebruiken.",
	privacy: "Privacybeleid",
	opensInBrowser: "Opent in de browser",
	browserFailed: "Deze pagina kon niet worden geopend. Probeer het zo opnieuw.",
	report: "Probleem melden",
	reportUnavailable:
		"Problemen melden kan nog niet in deze versie. Laat het ons weten via de club of per e-mail.",
	handicapHint:
		"Je officiële WHS-handicap, gebruikt voor speelhandicaps en Stablefordpunten.",
	handicapPlaceholder: "18,4",
	account: "Account",
	signOut: "Uitloggen",
	exportData: "Mijn gegevens exporteren",
	exportError:
		"Exporteren mislukt. Controleer je verbinding en probeer opnieuw.",
	deleteAccount: "Account verwijderen",
	deleteIntro:
		"Gather, Foundry, Fairway en Arcade Club delen één AppElent-login. Kies wat je wilt verwijderen.",
	deleteAppOnly: "Alleen Fairway-gegevens verwijderen",
	deleteAppOnlyHint:
		"Je rondes, scores, slagen, clubs, instellingen, baankopieën en suggesties worden verwijderd en je wordt op deze telefoon uitgelogd. Je AppElent-login blijft, dus Gather, Foundry en Arcade Club blijven werken.",
	deleteWhole: "Mijn hele AppElent-account verwijderen",
	deleteWholeHint:
		"Verwijdert ook je AppElent-login en je gegevens in Gather, Foundry, Fairway en Arcade Club. Je kunt daarna bij geen van deze apps meer inloggen met deze login.",
	deleteAppTitle: "Je Fairway-gegevens verwijderen?",
	deleteAppMessage:
		"Je Fairway-gegevens worden verwijderd en je wordt hier uitgelogd. Je login blijft werken in de andere AppElent-apps. Dit kan niet ongedaan worden.",
	deleteAppConfirm: "Fairway-gegevens verwijderen",
	deleteWholeTitle: "Je hele AppElent-account verwijderen?",
	deleteWholeMessage:
		"Je AppElent-login en je gegevens in Gather, Foundry, Fairway en Arcade Club worden verwijderd. Dit kan niet ongedaan worden.",
	deleteWholeConfirm: "AppElent-account verwijderen",
	deleteAppDoneTitle: "Je Fairway-gegevens zijn verwijderd",
	deleteAppDoneMessage:
		"Je AppElent-login werkt nog in Gather, Foundry en Arcade Club. Log je hier opnieuw in, dan begin je met een nieuw, leeg Fairway-profiel.",
	deleteSignInTitle: "Log opnieuw in om te verwijderen",
	deleteSignInMessage:
		"Voor je veiligheid moet je de afgelopen minuten zijn ingelogd om te verwijderen. Er is niets verwijderd. Log uit, log opnieuw in en verwijder dan.",
	deleteSignInConfirm: "Uitloggen",
	deleteCheckError:
		"We konden niet controleren wanneer je bent ingelogd. Er is niets verwijderd. Controleer je verbinding en probeer opnieuw.",
	deleteFinishTitle: "Log opnieuw in om af te ronden",
	deleteFinishMessage:
		"Het verwijderen van je Fairway-gegevens is al begonnen; er is niets meer verwijderd. Log uit, log opnieuw in en verwijder nog een keer om het af te ronden.",
	deleteFinishCheckError:
		"We konden niet controleren wanneer je bent ingelogd. Het verwijderen van je Fairway-gegevens is al begonnen; er is niets meer verwijderd. Controleer je verbinding en probeer opnieuw om het af te ronden.",
	deleteChangedError:
		"Er is nu een ander account ingelogd, dus er is niets meer verwijderd. Verwijder niet opnieuw, tenzij je dat account bedoelt.",
	deleteError:
		"Je Fairway-gegevens zijn niet helemaal verwijderd. Je login is niet aangeraakt. Controleer je verbinding en probeer opnieuw.",
	deleteSignOutError:
		"Je Fairway-gegevens zijn verwijderd, maar uitloggen is mislukt. Log uit om het af te ronden.",
	deleteLoginError:
		"Je Fairway-gegevens zijn verwijderd, maar je AppElent-login niet. Probeer opnieuw om het af te ronden.",
	saveError: "Niet opgeslagen. Controleer je verbinding en probeer opnieuw.",
	version: "Versie {v}",
	noUpdate: "geen update",
};

export const clubsEn = {
	title: "My bag",
	empty: "No clubs yet",
	emptyHint:
		"Add your clubs and carry distances for club suggestions on the course.",
	add: "Add club",
	edit: "Edit club",
	name: "Name",
	namePlaceholder: "7 iron",
	carry: "Carry",
	nameRequired: "Give the club a name.",
	carryInvalid: "Enter a carry between 1 and 400.",
	delete: "Delete",
	deleteTitle: "Delete {name}?",
	moveUp: "Move up",
	moveDown: "Move down",
	saveError: "Club not saved. Check your connection and try again.",
	learned:
		"Your {median} m from {count} marked shots, typically {low}–{high} m. On the course Fairway uses it once a club has 3 shots.",
	useLearned: "Use {median} m",
	standardBag: "Start with a standard bag",
	standardBagHint:
		"Adds the clubs your bag lacks, with typical carries. Edit or delete them any time.",
};

export const clubsNl: typeof clubsEn = {
	title: "Mijn tas",
	empty: "Nog geen clubs",
	emptyHint: "Voeg je clubs en carry-afstanden toe voor clubadvies op de baan.",
	add: "Club toevoegen",
	edit: "Club bewerken",
	name: "Naam",
	namePlaceholder: "Ijzer 7",
	carry: "Carry",
	nameRequired: "Geef de club een naam.",
	carryInvalid: "Vul een carry in tussen 1 en 400.",
	delete: "Verwijderen",
	deleteTitle: "{name} verwijderen?",
	moveUp: "Omhoog",
	moveDown: "Omlaag",
	saveError:
		"Club niet opgeslagen. Controleer je verbinding en probeer opnieuw.",
	learned:
		"Jouw {median} m uit {count} gemarkeerde slagen, meestal {low}–{high} m. Op de baan gebruikt Fairway die zodra een club 3 slagen heeft.",
	useLearned: "Gebruik {median} m",
	standardBag: "Begin met een standaardtas",
	standardBagHint:
		"Voegt de clubs toe die je tas mist, met gangbare carry's. Je kunt ze altijd aanpassen of verwijderen.",
};
