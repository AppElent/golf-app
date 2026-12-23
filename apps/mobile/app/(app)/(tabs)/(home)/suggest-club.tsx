import { useLocalSearchParams } from "expo-router";
import { SuggestClubScreen } from "../../../../src/features/courses/suggest/suggest-club-screen";

export default function SuggestClubRoute() {
	const { club } = useLocalSearchParams<{ club?: string }>();
	return <SuggestClubScreen initialClub={club ?? ""} />;
}
