// Writes the APP-1410 round 1 boards. Run: node designs/play/hole-view_round1/gen.mjs <work folder>
// The work folder gets the boards (project/*.dc.html), the aerial crops (assets/) and a cache.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { check, column, COURSES, DEFAULT_BAG, frame, geo, holeOf, layout, PHONE, RING, SE, suggestClub, view } from "./frame.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const work = process.argv[2];
for (const dir of ["project", "assets", "cache"]) mkdirSync(join(work, dir), { recursive: true });
/** Crops already uploaded to the canvas: file name → /_blob/<id>. */
const uploaded = existsSync(join(here, "assets.json")) ? JSON.parse(readFileSync(join(here, "assets.json"), "utf8")) : {};
const used = new Set();

/* ---------- aerial photo: PDOK luchtfoto (Beeldmateriaal.nl, CC BY 4.0) ---------- */
const RAD = 6378137;
const mercator = ({ lat, lng }) => ({ x: (RAD * lng * Math.PI) / 180, y: RAD * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) });
/** The ground under the screen, `margin` points wider on every side. */
async function aerial(hole, l, f, margin = 0) {
	const [w, h] = [l.device.width + 2 * margin, l.device.height + 2 * margin];
	const key = createHash("sha1").update(JSON.stringify([hole.anchors.tee, f.scale, f.heading, f.at(hole.anchors.tee), w, h])).digest("hex").slice(0, 10);
	const name = `${hole.course.key}-${hole.number}-${key}.jpg`;
	used.add(name);
	const file = join(work, "assets", name);
	if (!existsSync(file)) {
		// The latitude and longitude in the middle of the screen.
		const a = f.at(hole.anchors.tee);
		const t = (f.heading * Math.PI) / 180;
		const x = (l.device.width / 2 - a.x) / f.scale;
		const up = (a.y - l.device.height / 2) / f.scale;
		const middle = geo.localToLatLng(hole.anchors.tee, { x: x * Math.cos(t) + up * Math.sin(t), y: -x * Math.sin(t) + up * Math.cos(t) });
		const side = Math.ceil(Math.hypot(w, h)) + 4;
		const reach = side / f.scale / 2 / Math.cos((middle.lat * Math.PI) / 180);
		const c = mercator(middle);
		const raw = join(work, "cache", name);
		if (!existsSync(raw)) {
			const url = `https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Actueel_orthoHR&STYLES=&CRS=EPSG:3857&BBOX=${c.x - reach},${c.y - reach},${c.x + reach},${c.y + reach}&WIDTH=${side * 2}&HEIGHT=${side * 2}&FORMAT=image/jpeg`;
			const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
			if (!res.headers.get("content-type")?.startsWith("image/")) throw new Error(await res.text());
			writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
		}
		const turned = await sharp(raw).rotate(-f.heading).toBuffer({ resolveWithObject: true });
		await sharp(turned.data)
			.extract({ left: Math.round(turned.info.width / 2 - w), top: Math.round(turned.info.height / 2 - h), width: w * 2, height: h * 2 })
			.jpeg({ quality: 74, mozjpeg: true })
			.toFile(file);
	}
	return { name, w, h, margin, src: uploaded[name] ?? `../assets/${name}` };
}

/* ---------- drawing ---------- */
const GLASS = "background:rgba(14,20,17,.72);-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);border:1px solid rgba(255,255,255,.14);box-sizing:border-box";
const MUTED = "rgba(255,255,255,.72)";
const FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text',system-ui,sans-serif";
const svg = (size, body, width = 2.2, color = "currentColor") => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none">${body}</svg>`;
const I = {
	close: '<path d="M6 6l12 12M18 6L6 18"></path>',
	list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"></path>',
	flag: '<path d="M6 21V4h11l-2.5 4L17 12H6"></path>',
	mark: '<circle cx="12" cy="6" r="2.6"></circle><path d="M12 8.6V16"></path><ellipse cx="12" cy="17" rx="7" ry="3"></ellipse>',
	reset: '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"></path>',
	info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 8v5M12 16.5v.01"></path>',
	left: '<path d="M15 5l-7 7 7 7"></path>',
	right: '<path d="M9 5l7 7-7 7"></path>',
	down: '<path d="M6 9l6 6 6-6"></path>',
	map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"></path>',
};
const div = (style, body = "", attrs = "") => `<div ${attrs} style="${style}">${body}</div>`;
const at = (x, y, w, h) => `position:absolute;left:${r(x)}px;top:${r(y)}px;width:${r(w)}px;height:${r(h)}px`;
const r = (n) => Math.round(n * 10) / 10;
const button = (x, y, icon, label, on = false) =>
	`<button type="button" aria-label="${label}" style="${at(x, y, 44, 44)};border-radius:22px;padding:0;display:flex;align-items:center;justify-content:center;${on ? "border:0;background:#ffd60a;color:#1a1600" : `color:#fff;${GLASS}`}">${svg(20, icon)}</button>`;

