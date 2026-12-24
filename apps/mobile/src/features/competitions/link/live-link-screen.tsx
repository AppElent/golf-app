import { livePath, normalizeCode } from "@fairway/core/competition";
import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";
import { useConvex, useConvexAuth } from "convex/react";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useI18n } from "../../../i18n";
import { spacing, useTokens } from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { EmptyState } from "../../../ui/empty-state";
import { AppText } from "../../../ui/text";
import { openInBrowser } from "../../profile/open-in-browser";
import { liveLinkTarget } from "./live-link-target";

/**
 * A tapped `https://fairway.appelent.nl/live/<code>` link (APP-124). The
 * board is a web page (ADR 0001), so the app opens it in the in-app browser,
 * signed in or not. Only the organiser, who runs the competition from the
 * app, lands on its manage screen. Outside the signed-in group: nobody has to
 * sign in to follow a leaderboard.
 */
export function LiveLinkScreen({ code: param }: { code: string | undefined }) {
	const { t } = useI18n();
	const c = t.competitions;
	const colors = useTokens();
	const router = useRouter();
	// `+native-intent` already checked it; any other way in is checked again.
	const code = param ? normalizeCode(param) : null;
	const auth = useConvexAuth();
	const convex = useConvex();
	// One answer decides where the link goes, so a one-off read: this route
	// is outside the signed-in group and its query cache. A failed read is
	// "not yours": the board still opens.
	const [mine, setMine] = useState<Id<"competitions"> | null | undefined>();
	useEffect(() => {
		if (!code || !auth.isAuthenticated) return;
		let live = true;
		convex.query(api.competitions.mineByCode, { code }).then(
			(id) => live && setMine(id),
			() => live && setMine(null),
		);
		return () => {
			live = false;
		};
	}, [convex, code, auth.isAuthenticated]);
	const target = liveLinkTarget({ code, auth, mine });

	const opened = useRef(false);
	useEffect(() => {
		if (target.kind !== "browser" || !code || opened.current) return;
		opened.current = true;
		// Resolves when the sheet closes; the app then shows home (sign-in
		// when signed out) rather than this empty screen.
		void openInBrowser(`${FAIRWAY_WEB_URL}${livePath(code)}`, {
			title: c.openBoard,
			message: t.profile.browserFailed,
		}).finally(() => router.replace("/"));
	}, [target.kind, code, c.openBoard, t.profile.browserFailed, router]);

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
