import { liveShareUrl } from "@fairway/core/live-share";
import { useConvexConnectionState, useMutation } from "convex/react";
import { setStringAsync } from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { share } from "../../../monitoring/native-presentation";
import { spacing } from "../../../theme";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import {
	FormScreen,
	FormSection,
	FormSwitchRow,
	GroupedSurface,
} from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { QrCode } from "../../../ui/qr-code";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { openInBrowser } from "../../profile/open-in-browser";

const QR_SIZE = 200;

/**
 * "Deel live" (APP-1249): make, share and stop a round's live link, and
 * choose initials or names. Opened from the round menu on Play and from
 * round detail. Everything here needs the server: no outbox.
 */
export function LiveShareScreen({
	roundId,
	course,
}: {
	roundId: Id<"rounds">;
	course: string;
}) {
	const { t } = useI18n();
	const l = t.liveShare;
	const router = useRouter();
	const toast = useToast();
	const confirm = useConfirm();
	const current = useLiveQuery(api.liveShares.forRound, { roundId });
	const start = useMutation(api.liveShares.start);
	const setShowNames = useMutation(api.liveShares.setShowNames);
	const stop = useMutation(api.liveShares.stop);
	const [busy, setBusy] = useState(false);
	const connection = useConvexConnectionState();
	const offline =
		connection.hasEverConnected && !connection.isWebSocketConnected;

	const run = async (action: () => Promise<unknown>) => {
		setBusy(true);
		try {
			await action();
		} catch {
			toast.error(l.actionError);
		} finally {
			setBusy(false);
		}
	};

	const header = (
		<NavHeader
			title={l.title}
			right={{ label: t.common.done, onPress: () => router.back() }}
		/>
	);

	if (offline) {
		return (
			<>
				{header}
				<FormScreen nativeSheet={Platform.OS === "ios"} avoidKeyboard={false}>
					<AppText testID="live-share-offline">{l.offline}</AppText>
				</FormScreen>
			</>
		);
	}

	if (current === undefined) {
		return (
			<>
				{header}
				<FormScreen nativeSheet={Platform.OS === "ios"} avoidKeyboard={false}>
					<SkeletonList rows={3} leading={false} />
				</FormScreen>
			</>
		);
	}

	if (current === null) {
		return (
			<>
				{header}
				<FormScreen
					nativeSheet={Platform.OS === "ios"}
					avoidKeyboard={false}
					primaryAction={{
						label: busy ? l.starting : l.start,
						loading: busy,
						disabled: busy,
						onPress: () => void run(() => start({ roundId })),
					}}
				>
					<AppText>{l.intro}</AppText>
				</FormScreen>
			</>
		);
	}

	// The link this sheet shows: a change made from a stale sheet must not
	// reach a newer link made on another phone.
	const token = current.token;
	const link = liveShareUrl(token);
	const onCopy = async () => {
		const copied = await setStringAsync(link, {
			android: { isSensitive: true },
		}).catch(() => false);
		if (copied) toast.success(l.copied);
		else toast.error(l.copyError);
	};
	const onStop = async () => {
		const ok = await confirm({
			title: l.stopTitle,
			message: l.stopMessage,
			confirmLabel: l.stopConfirm,
			destructive: true,
		});
		if (!ok) return;
		await run(async () => {
			const { stopped } = await stop({ roundId, token });
			if (stopped) toast.success(l.stopped);
			else toast.error(l.replaced);
		});
	};

	return (
		<>
			{header}
			<FormScreen nativeSheet={Platform.OS === "ios"} avoidKeyboard={false}>
				<AppText variant="secondary">{l.intro}</AppText>
				<GroupedSurface style={styles.share}>
					<QrCode value={link} size={QR_SIZE} accessibilityLabel={l.qrLabel} />
					<AppText variant="caption" selectable testID="live-share-link">
						{link}
					</AppText>
					<View style={styles.buttons}>
						<PrimaryButton
							label={l.share}
							onPress={() => {
								void share({
									message: fmt(l.shareMessage, { course, link }),
								}).catch(() => {});
							}}
						/>
						<GhostButton
							label={l.copy}
							disabled={busy}
							onPress={() => void run(onCopy)}
						/>
						<GhostButton
							label={l.open}
							onPress={() => {
								void openInBrowser(link, {
									title: l.open,
									message: t.profile.browserFailed,
								});
							}}
						/>
					</View>
				</GroupedSurface>
				<FormSection footer={l.showNamesHint}>
					<FormSwitchRow
						label={l.showNames}
						value={current.showNames}
						disabled={busy}
						onValueChange={(showNames) =>
							void run(() => setShowNames({ roundId, token, showNames }))
						}
					/>
				</FormSection>
				<GhostButton
					label={l.stop}
					tone="danger"
					disabled={busy}
					onPress={() => void onStop()}
				/>
			</FormScreen>
		</>
	);
}

const styles = StyleSheet.create({
	share: { alignItems: "center", gap: spacing.md },
	buttons: { alignSelf: "stretch", gap: spacing.sm },
});