const KIND = { back: "Achter", center: "Midden", front: "Voor", dogleg: "Dogleg", bunker: "Bunker", water: "Water" };
const SIDE = { left: " L", right: " R", center: "" };
const rowName = (row) => `${KIND[row.kind]}${row.kind === "bunker" && row.count > 1 ? "s" : ""}${row.carry === undefined ? "" : SIDE[row.side]}`;
const FORMS = {
	normal: { pad: 6, label: 11, labelLine: 13, number: 22, numberLine: 26, big: 28, bigLine: 33, carry: 12 },
	compact: { pad: 5, label: 11, labelLine: 13, number: 17, numberLine: 21, big: 25, bigLine: 29, carry: 11 },
	tight: { pad: 2, label: 10.5, labelLine: 12, number: 16.5, numberLine: 20, big: 22, bigLine: 26, carry: 11 },
};
function railHtml(l, rail, isOn) {
	const f = FORMS[rail.form];
	const t = rail.text;
	const line = (px, height, body, color, weight) => `<span style="font-size:${r(px * t)}px;line-height:${r(height * t)}px;font-weight:${weight};color:${color};white-space:nowrap;display:flex;align-items:center;gap:${4}px">${body}</span>`;
	const rows = rail.rows.map((row) => {
		const on = isOn(row);
		const [ink, soft] = on ? ["#ffd60a", "#ffd60a"] : ["#fff", MUTED];
		const big = row.kind === "center";
		const dot = on ? `<span style="width:8px;height:8px;box-sizing:border-box;border-radius:50%;border:2px solid #ffd60a"></span>` : "";
		const carry = row.carry === undefined ? "" : Math.round(row.carry);
		const beside = rail.form !== "normal" && carry ? `<span style="font-size:${r(f.carry * t)}px;font-weight:600;color:${soft};margin-left:-3px">–${carry}</span>` : "";
		return `<button type="button" aria-label="${rowName(row)}, ${Math.round(row.meters)} meter${carry ? `, carry ${carry}` : ""}" style="margin:0 4px;padding:${r(f.pad * t)}px 6px;border:0;border-radius:12px;background:${on ? "rgba(255,214,10,.16)" : "none"};font:inherit;display:flex;flex-direction:column;align-items:flex-end">${line(f.label, f.labelLine, dot + rowName(row), soft, 600)}${line(big ? f.big : f.number, big ? f.bigLine : f.numberLine, Math.round(row.meters) + beside, ink, 800)}${rail.form === "normal" && carry ? line(f.carry, 14.5, `carry ${carry}`, soft, 600) : ""}</button>`;
	});
	return `<div data-rail="${rail.form}" data-room="${r(rail.room)}" style="position:absolute;left:${l.rail.left}px;top:${r(l.rail.top)}px;width:${l.rail.right - l.rail.left}px;border-radius:18px;padding:4px 0;display:flex;flex-direction:column;gap:2px;${GLASS}">${rows.join("")}</div>`;
}

const NOTICE = {
	game: { text: "Skin 1 waard · Sanne 2" },
	offHole: { icon: true, text: "Niet op deze hole · vanaf de tee", long: "Niet op deze hole — afstanden vanaf de tee" },
	noGps: { icon: true, text: "Geen GPS · vanaf de tee", long: "Geen GPS — afstanden vanaf de tee" },
	preview: { icon: true, text: "Voorbeeld · vanaf de tee", long: "Voorbeeld · afstanden vanaf de tee" },
	weak: { icon: true, text: "GPS ±18 m", long: "GPS ±18 m" },
	offline: { icon: true, text: "Offline · opgeslagen kopie", long: "Offline — opgeslagen kopie van je ronde" },
	sixes: { text: "Sanne 24 · Milan 18 · Joris 12" },
};
const pill = (top, left, right, width, notice, fs) =>
	div(`position:absolute;left:${left}px;top:${r(top)}px;width:${width - left - right}px;display:flex;justify-content:center;pointer-events:none`,
		`<div role="status" data-fit style="min-height:32px;border-radius:16px;padding:4px 14px;display:flex;align-items:center;gap:6px;font-size:${fs}px;line-height:1.25;font-weight:600;${GLASS}">${notice.icon ? svg(14, I.info, 2.4, "#ffd60a") : ""}<span>${notice.body}</span></div>`);

/**
 * One phone. `now` draws the app as it is today, `pill` the notice as a loose
 * pill (option B) instead of inside the hole title (option A).
 */
