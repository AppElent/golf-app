/** Scoring without signal (APP-1244, `designs/play/offline-scoring_final.md`). */
export const outboxEn = {
	/** The notice in the hole title and the offline banner. */
	waiting: {
		one: "Offline · 1 hole waiting to sync",
		other: "Offline · {count} holes waiting to sync",
	},
	/** Something other than a hole (a marked shot, a hole change) waits. */
	waitingOther: "Offline · changes waiting to sync",
	/** Signal is back and the outbox is sending. */
	sending: {
		one: "1 hole waiting to sync",
		other: "{count} holes waiting to sync",
	},
	synced: "Synced",
	/** Beside a GPS notice in the hole title, which keeps its place (APP-2163). */
	count: { one: "1 hole", other: "{count} holes" },
	/** Under Save on the score sheet, offline only. */
	sheetHint: "Sends when you have signal.",
	conflict:
		"Hole {holes} was changed elsewhere. That score was kept, yours was not.",
	conflictMany:
		"Holes {holes} were changed elsewhere. Those scores were kept, yours were not.",
	/** A queued write for a round finished or deleted on another device. */
	refused: "Not saved: this round was finished or deleted elsewhere.",
	/** A queued write the server refused for another reason. */
	rejected: "A change made without signal could not be saved.",
	full: "Too many changes without signal. This one was not kept.",
	notKept: "This change could not be kept on the phone. Try again.",
	signOutFailed: "Could not sign out. Your waiting changes are kept.",
	/** The open-round card and round detail while the finish waits. */
	waitingBadge: "Waiting to sync",
	finishedWaiting: "Finished · sends when you have signal",
	signOutTitle: {
		one: "1 hole not sent yet",
		other: "{count} holes not sent yet",
	},
	signOutOtherTitle: "Changes not sent yet",
	signOutBody: "They are only on this phone. Signing out loses them.",
	discard: {
		one: "Discard 1 unsynced hole",
		other: "Discard {count} unsynced holes",
	},
	discardOther: "Discard unsynced changes",
	and: "and",
};

export const outboxNl: typeof outboxEn = {
	waiting: {
		one: "Offline · 1 hole wacht op sync",
		other: "Offline · {count} holes wachten op sync",
	},
	waitingOther: "Offline · wijzigingen wachten op sync",
	sending: {
		one: "1 hole wacht op sync",
		other: "{count} holes wachten op sync",
	},
	synced: "Gesynchroniseerd",
	count: { one: "1 hole", other: "{count} holes" },
	sheetHint: "Wordt verstuurd zodra je bereik hebt.",
	conflict:
		"Hole {holes} is elders aangepast. Die score is bewaard, de jouwe niet.",
	conflictMany:
		"Holes {holes} zijn elders aangepast. Die scores zijn bewaard, de jouwe niet.",
	refused: "Niet opgeslagen: deze ronde is elders afgerond of verwijderd.",
	rejected: "Een wijziging zonder bereik kon niet worden opgeslagen.",
	full: "Te veel wijzigingen zonder bereik. Deze is niet bewaard.",
	notKept:
		"Deze wijziging kon niet op de telefoon worden bewaard. Probeer het opnieuw.",
	signOutFailed: "Uitloggen lukte niet. Je wachtende wijzigingen zijn bewaard.",
	waitingBadge: "Wacht op sync",
	finishedWaiting: "Afgerond · wordt verstuurd zodra je bereik hebt",
	signOutTitle: {
		one: "1 hole nog niet verstuurd",
		other: "{count} holes nog niet verstuurd",
	},
	signOutOtherTitle: "Wijzigingen nog niet verstuurd",
	signOutBody:
		"Ze staan alleen op deze telefoon. Als je uitlogt, ben je ze kwijt.",
	discard: {
		one: "1 niet-verstuurde hole weggooien",
		other: "{count} niet-verstuurde holes weggooien",
	},
	discardOther: "Niet-verstuurde wijzigingen weggooien",
	and: "en",
};
