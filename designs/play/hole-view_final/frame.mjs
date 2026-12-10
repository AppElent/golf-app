// The layout and framing approved for APP-1410, on the app's own core functions.
// `node designs/play/hole-view_final/frame.mjs` checks every catalog hole.
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// packages/core imports its own files without an extension.
registerHooks({
	resolve(specifier, context, next) {
		try {
			return next(specifier, context);
		} catch (error) {
			if (!specifier.startsWith(".")) throw error;
			return next(`${specifier}.ts`, context);
		}
	},
});
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const core = (name) => import(join(root, `packages/core/src/${name}.ts`));
export const geo = await core("geo");
export const view = await core("hole-view");
export const { measuredProjector } = await core("hole-projection");
export const { DEFAULT_BAG, suggestClub } = await core("club-suggest");

/* ---------- courses ---------- */
const json = (path) => JSON.parse(readFileSync(join(root, "convex/catalog", path), "utf8"));
export const COURSES = ["welderen", "welderen-par3", "oosterhoutse", "oosterhoutse-academy"].map((key) => {
	const course = json(`courses/${key}.json`);
	const { holes } = json(`geometry/${course.osmRelationId}.json`);
	return {
		...course,
		holes: course.holes.map((hole) => ({ ...hole, geometry: holes.find((g) => g.ref === hole.ref) })),
	};
});

/* ---------- the layout ---------- */
export const PHONE = { name: "iPhone 390 × 844", width: 390, height: 844, top: 47, bottom: 34 };
export const SE = { name: "iPhone SE 375 × 667", width: 375, height: 667, top: 20, bottom: 0 };
export const RING = 34;
const GAP = 8;

/** Every edge in points from the screen's top left. `now` is the app before this design. */
export function layout(device, { large = false, simulated = false, now = false } = {}) {
	const { width, height } = device;
	const hudTop = device.top + 8;
	const bar = Math.max(device.bottom, 12);
	const hudBottom = bar + (simulated ? 100 : 0);
	const rail = { left: 8, right: 8 + (large ? 100 : 80) };
	if (now) {
		const banner = simulated ? 44 : 0;
		return {
			device, large, simulated, now, hudTop, bar, hudBottom,
			rail: { ...rail, top: hudTop + 62 + banner, bottom: height - hudBottom - 56 },
			box: { left: 0, right: width, top: hudTop + 52 + banner, bottom: height - hudBottom - 56 },
			ring: { left: 10, right: width - 10, top: hudTop + 54 + banner, bottom: height - hudBottom - 60 },
		};
	}
	// The title capsule with its notice line; the simulation banner below a plain one.
	const capsule = hudTop + (simulated ? 96 : large ? 78 : 68);
	return {
		device, large, simulated, now, hudTop, bar, hudBottom, capsule,
		rail: { ...rail, top: capsule + GAP, bottom: height - hudBottom - 56 },
		box: { left: rail.right + GAP, right: width - GAP, top: capsule + GAP, bottom: height - hudBottom - 56 },
		ring: { left: rail.right + 4 + RING, right: width - 10, top: capsule + 4 + RING, bottom: height - hudBottom - 60 },
		reset: { x: width - 12 - 22, y: height - hudBottom - 48 - GAP - 22, r: 22 },
	};
}

/* ---------- the hole ---------- */
const LONGEST = Math.max(...DEFAULT_BAG.map((c) => c.carryMeters));
/** `defaultTarget` of apps/mobile/src/features/play/round/play-model.ts. */
export function defaultTarget(from, green, line) {
	const toGreen = geo.haversineMeters(from, green);
	if (toGreen <= LONGEST + 10) return green;
	return view.doglegAhead(from, green, line) ?? geo.interpolate(from, green, LONGEST / toGreen);
}

export function holeOf(course, number, marker) {
	const hole = course.holes.find((h) => h.number === number);
	const anchors = view.holeAnchors(hole.geometry, marker);
	return { course, ...hole, marker, anchors, home: defaultTarget(anchors.tee, anchors.green, hole.geometry.holeLine) };
}

