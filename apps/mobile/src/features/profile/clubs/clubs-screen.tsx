import { clubKind } from "@fairway/core/club-kind";
import { missingDefaults } from "@fairway/core/club-suggest";
import { formatDistance } from "@fairway/core/format";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { api, type Doc, type Id } from "../../../convex/api";
import { convexErrorMessage } from "../../../convex/error-message";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { metrics, spacing } from "../../../theme";
import { useConfirm } from "../../../ui/confirm-dialog";
import { EmptyState } from "../../../ui/empty-state";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { useToast } from "../../../ui/toast";
import { useUnits } from "../use-units";
import { ClubPicture } from "./club-picture";

/** Below this many clubs the screen offers to fill the bag with defaults. */
const SPARSE_BAG = 3;

export function ClubsScreen() {
	const { t } = useI18n();
	const router = useRouter();
	const confirm = useConfirm();
	const toast = useToast();
	const clubs = useLiveQuery(api.clubs.list, { exact: true });
	const remove = useMutation(api.clubs.remove);
	const reorder = useMutation(api.clubs.reorder);
	const create = useMutation(api.clubs.create);
	const [filling, setFilling] = useState(false);
	// State alone can't refuse a second tap before the next render.
	const fillingRef = useRef(false);
	const units = useUnits();
	const add = () => router.push("/profile/club");
	const header = (
		<NavHeader
			title={t.clubs.title}
			right={{ label: t.clubs.add, onPress: add }}
		/>
	);

	async function run(action: () => Promise<unknown>) {
		try {
			await action();
		} catch (e) {
			toast.error(convexErrorMessage(e, t.clubs.saveError));
		}
	}

	/** Adds the default clubs the bag lacks; one client's mutations run in order. */
	async function fillBag(current: readonly Doc<"clubs">[]) {
		if (fillingRef.current) return;
		fillingRef.current = true;
		setFilling(true);
		await run(() =>
			Promise.all(
				missingDefaults(current).map((club) =>
					create({ name: club.name, carryMeters: club.carryMeters }),
				),
			),
		);
		fillingRef.current = false;
		setFilling(false);
	}

	if (clubs === undefined) {
		return (
			<>
				{header}
				<ScrollView
					contentInsetAdjustmentBehavior="automatic"
					contentContainerStyle={styles.content}
				>
					<SkeletonList rows={4} />
				</ScrollView>
			</>
		);
	}
	if (clubs.length === 0) {
		// Inside the scroll view, so it sits below the large title, not under
		// the status bar.
		return (
			<>
				{header}
				<ScrollView
					contentInsetAdjustmentBehavior="automatic"
					contentContainerStyle={styles.content}
				>
					<EmptyState
						title={t.clubs.empty}
						body={`${t.clubs.emptyHint} ${t.clubs.standardBagHint}`}
						action={{
							label: t.clubs.standardBag,
							onPress: () => void fillBag(clubs),
						}}
					/>
				</ScrollView>
			</>
		);
	}

	function move(list: Doc<"clubs">[], from: number, to: number) {
		const ids: Id<"clubs">[] = list.map((c) => c._id);
		const [id] = ids.splice(from, 1);
		ids.splice(to, 0, id);
		void run(() => reorder({ orderedIds: ids }));
	}

	async function onDelete(club: Doc<"clubs">) {
		const ok = await confirm({
			title: fmt(t.clubs.deleteTitle, { name: club.name }),
			message: t.clubs.deleteHistory,
			confirmLabel: t.clubs.delete,
			destructive: true,
		});
		if (ok) await run(() => remove({ clubId: club._id }));
	}

	return (
		<>
			{header}
			<ScrollView
				contentInsetAdjustmentBehavior="automatic"
				contentContainerStyle={styles.content}
			>
				<InsetList footer={t.clubs.emptyHint}>
					{clubs.map((club, i) => {
						const kind = clubKind(club.name) ?? "other";
						return (
							<InsetRow
								key={club._id}
								title={club.name}
								leading={{
									illustration: <ClubPicture kind={kind} />,
									label: t.clubs.kinds[kind],
								}}
								secondary={
									club.totalMeters === undefined
										? undefined
										: `${t.clubs.total} ${formatDistance(club.totalMeters, units)}`
								}
								value={formatDistance(club.carryMeters, units)}
								chevron
								onPress={() =>
									router.push({
										pathname: "/profile/club",
										params: { clubId: club._id },
									})
								}
								actions={[
									...(i > 0
										? [
												{
													key: "up",
													label: t.clubs.moveUp,
													systemImage: "arrow.up" as const,
													swipe: false,
													onPress: () => move(clubs, i, i - 1),
												},
											]
										: []),
									...(i < clubs.length - 1
										? [
												{
													key: "down",
													label: t.clubs.moveDown,
													systemImage: "arrow.down" as const,
													swipe: false,
													dividerAfter: true,
													onPress: () => move(clubs, i, i + 1),
												},
											]
										: []),
									{
										key: "delete",
										label: t.clubs.delete,
										systemImage: "trash",
										destructive: true,
										onPress: () => void onDelete(club),
									},
								]}
							/>
						);
					})}
				</InsetList>
				{clubs.length < SPARSE_BAG ? (
					<InsetList footer={t.clubs.standardBagHint}>
						<InsetRow
							leading={{ symbol: "bag" }}
							title={t.clubs.standardBag}
							onPress={filling ? undefined : () => void fillBag(clubs)}
						/>
					</InsetList>
				) : null}
			</ScrollView>
		</>
	);
}

const styles = StyleSheet.create({
	content: {
		paddingHorizontal: metrics.screenGutter,
		paddingTop: spacing.md,
		paddingBottom: spacing.xxl,
	},
});
