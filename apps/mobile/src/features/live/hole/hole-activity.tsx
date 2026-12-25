/**
 * The component runs in the widget extension's own runtime (the 'widget'
 * directive), so everything it uses is declared inside it and every value
 * arrives through props.
 */
import { HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
	accessibilityLabel,
	fixedSize,
	font,
	foregroundStyle,
	lineLimit,
	monospacedDigit,
	padding,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity, type LiveActivityEnvironment } from "expo-widgets";

export type HoleActivityProps = {
	/** "Hole 7" in the app's language. */
	hole: string;
	/** "7": the Dynamic Island's room. */
	holeShort: string;
	/** "Par 4 · De Oosterhoutse". */
	detail: string;
	/** "Par 4": the watch's room. */
	par: string;
	/** Gross score so far against par ("+3", "E"), "" before any: the owner's, or their team's in a scramble. */
	score: string;
	front: string;
	center: string;
	playsLike?: string;
	back: string;
	/** "m" or "yd". */
	unit: string;
	/** Localized F / C / B captions. */
	frontLabel: string;
	centerLabel: string;
	backLabel: string;
};

const HoleActivity = (
	props: HoleActivityProps,
	environment: LiveActivityEnvironment,
) => {
	"widget";
	// The widget runtime cannot import the app's tokens, so the palette is
	// declared here. `target` is the course yellow (`course.target` in
	// src/theme/tokens.ts); keep them equal.
	const palette = {
		target: "#ffd60a",
		reducedLuminance: "#ffffff",
		muted: "#9aa59e",
	};
	const accent = environment.isLuminanceReduced
		? palette.reducedLuminance
		: palette.target;
	const muted = palette.muted;
	const side = (label: string, value: string) => (
		<VStack spacing={0}>
			<Text
				modifiers={[
					font({ size: 11, weight: "semibold" }),
					foregroundStyle(muted),
					lineLimit(1),
					fixedSize(),
				]}
			>
				{label}
			</Text>
			<Text
				modifiers={[
					font({ size: 20, weight: "semibold" }),
					monospacedDigit(),
					lineLimit(1),
					fixedSize(),
				]}
			>
				{value}
			</Text>
		</VStack>
	);
	const smallSide = (label: string, value: string) => (
		<VStack spacing={0}>
			<Text
				modifiers={[
					font({ size: 10, weight: "semibold" }),
					foregroundStyle(muted),
					lineLimit(1),
				]}
			>
				{label}
			</Text>
			<Text
				modifiers={[
					font({ size: 17, weight: "semibold" }),
					monospacedDigit(),
					lineLimit(1),
					fixedSize(),
				]}
			>
				{value}
			</Text>
		</VStack>
	);
	return {
		// The Apple Watch Smart Stack (and CarPlay): two short rows.
		bannerSmall: (
			<VStack
				alignment="leading"
				spacing={4}
				modifiers={[padding({ horizontal: 10, vertical: 8 })]}
			>
				<HStack alignment="firstTextBaseline" spacing={6}>
					<Text modifiers={[font({ size: 15, weight: "bold" }), lineLimit(1)]}>
						{props.hole}
					</Text>
					<Text
						modifiers={[
							font({ size: 13 }),
							foregroundStyle(muted),
							lineLimit(1),
						]}
					>
						{props.par}
					</Text>
					<Spacer />
					<Text
						modifiers={[
							font({ size: 15, weight: "bold" }),
							monospacedDigit(),
							lineLimit(1),
							fixedSize(),
						]}
					>
						{props.score}
					</Text>
				</HStack>
				<HStack alignment="bottom">
					{smallSide(props.frontLabel, props.front)}
					<Spacer />
					<VStack spacing={0}>
						<Text
							modifiers={[
								font({ size: 10, weight: "semibold" }),
								...(props.playsLike
									? [
											accessibilityLabel(
												`${props.centerLabel}, ${props.playsLike} ${props.unit}`,
											),
										]
									: []),
								foregroundStyle(accent),
								lineLimit(1),
							]}
						>
							{props.playsLike ?? props.centerLabel}
						</Text>
						<HStack alignment="lastTextBaseline" spacing={2}>
							<Text
								modifiers={[
									font({ size: 24, weight: "heavy" }),
									monospacedDigit(),
									foregroundStyle(accent),
									lineLimit(1),
									fixedSize(),
								]}
							>
								{props.center}
							</Text>
							<Text
								modifiers={[
									font({ size: 11, weight: "semibold" }),
									foregroundStyle(accent),
								]}
							>
								{props.unit}
							</Text>
						</HStack>
					</VStack>
					<Spacer />
					{smallSide(props.backLabel, props.back)}
				</HStack>
			</VStack>
		),
		banner: (
			<HStack modifiers={[padding({ horizontal: 16, vertical: 12 })]}>
				<VStack alignment="leading" spacing={2}>
					<Text modifiers={[font({ size: 20, weight: "bold" })]}>
						{props.hole}
					</Text>
					<Text
						modifiers={[
							font({ size: 13 }),
							foregroundStyle(muted),
							lineLimit(2),
						]}
					>
						{props.detail}
					</Text>
				</VStack>
				<Spacer />
				<HStack spacing={14}>
					{side(props.frontLabel, props.front)}
					<VStack spacing={0}>
						<Text
							modifiers={[
								font({ size: 11, weight: "semibold" }),
								foregroundStyle(accent),
								lineLimit(1),
								fixedSize(),
							]}
						>
							{props.centerLabel}
						</Text>
						<Text
							modifiers={[
								font({ size: 34, weight: "heavy" }),
								monospacedDigit(),
								foregroundStyle(accent),
								lineLimit(1),
								fixedSize(),
							]}
						>
							{props.center}
						</Text>
						{props.playsLike ? (
							<Text
								modifiers={[
									font({ size: 12, weight: "semibold" }),
									monospacedDigit(),
									lineLimit(1),
									fixedSize(),
									accessibilityLabel(`${props.playsLike} ${props.unit}`),
								]}
							>
								{props.playsLike}
							</Text>
						) : null}
					</VStack>
					{side(props.backLabel, props.back)}
				</HStack>
			</HStack>
		),
		compactLeading: (
			<HStack spacing={3}>
				<Image systemName="flag.fill" color={accent} />
				<Text modifiers={[font({ weight: "semibold" })]}>
					{props.holeShort}
				</Text>
			</HStack>
		),
		compactTrailing: (
			<Text
				modifiers={[
					font({ weight: "bold" }),
					monospacedDigit(),
					foregroundStyle(accent),
				]}
			>
				{props.center}
			</Text>
		),
		minimal: (
			<Text modifiers={[font({ size: 12, weight: "bold" }), monospacedDigit()]}>
				{props.center}
			</Text>
		),
		expandedLeading: (
			<VStack alignment="leading" modifiers={[padding({ leading: 8 })]}>
				<Text modifiers={[font({ size: 17, weight: "bold" })]}>
					{props.hole}
				</Text>
				<Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>
					{props.detail}
				</Text>
			</VStack>
		),
		expandedTrailing: (
			<VStack
				alignment="trailing"
				spacing={0}
				modifiers={[padding({ trailing: 8 })]}
			>
				<Text
					modifiers={[
						font({ size: 30, weight: "heavy" }),
						monospacedDigit(),
						foregroundStyle(accent),
						lineLimit(1),
						fixedSize(),
					]}
				>
					{props.center}
				</Text>
				<Text modifiers={[font({ size: 11 }), foregroundStyle(muted)]}>
					{props.unit}
				</Text>
			</VStack>
		),
		expandedBottom: (
			<HStack modifiers={[padding({ horizontal: 8 })]}>
				{side(props.frontLabel, props.front)}
				<Spacer />
				{side(props.backLabel, props.back)}
			</HStack>
		),
	};
};

export default createLiveActivity("HoleActivity", HoleActivity);