async function phone(o) {
	const { hole, device = PHONE, large = false, now = false, simulated = false, notices = [], reset = false, shift = { x: 0, y: 0 }, finger, state, bar, tray, greenView } = o;
	let l = layout(device, { large, simulated, now });
	if (o.pill) l = { ...l, capsule: l.hudTop + (large ? 100 : 88), rail: { ...l.rail, top: l.hudTop + 62 }, box: { ...l.box, top: l.hudTop + (large ? 108 : 96) } };
	const { width: W, height: H } = device;
	const fs = large ? { title: 20, sub: 15, leg: 21, pill: 20, reset: 18, chip: 16 } : { title: 17, sub: 12, leg: 17, pill: 17, reset: 15, chip: 13 };
	const parts = [];
	const bottomBar = H - l.bar - 48;
	const notice = now ? null : notices[0];
	let problems = [];

	if (state === "noMap") {
		parts.push(div(`position:absolute;left:24px;top:${l.hudTop + 112}px;width:${W - 48}px;text-align:center`, `${svg(40, I.map, 1.8, "rgba(255,255,255,.55)")}<div style="margin-top:10px;font-size:${fs.title}px;font-weight:700">Geen kaart voor deze hole</div><div style="margin-top:4px;font-size:${fs.chip}px;line-height:1.35;color:${MUTED}">De geometrie van deze hole ontbreekt in OpenStreetMap.</div>`));
	} else if (o.live) {
		parts.push(o.live);
	} else {
		let f = frame(hole, l);
		if (greenView) {
			// As today: 45 m around the green, in the middle of the whole screen.
			const scale = (H - l.hudTop - 52 - l.hudBottom - 56) / 45;
			const base = f;
			const g = base.at(hole.anchors.green);
			const mid = { x: W / 2, y: (l.hudTop + 52 + H - l.hudBottom - 56) / 2 };
			f = { ...base, scale, at: (p) => ({ x: mid.x + ((base.at(p).x - g.x) * scale) / base.scale, y: mid.y + ((base.at(p).y - g.y) * scale) / base.scale }) };
		}
		const still = f;
		f = { ...still, at: (p) => ({ x: still.at(p).x + shift.x, y: still.at(p).y + shift.y }) };
		const player = o.player ?? hole.anchors.tee;
		const target = typeof o.target === "function" ? o.target({ hole, l, f, rows: column(hole, l, player).all }) : (o.target ?? (greenView ? hole.anchors.green : hole.home));
		const img = await aerial(hole, l, f);
		parts.push(`<img src="${img.src}" alt="" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;max-width:none">`);
		const pts = (list) => list.map((p) => { const q = f.at(p); return `${r(q.x)},${r(q.y)}`; }).join(" ");
		const flag = f.at(hole.anchors.green);
		const ring = f.at(target);
		const from = f.at(player);
		const id = o.name;
		parts.push(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0" aria-hidden="true"><defs><filter id="b${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${r(5 * f.scale)}"></feGaussianBlur></filter><mask id="m${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"></rect><g filter="url(#b${id})"><polyline points="${pts(hole.geometry.holeLine)}" fill="none" stroke="#000" stroke-width="${r(96 * f.scale)}" stroke-linecap="round" stroke-linejoin="round"></polyline><circle cx="${r(flag.x)}" cy="${r(flag.y)}" r="${r(51 * f.scale)}" fill="#000"></circle></g></mask></defs><rect width="${W}" height="${H}" fill="rgba(0,0,0,.66)" mask="url(#m${id})"></rect></svg>`);
		const first = geo.haversineMeters(player, target);
		const rest = geo.haversineMeters(target, hole.anchors.green);
		const two = rest > 10;
		const startMark = o.player
			? `<circle cx="${r(from.x)}" cy="${r(from.y)}" r="${o.accuracy ? r(o.accuracy * f.scale) : 20}" fill="rgba(10,132,255,.22)" ${o.accuracy ? 'stroke="rgba(10,132,255,.6)" stroke-width="1.5"' : ""}></circle><circle cx="${r(from.x)}" cy="${r(from.y)}" r="7.5" fill="#0a84ff" stroke="#fff" stroke-width="3"></circle>`
			: `<circle cx="${r(from.x)}" cy="${r(from.y)}" r="7" fill="#ffd400" stroke="#1a1600" stroke-width="2"></circle>`;
		parts.push(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0" aria-hidden="true"><polyline points="${[from, ring, ...(two ? [flag] : [])].map((p) => `${r(p.x)},${r(p.y)}`).join(" ")}" fill="none" stroke="#ffd60a" stroke-width="2.5"></polyline><circle cx="${r(flag.x)}" cy="${r(flag.y)}" r="6" fill="#e0532f" stroke="#fff" stroke-width="2"></circle>${startMark}</svg>`);
		// The ring magnifies the map 1.5 times.
		const z = 1.5;
		parts.push(div(`${at(ring.x - RING, ring.y - RING, 68, 68)};box-sizing:border-box;border-radius:50%;border:3px solid #ffd60a;overflow:hidden;background:#08130d;box-shadow:0 0 0 1.5px rgba(0,0,0,.55),0 4px 14px rgba(0,0,0,.45)`, `<img src="${img.src}" alt="" style="position:absolute;left:${r(31 - ring.x * z)}px;top:${r(31 - ring.y * z)}px;width:${W * z}px;height:${H * z}px;max-width:none">`));
		parts.push(div(`${at(ring.x - 3, ring.y - 3, 6, 6)};border-radius:3px;background:#ffd60a;box-shadow:0 0 0 1.5px rgba(0,0,0,.6)`));
		const limit = { left: now || greenView ? 8 : l.rail.right + 8, top: l.ring.top, bottom: l.ring.bottom };
		const label = (end, text, room) => {
			const seen = { x: Math.max(4, Math.min(W - 4, end.x)), y: Math.max(limit.top, Math.min(limit.bottom, end.y)) };
			const x = Math.max(limit.left, Math.min(W - room, (ring.x + seen.x) / 2 + 8));
			const y = Math.max(limit.top + 2, Math.min(limit.bottom - 22, (ring.y + seen.y) / 2 - 13));
			parts.push(div(`position:absolute;left:${r(x)}px;top:${r(y)}px;padding:3px 9px;border-radius:8px;background:rgba(0,0,0,.55);font-size:${fs.leg}px;font-weight:800;white-space:nowrap`, text));
		};
		label(from, `${Math.round(first)} <span style="font-weight:600;color:rgba(255,255,255,.8)">· ${suggestClub(DEFAULT_BAG, first).name}</span>`, large ? 150 : 120);
		if (two) label(flag, `${Math.round(rest)}`, 70);
		if (!greenView) {
			let rail = column(hole, l, player);
			if (now) {
				const room = l.rail.bottom - l.rail.top;
				const most = Math.max(0, Math.min(4, Math.floor((room / (large ? 1.25 : 1) - 240) / 72)));
				rail = { rows: view.railTargets(player, hole.anchors, hole.geometry, most), form: "normal", text: large ? 1.18 : 1, room };
			}
			parts.push(railHtml(l, rail, (row) => geo.haversineMeters(row.at, target) <= 2));
		}
		if (!now && !greenView && !o.target && !shift.x && !o.pill) problems = check(hole, l).problems;
	}

	if (finger) {
		const { x, y } = o.ringAt;
		parts.push(`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0" aria-hidden="true"><line x1="${r(finger.x)}" y1="${r(finger.y)}" x2="${r(x)}" y2="${r(y + RING)}" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-dasharray="3 4"></line><circle cx="${r(finger.x)}" cy="${r(finger.y)}" r="22" fill="rgba(255,255,255,.22)" stroke="rgba(255,255,255,.7)" stroke-width="1.5"></circle></svg>`);
	}

	/* top bar */
	const tall = notice && !o.pill && !simulated;
	const capsule = tall ? (large ? 78 : 68) : 48;
	const chevron = (icon, label) => `<button type="button" aria-label="${label}" style="width:44px;height:46px;padding:0;background:none;border:0;color:#fff;display:flex;align-items:center;justify-content:center">${svg(18, icon, 2.4)}</button>`;
	parts.push(button(12, l.hudTop + 2, I.close, "Sluiten"), button(W - 56, l.hudTop + 2, I.list, "Menu"));
	const noticeLine = tall ? `<div role="status" data-fit aria-label="${notice.long ?? notice.text}" style="height:${large ? 24 : 20}px;margin:${large ? "-1px" : "-2px"} 12px 0;display:flex;align-items:center;justify-content:center;gap:5px;font-size:${o.noticeSize ?? fs.chip}px;font-weight:600;white-space:nowrap">${notice.icon ? svg(14, I.info, 2.4, "#ffd60a") : ""}<span>${notice.text}</span></div>` : "";
	parts.push(div(`${o.live ? at(64, l.hudTop, W - 128, 0).replace("height:0px", "height:{{ v.capsule }}px") : at(64, l.hudTop, W - 128, capsule)};border-radius:24px;${GLASS}`, `<div style="height:${tall && large ? 52 : 46}px;display:flex;align-items:center">${chevron(I.left, "Vorige hole")}<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center"><span style="font-size:${fs.title}px;font-weight:700;line-height:1.2;display:flex;align-items:center;gap:4px">Hole ${hole.number} ${svg(14, I.down, 2.6, MUTED)}</span><span style="font-size:${large ? 14 : fs.sub}px;line-height:1.2;font-weight:500;color:${MUTED};white-space:nowrap">Par ${hole.par} · HCP ${hole.strokeIndex} · ${hole.lengths[hole.marker]} m</span></div>${chevron(I.right, "Volgende hole")}</div>${o.live ? LIVE_NOTICE : noticeLine}`));
	if (notice && o.pill) parts.push(pill(l.hudTop + 56, l.rail.right + 8, 8, W, { ...notice, body: notice.text }, fs.chip));
	if (simulated) parts.push(div(`${at(12, l.hudTop + 56, W - 24, 40)};border-radius:20px;padding:0 4px 0 14px;display:flex;align-items:center;justify-content:space-between;font-size:${fs.chip}px;font-weight:600;${GLASS}`, `<span>Simulatie — niet opgeslagen</span><button type="button" style="height:32px;padding:0 12px;border:0;background:none;color:#ffd60a;font:inherit;font-weight:700">Stoppen</button>`));
	if (now) {
		let y = l.hudTop + (simulated ? 104 : 60);
		for (const n of notices) { parts.push(pill(y, 96, 8, W, { ...n, body: n.long ?? n.text }, fs.chip)); y += 44 + (n.twoLines ?? 0); }
		if (reset) parts.push(div(`position:absolute;left:${large ? 96 : 0}px;top:${y}px;width:${large ? W - 104 : W}px;display:flex;justify-content:center`, `<div style="height:40px;border-radius:20px;padding:0 16px 0 12px;font-size:${fs.reset}px;font-weight:600;display:flex;align-items:center;gap:6px;${GLASS}">${svg(18, I.reset, 2.4, "#ffd60a")}Herstel richtpunt</div>`));
	}

	/* bottom */
	const lift = tray ? tray.height + 8 : 0;
	if (simulated) parts.push(div(`${at(12, H - l.bar - 58 - 94, W - 24, 94)};border-radius:18px;padding:8px;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;${GLASS}`, ["Tee", "100 m", "Green", "Volgende tee", "Tik om te lopen", "Lopen", "Sla bal"].map((c) => `<span style="height:36px;line-height:36px;padding:0 12px;border-radius:18px;background:rgba(255,255,255,.12);font-size:${fs.chip}px;font-weight:600;white-space:nowrap">${c}</span>`).join("")));
	if (tray) parts.push(div(`${at(12, H - l.hudBottom - 58 - tray.height, W - 24, tray.height)};border-radius:18px;overflow:hidden;${GLASS}`, tray.html));
	if (o.live) parts.push(`<sc-if value="{{ v.moved }}" hint-placeholder-val="{{ false }}"><button type="button" aria-label="Herstel richtpunt" onClick="{{ v.reset }}" style="${at(W - 56, l.reset.y - 22, 44, 44)};border-radius:22px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center;${GLASS}">${svg(20, I.reset, 2.4, "#ffd60a")}</button></sc-if>`);
	if (reset && !now) parts.push(`<button type="button" aria-label="Herstel richtpunt" style="${at(W - 56, l.reset.y - 22 - lift - (tray ? 2 : 0), 44, 44)};border-radius:22px;padding:0;display:flex;align-items:center;justify-content:center;${GLASS}">${svg(20, I.reset, 2.4, "#ffd60a")}</button>`);
	if (state !== "noMap") parts.push(button(12, bottomBar + 2, I.flag, "Greenweergave", greenView));
	const left = state === "noMap" ? 12 : 64;
	parts.push(bar === "offline"
		? div(`${at(left, bottomBar, W - left - 12, 48)};border-radius:24px;color:${MUTED};font-size:${fs.reset}px;font-weight:600;display:flex;align-items:center;justify-content:center;${GLASS}`, "Scoren kan weer met bereik")
		: `<button type="button" style="${at(left, bottomBar, W - left - 64, 48)};border-radius:24px;border:0;background:#ffd60a;color:#1a1600;font:inherit;font-size:${fs.pill}px;font-weight:700;white-space:nowrap">${bar ?? `Score hole ${hole.number} invoeren`}</button>`);
	if (bar !== "offline") parts.push(state === "noMap" ? `<div style="opacity:.35">${button(W - 56, bottomBar + 2, I.mark, "Slag markeren")}</div>` : button(W - 56, bottomBar + 2, I.mark, "Slag markeren"));
	if (problems.length) console.log("PROBLEM", o.name, problems);
	return { w: W, h: H, html: div(`position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#08130d;color:#fff;font-family:${FONT};font-variant-numeric:tabular-nums`, parts.join("\n")) };
}

const board = (title, body, props, logic = `class Component extends DCLogic {
  renderVals() { return {}; }
}`) => `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>body{margin:0}button{cursor:default}</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='${JSON.stringify(props)}'>
${logic}
</script>
</body>
</html>
`;

/* ---------- the one to play with ---------- */
const LIVE_NOTICE = `<button type="button" onClick="{{ v.nextNotice }}" aria-label="Melding: {{ v.notice }}. Tik voor de volgende." style="width:100%;height:22px;margin-top:-3px;padding:0 12px;border:0;background:none;color:#fff;font:inherit;font-size:13px;font-weight:600;white-space:nowrap;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px"><sc-if value="{{ v.warn }}" hint-placeholder-val="{{ false }}">${svg(14, I.info, 2.4, "#ffd60a")}</sc-if><span>{{ v.notice }}</span></button>`;
async function livePhone(hole) {
	const l = layout(PHONE);
	const f = frame(hole, l);
	const [W, H, M] = [PHONE.width, PHONE.height, 40];
	const img = await aerial(hole, l, f, M);
	const p = (q) => { const s = f.at(q); return [r(s.x), r(s.y)]; };
	const rail = column(hole, l);
	const form = FORMS[rail.form];
	const data = {
		scale: f.scale, tee: p(hole.anchors.tee), flag: p(hole.anchors.green), home: p(hole.home),
		limit: { left: l.ring.left, right: l.ring.right, top: l.ring.top, bottom: l.ring.bottom },
		rows: rail.rows.map((row) => ({ name: rowName(row), m: Math.round(row.meters), carry: row.carry === undefined ? 0 : Math.round(row.carry), at: p(row.at), big: row.kind === "center" })),
		clubs: DEFAULT_BAG.map((c) => [c.name, c.carryMeters]),
	};
	const line = (px, height, color, weight, body) => `<span style="font-size:${px}px;line-height:${height}px;font-weight:${weight};color:${color};white-space:nowrap;display:flex;align-items:center;gap:4px">${body}</span>`;
	const pts = (list) => list.map((q) => p(q).map((n) => n + M).join(",")).join(" ");
	const row = (on) => {
		const [ink, soft] = on ? ["#ffd60a", "#ffd60a"] : ["#fff", MUTED];
		return `<sc-if value="{{ t.${on ? "on" : "off"} }}" hint-placeholder-val="{{ ${!on} }}"><button type="button" onClick="{{ t.pick }}" aria-label="{{ t.aria }}" aria-pressed="${on}" style="cursor:pointer;margin:0 4px;padding:${form.pad}px 6px;border:0;border-radius:12px;background:${on ? "rgba(255,214,10,.16)" : "none"};font:inherit;display:flex;flex-direction:column;align-items:flex-end">${line(form.label, form.labelLine, soft, 600, `${on ? '<span style="width:8px;height:8px;box-sizing:border-box;border-radius:50%;border:2px solid #ffd60a"></span>' : ""}{{ t.name }}`)}<span style="font-size:{{ t.size }}px;line-height:{{ t.line }}px;font-weight:800;color:${ink};white-space:nowrap;display:flex;align-items:center;gap:1px">{{ t.m }}<span style="font-size:${form.carry}px;font-weight:600;color:${soft}">{{ t.range }}</span></span></button></sc-if>`;
	};
	const full = `position:absolute;left:0;top:0;pointer-events:none`;
	const label = (n, body) => `<div style="position:absolute;left:{{ v.l${n}x }}px;top:{{ v.l${n}y }}px;padding:3px 9px;border-radius:8px;background:rgba(0,0,0,.55);font-size:17px;font-weight:800;white-space:nowrap;pointer-events:none">${body}</div>`;
	const live = `<div style="position:absolute;left:{{ v.mapX }}px;top:${-M}px;width:${W + 2 * M}px;height:${H + 2 * M}px">
<img src="${img.src}" alt="" style="position:absolute;left:0;top:0;width:${W + 2 * M}px;height:${H + 2 * M}px;max-width:none">
<svg width="${W + 2 * M}" height="${H + 2 * M}" viewBox="0 0 ${W + 2 * M} ${H + 2 * M}" style="position:absolute;left:0;top:0" aria-hidden="true"><defs><filter id="liveb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${r(5 * f.scale)}"></feGaussianBlur></filter><mask id="livem" maskUnits="userSpaceOnUse" x="0" y="0" width="${W + 2 * M}" height="${H + 2 * M}"><rect width="${W + 2 * M}" height="${H + 2 * M}" fill="#fff"></rect><g filter="url(#liveb)"><polyline points="${pts(hole.geometry.holeLine)}" fill="none" stroke="#000" stroke-width="${r(96 * f.scale)}" stroke-linecap="round" stroke-linejoin="round"></polyline><circle cx="${data.flag[0] + M}" cy="${data.flag[1] + M}" r="${r(51 * f.scale)}" fill="#000"></circle></g></mask></defs><rect width="${W + 2 * M}" height="${H + 2 * M}" fill="rgba(0,0,0,.66)" mask="url(#livem)"></rect></svg>
</div>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="${full}" aria-hidden="true"><polyline points="{{ v.line }}" fill="none" stroke="#ffd60a" stroke-width="2.5"></polyline><circle cx="{{ v.fx }}" cy="{{ v.fy }}" r="6" fill="#e0532f" stroke="#fff" stroke-width="2"></circle><circle cx="{{ v.tx }}" cy="{{ v.ty }}" r="7" fill="#ffd400" stroke="#1a1600" stroke-width="2"></circle></svg>
<div style="position:absolute;left:{{ v.ringL }}px;top:{{ v.ringT }}px;width:68px;height:68px;box-sizing:border-box;border-radius:50%;border:3px solid #ffd60a;overflow:hidden;background:#08130d;box-shadow:0 0 0 1.5px rgba(0,0,0,.55),0 4px 14px rgba(0,0,0,.45);pointer-events:none"><img src="${img.src}" alt="" style="position:absolute;left:{{ v.lensL }}px;top:{{ v.lensT }}px;width:${(W + 2 * M) * 1.5}px;height:${(H + 2 * M) * 1.5}px;max-width:none"><span style="position:absolute;left:28px;top:28px;width:6px;height:6px;border-radius:3px;background:#ffd60a;box-shadow:0 0 0 1.5px rgba(0,0,0,.6)"></span></div>
${label(1, '{{ v.d1 }} <span style="font-weight:600;color:rgba(255,255,255,.8)">· {{ v.club }}</span>')}
<sc-if value="{{ v.two }}" hint-placeholder-val="{{ true }}">${label(2, "{{ v.d2 }}")}</sc-if>
<button type="button" aria-label="{{ v.spoken }}" onPointerDown="{{ v.down }}" onPointerMove="{{ v.move }}" onPointerUp="{{ v.up }}" onPointerCancel="{{ v.cancel }}" style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;padding:0;border:0;background:transparent;cursor:crosshair;touch-action:none"></button>
<div data-rail="live" data-room="${r(rail.room)}" style="position:absolute;left:8px;top:${l.rail.top}px;width:80px;border-radius:18px;padding:4px 0;display:flex;flex-direction:column;gap:2px;${GLASS}"><sc-for list="{{ v.rows }}" as="t" hint-placeholder-count="11">${row(true)}${row(false)}</sc-for></div>
<sc-if value="{{ v.finger }}" hint-placeholder-val="{{ false }}"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="${full}" aria-hidden="true"><line x1="{{ v.px }}" y1="{{ v.py }}" x2="{{ v.rx }}" y2="{{ v.ry }}" stroke="rgba(255,255,255,.7)" stroke-width="1.5" stroke-dasharray="3 4"></line><circle cx="{{ v.px }}" cy="{{ v.py }}" r="22" fill="rgba(255,255,255,.22)" stroke="rgba(255,255,255,.7)" stroke-width="1.5"></circle></svg></sc-if>`;
	const { html } = await phone({ hole, live, name: "live", notices: [NOTICE.game] });
	const logic = `class Component extends DCLogic {
  data() { return ${JSON.stringify(data)}; }
  renderVals() {
    var self = this, st = this.state || {}, D = this.data(), L = D.limit;
    var sx = st.sx || 0, ring = st.ring || D.home;
    var see = function (q) { return [q[0] + sx, q[1]]; };
    var dist = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    var cl = function (x, a, b) { return Math.max(a, Math.min(b, x)); };
    // Tap and row: the ring goes to the spot, the map slides until it is clear of the column.
    var aim = function (q) {
      var y = cl(q[1], L.top, L.bottom);
      self.setState({ ring: [q[0], y], sx: Math.max(sx, Math.min(40, L.left - q[0])), finger: null });
    };
    var T = see(D.tee), F = see(D.flag), R = see(ring);
    var d1 = Math.round(dist(D.tee, ring) / D.scale), d2 = Math.round(dist(ring, D.flag) / D.scale);
    var club = D.clubs.reduce(function (a, b) { return Math.abs(b[1] - d1) < Math.abs(a[1] - d1) ? b : a; })[0];
    var notes = [['Skin 1 waard · Sanne 2', false], ['Niet op deze hole · vanaf de tee', true], ['', false]];
    var note = notes[(st.note || 0) % 3];
    var pt = function (e) {
      var b = e.currentTarget.getBoundingClientRect(), k = b.width / ${W};
      return [(e.clientX - b.left) / k, (e.clientY - b.top) / k];
    };
    var done = false;
    return { v: {
      mapX: sx - ${M}, line: [T, R].concat(d2 > 10 ? [F] : []).map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '),
      fx: F[0], fy: F[1], tx: T[0], ty: T[1], rx: R[0], ry: R[1] + 34, ringL: R[0] - 34, ringT: R[1] - 34,
      lensL: 31 - (ring[0] + ${M}) * 1.5, lensT: 31 - (ring[1] + ${M}) * 1.5,
      d1: d1, d2: d2, club: club, two: d2 > 10,
      l1x: cl((R[0] + T[0]) / 2 + 8, 96, ${W - 120}), l1y: cl((R[1] + T[1]) / 2 - 13, L.top, L.bottom - 22),
      l2x: cl((R[0] + F[0]) / 2 + 8, 96, ${W - 70}), l2y: cl((R[1] + F[1]) / 2 - 13, L.top, L.bottom - 22),
      spoken: 'Kaart. Richtpunt op ' + d1 + ' meter, ' + club + (d2 > 10 ? ', daarna nog ' + d2 + ' meter' : '') + '.',
      rows: D.rows.map(function (t) {
        var on = !done && dist(t.at, ring) < 2 * D.scale; if (on) done = true;
        return { name: t.name, m: t.m, range: t.carry ? '–' + t.carry : '', on: on, off: !on, size: t.big ? ${form.big} : ${form.number}, line: t.big ? ${form.bigLine} : ${form.numberLine},
          aria: t.name + ', ' + t.m + ' meter' + (t.carry ? ', carry ' + t.carry : '') + (on ? '. Richtpunt staat hier.' : '. Richtpunt hierheen.'),
          pick: function () { aim(t.at); } };
      }),
      moved: dist(ring, D.home) > 1 || sx !== 0, reset: function () { self.setState({ ring: null, sx: 0, finger: null }); },
      notice: note[0], warn: note[1], capsule: note[0] ? 68 : 48, nextNotice: function () { self.setState({ note: (st.note || 0) + 1 }); },
      finger: !!st.finger, px: st.finger ? st.finger[0] : 0, py: st.finger ? st.finger[1] : 0,
      down: function (e) { self.press = { start: pt(e), drag: false }; if (e.currentTarget.setPointerCapture) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {} } },
      move: function (e) {
        if (!self.press) return;
        var q = pt(e);
        if (!self.press.drag && dist(q, self.press.start) > 8) self.press.drag = true;
        if (self.press.drag) self.setState({ finger: q, ring: [cl(q[0], L.left, L.right) - sx, cl(q[1] - 84, L.top, L.bottom)] });
      },
      up: function (e) {
        if (!self.press) return;
        var drag = self.press.drag, q = pt(e); self.press = null;
        if (drag) self.setState({ finger: null }); else aim([q[0] - sx, q[1]]);
      },
      cancel: function () { self.press = null; self.setState({ finger: null }); }
    } };
  }
}`;
	return { html, logic };
}

/* ---------- the boards ---------- */
const [welderen, , oosterhoutse] = COURSES;
const h1 = holeOf(welderen, 1, "yellow");
const h15 = holeOf(welderen, 15, "yellow");
const h8 = holeOf(welderen, 8, "yellow");
const o3 = holeOf(oosterhoutse, 3, "yellow");
const h6 = holeOf(welderen, 6, "yellow");
const along = (hole, part, side = 0) => {
	const p = geo.interpolate(hole.anchors.tee, hole.anchors.green, part);
	return side ? geo.localToLatLng(p, { x: side, y: 0 }) : p;
};
const N = NOTICE;
const three = [N.offHole, N.game];
const club = (name, dashed) => `<span style="flex:none;min-width:52px;box-sizing:border-box;height:44px;line-height:42px;text-align:center;padding:0 12px;border-radius:22px;border:1px ${dashed ? "dashed" : "solid"} rgba(255,255,255,.3);font-size:16px;font-weight:600;color:${dashed ? MUTED : "#fff"}">${name}</span>`;
const clubTray = { height: 82, html: `<div style="padding:8px 12px 4px;font-size:12px;font-weight:500;color:${MUTED}">Club voor deze slag</div><div style="display:flex;gap:4px;padding:0 12px">${["Driver", "3w", "5w", "4i", "5i", "6i", "7i"].map((c) => club(c)).join("")}</div>` };
const offer = { height: 92, html: `<div style="padding:10px 12px 4px;font-size:16px;font-weight:600">Op de tee van hole 2</div><div style="display:flex;justify-content:flex-end;gap:4px;padding:0 4px"><span style="line-height:44px;padding:0 12px;font-size:16px;font-weight:600;color:${MUTED}">Niet nu</span><span style="line-height:44px;padding:0 14px;border-radius:22px;background:#ffd60a;color:#1a1600;font-size:16px;font-weight:800">Score hole 1 invoeren</span></div>` };
/** A moved ring: a little past the dogleg, like in Eric's screenshot. */
const aimed = ({ hole }) => geo.interpolate(hole.home, hole.anchors.green, 0.12);
/** The ring as far left as it goes. */
const atEdge = ({ hole, l, f }) => {
	const home = f.at(hole.home);
	const want = { x: l.ring.left, y: home.y - 70 };
	// Walk metre by metre: the frame has no inverse here.
	let best = hole.home;
	for (let e = -160; e <= 160; e += 2) for (let n = -160; n <= 160; n += 2) {
		const p = geo.localToLatLng(hole.home, { x: e, y: n });
		const d = (q) => Math.hypot(f.at(q).x - want.x, f.at(q).y - want.y);
		if (f.at(p).x >= l.ring.left && d(p) < d(best)) best = p;
	}
	return best;
};
const beside = ({ rows }) => rows.find((x) => x.kind === "water" && x.side === "left" && x.meters < 80).at;
const slide = (() => {
	const l = layout(PHONE);
	const row = column(o3, l).all.find((x) => x.kind === "water" && x.side === "left" && x.meters < 80);
	return { x: Math.ceil(l.ring.left - frame(o3, l).at(row.at).x), y: 0 };
})();

const BOARDS = [
	{ name: "HV1-Now", title: "Nu · hole 1, richtpunt verplaatst", hole: h1, now: true, notices: [{ ...N.game }, { ...N.offHole, twoLines: 16 }], reset: true, target: aimed },
	{ name: "HV1-A", title: "A (advies) · melding in de holetitel", hole: h1, notices: [N.offHole], reset: true, target: aimed },
	{ name: "HV1-B", title: "B · losse melding naast de kolom", hole: h1, notices: [N.offHole], reset: true, target: aimed, pill: true },
	{ name: "HV1-Start", title: "Zo open je een hole", hole: h1, notices: [N.game] },
	{ name: "HV1-Plain", title: "Zonder melding: hole op dezelfde plek", hole: h1 },

	{ name: "HV2-Now", title: "Nu · hole 15: 4 van 8 hindernissen", hole: h15, now: true, notices: [N.game] },
	{ name: "HV2-New", title: "Nieuw · hole 15: alle 8 hindernissen", hole: h15, notices: [N.game] },
	{ name: "HV2-Most", title: "Drukste hole: 11 hindernissen", hole: h8, notices: [N.game] },
	{ name: "HV2-Bend", title: "Scherpste dogleg: alles past", hole: h6, notices: [N.game] },

	{ name: "HV3-Edge", title: "Ring slepen: stopt naast de kolom", hole: h1, notices: [N.game], reset: true, target: atEdge, finger: (p) => p },
	{ name: "HV3-RowBefore", title: "Tik op Water L 56 (achter de kolom) …", hole: o3, notices: [N.game] },
	{ name: "HV3-RowAfter", title: "… de kaart schuift net genoeg mee", hole: o3, notices: [N.game], reset: true, target: beside, shift: slide },

	{ name: "HV4-SE", title: "iPhone SE · hole 1", device: SE, hole: h1, notices: [N.offHole], reset: true, target: aimed },
	{ name: "HV4-SE15", title: "iPhone SE · hole 15, 8 hindernissen", device: SE, hole: h15, notices: [N.game] },
	{ name: "HV4-SELarge", title: "iPhone SE · grote tekst", device: SE, large: true, hole: h1, notices: [N.offHole], noticeSize: 13.5, reset: true, target: aimed },
	{ name: "HV4-Large", title: "Grote tekst · hole 1", large: true, hole: h1, notices: [N.offHole], noticeSize: 14.5, reset: true, target: aimed },
	{ name: "HV4-Large15", title: "Grote tekst · hole 15", large: true, hole: h15, notices: [N.game] },

	{ name: "HV5-NoGps", title: "Geen GPS", hole: h1, notices: [N.noGps] },
	{ name: "HV5-Weak", title: "Zwakke GPS", hole: h1, notices: [N.weak], player: along(h1, 0.02), accuracy: 18 },
	{ name: "HV5-Offline", title: "Offline", hole: h1, notices: [N.offline], player: along(h1, 0.02), bar: "offline" },
	{ name: "HV5-Preview", title: "Andere hole bekijken", hole: h15, notices: [N.preview], bar: "Terug naar hole 1" },
	{ name: "HV5-Sim", title: "Simulatie", hole: h1, simulated: true, notices: [N.game], reset: true, target: aimed, player: h1.anchors.tee },
	{ name: "HV5-Green", title: "Greenweergave: uitsnede blijft zoals nu", hole: h1, notices: [N.game], greenView: true, reset: true, target: ({ hole }) => geo.localToLatLng(hole.anchors.green, { x: 7, y: 5 }) },
	{ name: "HV5-Club", title: "Slag gemarkeerd: herstel schuift op", hole: h1, notices: [N.game], reset: true, target: aimed, player: along(h1, 0.02), tray: clubTray },
	{ name: "HV5-NextTee", title: "Volgende tee", hole: h1, notices: [N.game], reset: true, target: aimed, tray: offer },
	{ name: "HV5-NoMap", title: "Geen kaart", hole: h1, notices: [N.game], state: "noMap" },
];
const sizes = {};
for (const b of BOARDS) {
	if (b.finger) {
		const l = layout(PHONE);
		const f = frame(b.hole, l);
		const p = f.at(atEdge({ hole: b.hole, l, f }));
		b.target = atEdge;
		// The finger went on under the column; the ring stayed beside it.
		b.finger = { x: p.x - 62, y: p.y + 84 };
		b.ringAt = p;
	}
	const { w, h, html } = await phone(b);
	writeFileSync(join(work, "project", `${b.name}.dc.html`), board(b.title, html, { $preview: { width: w, height: h } }));
	sizes[`${b.name}.dc.html`] = { w, h, title: b.title };
}
{
	const { html, logic } = await livePhone(h1);
	const title = "Probeer zelf · sleep of tik";
	writeFileSync(join(work, "project", "HV1-Try.dc.html"), board(title, html, { $preview: { width: 390, height: 844 } }, logic));
	sizes["HV1-Try.dc.html"] = { w: 390, h: 844, title, live: true };
}
writeFileSync(join(work, "boards.json"), JSON.stringify({ sizes, assets: [...used] }, null, "\t"));
console.log(Object.keys(sizes).length, "boards,", used.size, "crops");
