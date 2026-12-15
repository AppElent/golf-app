import { clubKind } from "@fairway/core/club-kind";
import { useEffect, useRef } from "react";
import { AccessibilityInfo, View } from "react-native";
import { useI18n } from "../../../i18n";
import { spacing } from "../../../theme";
import { AppText } from "../../../ui/text";
import { ClubPicture } from "./club-picture";

export function ClubPreview({ name }: { name: string }) {
	const { t } = useI18n();
	const kind = clubKind(name);
	const label = kind ? t.clubs.kinds[kind] : null;
	const previous = useRef(kind);
	useEffect(() => {
		if (previous.current !== kind && label)
			AccessibilityInfo.announceForAccessibility(label);
		previous.current = kind;
	}, [kind, label]);
	return (
		<View
			accessible
			accessibilityLabel={[t.clubs.typeFromName, label]
				.filter(Boolean)
				.join(", ")}
			style={{
				flexDirection: "row",
				alignItems: "center",
				padding: spacing.md,
				gap: 11,
			}}
		>
			{kind ? <ClubPicture kind={kind} /> : null}
			<View style={{ flex: 1 }}>
				<AppText variant="label">{t.clubs.typeFromName}</AppText>
				{label ? <AppText variant="row">{label}</AppText> : null}
			</View>
		</View>
	);
}
