(() => {
    "use strict";

    function catmullRom(p0, p1, p2, p3, t) {
        const t2 = t * t;
        const t3 = t2 * t;
        return {
            x:
                0.5 *
                (2 * p1.x +
                    (-p0.x + p2.x) * t +
                    (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
                    (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
            y:
                0.5 *
                (2 * p1.y +
                    (-p0.y + p2.y) * t +
                    (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
                    (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        };
    }

    function sampleClosedSpline(controlPoints, samplesPerSegment = 18) {
        const n = controlPoints.length;
        const raw = [];
        for (let i = 0; i < n; i++) {
            const p0 = controlPoints[(i - 1 + n) % n];
            const p1 = controlPoints[i];
            const p2 = controlPoints[(i + 1) % n];
            const p3 = controlPoints[(i + 2) % n];
            for (let s = 0; s < samplesPerSegment; s++) {
                raw.push(catmullRom(p0, p1, p2, p3, s / samplesPerSegment));
            }
        }
        return raw;
    }

    function seededRandom(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return s / 4294967296;
        };
    }

    function distanceToTrackSq(x, y, points) {
        let minSq = Infinity;
        for (let i = 0; i < points.length; i += 2) {
            const dx = x - points[i].x;
            const dy = y - points[i].y;
            const dSq = dx * dx + dy * dy;
            if (dSq < minSq) minSq = dSq;
        }
        return minSq;
    }

    function buildTrack(def) {
        const raw = sampleClosedSpline(def.controlPoints, def.samplesPerSegment || 18);
        const count = raw.length;
        const points = new Array(count);

        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;

        for (let i = 0; i < count; i++) {
            const prev = raw[(i - 1 + count) % count];
            const curr = raw[i];
            const next = raw[(i + 1) % count];

            const dx = next.x - prev.x;
            const dy = next.y - prev.y;
            const len = Math.hypot(dx, dy) || 1;
            const tx = dx / len;
            const ty = dy / len;
            const nx = -ty;
            const ny = tx;

            points[i] = {
                x: curr.x,
                y: curr.y,
                tx,
                ty,
                nx,
                ny,
                curvature: 0,
                absCurvature: 0,
                isCorner: false,
                drsZone: false,
                dist: 0,
            };

            if (curr.x < minX) minX = curr.x;
            if (curr.x > maxX) maxX = curr.x;
            if (curr.y < minY) minY = curr.y;
            if (curr.y > maxY) maxY = curr.y;
        }

        // Compute arc length & smoothed curvature
        let totalLength = 0;
        for (let i = 0; i < count; i++) {
            const p = points[i];
            if (i > 0) {
                const prev = points[i - 1];
                totalLength += Math.hypot(p.x - prev.x, p.y - prev.y);
            }
            p.dist = totalLength;
        }
        totalLength += Math.hypot(points[0].x - points[count - 1].x, points[0].y - points[count - 1].y);

        const look = 4;
        for (let i = 0; i < count; i++) {
            const pPrev = points[(i - look + count) % count];
            const pNext = points[(i + look) % count];
            const a1 = Math.atan2(pPrev.ty, pPrev.tx);
            const a2 = Math.atan2(pNext.ty, pNext.tx);
            let da = a2 - a1;
            while (da > Math.PI) da -= Math.PI * 2;
            while (da < -Math.PI) da += Math.PI * 2;
            const segDist = Math.hypot(pNext.x - pPrev.x, pNext.y - pPrev.y) || 1;
            const k = da / segDist;
            points[i].curvature = k;
            points[i].absCurvature = Math.abs(k);
            points[i].isCorner = Math.abs(k) > (def.kerbThreshold || 0.0022);
        }

        // Smooth corner flags slightly to avoid tiny flickering kerb islands
        const kerbFlags = points.map((p) => p.isCorner);
        for (let i = 0; i < count; i++) {
            let neighbors = 0;
            for (let k = -2; k <= 2; k++) {
                if (kerbFlags[(i + k + count) % count]) neighbors++;
            }
            points[i].isCorner = neighbors >= 2;
        }

        // Mark DRS zones along defined normalized progress ranges
        const drsRanges = def.drsZones || [];
        for (let i = 0; i < count; i++) {
            const frac = i / count;
            points[i].drsZone = drsRanges.some(([start, end]) =>
                start <= end ? frac >= start && frac <= end : frac >= start || frac <= end
            );
        }

        // Compute 6 evenly spaced invisible checkpoints (index 0 is start/finish)
        const checkpointCount = 6;
        const checkpoints = [];
        for (let c = 0; c < checkpointCount; c++) {
            checkpoints.push(Math.floor((c * count) / checkpointCount));
        }

        // Precompute staggered F1 starting grid (6 cars behind start line)
        const halfW = def.width / 2;
        const gridSlots = [];
        const baseStepBack = Math.max(3, Math.floor(count * 0.012));
        for (let slot = 0; slot < 6; slot++) {
            const row = Math.floor(slot / 2);
            const side = slot % 2 === 0 ? -1 : 1;
            const idx = (count - 2 - row * baseStepBack - (slot % 2) * 1 + count) % count;
            const wp = points[idx];
            const lateral = side * halfW * 0.36;
            gridSlots.push({
                index: idx,
                x: wp.x + wp.nx * lateral,
                y: wp.y + wp.ny * lateral,
                angle: Math.atan2(wp.ty, wp.tx),
            });
        }

        // Procedurally generate scenery outside road clearance
        const rng = seededRandom(def.seed || 77);
        const trees = [];
        const buildings = [];
        const grandstands = [];

        // Grandstands near start/finish straight and key corners
        const standIndices = [
            0,
            Math.floor(count * 0.04),
            Math.floor(count * 0.95),
            Math.floor(count * 0.32),
            Math.floor(count * 0.65),
        ];
        const standMinClearSq = Math.pow(halfW + 66, 2);
        for (let s = 0; s < standIndices.length; s++) {
            const idx = standIndices[s];
            const wp = points[idx];
            const side = s % 2 === 0 ? -1 : 1;
            const offset = halfW + 92;
            const sx = wp.x + wp.nx * side * offset;
            const sy = wp.y + wp.ny * side * offset;
            if (distanceToTrackSq(sx, sy, points) >= standMinClearSq) {
                grandstands.push({
                    x: sx,
                    y: sy,
                    angle: Math.atan2(wp.ty, wp.tx),
                    length: s < 3 ? 130 : 108,
                    depth: 38,
                    roofColor: s < 2 ? def.accentColor : "#252b38",
                });
            }
        }

        // Trees or urban buildings scattered safely around the circuit
        const pad = 420;
        const propMinClearSq = Math.pow(halfW + 78, 2);
        const propCount = def.theme === "street" ? 85 : 140;
        for (let i = 0; i < propCount * 3 && (trees.length + buildings.length) < propCount; i++) {
            const px = minX - pad + rng() * (maxX - minX + pad * 2);
            const py = minY - pad + rng() * (maxY - minY + pad * 2);
            const dSq = distanceToTrackSq(px, py, points);
            if (dSq < propMinClearSq || dSq > 520 * 520) continue;

            // Avoid overlapping grandstands
            let blocked = false;
            for (const g of grandstands) {
                if (Math.hypot(px - g.x, py - g.y) < 105) {
                    blocked = true;
                    break;
                }
            }
            if (blocked) continue;

            if (def.theme === "street") {
                buildings.push({
                    x: px,
                    y: py,
                    w: 44 + rng() * 54,
                    h: 36 + rng() * 48,
                    angle: Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.25,
                    shade: Math.floor(rng() * 3),
                });
            } else {
                trees.push({
                    x: px,
                    y: py,
                    r: 15 + rng() * 14,
                    shade: Math.floor(rng() * 3),
                });
            }
        }

        return {
            id: def.id,
            name: def.name,
            subtitle: def.subtitle,
            country: def.country,
            lengthLabel: def.lengthLabel,
            theme: def.theme,
            accentColor: def.accentColor,
            width: def.width,
            halfWidth: halfW,
            offtrackMargin: def.offtrackMargin || 54,
            barrierMargin: def.barrierMargin || 68,
            grassColor: def.grassColor,
            grassStripe: def.grassStripe,
            runoffColor: def.runoffColor,
            asphaltColor: def.asphaltColor,
            points,
            count,
            totalLength,
            bounds: { minX, maxX, minY, maxY },
            checkpoints,
            gridSlots,
            grandstands,
            trees,
            buildings,
        };
    }

    const TRACK_DEFINITIONS = [
        {
            id: "monza",
            name: "Monza Speed",
            subtitle: "High-speed temple of speed",
            country: "ITALY",
            lengthLabel: "5.79 KM",
            theme: "park",
            accentColor: "#e10600",
            width: 152,
            offtrackMargin: 54,
            barrierMargin: 72,
            kerbThreshold: 0.0021,
            grassColor: "#214e2e",
            grassStripe: "#1c4327",
            runoffColor: "#9c8b68",
            asphaltColor: "#2c3038",
            seed: 101,
            drsZones: [
                [0.88, 0.14],
                [0.44, 0.62],
            ],
            // Wide fast oval-inspired layout with two chicanes and Parabolica
            controlPoints: [
                { x: 900, y: 1560 },
                { x: 1550, y: 1560 },
                { x: 2150, y: 1560 },
                { x: 2380, y: 1470 },
                { x: 2450, y: 1290 },
                { x: 2290, y: 1120 },
                { x: 2220, y: 880 },
                { x: 2350, y: 620 },
                { x: 2180, y: 380 },
                { x: 1840, y: 340 },
                { x: 1500, y: 420 },
                { x: 1180, y: 380 },
                { x: 820, y: 440 },
                { x: 520, y: 620 },
                { x: 460, y: 920 },
                { x: 640, y: 1140 },
                { x: 500, y: 1350 },
                { x: 580, y: 1530 },
            ],
        },
        {
            id: "monaco",
            name: "Monaco Street",
            subtitle: "Tight technical street circuit",
            country: "MONACO",
            lengthLabel: "3.34 KM",
            theme: "street",
            accentColor: "#00c2ff",
            width: 126,
            offtrackMargin: 44,
            barrierMargin: 56,
            kerbThreshold: 0.0024,
            grassColor: "#2e343f",
            grassStripe: "#272d36",
            runoffColor: "#505968",
            asphaltColor: "#262930",
            seed: 202,
            drsZones: [[0.89, 0.09]],
            // Winding harbor street circuit with hairpin & chicane flow
            controlPoints: [
                { x: 860, y: 1520 },
                { x: 1440, y: 1520 },
                { x: 1840, y: 1460 },
                { x: 2160, y: 1560 },
                { x: 2360, y: 1360 },
                { x: 2180, y: 1160 },
                { x: 2340, y: 940 },
                { x: 2160, y: 680 },
                { x: 1880, y: 640 },
                { x: 1780, y: 410 },
                { x: 1480, y: 310 },
                { x: 1200, y: 480 },
                { x: 1280, y: 780 },
                { x: 960, y: 940 },
                { x: 760, y: 700 },
                { x: 480, y: 760 },
                { x: 440, y: 1100 },
                { x: 640, y: 1260 },
                { x: 520, y: 1470 },
            ],
        },
        {
            id: "silverstone",
            name: "Silverstone Technical",
            subtitle: "Flowing high-speed S-curves",
            country: "UK",
            lengthLabel: "5.89 KM",
            theme: "park",
            accentColor: "#00d2be",
            width: 144,
            offtrackMargin: 56,
            barrierMargin: 74,
            kerbThreshold: 0.0020,
            grassColor: "#245436",
            grassStripe: "#1e482e",
            runoffColor: "#9c9484",
            asphaltColor: "#2b2f36",
            seed: 303,
            drsZones: [
                [0.90, 0.11],
                [0.37, 0.54],
            ],
            // Sweeping corners with Maggotts/Becketts-inspired S-section
            controlPoints: [
                { x: 880, y: 1580 },
                { x: 1480, y: 1580 },
                { x: 2040, y: 1500 },
                { x: 2360, y: 1280 },
                { x: 2220, y: 980 },
                { x: 1940, y: 940 },
                { x: 1860, y: 700 },
                { x: 2120, y: 500 },
                { x: 1940, y: 290 },
                { x: 1540, y: 310 },
                { x: 1220, y: 450 },
                { x: 980, y: 330 },
                { x: 660, y: 380 },
                { x: 460, y: 640 },
                { x: 660, y: 880 },
                { x: 460, y: 1120 },
                { x: 460, y: 1420 },
                { x: 640, y: 1560 },
            ],
        },
    ];

    const TRACKS = {};
    const TRACK_LIST = TRACK_DEFINITIONS.map((def) => {
        const built = buildTrack(def);
        TRACKS[built.id] = built;
        return built;
    });

    window.APEX_TRACKS = TRACKS;
    window.APEX_TRACK_LIST = TRACK_LIST;
})();
