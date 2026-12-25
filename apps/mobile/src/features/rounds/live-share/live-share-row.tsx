import { useRouter } from "expo-router";
import { api, type Id } from "../../../convex/api";
import { useQuery } from "../../../convex/query-cache";
import { useI18n } from "../../../i18n";
import { GhostButton } from "../../../ui/button";

/** Round detail's "Deel live" (APP-1249): opens the live link sheet. */
export function LiveShareRow({
	roundId,
	course,
}: {
	roundId: Id<"rounds">;
	course: string;
}) {
	const { t } = useI18n();
	const router = useRouter();
	const shared = useQuery(api.liveShares.forRound, { roundId });
	return (
		<GhostButton
			label={shared ? t.liveShare.rowOn : t.liveShare.row}
			testID="live-share-row"
			onPress={() =>
				router.push({ pathname: "/live-share", params: { roundId, course } })
			}
		/>
	);
}
