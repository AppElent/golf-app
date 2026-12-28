import { FAIRWAY_WEB_URL } from "@fairway/core/web-app";
import { useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { api, type Id } from "../../../convex/api";
import { useLiveQuery } from "../../../convex/query-cache";
import { fmt, useI18n } from "../../../i18n";
import { share } from "../../../monitoring/native-presentation";
import { GhostButton, PrimaryButton } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm-dialog";
import { FormScreen } from "../../../ui/form";
import { NavHeader } from "../../../ui/nav-header";
import { QrCode } from "../../../ui/qr-code";
import { SkeletonList } from "../../../ui/skeleton";
import { AppText } from "../../../ui/text";
import { useInviteAction } from "./use-invite-action";

export function InviteScreen({ roundId }: { roundId: Id<"rounds"> }) {
	const { t } = useI18n();
	const l = t.invite;
	const router = useRouter();
	const confirm = useConfirm();
	const { busy, offline, run } = useInviteAction();
	const data = useLiveQuery(api.roundInvites.manage, { roundId });
	const create = useMutation(api.roundInvites.create);
	const stop = useMutation(api.roundInvites.stop);
	const decide = useMutation(api.roundInvites.decide);
	const token = data?.token;
	const link = `${FAIRWAY_WEB_URL}/join/${token}`;
	async function revoke() {
		if (
			token &&
			(await confirm({
				title: l.stop,
				message: l.stopHint,
				confirmLabel: l.stop,
				destructive: true,
			}))
		)
			await run(() => stop({ roundId, token }));
	}
	return (
		<>
			<NavHeader
				title={l.title}
				right={{ label: t.common.done, onPress: () => router.back() }}
			/>
			<FormScreen avoidKeyboard={false}>
				{offline ? (
					<AppText>{t.liveShare.offline}</AppText>
				) : data === undefined ? (
					<SkeletonList rows={3} />
				) : !data ? (
					<AppText>{l.expired}</AppText>
				) : (
					<>
						{data.requests.map(({ id, name, guest }) => (
							<View key={id}>
								<AppText variant="heading">
									{fmt(l.request, { name, guest })}
								</AppText>
								<PrimaryButton
									disabled={busy}
									label={l.approve}
									onPress={() =>
										void run(() => decide({ roundId, id, approve: true }))
									}
								/>
								<GhostButton
									disabled={busy}
									label={l.decline}
									onPress={() =>
										void run(() => decide({ roundId, id, approve: false }))
									}
								/>
							</View>
						))}
						<AppText>{l.intro}</AppText>
						{token ? (
							<>
								<View style={{ alignItems: "center" }}>
									<QrCode
										value={link}
										size={200}
										accessibilityLabel={l.title}
									/>
								</View>
								<AppText variant="caption" selectable>
									{link}
								</AppText>
								<PrimaryButton
									disabled={busy}
									label={t.liveShare.share}
									onPress={() => void run(() => share({ message: link }))}
								/>
								<GhostButton
									disabled={busy}
									label={l.stop}
									onPress={() => void revoke()}
								/>
							</>
						) : (
							<PrimaryButton
								loading={busy}
								label={t.liveShare.start}
								onPress={() => void run(() => create({ roundId }))}
							/>
						)}
					</>
				)}
			</FormScreen>
		</>
	);
}
