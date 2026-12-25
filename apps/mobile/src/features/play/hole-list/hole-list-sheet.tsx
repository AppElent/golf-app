/**
 * Every hole of the round in playing order, with the golfer's own averages on
 * this course. A local sheet and not a route: it moves Play's own hole, and it
 * also opens in the offline fallback, which has no navigator.
 */
import type { Units } from "@fairway/core/format";
import { type HoleGeometry, holeAnchors } from "@fairway/core/hole-view";
import { playingOrder } from "@fairway/core/round";
import type { HoleAverages } from "@fairway/core/stats";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useMemo, useRef } from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { plural, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { Modal } from "../../../ui/modal";
import { AppText } from "../../../ui/text";
import type { CourseDetail } from "../../courses/course-detail";
import type { ActiveRound } from "../../rounds/use-active-round";
import { holeListSections } from "./hole-list-model";
import { COLUMN_GAP, HoleListRow, useHoleListColumns } from "./hole-list-row";
import { HoleListThumbnail } from "./hole-list-thumbnail";
import { HoleSnapshots, useHoleSnapshots } from "./hole-snapshots";
import { type ThumbnailFrame, thumbnailFrame } from "./hole-thumbnail-frame";

interface HoleListProps {
	notedRefs?: ReadonlySet<string | undefined>;
	active: ActiveRound;
	detail: CourseDetail | null;
	/** Undefined while loading and without a connection. */
	averages: HoleAverages | undefined;
	units: Units;
	/** The hole in play: marked, and in view when the sheet opens. */
	currentIndex: number;
	onPick: (holeIndex: number) => void;
	onClose: () => void;
}

export function HoleListSheet({
	visible,
	...props
}: HoleListProps & { visible: boolean }) {
	return (
		<Modal
			visible={visible}
			animationType="slide"
			presentationStyle="pageSheet"
			allowSwipeDismissal
			onRequestClose={props.onClose}
		>
			<HoleList {...props} />
		</Modal>
	);
}

const IS_SHEET = Platform.OS === "ios";

/** Where the hole in play sits below the list's top when the sheet opens. */
const CURRENT_FROM_TOP = 150;

function HoleList({
	notedRefs,
	active,
	detail,
	averages,
	units,
	currentIndex,
	onPick,
	onClose,
}: HoleListProps) {
	const { t, locale } = useI18n();
	const copy = t.play.holeList;
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const insets = useSafeAreaInsets();
	const { columnWidth, inline } = useHoleListColumns();
	const { round, holes, tee, scores } = active;
	const order = playingOrder(holes.length, scores, round.startHoleIndex);
	const sections = holeListSections(order, holes, t);
	const hasAverages = !!averages && averages.rounds > 0;
	const averageOf = new Map(averages?.holes.map((hole) => [hole.ref, hole]));

	const drawn = useDrawnHoles(round.holeRefs, detail, tee.marker);
	const { pictures, missing, onPicture } = useHoleSnapshots(
		// Those beside the hole in play are on screen first.
		[...drawn]
			.sort(
				([a], [b]) => Math.abs(a - currentIndex) - Math.abs(b - currentIndex),
			)
			.map(([, { frame }]) => frame),
	);

	const list = useRef<ComponentRef<typeof ScrollView>>(null);
	const content = useRef<ComponentRef<typeof View>>(null);
	const currentRow = useRef<ComponentRef<typeof View>>(null);
	const scrolled = useRef(false);
	/** Until the golfer scrolls: averages that arrive late move the rows. */
	function showCurrent() {
		if (scrolled.current || !content.current) return;
		currentRow.current?.measureLayout(content.current, (_x, y) => {
			list.current?.scrollTo({
				// From the top on the first hole, with the intro whole in large text.
				y: currentIndex === order[0] ? 0 : Math.max(0, y - CURRENT_FROM_TOP),
				animated: false,
			});
		});
	}

	const intro = averages ? (
		<AppText variant="footnote" style={[styles.meta, styles.intro]}>
			{hasAverages ? plural(locale, averages.rounds, copy.intro) : copy.empty}
		</AppText>
	) : null;

	return (
		<View
			// Android has no page sheet: this fills the screen, status bar included.
			style={[styles.sheet, !IS_SHEET && { paddingTop: insets.top }]}
			onAccessibilityEscape={onClose}
		>
			{IS_SHEET ? <View style={styles.grabber} /> : null}
			<View style={styles.header}>
				<View accessible accessibilityRole="header" style={styles.title}>
					<AppText variant="row" style={styles.bold}>
						{copy.title}
					</AppText>
					<AppText variant="footnote" style={[styles.meta, styles.centred]}>
						{active.course.name} · {tee.name}
					</AppText>
				</View>
				<Pressable
					accessibilityRole="button"
					accessibilityLabel={t.play.close}
					onPress={onClose}
					style={({ pressed }) => [styles.close, pressed && styles.pressed]}
				>
					<SymbolView
						name={{ ios: "xmark", android: "close" }}
						size={18}
						tintColor={colors.text}
					/>
				</Pressable>
			</View>
			{inline ? null : intro}
			<ScrollView
				ref={list}
				onContentSizeChange={showCurrent}
				onScrollBeginDrag={() => {
					scrolled.current = true;
				}}
			>
				<View
					ref={content}
					collapsable={false}
					style={{ paddingBottom: insets.bottom + spacing.lg }}
				>
					{/* Large text needs the room above the list. */}
					{inline ? intro : null}
					{sections.map(({ title, holeIndexes }) => (
						<View key={holeIndexes[0]}>
							<View style={styles.sectionHeader}>
								<AppText
									variant="caption"
									accessibilityRole={title ? "header" : undefined}
									style={[styles.section, styles.sectionTitle]}
								>
									{title}
								</AppText>
								{hasAverages && !inline
									? [copy.avg, copy.fw, copy.gir, copy.putts].map((column) => (
											<AppText
												key={column}
												variant="caption"
												numberOfLines={1}
												adjustsFontSizeToFit
												// Each row says what its numbers are.
												accessibilityElementsHidden
												importantForAccessibility="no"
												style={[
													styles.section,
													styles.column,
													{ width: columnWidth },
												]}
											>
												{column}
											</AppText>
										))
									: null}
							</View>
							<View style={styles.card}>
								{holeIndexes.map((holeIndex, position) => {
									const hole = holes[holeIndex];
									const drawing = drawn.get(holeIndex) ?? null;
									const current = holeIndex === currentIndex;
									return (
										<View
											key={holeIndex}
											ref={current ? currentRow : undefined}
											collapsable={false}
										>
											<HoleListRow
												hasNote={notedRefs?.has(hole.ref)}
												hole={hole}
												average={averageOf.get(hole.ref)}
												hasAverages={hasAverages}
												current={current}
												first={position === 0}
												units={units}
												thumbnail={
													<HoleListThumbnail
														hole={drawing}
														picture={
															drawing
																? pictures.get(drawing.frame.key)
																: undefined
														}
													/>
												}
												onPress={() => onPick(holeIndex)}
											/>
										</View>
									);
								})}
							</View>
						</View>
					))}
					{drawn.size > 0 ? (
						<AppText variant="caption" style={styles.credit}>
							{t.play.osmCredit}
						</AppText>
					) : null}
				</View>
			</ScrollView>
			{Platform.OS === "ios" && missing.length > 0 ? (
				<HoleSnapshots frames={missing} onPicture={onPicture} />
			) : null}
		</View>
	);
}

/** The round's holes that have geometry to draw, by their position. */
function useDrawnHoles(
	holeRefs: readonly string[],
	detail: CourseDetail | null,
	teeMarker: string | undefined,
) {
	return useMemo(() => {
		const drawn = new Map<
			number,
			{ geometry: HoleGeometry; frame: ThumbnailFrame }
		>();
		holeRefs.forEach((ref, holeIndex) => {
			const geometry = detail?.geometry.find((g) => g.ref === ref);
			const anchors = geometry && holeAnchors(geometry, teeMarker);
			const frame = anchors && thumbnailFrame(anchors.tee, anchors.green);
			if (frame) drawn.set(holeIndex, { geometry, frame });
		});
		return drawn;
	}, [holeRefs, detail, teeMarker]);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		sheet: { flex: 1, backgroundColor: colors.bg },
		grabber: {
			alignSelf: "center",
			width: 36,
			height: 5,
			marginTop: 6,
			borderRadius: radius.pill,
			backgroundColor: colors.borderStrong,
		},
		header: {
			minHeight: 56,
			marginTop: 7,
			justifyContent: "center",
			// The title stays centred and clear of the button.
			paddingHorizontal: spacing.md + metrics.hitTarget + spacing.sm,
		},
		title: { alignItems: "center" },
		bold: { fontWeight: "700" },
		centred: { textAlign: "center" },
		meta: { fontWeight: "500" },
		close: {
			position: "absolute",
			right: spacing.md,
			top: 6,
			width: metrics.hitTarget,
			height: metrics.hitTarget,
			borderRadius: metrics.hitTarget / 2,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surface2,
		},
		pressed: { opacity: 0.7 },
		intro: {
			paddingTop: spacing.xs,
			paddingHorizontal: spacing.xl,
			paddingBottom: 10,
		},
		sectionHeader: {
			flexDirection: "row",
			alignItems: "flex-end",
			gap: COLUMN_GAP,
			marginTop: 14,
			marginBottom: 6,
			marginHorizontal: spacing.md,
			paddingHorizontal: 12,
		},
		section: { fontWeight: "600" },
		credit: { marginTop: spacing.md, textAlign: "center" },
		sectionTitle: { flex: 1, textTransform: "uppercase", letterSpacing: 0.4 },
		column: { textAlign: "right" },
		card: {
			marginHorizontal: spacing.md,
			borderRadius: radius.card,
			overflow: "hidden",
			backgroundColor: colors.surface,
		},
	});
