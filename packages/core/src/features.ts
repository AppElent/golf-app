// Which platform each Fairway feature ships on, from the platform-parity
// standard (AppElent/developer-home#2) and the parity ADR,
// docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md.
// Pure data: no imports, so it runs on web, Worker, Convex, and Hermes.
// scripts/feature-manifest.test.ts fails CI when a route file on either
// platform belongs to no feature, or a pattern here matches no route.

export type Platform = "web" | "mobile";

/**
 * parity: on both platforms. exclusive: on one platform by design.
 * pending-port: meant for both platforms, on one for now.
 */
export type FeatureStatus = "parity" | "exclusive" | "pending-port";

/**
 * floor: required on both platforms (sign-in, account, export, deletion, ...).
 * share-target: someone without the app may open it from a link.
 * product: everything else.
 */
export type FeatureKind = "floor" | "share-target" | "product";

export interface Feature {
	/** Stable kebab-case id. */
	readonly id: string;
	readonly kind: FeatureKind;
	readonly status: FeatureStatus;
	/** Platforms that ship the feature today. Empty only for a pending-port feature that exists nowhere yet. */
	readonly platforms: readonly Platform[];
	/** Why the feature is not on both platforms. Required unless status is "parity". */
	readonly reason?: string;
	/** Web layout. Defaults to "responsive"; "large-screen" needs layoutReason. */
	readonly layout?: "responsive" | "large-screen";
	readonly layoutReason?: string;
	/**
	 * Route files owned by the feature, relative to each platform's route root
	 * (`src/routes`, `apps/mobile/app`) and without extension. `*` matches
	 * within one path segment, `**` across segments.
	 */
	readonly routes: {
		readonly web?: readonly string[];
		readonly mobile?: readonly string[];
	};
}

export const defineFeatures = <const T extends readonly Feature[]>(
	features: T,
): T => features;

const ADR =
	"docs/adr/0001-the-phone-plays-rounds-and-the-web-authors-courses.md";

/** Reason of a round or golfer-profile feature the web no longer ships. */
const WEB_RETIRED = `The web retired its round screens and golfer settings (APP-235, ${ADR}); web visitors are pointed to the app.`;

