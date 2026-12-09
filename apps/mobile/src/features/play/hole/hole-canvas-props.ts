import type { LatLng } from "@fairway/core/geo";
import type { HoleGeometry } from "@fairway/core/hole-view";

/** What stands at the start of the line: you, or the tee without a fix. */
export type StartMarker =
	/** `accuracyMeters` is set while the fix is weak: the halo shows it. */
	| { kind: "player"; accuracyMeters: number | null }
	| { kind: "tee"; color: string };

/** The two legs of the line, as drawn on it. */
export interface AimLegs {
	toTarget: string;
	club: string | null;
	/** Null when the ring is at the green (no second leg). */
	toGreen: string | null;
}

/** Everything a hole canvas draws. Distances are precomputed by the screen. */
export interface HoleCanvasProps {
	geometry: HoleGeometry;
	tee: LatLng;
	green: LatLng;
	/** Where distances are measured from: GPS, or the tee without a fix. */
	player: LatLng;
	start: StartMarker;
	target: LatLng;
	/** The ring was dragged, or had to move with the view. */
	onTargetChange: (target: LatLng) => void;
	/** The map was tapped: aims there, or walks there in simulation mode. */
	onTap: (at: LatLng) => void;
	legs: AimLegs;
	/** How much the ring magnifies the map inside it; 1 is a plain ring. */
	ringZoom: number;
	/** Green view: zoom to the green instead of the whole hole. */
	greenView: boolean;
	/** Counts up to put the camera back on the hole (or the green). */
	frame: number;
	/** The camera left its framing (pinched, panned), or came back to it. */
	onCameraMoved: (moved: boolean) => void;
	/** Shots marked on this hole, in order (the trail drawn to the ball). */
	shots: readonly LatLng[];
	/** Space the HUD covers, so the hole fits between the bars. */
	insets: { top: number; bottom: number; left: number; right: number };
	/** Space above and below that the ring stays out of. */
	ringInsets: { top: number; bottom: number };
}
