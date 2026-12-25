import { useEffect } from "react";
import { reminderOpeningDone } from "../../src/features/rounds/reminder/round-reminder";
import { ScorecardScreen } from "../../src/features/rounds/scoring/scorecard-screen";

export default function ScorecardRoute() {
	// A tapped open-round reminder asked for this screen: it is here now.
	useEffect(() => {
		reminderOpeningDone();
	}, []);
	return <ScorecardScreen />;
}
