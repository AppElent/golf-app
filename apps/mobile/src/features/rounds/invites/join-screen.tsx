import { useUser } from "@clerk/expo";
import { isShareToken } from "@fairway/core/live-share";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { api } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { pendingLink, rememberPendingLink } from "../../../lib/pending-link";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { FormScreen, FormTextField } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useToast } from "../../../ui/toast";
import { useInviteAction } from "./use-invite-action";

export function JoinScreen({ token }: { token: string }) {
	const { t } = useI18n();
	const l = t.invite;
	const router = useRouter();
	const { user } = useUser();
	const [draft, setDraft] = useState<string>();
	const name = draft ?? user?.fullName?.slice(0, 60) ?? "";
	const { offline, busy, run } = useInviteAction();
	const valid = typeof token === "string" && isShareToken(token);
	const result = useLiveQuery(
		api.roundInvites.view,
		valid ? { token } : "skip",
	);
	const data = valid ? result : null;
	const join = useMutation(api.roundInvites.join);
	const withdraw = useMutation(api.roundInvites.withdraw);
	const confirm = useConfirm();
	const toast = useToast();
	const waiting = useRef(false);
	useEffect(() => {
		if (pendingLink() === `/join/${token}`) rememberPendingLink(null);
	}, [token]);
	useEffect(() => {
		if (waiting.current && data?.state === "choose") toast.error(l.retry);
		waiting.current = data?.state === "waiting";
	}, [data?.state, toast, l.retry]);
	const disabled = busy || !name.trim();
	async function claim(index: number, guest: string) {
		const label = fmt(l.confirm, { name: guest });
		if (
			await confirm({ title: label, message: l.waiting, confirmLabel: l.join })
		)
			await run(() => join({ token, name, index }));
	}
	function body() {
		if (offline) return <AppText>{t.liveShare.offline}</AppText>;
		if (data === undefined) return <SkeletonList rows={3} />;
		if (!data) return <AppText>{l.expired}</AppText>;
		switch (data.state) {
			case "owner":
				return <AppText>{l.owner}</AppText>;
			case "finished":
				return <AppText>{l.finished}</AppText>;
			case "waiting":
				return (
					<>
						<AppText>{l.waiting}</AppText>
						<GhostButton
							disabled={busy}
							label={l.withdraw}
							onPress={() => {
								waiting.current = false;
								void run(() => withdraw({ id: data.id }));
							}}
						/>
					</>
				);
			case "choose":
				return (
					<>
						<AppText variant="heading">{data.course}</AppText>
						<AppText>{l.choose}</AppText>
						<FormTextField
							label={l.name}
							value={name}
							onChangeText={setDraft}
							maxLength={60}
						/>
						{data.players.map((p) =>
							p.taken ? (
								<AppText key={p.index}>
									{p.name} · {p.index === 0 ? l.starter : l.taken}
								</AppText>
							) : (
								<GhostButton
									key={p.index}
									disabled={disabled}
									label={fmt(l.claim, { name: p.name })}
									onPress={() => void claim(p.index, p.name)}
								/>
							),
						)}
						{data.canAdd ? (
							<PrimaryButton
								loading={busy}
								disabled={disabled}
								label={l.newPlayer}
								onPress={() => void run(() => join({ token, name }))}
							/>
						) : (
							<AppText>{l.full}</AppText>
						)}
					</>
				);
			case "joined": {
				const card = data.card;
				if (!card) return <AppText>{l.expired}</AppText>;
				const sides =
					card.teams?.map((team) =>
						team.playerIndexes.map((i) => card.players[i].label).join(" + "),
					) ?? card.players.map((p) => p.label);
				return (
					<>
						<AppText variant="heading">{card.courseName}</AppText>
						<AppText>{l.joined}</AppText>
						<AppText>
							{l.you} · {card.players[data.index].label}
						</AppText>
						{card.holes.map((hole, i) => (
							<View key={hole.ref}>
								<AppText variant="heading">{fmt(l.hole, { n: i + 1 })}</AppText>
								{sides
									.map((label, side) => ({ label, j: side }))
									.map(({ label, j }) => {
										const score = card.scores.find(
											(s) => s.holeIndex === i && s.playerIndex === j,
										);
										return (
											<AppText key={j}>
												{label}　{score?.nr ? "×" : (score?.strokes ?? "–")}
											</AppText>
										);
									})}
							</View>
						))}
					</>
				);
			}
		}
	}
	return (
		<>
			<NavHeader title={l.join} />
			<FormScreen>
				{body()}
				<GhostButton label={t.tabs.home} onPress={() => router.replace("/")} />
			</FormScreen>
		</>
	);
}