/** Screen points for a hole: `at(latLng)` and points per metre. */
export function frame(hole, l) {
	const { tee, green, greenRing } = hole.anchors;
	const heading = (geo.bearingDegrees(tee, green) * Math.PI) / 180;
	const length = geo.haversineMeters(tee, green);
	// Metres from the tee: `up` toward the green, `x` to its right.
	const local = (p) => {
		const { x, y } = geo.projectToLocal(tee, p);
		return { x: x * Math.cos(heading) - y * Math.sin(heading), up: x * Math.sin(heading) + y * Math.cos(heading) };
	};
	const { box } = l;
	const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
	let scale = (box.bottom - box.top) / Math.max(length * 1.18, 80);
	let centre = { x: 0, up: length * 0.53 };
	if (!l.now) {
		// What has to be in the box, each with the points it needs around it.
		const content = [
			{ ...local(tee), pad: 12 },
			...(greenRing ?? [green]).map((p) => ({ ...local(p), pad: 6 })),
			// The line of play from this tee: not the part behind a forward tee.
			...view.lineOfPlay(tee, green, hole.geometry.holeLine).map((p) => ({ ...local(p), pad: 6 })),
			{ ...local(hole.home), pad: RING + 4 },
		];
		const fit = (axis, room) =>
			Math.min(...content.flatMap((a) => content.map((b) => (a[axis] - b[axis] > 0.01 ? (room - a.pad - b.pad) / (a[axis] - b[axis]) : Infinity))));
		scale = Math.min(scale, fit("x", box.right - box.left), fit("up", box.bottom - box.top));
		const ends = (axis) => [Math.min(...content.map((c) => c[axis] * scale - c.pad)), Math.max(...content.map((c) => c[axis] * scale + c.pad))];
		const [left, right] = ends("x");
		const [low, high] = ends("up");
		// Sideways in the middle of the free space. Up and down as today, moved
		// only as far as the content needs.
		const half = (box.bottom - box.top) / 2;
		let up = length * 0.53 * scale;
		if (high > up + half) up = high - half;
		if (low < up - half) up = low + half;
		centre = { x: (left + right) / 2 / scale, up: up / scale };
	}
	const place = (p) => {
		const q = local(p);
		return { x: middle.x + (q.x - centre.x) * scale, y: middle.y - (q.up - centre.up) * scale };
	};
	// The line never runs under the reset button: show a little more ground.
	if (l.reset) while (lineToReset(hole, l, place) < GAP) scale *= 0.98;
	return { at: place, scale, heading: geo.bearingDegrees(tee, green) };
}
const segment = (p, a, b) => {
	const d = { x: b.x - a.x, y: b.y - a.y };
	const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (d.x ** 2 + d.y ** 2 || 1)));
	return Math.hypot(p.x - a.x - d.x * t, p.y - a.y - d.y * t);
};
const lineToReset = (hole, l, at) => {
	const [tee, ring, flag] = [hole.anchors.tee, hole.home, hole.anchors.green].map(at);
	return Math.min(segment(l.reset, tee, ring), segment(l.reset, ring, flag)) - l.reset.r;
};

/* ---------- the column ---------- */
/** Row heights at text size 1: the row, the green's middle, a hazard. */
export const ROWS = {
	normal: { row: 51, middle: 59, hazard: 66 },
	compact: { row: 44, middle: 52, hazard: 44 },
	tight: { row: 36, middle: 42, hazard: 36 },
};
/** Hazards of one kind on one side, at most this far apart, can share a row. */
const MERGE_M = 15;
export function merged(rows) {
	const out = [];
	for (const row of [...rows].reverse()) {
		const last = row.carry === undefined ? undefined : out.findLast((r) => r.carry !== undefined && r.kind === row.kind && r.side === row.side);
		if (last && row.meters <= last.carry + MERGE_M) {
			last.carry = Math.max(last.carry, row.carry);
			last.count += 1;
		} else out.push({ ...row, count: 1 });
	}
	return out.reverse();
}
/** The first form in which every row fits: bigger before smaller. */
export function column(hole, l, from = hole.anchors.tee) {
	const all = view.railTargets(from, hole.anchors, hole.geometry, 99);
	const room = l.rail.bottom - l.rail.top;
	const tall = (rows, form, text) =>
		8 + 2 * (rows.length - 1) + rows.reduce((sum, r) => sum + text * (r.kind === "center" ? form.middle : r.carry === undefined ? form.row : form.hazard), 0);
	const size = l.large ? 1.25 : 1;
	const few = merged(all);
	const steps = [
		{ rows: all, form: "normal", text: size },
		{ rows: all, form: "compact", text: size },
		{ rows: few, form: "compact", text: size, merged: true },
		...(l.large ? [{ rows: few, form: "compact", text: 1.12, merged: true }, { rows: few, form: "compact", text: 1, merged: true }] : []),
		{ rows: few, form: "tight", text: 1, merged: true },
	];
	const fit = steps.find(({ rows, form, text }) => tall(rows, ROWS[form], text) <= room);
	const step = fit ?? { ...steps.at(-1), scrolls: true };
	return { ...step, all, room, height: Math.min(room, tall(step.rows, ROWS[step.form], step.text)) };
}

