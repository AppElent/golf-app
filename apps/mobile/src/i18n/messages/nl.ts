import { accountNl, authErrorsNl, resetPasswordNl } from "./account";
import { signInNl, signUpNl, verifyEmailNl } from "./auth";
import { commonNl, tabsNl } from "./common";
import { competitionsNl } from "./competitions";
import { completeNl } from "./complete";
import type { Messages } from "./en";
import { feedbackNl } from "./feedback";
import { formatsNl } from "./formats";
import { clubsNl, profileNl, roundsNl, statsNl } from "./history";
import { inviteNl } from "./invite";
import { leakNl } from "./leak";
import { liveShareNl } from "./live-share";
import { outboxNl } from "./outbox";
import { playNl } from "./play";
import { handicapTableNl, scorecardNl, scoreNl } from "./score";
import {
	coursesNl,
	firstRunNl,
	homeNl,
	setupNl,
	simulatorNl,
	suggestNl,
} from "./start";
import { whatsNewNl } from "./whats-new";

export const nl = {
	common: commonNl,
	tabs: tabsNl,
	signIn: signInNl,
	signUp: signUpNl,
	verifyEmail: verifyEmailNl,
	resetPassword: resetPasswordNl,
	authErrors: authErrorsNl,
	home: homeNl,
	firstRun: firstRunNl,
	courses: coursesNl,
	setup: setupNl,
	suggest: suggestNl,
	simulator: simulatorNl,
	play: playNl,
	score: scoreNl,
	scorecard: scorecardNl,
	formats: formatsNl,
	handicapTable: handicapTableNl,
	rounds: roundsNl,
	stats: statsNl,
	leak: leakNl,
	outbox: outboxNl,
	complete: completeNl,
	profile: profileNl,
	account: accountNl,
	clubs: clubsNl,
	feedback: feedbackNl,
	whatsNew: whatsNewNl,
	competitions: competitionsNl,
	invite: inviteNl,
	liveShare: liveShareNl,
} satisfies Messages;