export const FEATURES = defineFeatures([
	// Floor. The web floor is reduced to sign-in (with sign-up and password
	// reset), sign-out, privacy, account deletion and data export (ADR). The
	// rest of the floor (account profile, language, theme) is owed by the phone only.
	{
		id: "sign-in",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// Sign-in and sign-up. Web: Clerk's prebuilt <SignIn> inside AuthGate
		// (src/integrations/clerk), no route; sign-up is that card's Clerk link.
		// Mobile: password or emailed-code sign-in, sign-up, email verification.
		routes: { mobile: ["(auth)/**"] },
	},
	{
		id: "password-reset",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// Web: the forgot-password step of Clerk's prebuilt <SignIn> card, no
		// route. Mobile: "Forgot password?" on sign-in, then Clerk's
		// reset_password_email_code; ends signed in (APP-120).
		routes: {
			mobile: ["(auth)/forgot-password", "(auth)/reset-password"],
		},
	},
	{
		id: "sign-out",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// Web: the Account page (/profile, src/integrations/clerk/account-section.tsx).
		// Mobile: the Profile tab.
		routes: { web: ["profile"], mobile: ["(app)/(tabs)/profile/index"] },
	},
	{
		id: "account-deletion",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// Both delete from the Account page (web: the Account section of
		// /profile; phone: Profile → Delete account): a choice between Fairway's
		// data only (keeps the shared AppElent login, signs out) and the whole
		// AppElent account, then a confirm step. convex/account.ts deleteMyData
		// first, batch by batch while the session still authenticates, then
		// (whole account only) the Clerk user.
		routes: {
			web: ["profile"],
			mobile: [
				"(app)/(tabs)/profile/index",
				"(app)/(tabs)/profile/delete-account",
			],
		},
	},
	{
		id: "data-export",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// "Export my data" (web: the Account page; mobile: the Profile tab): one
		// JSON file of every user-owned table (convex/userData.ts,
		// account.exportPage). Web downloads it; the phone opens the share sheet.
		routes: { web: ["profile"], mobile: ["(app)/(tabs)/profile/index"] },
	},
	{
		id: "privacy",
		kind: "floor",
		status: "parity",
		platforms: ["web", "mobile"],
		// Both link to the shared policy on appelent.nl (APP-630); the web's old
		// /privacy answers 301 there from src/server.ts.
		routes: {},
	},
	{
		id: "account-profile",
		kind: "floor",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Not in the reduced web floor (${ADR}): the phone edits name, email addresses and password through Clerk from the Profile tab (APP-120); the web has no account editing.`,
		routes: {
			mobile: [
				"(app)/(tabs)/profile/name",
				"(app)/(tabs)/profile/emails",
				"(app)/(tabs)/profile/add-email",
				"(app)/(tabs)/profile/verify-email",
				"(app)/(tabs)/profile/password",
				"(app)/(tabs)/profile/reverify",
			],
		},
	},
	{
		id: "language",
		kind: "floor",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Reduced web floor (${ADR}): the web is English-only; the phone offers English and Dutch.`,
		routes: {},
	},
	{
		id: "theme",
		kind: "floor",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Reduced web floor (${ADR}): the web follows the OS colour scheme with no in-app choice; the phone offers system, light and dark.`,
		routes: {},
	},

	// Product: playing and reviewing rounds (the phone leads).
	{
		id: "home",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		// Home and its first run (APP-1247).
		routes: { mobile: ["(app)/(tabs)/(home)/index", "(app)/first-run"] },
	},
	{
		id: "round-setup",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: {
			mobile: [
				"(app)/(tabs)/(home)/courses",
				"(app)/(tabs)/(home)/setup/*",
				"(app)/setup-player",
			],
		},
	},
	{
		id: "round-play",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: {
			mobile: [
				"(app)/play",
				"(app)/score",
				"(app)/scorecard",
				"(app)/handicap-table",
			],
		},
	},
	{
		id: "round-history",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			"Reviewing past rounds is the phone's job (ADR 0001). Includes sharing a round as an image and text, which is not a link, and Round complete with its qualifying card (APP-1250).",
		routes: {
			mobile: ["(app)/(tabs)/rounds/**", "(app)/round-complete/[roundId]"],
		},
	},
	{
		id: "live-hole",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			"Background location and the lock-screen hole view during a round need the native app.",
		routes: {},
	},
	{
		id: "open-round-reminder",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			"A local notification four hours after the last saved hole of a round left open (APP-2062) needs the native app.",
		routes: {},
	},
	{
		id: "watch-round",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			"The Apple Watch companion pairs with the iPhone app and has no web counterpart.",
		routes: {},
	},
	{
		id: "stats",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: {
			mobile: ["(app)/(tabs)/stats/index", "(app)/(tabs)/stats/leak"],
		},
	},
	{
		id: "simulator",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: { mobile: ["(app)/(tabs)/profile/simulator"] },
	},

	// Product: the golfer's profile.
	{
		id: "settings",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		// Units, GPS notes, and the entry to the profile sub-pages.
		routes: { mobile: ["(app)/(tabs)/profile/index"] },
	},
	{
		id: "handicap",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: { mobile: ["(app)/(tabs)/profile/handicap"] },
	},
	{
		id: "home-course",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: { mobile: ["(app)/(tabs)/profile/home-course"] },
	},
	{
		id: "club-bag",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: WEB_RETIRED,
		routes: {
			mobile: [
				"(app)/(tabs)/profile/clubs",
				"(app)/(tabs)/profile/club",
				"(app)/(tabs)/profile/club-history",
			],
		},
	},

	// Product: courses (the web authors them).
	{
		id: "course-authoring",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason:
			"Authoring courses with a map (copies of catalog courses, their tees, holes and geometry) is the web's job (ADR 0001); the phone picks a course to play.",
		layout: "large-screen",
		layoutReason:
			"Editing a course's tees and holes, and later its geometry on a map, needs a large screen and a keyboard.",
		routes: { web: ["courses.index", "courses.$courseId.edit"] },
	},
	{
		// A course typed in from a club's scorecard, no map (APP-1832, APP-2330;
		// ADR 0001 amended). Web: the new-course form; its card editor is part of
		// the shared edit page above.
		id: "course-scorecard",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		layout: "large-screen",
		layoutReason:
			"On the web the new-course form sits in the course authoring pages, which use the window's width.",
		routes: {
			web: ["courses.new"],
			mobile: [
				"(app)/(tabs)/(home)/new-course",
				"(app)/(tabs)/(home)/scorecard/*",
			],
		},
	},
	{
		id: "course-suggestion",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		// Web: a section of the course editor.
		routes: {
			web: ["courses.$courseId.edit"],
			mobile: ["(app)/suggest/*"],
		},
	},
	{
		id: "missing-course-suggestion",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			'"Course not listed?" at the end of the phone\'s course picker (APP-2064): a club name, a pin on the map and a scorecard photo, sent from the course. It authors no course, so ADR 0001 holds; the web keeps its scorecard form for playing today.',
		routes: { mobile: ["(app)/(tabs)/(home)/suggest-club"] },
	},

	// Product: help.
	{
		id: "whats-new",
		kind: "product",
		status: "parity",
		platforms: ["web", "mobile"],
		// The release notes from appelent.nl's feed (@fairway/core/whats-new,
		// APP-1955): the list (phone: Profile → What's new; web: /whats-new,
		// linked from Account) and the release shown once after an update
		// (phone: a sheet over Home; web: a notice in the app shell).
		routes: {
			web: ["whats-new"],
			mobile: ["(app)/(tabs)/profile/whats-new", "(app)/whats-new-release"],
		},
	},
	{
		id: "open-the-app",
		kind: "product",
		status: "exclusive",
		platforms: ["web"],
		reason:
			"The web's public home: it points visitors to the phone app, and the retired round paths (/play, /card, /rounds/new, /progress) redirect to it (APP-235). The phone is the app.",
		routes: { web: ["index"] },
	},
	// Live scoring for competitions (APP-1731). The organiser runs a
	// competition from the phone; golfers without the app follow and score it
	// on the web from a code, a QR code or a link.
	{
		id: "live-leaderboard",
		kind: "share-target",
		status: "exclusive",
		platforms: ["web"],
		// A tapped board link opens the phone app when installed (APP-124),
		// which takes the organiser to `competitions` and hands everyone else
		// this page in the default browser.
		reason: `A share target (${ADR}): opened from a code or QR code by golfers and spectators who may not have the app; the organiser sees the same board.`,
		layout: "large-screen",
		layoutReason:
			"The board also runs on a clubhouse screen, where every hole of every player fits in one table.",
		routes: { web: ["live.index", "live.$code.index"] },
	},
	{
		id: "live-scoring",
		kind: "share-target",
		status: "exclusive",
		platforms: ["web"],
		reason: `A share target (${ADR}): one player per flight keeps the card in the browser from the competition's code, without an account or the app.`,
		routes: { web: ["live.$code.score"] },
	},
	// A round's live link (APP-1249). The owner shares it from the round menu
	// or round detail on the phone; anyone with the link follows the round
	// read-only on the web, without an account or the app.
	{
		id: "live-round",
		kind: "share-target",
		status: "exclusive",
		platforms: ["web"],
		reason: `A share target (${ADR}): friends and family follow a round from a link without the app; the owner starts, changes and stops the link in the app (live-round-share).`,
		layout: "large-screen",
		layoutReason:
			"Standings and the whole scorecard sit side by side on a laptop or clubhouse screen.",
		routes: { web: ["r.$token"] },
	},
	{
		id: "round-invites",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Only signed-in phone users can join an active round. The web hands the link to the app (${ADR}).`,
		routes: { mobile: ["(app)/round-invite", "(app)/join/[token]"] },
	},
	{
		id: "live-round-share",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Sharing a round live belongs to playing it, on the phone (${ADR}); the web shows only the public page.`,
		routes: { mobile: ["(app)/live-share"] },
	},
	{
		id: "competitions",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason: `Organisers create, share (QR code) and manage a competition in the app, like every round feature (${ADR}); the web shows only its public pages.`,
		// live/[code]: a tapped board link (APP-124) opens the organiser's
		// manage screen, and the web board in the default browser for everyone else.
		routes: { mobile: ["(app)/competitions/**", "live/[code]"] },
	},
	{
		id: "problem-report",
		kind: "product",
		status: "exclusive",
		platforms: ["mobile"],
		reason:
			"Sends a Sentry user-feedback report from the device. Web users reach the support page on appelent.nl.",
		routes: {},
	},
]);

export type FeatureId = (typeof FEATURES)[number]["id"];
