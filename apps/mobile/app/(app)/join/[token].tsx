import { useLocalSearchParams } from "expo-router";
import { JoinScreen } from "../../../src/features/rounds/invites/join-screen";
export default function JoinRoute() {
	const { token } = useLocalSearchParams<{ token: string }>();
	return <JoinScreen key={token} token={token} />;
}
