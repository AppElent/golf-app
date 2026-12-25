/**
 * The inset grouped list as a real SwiftUI `List`: system corners, separators,
 * swipe actions, context menu and Dynamic Type.
 *
 * A `List` has no intrinsic height and this one sits inside an RN `ScrollView`,
 * so it is `scrollDisabled` and its height comes from the list's own scroll
 * geometry (`contentHeight`, iOS 18+), with a row-count estimate until the first
 * measurement. `.swipeActions` only exists inside a `List`, which is why the
 * whole group is one.
 *
 * The screen's `ScrollView` already keeps clear of the bars, so the `Host`
 * ignores the safe area. Otherwise a list that scrolls under the navigation bar
 * can push its rows down by the bar's height, which cuts off the last one.
 *
 * The negative margin undoes the screen gutter and the section's horizontal
 * margin puts it back, so the card sits on the screen gutter like an
 * `InsetSection` beside it on every width (SwiftUI's own margin varies by
 * device).
 *
 * Header and footer take themed inks (`SECTION_HEADER_INK`,
 * `SECTION_FOOTER_INK`), not the system's `secondaryLabel`, which fails text
 * contrast on light `bg`.
 *
 * Above the default text size a row drops its line limits, so large text wraps
 * instead of ending in "…". From `STACK_FONT_SCALE` its value also goes under
 * the text.
 */
