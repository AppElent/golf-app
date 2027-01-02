import { useLocalSearchParams } from "expo-router";
import type { Id } from "../../src/convex/api";
import { InviteScreen } from "../../src/features/rounds/invites/invite-screen";
export default function InviteRoute() {
	const { roundId } = useLocalSearchParams<{ roundId: string }>();
	return <InviteScreen roundId={roundId as Id<"rounds">} />;
}
