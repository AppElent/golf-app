import {
	type MissingCourseError,
	NETHERLANDS_REGION,
} from "@fairway/core/course-suggestion";
import type { LatLng } from "@fairway/core/geo";
import { NEW_SCORECARD_COURSE_URL } from "@fairway/core/web-app";
import { useConvexConnectionState, useMutation } from "convex/react";
import * as Crypto from "expo-crypto";
import { Image } from "expo-image";
import { Stack, usePreventRemove, useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Linking,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	useWindowDimensions,
	View,
} from "react-native";
import MapView, { type Region } from "react-native-maps";
import { api, type Id } from "../../../convex/api";
import { CONVEX_SITE_URL, useConvexToken } from "../../../convex/http-actions";
import { haptics } from "../../../feedback/haptics";
import { fmt, useI18n } from "../../../i18n";
import {
	metrics,
	radius,
	spacing,
	type Tokens,
	useThemedStyles,
	useTokens,
} from "../../../theme";
import { GhostButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { FormScreen, FormSection, FormTextField } from "../../../ui/form";
import { InsetList, InsetRow } from "../../../ui/inset-list";
import { NavHeader } from "../../../ui/nav-header";
import { AppText } from "../../../ui/text";
import { STACK_FONT_SCALE } from "../../../ui/text-scale";
import { useToast } from "../../../ui/toast";
import { useCurrentPosition } from "../../location/position/use-current-position";
import { openInBrowser } from "../../profile/open-in-browser";
import { photoBytes, pickScorecardPhoto } from "./scorecard-photo";
import {
	type ClubDraft,
	canSend,
	isDirty,
	refusalCode,
	uploadPhoto,
} from "./suggest-club-model";

/** About 1 km across around the phone's position. */
const NEARBY_DELTA = 0.012;
/**
 * The photo upload and the suggestion together. Convex holds a mutation until
 * it reconnects; past this the user sees "Not sent" and may resend, which the
 * retry key makes safe.
 */
const SEND_TIMEOUT_MS = 30_000;

function withTimeout<T>(
	promise: Promise<T>,
	ms: number,
	onTimeout: () => void,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			onTimeout();
			reject(new Error("Timed out."));
		}, ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const regionAround = ({ lat, lng }: LatLng): Region => ({
	latitude: lat,
	longitude: lng,
	latitudeDelta: NEARBY_DELTA,
	longitudeDelta: NEARBY_DELTA,
});

const toLatLng = (region: Pick<Region, "latitude" | "longitude">): LatLng => ({
	lat: region.latitude,
	lng: region.longitude,
});

/**
 * "Course not listed?" → "Suggest your club" (APP-2064,
 * designs/catalog/course-not-listed_final.md): the club's name, a pin moved
 * onto it on the map, and an optional scorecard photo. A pushed screen with
 * Cancel and Send in the toolbar; after sending it shows the confirmation in
 * place, so Back returns to the picker.
 */
export function SuggestClubScreen({ initialClub }: { initialClub: string }) {
	const router = useRouter();
	const { t } = useI18n();
	const colors = useTokens();
	const styles = useThemedStyles(createStyles);
	const toast = useToast();
	const confirm = useConfirm();
	const getToken = useConvexToken();
	const suggestMissing = useMutation(api.courses.suggestMissing);
	const connection = useConvexConnectionState();
	const { fontScale } = useWindowDimensions();
	const { state: position, request: requestLocation } = useCurrentPosition();
	const map = useRef<MapView>(null);

	// One retry key per sent content: resending the same draft after a lost
	// answer files nothing new, and an edited draft is a new suggestion, so
	// the confirmation never names a club other than the one filed.
	const retry = useRef<{ key: string; content: string } | null>(null);
	const [draft, setDraft] = useState<ClubDraft>({
		club: initialClub,
		location: {
			lat: NETHERLANDS_REGION.latitude,
			lng: NETHERLANDS_REGION.longitude,
		},
		moved: false,
		photo: null,
	});
	// The photo's upload for one submission, so a resend of it skips the
	// upload. A photo the server may already have attached to an earlier
	// submission goes up again under a new key for a new one; one the server
	// refused that submission without attaching (`free`) is reused.
	const photoUpload = useRef<{
		submissionKey: string;
		photoKey: string;
		uploadKey: string;
		id: Id<"suggestionPhotos"> | null;
		free: boolean;
	} | null>(null);
	const [sending, setSending] = useState(false);
	// The form is locked while a send is under way: the send carries the
	// draft as it was, and its success replaces the form.
	const [picking, setPicking] = useState(false);
	// The latest send: a timed-out one that answers late must not touch
	// the state of the one after it.
	const attempt = useRef(0);
	const [failed, setFailed] = useState(false);
	const [refusal, setRefusal] = useState<MissingCourseError | null>(null);
	const [sentClub, setSentClub] = useState<string | null>(null);

	// The map follows the first fix until the user moves it.
	const here = position.status === "ready" ? position.position : null;
	const centred = useRef(false);
	// Set by a touch on the map: Apple Maps never reports `isGesture`. Read
	// here too, so a fix arriving mid-drag doesn't pull the map away.
	const touched = useRef(false);
	// "Show my location" pressed before there was a fix: go there once it comes.
	const locateWanted = useRef(false);
	// A map not yet loaded drops a move: a fix known when the screen opens
	// waits for it.
	const [mapReady, setMapReady] = useState(false);
	useEffect(() => {
		// A wish to go to the fix waits out a send, then runs.
		if (!here || sending || !mapReady) return;
		if (locateWanted.current) {
			locateWanted.current = false;
			centred.current = true;
			map.current?.animateToRegion(regionAround(here));
			return;
		}
		if (centred.current || draft.moved || touched.current) return;
		centred.current = true;
		map.current?.animateToRegion(regionAround(here), 0);
	}, [here, draft.moved, sending, mapReady]);

	// Leaving while a send is under way is allowed: the send goes on, and its
	// retry key keeps a resend from filing it twice.
	const [discarding, setDiscarding] = useState(false);
	const dirty =
		sentClub === null && !sending && !discarding && isDirty(draft, initialClub);
	usePreventRemove(dirty, async ({ repeat }) => {
		const discard = await confirm({
			title: t.courses.suggestDiscardMessage,
			confirmLabel: t.courses.suggestDiscard,
			cancelLabel: t.courses.suggestKeepEditing,
			destructive: true,
		});
		if (!discard) return;
		// `repeat` lifts the guard and replays the blocked action; the state
		// keeps `preventRemove` in step with it.
		setDiscarding(true);
		repeat();
	});

	const update = (patch: Partial<ClubDraft>) => {
		setDraft((d) => ({ ...d, ...patch }));
		setFailed(false);
	};

	const locate = async () => {
		if (here) {
			map.current?.animateToRegion(regionAround(here));
			return;
		}
		locateWanted.current = true;
		// Asks when it still may; once refused for good, only Settings can.
		const { granted, canAskAgain } = await requestLocation();
		// Refused for good: only Settings can allow it, and the wish to go
		// there stays for the fix that follows the trip back.
		if (!granted && !canAskAgain) void Linking.openSettings();
		else if (!granted) locateWanted.current = false;
	};

	const pick = async (source: "camera" | "library") => {
		// Send waits for the photo, so it goes with the draft.
		setPicking(true);
		try {
			const photo = await pickScorecardPhoto(source);
			if (photo) {
				update({ photo });
				if (refusal === "suggestionPhoto") setRefusal(null);
			}
		} catch {
			toast.error(t.courses.suggestPhotoFailed);
		} finally {
			setPicking(false);
		}
	};

	const send = async () => {
		if (sending || picking || !canSend(draft)) return;
		setFailed(false);
		setRefusal(null);
		// Offline: say so now rather than hold a send Convex would queue.
		if (connection.hasEverConnected && !connection.isWebSocketConnected) {
			setFailed(true);
			return;
		}
		const { club, location, photo } = draft;
		const content = JSON.stringify([
			club.trim(),
			location,
			photo?.uploadKey ?? null,
		]);
		if (retry.current?.content !== content) {
			retry.current = { key: Crypto.randomUUID(), content };
		}
		const submissionKey = retry.current.key;
		const thisAttempt = ++attempt.current;
		setSending(true);
		const abort = new AbortController();
		const deliver = async () => {
			let photoId: Id<"suggestionPhotos"> | undefined;
			if (photo) {
				let upload = photoUpload.current;
				if (
					upload?.submissionKey !== submissionKey ||
					upload.photoKey !== photo.uploadKey
				) {
					const samePhoto = upload?.photoKey === photo.uploadKey;
					upload =
						samePhoto && upload?.free && upload.id
							? { ...upload, submissionKey, free: false }
							: {
									submissionKey,
									photoKey: photo.uploadKey,
									uploadKey: samePhoto ? Crypto.randomUUID() : photo.uploadKey,
									id: null,
									free: false,
								};
					photoUpload.current = upload;
				}
				if (!upload.id) {
					const token = await getToken();
					if (!token) throw new Error("Not signed in.");
					const id = await uploadPhoto({
						siteUrl: CONVEX_SITE_URL,
						token,
						uploadKey: upload.uploadKey,
						body: await photoBytes(photo.uri),
						signal: abort.signal,
					});
					upload.id = id as Id<"suggestionPhotos">;
				}
				photoId = upload.id;
				// Free only until this attempt: it may attach the photo.
				upload.free = false;
			}
			try {
				await suggestMissing({ club, location, photoId, submissionKey });
			} catch (error) {
				// A refusal rolls the submission back, so the photo stays free for
				// the next one, unless it was the photo itself that was refused.
				const code = refusalCode(error);
				const upload = photoUpload.current;
				if (
					photoId &&
					attempt.current === thisAttempt &&
					upload?.submissionKey === submissionKey &&
					code &&
					code !== "suggestionPhoto"
				) {
					upload.free = true;
				}
				throw error;
			}
		};
		try {
			await withTimeout(deliver(), SEND_TIMEOUT_MS, () => abort.abort());
			haptics.saveConfirmed();
			setSentClub(club.trim());
		} catch (error) {
			const code = refusalCode(error);
			if (code) setRefusal(code);
			else setFailed(true);
		} finally {
			setSending(false);
		}
	};

	// Memoized: a new options object per render re-renders the header.
	const headerOptions = useMemo(
		() => ({
			headerLargeTitle: false,
			headerStyle: { backgroundColor: colors.bg },
			headerTransparent: false,
			headerShadowVisible: false,
		}),
		[colors.bg],
	);

	const playToday = (hint: string) => (
		<InsetRow
			leading={{ symbol: "plus" }}
			title={t.courses.newFromCard}
			secondary={hint}
			accent
			external
			accessibilityHint={t.profile.opensInBrowser}
			onPress={() => {
				void openInBrowser(NEW_SCORECARD_COURSE_URL, {
					title: t.courses.newFromCard,
					message: t.profile.browserFailed,
				});
			}}
		/>
	);

	if (sentClub !== null) {
		return (
			<>
				<NavHeader
					title=""
					right={{ label: t.common.done, onPress: () => router.back() }}
				/>
				<Stack.Screen options={headerOptions} />
				<ScrollView
					contentInsetAdjustmentBehavior="automatic"
					contentContainerStyle={styles.sent}
				>
					<View style={styles.check}>
						<SymbolView
							name={{ ios: "checkmark", android: "check" }}
							size={28}
							weight="semibold"
							tintColor={colors.accent}
						/>
					</View>
					<AppText variant="title" accessibilityRole="header">
						{t.courses.suggestSentTitle}
					</AppText>
					<AppText variant="secondary" style={styles.sentBody}>
						{fmt(t.courses.suggestSentBody, { club: sentClub })}
					</AppText>
					<View style={styles.sentList}>
						<InsetList header={t.courses.suggestPlayToday}>
							{playToday(t.courses.suggestPlayTodayHint)}
						</InsetList>
					</View>
				</ScrollView>
			</>
		);
	}

	const errorText = (code: MissingCourseError | null) =>
		code ? t.courses.suggestErrors[code] : undefined;
	const mapHeight = fontScale >= STACK_FONT_SCALE ? 160 : 190;
	const locationOff =
		position.status === "denied" ||
		position.status === "unavailable" ||
		position.status === "unknown";

	return (
		<>
			<NavHeader
				title={t.courses.suggestTitle}
				left={{ label: t.common.cancel, onPress: () => router.back() }}
				right={{
					label: t.courses.suggestSend,
					onPress: () => void send(),
					disabled: sending || picking || !canSend(draft),
				}}
			/>
			<Stack.Screen options={headerOptions} />
			<FormScreen>
				<FormSection>
					<FormTextField
						label={t.courses.suggestClubLabel}
						placeholder={t.courses.suggestClubPlaceholder}
						value={draft.club}
						editable={!sending}
						onChangeText={(club) => {
							update({ club });
							if (refusal === "suggestionClub") setRefusal(null);
						}}
						autoCapitalize="words"
						autoCorrect={false}
						maxLength={80}
						returnKeyType="done"
						error={
							refusal === "suggestionClub" ? errorText(refusal) : undefined
						}
					/>
				</FormSection>

				<View style={styles.block}>
					<AppText variant="label">{t.courses.suggestWhere}</AppText>
					<View
						pointerEvents={sending ? "none" : "auto"}
						style={[styles.map, { height: mapHeight }]}
					>
						<View
							style={StyleSheet.absoluteFill}
							onTouchStart={() => {
								touched.current = true;
								// Moving the map yourself outranks a pending Locate.
								locateWanted.current = false;
							}}
						>
							<MapView
								ref={map}
								style={StyleSheet.absoluteFill}
								mapType={Platform.OS === "ios" ? "hybrid" : "satellite"}
								initialRegion={NETHERLANDS_REGION}
								onMapReady={() => setMapReady(true)}
								showsUserLocation={here !== null}
								showsPointsOfInterests={false}
								rotateEnabled={false}
								pitchEnabled={false}
								accessibilityLabel={t.courses.suggestMapLabel}
								onRegionChangeComplete={(region, details) => {
									setDraft((d) => ({
										...d,
										location: toLatLng(region),
										moved:
											d.moved || touched.current || details?.isGesture === true,
									}));
									if (refusal === "suggestionLocation") setRefusal(null);
								}}
							/>
						</View>
						<View pointerEvents="none" style={styles.pin}>
							<SymbolView
								name={{ ios: "mappin", android: "location_on" }}
								size={34}
								tintColor="#e5383b"
								weight="bold"
							/>
						</View>
						<Pressable
							accessibilityRole="button"
							accessibilityLabel={t.courses.suggestLocate}
							onPress={() => void locate()}
							hitSlop={8}
							style={styles.locate}
						>
							<SymbolView
								name={{ ios: "location.fill", android: "my_location" }}
								size={16}
								tintColor={colors.accent}
							/>
						</Pressable>
					</View>
					<AppText variant="caption">
						{locationOff
							? t.courses.suggestWhereNoLocation
							: t.courses.suggestWhereHint}
					</AppText>
					{refusal === "suggestionLocation" ? (
						<AppText accessibilityRole="alert" style={styles.error}>
							{errorText(refusal)}
						</AppText>
					) : null}
				</View>

				<View style={styles.block}>
					<AppText variant="label">{t.courses.suggestPhoto}</AppText>
					{draft.photo ? (
						<View style={styles.photoRow}>
							<Image
								source={{ uri: draft.photo.uri }}
								style={styles.thumb}
								contentFit="cover"
								accessibilityIgnoresInvertColors
							/>
							<View style={styles.flex}>
								<AppText variant="body">{t.courses.suggestPhotoName}</AppText>
								<AppText variant="caption">
									{t.courses.suggestPhotoPrivate}
								</AppText>
							</View>
							<Pressable
								accessibilityRole="button"
								onPress={() => update({ photo: null })}
								disabled={sending}
								hitSlop={8}
							>
								<AppText variant="control" style={styles.remove}>
									{t.courses.suggestRemovePhoto}
								</AppText>
							</Pressable>
						</View>
					) : (
						<>
							<View style={styles.photoButtons}>
								<GhostButton
									label={t.courses.suggestTakePhoto}
									onPress={() => void pick("camera")}
									disabled={sending || picking}
									style={styles.flex}
								/>
								<GhostButton
									label={t.courses.suggestChoosePhoto}
									onPress={() => void pick("library")}
									disabled={sending || picking}
									style={styles.flex}
								/>
							</View>
							<AppText variant="caption">{t.courses.suggestPhotoHint}</AppText>
						</>
					)}
					{refusal === "suggestionPhoto" || refusal === "suggestionLimit" ? (
						<AppText accessibilityRole="alert" style={styles.error}>
							{errorText(refusal)}
						</AppText>
					) : null}
				</View>

				{sending ? (
					<View style={styles.sending}>
						<ActivityIndicator color={colors.textMuted} />
					</View>
				) : failed ? (
					<View style={styles.failed} accessibilityRole="alert">
						<SymbolView
							name={{
								ios: "exclamationmark.triangle.fill",
								android: "warning",
							}}
							size={14}
							tintColor={colors.danger}
						/>
						<AppText style={[styles.error, styles.flex]}>
							{t.courses.suggestFailed}
						</AppText>
					</View>
				) : null}
			</FormScreen>
		</>
	);
}

const createStyles = (colors: Tokens) =>
	StyleSheet.create({
		block: { gap: spacing.sm },
		map: {
			borderRadius: radius.cardLg,
			borderCurve: "continuous",
			overflow: "hidden",
			backgroundColor: colors.surface2,
		},
		// The pin's point sits on the map's centre.
		pin: {
			...StyleSheet.absoluteFill,
			alignItems: "center",
			justifyContent: "center",
			paddingBottom: 34,
		},
		locate: {
			position: "absolute",
			top: spacing.sm,
			right: spacing.sm,
			width: 36,
			height: 36,
			borderRadius: radius.md,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surface,
		},
		photoButtons: { flexDirection: "row", gap: spacing.sm },
		photoRow: {
			flexDirection: "row",
			alignItems: "center",
			gap: spacing.md,
			padding: spacing.sm,
			borderRadius: radius.card,
			borderCurve: "continuous",
			backgroundColor: colors.surface,
		},
		thumb: {
			width: 44,
			height: 56,
			borderRadius: radius.sm,
			backgroundColor: colors.surface2,
		},
		remove: { color: colors.danger },
		error: { color: colors.danger, fontWeight: "600" },
		failed: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
		sending: { alignItems: "center", paddingVertical: spacing.sm },
		flex: { flex: 1 },
		sent: {
			alignItems: "center",
			paddingHorizontal: metrics.screenGutter,
			paddingTop: spacing.xxl,
			paddingBottom: spacing.xxl,
			gap: spacing.md,
		},
		check: {
			width: 64,
			height: 64,
			borderRadius: 32,
			alignItems: "center",
			justifyContent: "center",
			backgroundColor: colors.surface2,
		},
		sentBody: { textAlign: "center" },
		sentList: { alignSelf: "stretch", marginTop: spacing.md },
	});