import {
	Button,
	ContextMenu,
	Divider,
	Host,
	HStack,
	Image,
	List,
	RNHostView,
	Section,
	Spacer,
	SwipeActions,
	Text,
	VStack,
} from "@expo/ui/swift-ui";
import {
	accessibilityAddTraits,
	accessibilityElement,
	accessibilityHint as accessibilityHintModifier,
	accessibilityLabel,
	background,
	clipShape,
	contentShape,
	font,
	foregroundStyle,
	frame,
	lineLimit,
	listRowBackground,
	listSectionMargins,
	listStyle,
	monospacedDigit,
	onAppear,
	onDisappear,
	onTapGesture,
	padding,
	scrollContentBackground,
	scrollDisabled,
	shapes,
	tint,
	useScrollGeometryChange,
} from "@expo/ui/swift-ui/modifiers";
import { Children, Fragment, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { useShakeToReportHold } from "../monitoring/shake-to-report";
import {
	metrics,
	SECTION_FOOTER_INK,
	SECTION_HEADER_INK,
	useAppearance,
	useTokens,
} from "../theme";
import {
	type InsetListProps,
	type InsetRowProps,
	ROW_AVATAR,
	type RowLeading,
	rowSpokenLabel,
	swipeActions,
} from "./inset-list.shared";
import { STACK_FONT_SCALE } from "./text-scale";

/** Until the list reports its geometry: rows at the native default, plus chrome. */
function estimateHeight(rows: number, header?: string, footer?: string) {
	return rows * 52 + (header ? 44 : 20) + (footer ? 36 : 20);
}

export function InsetList({ header, footer, children }: InsetListProps) {
	const tokens = useTokens();
	const { scheme } = useAppearance();
	const [measured, setMeasured] = useState<number | null>(null);
	const geometry = useScrollGeometryChange((g) => {
		if (g.contentHeight > 0) setMeasured(Math.ceil(g.contentHeight));
	});
	const height =
		measured ?? estimateHeight(Children.count(children), header, footer);

	return (
		<View style={{ marginHorizontal: -metrics.screenGutter }}>
			<Host
				colorScheme={scheme}
				seedColor={tokens.accent}
				ignoreSafeArea="all"
				style={{ width: "100%", height }}
			>
				<List
					modifiers={[
						listStyle("insetGrouped"),
						scrollDisabled(true),
						scrollContentBackground("hidden"),
						...(geometry ? [geometry] : []),
					]}
				>
					<Section
						modifiers={[
							listSectionMargins({ edges: "vertical", length: 0 }),
							listSectionMargins({
								edges: "horizontal",
								length: metrics.screenGutter,
							}),
						]}
						header={
							header ? (
								<Text
									modifiers={[
										font({ textStyle: "subheadline", weight: "semibold" }),
										foregroundStyle(tokens[SECTION_HEADER_INK]),
									]}
								>
									{header}
								</Text>
							) : undefined
						}
						footer={
							footer ? (
								<Text modifiers={[foregroundStyle(tokens[SECTION_FOOTER_INK])]}>
									{footer}
								</Text>
							) : undefined
						}
					>
						{children}
					</Section>
				</List>
			</Host>
		</View>
	);
}

function Leading({ leading }: { leading: RowLeading }) {
	const tokens = useTokens();
	if ("illustration" in leading)
		return <RNHostView matchContents>{leading.illustration}</RNHostView>;
	if (!("initial" in leading) && !leading.circle) {
		return (
			<Image
				systemName={leading.symbol}
				size={20}
				color={tokens.accentInk}
				modifiers={[frame({ width: 28 })]}
			/>
		);
	}
	const circle = [
		frame({ width: ROW_AVATAR, height: ROW_AVATAR }),
		background(tokens.accentDim),
		clipShape("circle"),
	];
	return "initial" in leading ? (
		<Text
			modifiers={[
				// Fixed, like the circle it sits in.
				font({ size: 14, weight: "bold" }),
				foregroundStyle(tokens.accentInk),
				...circle,
			]}
		>
			{leading.initial}
		</Text>
	) : (
		<Image
			systemName={leading.symbol}
			size={15}
			color={tokens.accentInk}
			modifiers={[font({ weight: "semibold" }), ...circle]}
		/>
	);
}

export function InsetRow({
	leading,
	title,
	secondary,
	value,
	trailing,
	chevron = false,
	external = false,
	accessibilityHint,
	accent = false,
	destructive = false,
	onPress,
	actions,
}: InsetRowProps) {
	const tokens = useTokens();
	const { width, fontScale } = useWindowDimensions();
	const stacked = fontScale >= STACK_FONT_SCALE;
	const illustrated = leading && "illustration" in leading;
	const limit = illustrated || fontScale > 1 ? [] : [lineLimit(2)];
	const spoken = rowSpokenLabel({ leading, title, secondary, value });
	const swipe = swipeActions(actions ?? []);
	const shake = useShakeToReportHold();
	const hint = accessibilityHint
		? [accessibilityHintModifier(accessibilityHint)]
		: [];

	const valueText = value ? (
		<Text
			modifiers={[
				font({ textStyle: "subheadline" }),
				foregroundStyle(tokens.textMuted),
				monospacedDigit(),
			]}
		>
			{value}
		</Text>
	) : null;

	const row = (
		<HStack
			spacing={illustrated ? 11 : 12}
			modifiers={[
				contentShape(shapes.rectangle()),
				listRowBackground(tokens.surface),
				...(trailing ? [] : [accessibilityElement("ignore")]),
				...(trailing ? [] : [accessibilityLabel(spoken), ...hint]),
				...(onPress && !trailing
					? [onTapGesture(onPress), accessibilityAddTraits(["isButton"])]
					: []),
			]}
		>
			{leading ? <Leading leading={leading} /> : null}
			<VStack
				alignment="leading"
				spacing={1}
				modifiers={[
					// All the width there is, in place of the spacer.
					...(stacked
						? [frame({ maxWidth: Infinity, alignment: "leading" })]
						: []),
					...(trailing
						? [
								frame({ minHeight: metrics.rowMinHeight }),
								contentShape(shapes.rectangle()),
								accessibilityElement("ignore"),
								accessibilityLabel(spoken),
								...hint,
								...(onPress
									? [
											onTapGesture(onPress),
											accessibilityAddTraits(["isButton"]),
										]
									: []),
							]
						: []),
				]}
			>
				<Text
					modifiers={[
						font({ textStyle: "body", weight: "semibold" }),
						foregroundStyle(
							destructive
								? tokens.danger
								: accent
									? tokens.accent
									: tokens.text,
						),
						...limit,
					]}
				>
					{title}
				</Text>
				{secondary ? (
					<Text
						modifiers={[
							font({ textStyle: "footnote" }),
							foregroundStyle(tokens.textMuted),
							...limit,
						]}
					>
						{secondary}
					</Text>
				) : null}
				{stacked && !trailing ? valueText : null}
			</VStack>
			{stacked ? null : <Spacer />}
			{trailing ? (
				<RNHostView matchContents>{trailing}</RNHostView>
			) : stacked ? null : (
				valueText
			)}
			{chevron || external ? (
				<Image
					systemName={external ? "arrow.up.forward" : "chevron.right"}
					size={13}
					color={tokens.textFaint}
					modifiers={[font({ weight: "semibold" })]}
				/>
			) : null}
		</HStack>
	);

	if (!actions || actions.length === 0) return row;

	const withMenu = (
		<ContextMenu>
			<ContextMenu.Items>
				{actions.map((action) => (
					<Fragment key={action.key}>
						<Button
							key={action.key}
							label={action.label}
							modifiers={[
								tint(action.destructive ? tokens.danger : tokens.text),
							]}
							systemImage={action.systemImage}
							role={action.destructive ? "destructive" : "default"}
							onPress={action.onPress}
						/>
						{action.dividerAfter ? <Divider /> : null}
					</Fragment>
				))}
			</ContextMenu.Items>
			<ContextMenu.Trigger>{row}</ContextMenu.Trigger>
			<ContextMenu.Preview>
				{/* The menu is presented from the root view controller, so shake waits
				    while its preview is on screen. SwiftUI has no open or close
				    callback for a context menu; the preview's appearance is the signal. */}
				<VStack
					spacing={0}
					modifiers={[
						frame({ width: width - 64 }),
						padding({ all: 16 }),
						onAppear(shake.hold),
						onDisappear(shake.release),
					]}
				>
					{row}
				</VStack>
			</ContextMenu.Preview>
		</ContextMenu>
	);

	if (swipe.length === 0) return withMenu;

	return (
		<SwipeActions>
			{withMenu}
			{/* Off explicitly: Expo UI defaults to SwiftUI's full-swipe-runs-it. */}
			<SwipeActions.Actions edge="trailing" allowsFullSwipe={false}>
				{[...swipe].reverse().map((action) => (
					<Button
						key={action.key}
						label={action.label}
						role={action.destructive ? "destructive" : "default"}
						systemImage={action.systemImage}
						onPress={action.onPress}
						modifiers={[
							tint(action.destructive ? tokens.danger : tokens.swipeNeutral),
						]}
					/>
				))}
			</SwipeActions.Actions>
		</SwipeActions>
	);
}
