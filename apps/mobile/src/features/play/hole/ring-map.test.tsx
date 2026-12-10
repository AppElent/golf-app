import { render, screen } from "@testing-library/react-native";
import { StyleSheet, type ViewStyle } from "react-native";
import type { Camera } from "react-native-maps";
import { RING_SIZE } from "./aim-overlay";
import { toCoord } from "./hole-camera";
import { RingMap } from "./ring-map";

const mockSetCamera = jest.fn<void, [Camera]>();
jest.mock("react-native-maps", () => {
	const { useImperativeHandle } = jest.requireActual("react");
	const { View } = jest.requireActual("react-native");
	return {
		__esModule: true,
		default: ({ ref, ...props }: { ref: React.Ref<unknown> }) => {
			useImperativeHandle(ref, () => ({ setCamera: mockSetCamera }));
			return <View testID="ring-map" {...props} />;
		},
	};
});

// iPhone 17 Pro.
const SCREEN_HEIGHT = 874;
const SAFE_AREA = { top: 62, bottom: 34 };
/** The ring's border shifts its content. */
const BORDER = 3;
const target = { lat: 51.9085, lng: 5.9 };

/** The green view of a hole running east, at the ring's closest zoom. */
async function drawn() {
	await render(
		<RingMap
			camera={{
				center: toCoord(target),
				heading: 90,
				pitch: 0,
				altitude: 111,
				zoom: 20,
			}}
			mapHeight={SCREEN_HEIGHT}
			target={target}
			magnification={2.5}
		/>,
	);
	const map = screen.getByTestId("ring-map");
	const room = map.parent;
	const flat = (style: unknown) =>
		StyleSheet.flatten(style as ViewStyle) as ViewStyle & {
			top: number;
			left: number;
			width: number;
			height: number;
		};
	return {
		room: { ...flat(room?.props.style), collapsable: room?.props.collapsable },
		map: flat(map.props.style),
	};
}

interface Edges {
	top: number;
	bottom: number;
}

/** The safe area iOS gives a view this far inside its parent's edges: the
 *  parent's, less that distance. Sticking out adds nothing (measured, iOS 27). */
const passedOn = (parent: Edges, inside: Edges): Edges => ({
	top: Math.max(0, parent.top - Math.max(0, inside.top)),
	bottom: Math.max(0, parent.bottom - Math.max(0, inside.bottom)),
});

describe("RingMap", () => {
	it.each([
		{ where: "between the bars", y: 437, ring: { top: 0, bottom: 0 } },
		{ where: "under the status bar", y: 48, ring: { top: 48, bottom: 0 } },
		{ where: "half off the top", y: 10, ring: { top: 62, bottom: 0 } },
		{ where: "under the home indicator", y: 823, ring: { top: 0, bottom: 17 } },
		{ where: "half off the bottom", y: 870, ring: { top: 0, bottom: 34 } },
	])("has no safe area with the ring $where", async ({ y, ring }) => {
		const { room, map } = await drawn();
		const ofRing = passedOn(SAFE_AREA, {
			top: y - RING_SIZE / 2,
			bottom: SCREEN_HEIGHT - y - RING_SIZE / 2,
		});
		expect(ofRing).toEqual(ring);
		const ofRoom = passedOn(ofRing, {
			top: room.top + BORDER,
			bottom: RING_SIZE - BORDER - room.top - room.height,
		});
		const [{ scale }] = map.transform as [{ scale: number }];
		const inside = (room.height - map.height * scale) / 2;
		expect(passedOn(ofRoom, { top: inside, bottom: inside })).toEqual({
			top: 0,
			bottom: 0,
		});
		// iOS only counts a view that is really there.
		expect(room.collapsable).toBe(false);
	});

	it("keeps the map in the middle of the ring", async () => {
		const { room } = await drawn();
		expect(room).toMatchObject({
			alignItems: "center",
			justifyContent: "center",
		});
		expect(room.top + BORDER + room.height / 2).toBe(RING_SIZE / 2);
		expect(room.left + BORDER + room.width / 2).toBe(RING_SIZE / 2);
	});

	it("looks at the target in the hole's direction", async () => {
		await drawn();
		const [asked] = mockSetCamera.mock.lastCall ?? [];
		expect(asked).toMatchObject({ center: toCoord(target), heading: 90 });
	});
});
