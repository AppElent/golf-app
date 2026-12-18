import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";

/**
 * "This club is now in Fairway" (APP-1251): once the catalog has the club of
 * the golfer's own scorecard course, round setup offers to play the map
 * version instead. Switching, after a confirmation, takes the scorecard
 * course out of the list and opens setup on the catalog course.
 */
export function MapVersionOffer({ courseId }: { courseId: Id<"courses"> }) {
	const { t } = useI18n();
	const styles = useThemedStyles(createStyles);
	const router = useRouter();
	const confirm = useConfirm();
	const toast = useToast();
	const version = useLiveQuery(api.courses.mapVersion, { courseId });
	const switchToCatalog = useMutation(api.courses.switchToCatalog);
	const [busy, setBusy] = useState(false);

	if (!version) return null;
	const course = version.name;

	async function onSwitch() {
		if (!version) return;
		const yes = await confirm({
			title: t.setup.mapVersionConfirmTitle,
			message: fmt(t.setup.mapVersionConfirm, { course }),
			confirmLabel: t.setup.mapVersionConfirmButton,
		});
		if (!yes) return;
		setBusy(true);
		try {
			await switchToCatalog({ courseId, catalogId: version._id });
			router.replace(`/setup/${version._id}`);
		} catch (e) {
			setBusy(false);
			toast.error(
				e instanceof ConvexError && e.data?.code === "courseInActiveRound"
					? t.setup.mapVersionInRound
					: t.setup.mapVersionError,
			);
		}
	}

	return (
		<View style={styles.card}>
			<AppText variant="row" style={styles.title}>
				{t.setup.mapVersionTitle}
			</AppText>
			<AppText variant="footnote" style={styles.body}>
				{fmt(t.setup.mapVersionBody, { course })}
			</AppText>
			<PrimaryButton
				label={t.setup.mapVersionSwitch}
				loading={busy}
				onPress={() => void onSwitch()}
				style={styles.button}
			/>
		</View>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		card: {
			backgroundColor: colors.accentDim,
			borderColor: colors.accent,
			borderWidth: StyleSheet.hairlineWidth * 2,
			borderRadius: radius.card,
			padding: spacing.md,
			gap: spacing.xs,
		},
		title: { fontWeight: "700", color: colors.text },
		body: { color: colors.textMuted },
		button: { marginTop: spacing.sm },
	});
