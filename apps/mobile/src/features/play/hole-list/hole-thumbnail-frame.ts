import { haversineMeters, type LatLng } from "@fairway/core/geo";
import {
	measuredProjector,
	type Projector,
} from "@fairway/core/hole-projection";
import type { Region } from "react-native-maps";
import { holeCamera } from "../hole/hole-camera";

export const THUMBNAIL = { width: 45, height: 60 } as const;

/** A north-up square this large covers the thumbnail at every rotation. */
export const SNAPSHOT_SIDE = Math.ceil(
	Math.hypot(THUMBNAIL.width, THUMBNAIL.height),
);

const METERS_PER_DEGREE = 111_320;

export interface ThumbnailFrame {
	tee: LatLng;
	green: LatLng;
	/** Names this view of the hole, for keeping its picture. */
	key: string;
	/** Degrees the hole plays from north: the picture turns back by it. */
	heading: number;
	/** The north-up ground to take a picture of, centred on the hole. */
	region: Region;
	/** The hole on the thumbnail, tee at the bottom and green at the top. */
	projector: Projector;
}

/** How a hole sits on its thumbnail; null when tee and green coincide. */
export function thumbnailFrame(
	tee: LatLng,
	green: LatLng,
): ThumbnailFrame | null {
	const { center, heading, metersPerPoint } = holeCamera({
		from: tee,
		green,
		...THUMBNAIL,
		insets: { top: 0, bottom: 0, left: 0, right: 0 },
		greenView: false,
	});
	const middle = { x: THUMBNAIL.width / 2, y: THUMBNAIL.height / 2 };
	const up = haversineMeters(center, green) / metersPerPoint;
	const projector = measuredProjector(
		{ at: center, point: middle },
		{ at: green, point: { x: middle.x, y: middle.y - up } },
	);
	if (!projector) return null;
	const latitudeDelta = (SNAPSHOT_SIDE * metersPerPoint) / METERS_PER_DEGREE;
	return {
		tee,
		green,
		key: [tee.lat, tee.lng, green.lat, green.lng].join(),
		heading,
		region: {
			latitude: center.lat,
			longitude: center.lng,
			latitudeDelta,
			longitudeDelta: latitudeDelta / Math.cos((center.lat * Math.PI) / 180),
		},
		projector,
	};
}
