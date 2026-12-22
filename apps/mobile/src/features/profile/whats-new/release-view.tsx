import {
	type WhatsNewItem,
	type WhatsNewRelease,
	type WhatsNewScreenshot,
	whatsNewDate,
} from "@fairway/core/whats-new";
import { Image, StyleSheet, View } from "react-native";
import { dateLocale, fmt, type Locale, useI18n } from "../../../i18n";
import { radius, spacing, type Tokens, useThemedStyles } from "../../../theme";
import { InsetSection } from "../../../ui/inset-section";
import { AppText } from "../../../ui/text";

export function releaseDate(date: string, locale: Locale): string {
	return whatsNewDate(date).toLocaleDateString(dateLocale(locale), {
		day: "numeric",
		month: "long",
		year: "numeric",
	});
}

/** "Version 1.1.0", or "On the web" for a web-only release. */
export function useReleaseName() {
	const { t } = useI18n();
	return (release: WhatsNewRelease) =>
		release.version
			? fmt(t.whatsNew.version, { version: release.version })
			: t.whatsNew.webRelease;
}

/** One release as a grouped section: its updates newest first, each by date. */
export function ReleaseSection({
	release,
	current,
}: {
	release: WhatsNewRelease;
	/** This phone runs it. */
	current?: boolean;
}) {
	const { t } = useI18n();
	const name = useReleaseName()(release);
	return (
		<InsetSection header={current ? `${name} · ${t.whatsNew.current}` : name}>
			<ReleaseBody release={release} />
		</InsetSection>
	);
}

/** A release's updates, without the card around them. */
export function ReleaseBody({ release }: { release: WhatsNewRelease }) {
	const { t, locale } = useI18n();
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.updates}>
			{release.updates.map((update, i) => (
				<View
					// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
					key={i}
					style={[styles.update, i > 0 && styles.divided]}
				>
					<AppText variant="label" accessibilityRole="header">
						{releaseDate(update.date, locale)}
					</AppText>
					{update.new.map((item, j) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
						<NewItem key={j} item={item} locale={locale} />
					))}
					{update.fixed.length > 0 ? (
						<View style={styles.fixed}>
							<AppText variant="label">{t.whatsNew.fixedHeading}</AppText>
							{update.fixed.map((line, k) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: feed entries are positional and never reorder; text may repeat
								<View key={k} style={styles.bullet}>
									<AppText variant="secondary" importantForAccessibility="no">
										•
									</AppText>
									<AppText variant="secondary" style={styles.bulletText}>
										{line[locale]}
									</AppText>
								</View>
							))}
						</View>
					) : null}
				</View>
			))}
		</View>
	);
}

function NewItem({ item, locale }: { item: WhatsNewItem; locale: Locale }) {
	const styles = useThemedStyles(createStyles);
	return (
		<View style={styles.item}>
			<AppText variant="heading">{item.title[locale]}</AppText>
			<AppText variant="secondary">{item.body[locale]}</AppText>
			{item.screenshots.length > 0 ? (
				<View style={styles.shots}>
					{item.screenshots.map((shot) => (
						<Screenshot key={shot.url} shot={shot} locale={locale} />
					))}
				</View>
			) : null}
		</View>
	);
}

/** Laid out at the image's own aspect ratio before it loads. */
function Screenshot({
	shot,
	locale,
}: {
	shot: WhatsNewScreenshot;
	locale: Locale;
}) {
	const styles = useThemedStyles(createStyles);
	return (
		<Image
			source={{ uri: shot.url }}
			accessible
			accessibilityRole="image"
			accessibilityLabel={shot.alt[locale]}
			resizeMode="contain"
			style={[styles.shot, { aspectRatio: shot.width / shot.height }]}
		/>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		updates: { gap: spacing.md },
		update: { gap: spacing.md },
		divided: {
			paddingTop: spacing.md,
			borderTopWidth: StyleSheet.hairlineWidth,
			borderTopColor: colors.separator,
		},
		item: { gap: spacing.xs },
		shots: {
			flexDirection: "row",
			alignItems: "flex-start",
			gap: spacing.sm,
			marginTop: spacing.sm,
		},
		shot: {
			flex: 1,
			borderRadius: radius.lg,
			backgroundColor: colors.surface2,
		},
		fixed: { gap: spacing.xs },
		bullet: { flexDirection: "row", gap: spacing.sm },
		bulletText: { flex: 1 },
	});
