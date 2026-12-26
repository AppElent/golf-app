import { useLocalSearchParams } from "expo-router";
import type { Id } from "../../src/convex/api";
import { LiveShareScreen } from "../../src/features/rounds/live-share/live-share-screen";

export default function LiveShareRoute() {
	const { roundId, course } = useLocalSearchParams<{
		roundId: string;
		course?: string;
	}>();
	return (
		<LiveShareScreen roundId={roundId as Id<"rounds">} course={course ?? ""} />
	);
}
