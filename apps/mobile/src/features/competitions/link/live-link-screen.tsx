import { useAuth } from "@clerk/expo";
import { livePath, normalizeCode } from "@fairway/core/competition";
import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";
import { useConvex, useConvexAuth } from "convex/react";
import { Redirect, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useI18n } from "../../../i18n";
import { WEB_BOARD_QUERY } from "../../../lib/app-links";
import { rememberPendingLink } from "../../../lib/pending-link";
import { showAlert } from "../../../monitoring/native-presentation";
import { spacing, useTokens } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { AppText } from "../../../ui/text";
import { type LiveLinkTarget, liveLinkTarget } from "./live-link-target";

/** The board in the default browser, on a link the AASA leaves to it. */
export function webBoardUrl(code: string): string {
	const query = new URLSearchParams(WEB_BOARD_QUERY).toString();
	return `${FAIRWAY_WEB_URL}${livePath(code)}?${query}`;
}

/**
 * A tapped `https://fairway.appelent.nl/live/<code>` link (APP-124). The
 * board is a web page (ADR 0001), so the app hands it to the default browser, signed in or
 * not: the browser keeps a scorer's flight key, the in-app browser does not. Only
 * the organiser, who runs the competition from the app, lands on its manage
 * screen. Outside the signed-in group: nobody has to sign in to follow a
 * leaderboard. Signed out, the link is held until sign-in, so an organiser
 * who signs in next still reaches their competition.
 */
export function LiveLinkScreen({
	code: param,
	resume = false,
}: {
	code: string | undefined;
	/** Reopened after sign-in by `pending-link.ts`. */
	resume?: boolean;
}) {
	const { t } = useI18n();
	const c = t.competitions;
	const colors = useTokens();
	const router = useRouter();
	// `+native-intent` already checked it; any other way in is checked again.
	const code = param ? normalizeCode(param) : null;
	const { isSignedIn } = useAuth();
	const auth = useConvexAuth();
	const convex = useConvex();
	// One answer decides where the link goes, so a one-off read: this route
	// is outside the signed-in group and its query cache. A failed read is
	// "not yours": the board still opens. Only while focused: a newer link
	// on top must not be overtaken by this one's late answer.
	const [mine, setMine] = useState<Id<"competitions"> | null | undefined>();
	useFocusEffect(
		useCallback(() => {
			if (!code || !isSignedIn || !auth.isAuthenticated) return;
			let live = true;
			convex.query(api.competitions.mineByCode, { code }).then(
				(id) => live && setMine(id),
				() => live && setMine(null),
			);
			return () => {
				live = false;
			};
		}, [convex, code, isSignedIn, auth.isAuthenticated]),
	);

	// The first answer is final: a session that recovers later never sends
	// an open link somewhere else.
	const [decided, setDecided] = useState<LiveLinkTarget | null>(null);
	const current = liveLinkTarget({
		code,
		signedIn: isSignedIn,
		auth,
		mine,
		resume,
	});
	const target = decided ?? current;
	if (!decided && current.kind !== "waiting" && current.kind !== "invalid") {
		setDecided(current);
	}

	useEffect(() => {
		if (resume) rememberPendingLink(null);
	}, [resume]);

	// It leaves only while focused, for the same reason.
	const left = useRef(false);
	useFocusEffect(
		useCallback(() => {
			if (left.current || !code) return;
			if (target.kind === "home") {
				left.current = true;
				router.replace("/");
			}
			if (target.kind !== "browser") return;
			left.current = true;
			if (!isSignedIn) rememberPendingLink(`/live/${code}?resume=1`);
			Linking.openURL(webBoardUrl(code)).catch(() =>
				showAlert(c.openBoard, t.profile.browserFailed),
			);
			// Back in the app: home (sign-in when signed out), not this screen.
			router.replace("/");
		}, [
			target.kind,
			code,
			isSignedIn,
			c.openBoard,
			t.profile.browserFailed,
			router,
		]),
	);

	if (target.kind === "manage") {
		return (
			<Redirect
				href={{
					pathname: "/competitions/[competitionId]",
					params: { competitionId: target.competitionId },
				}}
			/>
		);
	}
	if (target.kind === "invalid") {
		return (
			<View style={[styles.root, { backgroundColor: colors.bg }]}>
				<EmptyState
					body={c.linkInvalid}
					action={{ label: c.linkHome, onPress: () => router.replace("/") }}
				/>
			</View>
		);
	}
	return (
		<View style={[styles.root, { backgroundColor: colors.bg }]}>
			<ActivityIndicator color={colors.textMuted} />
			<AppText variant="caption">{c.linkOpening}</AppText>
			{/* Without a connection the answer can take a while. */}
			<GhostButton label={c.linkHome} onPress={() => router.replace("/")} />
		</View>
	);
}

const styles = StyleSheet.create({
	root: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		gap: spacing.md,
		padding: spacing.lg,
	},
});
