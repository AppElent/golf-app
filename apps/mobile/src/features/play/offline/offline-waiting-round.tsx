/**
 * The session gate's offline fallback for a round finished without signal
 * (APP-2152): after the app was killed, its scorecard as it will be, with the
 * queued holes and "Waiting to sync", read-only. No Convex calls; once Convex
 * authenticates, the gate swaps in the real screens and opens round detail.
 */
import { type ReactNode, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { OfflineBanner } from "../../../convex/offline-banner";
import { useI18n } from "../../../i18n";
import { type Tokens, useThemedStyles } from "../../../theme";
import { RoundDetailBody } from "../../rounds/history/round-detail-screen";
import { readOutbox } from "../../rounds/outbox/outbox-store";
import { syncNotice } from "../../rounds/outbox/sync-notice";
import { OfflineCopyBoundary } from "./offline-play";
import type { OfflineWaitingRound as WaitingRound } from "./offline-round";

export function OfflineWaitingRound({
	round,
	fallback,
}: {
	round: WaitingRound;
	/** Drawn instead when the copy cannot be drawn after all. */
	fallback: ReactNode;
}) {
	const styles = useThemedStyles(createStyles);
	const { t, locale } = useI18n();
	// The count the shell's banner shows, read once: nothing queues here.
	const notice = useMemo(
		() =>
			syncNotice(
				{ entries: readOutbox(round.account), connected: false, synced: false },
				t.outbox,
				locale,
			),
		[round.account, t.outbox, locale],
	);
	return (
		<View style={styles.root}>
			<OfflineBanner message={notice?.text} />
			<OfflineCopyBoundary fallback={fallback}>
				<RoundDetailBody
					detail={round.active}
					sync="waiting"
					waitingHoles={round.waitingHoles}
					standalone
				/>
			</OfflineCopyBoundary>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		root: { flex: 1, backgroundColor: colors.bg },
	});
