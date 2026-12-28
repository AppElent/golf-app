/**
 * The phone's words, in the source language. Dutch follows in `nl.ts`, typed
 * `satisfies Messages`, so a key added here without a Dutch counterpart fails
 * `pnpm --filter @fairway/mobile typecheck`.
 */
import { accountEn, authErrorsEn, resetPasswordEn } from "./account";
import { signInEn, signUpEn, verifyEmailEn } from "./auth";
import { commonEn, tabsEn } from "./common";
import { competitionsEn } from "./competitions";
import { completeEn } from "./complete";
import { feedbackEn } from "./feedback";
import { formatsEn } from "./formats";
import { clubsEn, profileEn, roundsEn, statsEn } from "./history";
import { inviteEn } from "./invite";
import { leakEn } from "./leak";
import { liveShareEn } from "./live-share";
import { outboxEn } from "./outbox";
import { playEn } from "./play";
import { handicapTableEn, scorecardEn, scoreEn } from "./score";
import {
	coursesEn,
	firstRunEn,
	homeEn,
	setupEn,
	simulatorEn,
	suggestEn,
} from "./start";
import { whatsNewEn } from "./whats-new";

export const en = {
	common: commonEn,
	tabs: tabsEn,
	signIn: signInEn,
	signUp: signUpEn,
	verifyEmail: verifyEmailEn,
	resetPassword: resetPasswordEn,
	authErrors: authErrorsEn,
	home: homeEn,
	firstRun: firstRunEn,
	courses: coursesEn,
	setup: setupEn,
	suggest: suggestEn,
	simulator: simulatorEn,
	play: playEn,
	score: scoreEn,
	scorecard: scorecardEn,
	formats: formatsEn,
	handicapTable: handicapTableEn,
	rounds: roundsEn,
	stats: statsEn,
	leak: leakEn,
	outbox: outboxEn,
	complete: completeEn,
	profile: profileEn,
	account: accountEn,
	clubs: clubsEn,
	feedback: feedbackEn,
	whatsNew: whatsNewEn,
	competitions: competitionsEn,
	invite: inviteEn,
	liveShare: liveShareEn,
};

export type Messages = typeof en;
