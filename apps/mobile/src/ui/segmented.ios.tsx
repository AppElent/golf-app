import { Host, HStack, Image, Menu, Picker, Text } from "@expo/ui/swift-ui";
import {
	accessibilityHidden,
	accessibilityLabel,
	font,
	frame,
	imageScale,
	multilineTextAlignment,
	pickerStyle,
	tag,
} from "@expo/ui/swift-ui/modifiers";
import { metrics, spacing, useAppearance } from "../theme";
import {
	MAX_SEGMENTS,
	type SegmentedProps,
	useLabelsFit,
} from "./segmented.shared";

/** Native selection; use a menu when a segmented row would truncate choices. */
export function Segmented<Value extends string>({
	options,
	value,
	onChange,
}: SegmentedProps<Value>) {
	const { scheme, colors } = useAppearance();
	const menu = !useLabelsFit(options) || options.length > MAX_SEGMENTS;
	const picker = (
		<Picker<Value>
			selection={value}
			onSelectionChange={onChange}
			modifiers={[pickerStyle(menu ? "inline" : "segmented")]}
		>
			{options.map((option) => (
				<Text
					key={option.value}
					modifiers={[tag(option.value), accessibilityLabel(option.label)]}
				>
					{option.label}
				</Text>
			))}
		</Picker>
	);
	return (
		<Host
			ignoreSafeArea="all"
			colorScheme={scheme}
			seedColor={colors.accent}
			matchContents={{ vertical: true }}
			// The segments are lower than the hit target; the default is the top edge.
			alignment="leading"
			style={{ minHeight: metrics.hitTarget, width: "100%" }}
		>
			{menu ? (
				// A `menu` picker reports the height of one line even when its value
				// wraps, so large text was cut off. A label of our own is measured whole.
				<Menu
					label={
						<HStack
							spacing={spacing.sm}
							modifiers={[frame({ minHeight: metrics.hitTarget })]}
						>
							<Text modifiers={[multilineTextAlignment("leading")]}>
								{options.find((option) => option.value === value)?.label ?? ""}
							</Text>
							<Image
								systemName="chevron.up.chevron.down"
								modifiers={[
									font({ textStyle: "footnote" }),
									imageScale("small"),
									accessibilityHidden(true),
								]}
							/>
						</HStack>
					}
				>
					{picker}
				</Menu>
			) : (
				picker
			)}
		</Host>
	);
}