/* ---------- the check ---------- */
export function check(hole, l) {
	const f = frame(hole, l);
	const green = (hole.anchors.greenRing ?? [hole.anchors.green]).map(f.at);
	const [flag, ring] = [hole.anchors.green, hole.home].map(f.at);
	const things = [...green.map((p) => ({ ...p, r: 0 })), { ...flag, r: 7 }, { ...ring, r: RING }];
	const problems = [];
	if (things.some((t) => t.x - t.r < l.rail.right)) problems.push("column");
	// Today's stack: game, status and reset between the column and the edge.
	if (things.some((t) => (l.now ? t.x + t.r > 96 && t.y - t.r < l.box.top + 8 + (l.simulated ? 84 : 128) : t.y - t.r < l.capsule))) problems.push("notice");
	if (l.reset && things.some((t) => Math.hypot(t.x - l.reset.x, t.y - l.reset.y) < t.r + l.reset.r)) problems.push("reset");
	if (things.some((t) => t.x + t.r > l.device.width || t.y + t.r > l.device.height - l.hudBottom - 48)) problems.push("edge");
	const line = l.reset ? lineToReset(hole, l, f.at) : null;
	const hidden = column(hole, l).all.filter((r) => f.at(r.at).x < l.ring.left);
	return { f, problems, line, hidden };
}

/** Steps along the line of play from which the ring's default is outside its limits. */
function strays(hole, l) {
	const f = frame(hole, l);
	const { tee, green } = hole.anchors;
	const line = view.lineOfPlay(tee, green, hole.geometry.holeLine);
	const steps = line.slice(1).flatMap((to, i) => Array.from({ length: 10 }, (_, k) => geo.interpolate(line[i], to, k / 10)));
	return steps.filter((from) => {
		const { x, y } = f.at(defaultTarget(from, green, hole.geometry.holeLine));
		return x < l.ring.left - 0.5 || x > l.ring.right + 0.5 || y < l.ring.top - 0.5 || y > l.ring.bottom + 0.5;
	}).length;
}

if (import.meta.filename === process.argv[1]) {
	const holes = COURSES.flatMap((course) =>
		course.holes.flatMap((h) => [...new Set(course.tees.map((t) => t.marker))].map((marker) => holeOf(course, h.number, marker))));
	console.log(`${holes.length} holes × tees, ${COURSES.length} courses`);
	const most = holes.map((h) => ({ h, n: column(h, layout(PHONE)).all.filter((r) => r.carry !== undefined).length })).sort((a, b) => b.n - a.n);
	console.log("most hazards:", [...new Set(most.map(({ h, n }) => `${h.course.key} ${h.number}: ${n} (${h.par === 5 ? "par 5, " : ""}${Math.round(geo.haversineMeters(h.anchors.tee, h.anchors.green))} m)`))].slice(0, 12).join(" | "));
	for (const device of [PHONE, SE])
		for (const large of [false, true])
			for (const simulated of [false, true]) {
				const now = holes.map((h) => check(h, layout(device, { large, simulated, now: true })));
				const l = layout(device, { large, simulated });
				const next = holes.map((h) => check(h, l));
				const count = (list, what) => list.filter((c) => c.problems.includes(what)).length;
				const zoom = next.map((c, i) => c.f.scale / now[i].f.scale).sort((a, b) => a - b);
				const forms = holes.map((h) => column(h, l));
				const tally = {};
				for (const c of forms) {
					const key = c.scrolls ? "scrolls" : `${c.form}${c.merged ? " merged" : ""} ×${c.text}`;
					tally[key] = (tally[key] ?? 0) + 1;
				}
				console.log(`\n${device.name}${large ? ", large text" : ""}${simulated ? ", simulation" : ""}`);
				console.log("  today:", ["column", "notice", "edge"].map((w) => `${w} ${count(now, w)}`).join(", "));
				console.log("  new:  ", ["column", "notice", "reset", "edge"].map((w) => `${w} ${count(next, w)}`).join(", "), "· line to reset min", Math.round(Math.min(...next.map((c) => c.line))));
				console.log("  default ring outside its limits along the hole:", holes.reduce((sum, h) => sum + strays(h, l), 0));
				console.log(`  scale vs today: median ${zoom[zoom.length >> 1].toFixed(2)}, below 0.8 on ${zoom.filter((z) => z < 0.8).length}, lowest ${zoom[0].toFixed(2)} (${(() => { const i = next.map((c, i) => c.f.scale / now[i].f.scale).indexOf(zoom[0]); return `${holes[i].course.key} ${holes[i].number}`; })()})`);
				console.log("  rail rows beside the column:", next.reduce((s, c) => s + c.hidden.length, 0), "of", forms.reduce((s, c) => s + c.all.length, 0), "·", JSON.stringify(tally));
			}
}
