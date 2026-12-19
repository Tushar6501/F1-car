(() => {
    "use strict";

    const TOTAL_LAPS = 3;
    const FIXED_DT = 1 / 60;
    const MAX_DT = 0.05;

    const AI_TEAMS = [
        { code: "VER", name: "Blue Racing", primary: "#1e41ff", secondary: "#facc15", helmet: "#ffffff", skill: 0.965 },
        { code: "LEC", name: "Scuderia Red", primary: "#dc0000", secondary: "#ffffff", helmet: "#f8fafc", skill: 0.945 },
        { code: "HAM", name: "Silver Arrows", primary: "#cbd5e1", secondary: "#00d2be", helmet: "#a855f7", skill: 0.93 },
        { code: "NOR", name: "Papaya GP", primary: "#ff8000", secondary: "#0ea5e9", helmet: "#bef264", skill: 0.915 },
        { code: "ALO", name: "Emerald F1", primary: "#006f62", secondary: "#c3f550", helmet: "#38bdf8", skill: 0.895 },
    ];

    const PLAYER_TEAM = {
        code: "YOU",
        name: "Apex GP",
        primary: "#e10600",
        secondary: "#ffffff",
        helmet: "#fde047",
    };

    const GEAR_SPEEDS = [0, 58, 98, 138, 178, 218, 258, 296, 355]; // km/h ceilings

    // ---------------- Audio Synthesizer (Web Audio API) ----------------
    class AudioEngine {
        constructor() {
            this.ctx = null;
            this.masterGain = null;
            this.engineGain = null;
            this.osc1 = null;
            this.osc2 = null;
            this.filter = null;
            this.muted = false;
            this.started = false;
        }

        unlock() {
            if (this.started) {
                if (this.ctx && this.ctx.state === "suspended") {
                    this.ctx.resume().catch(() => {});
                }
                return;
            }
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;

            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.muted ? 0 : 0.35;
            this.masterGain.connect(this.ctx.destination);

            this.engineGain = this.ctx.createGain();
            this.engineGain.gain.value = 0;

            this.filter = this.ctx.createBiquadFilter();
            this.filter.type = "lowpass";
            this.filter.frequency.value = 320;
            this.filter.Q.value = 2.4;

            this.osc1 = this.ctx.createOscillator();
            this.osc1.type = "sawtooth";
            this.osc1.frequency.value = 85;

            this.osc2 = this.ctx.createOscillator();
            this.osc2.type = "triangle";
            this.osc2.frequency.value = 170;

            this.osc1.connect(this.filter);
            this.osc2.connect(this.filter);
            this.filter.connect(this.engineGain);
            this.engineGain.connect(this.masterGain);

            this.osc1.start();
            this.osc2.start();
            this.started = true;
        }

        setMuted(muted) {
            this.muted = muted;
            if (this.masterGain && this.ctx) {
                this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
            }
        }

        toggleMute() {
            this.setMuted(!this.muted);
            return this.muted;
        }

        updateEngine(speedKmh, rpmRatio, active, drsActive) {
            if (!this.started || !this.ctx) return;
            const now = this.ctx.currentTime;
            if (!active || this.muted) {
                this.engineGain.gain.setTargetAtTime(0, now, 0.08);
                return;
            }
            const baseFreq = 68 + rpmRatio * 185 + (speedKmh / 340) * 95 + (drsActive ? 28 : 0);
            this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
            this.osc2.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
            this.filter.frequency.setTargetAtTime(280 + rpmRatio * 1100 + (drsActive ? 350 : 0), now, 0.05);
            const targetGain = 0.085 + rpmRatio * 0.1 + (drsActive ? 0.04 : 0);
            this.engineGain.gain.setTargetAtTime(targetGain, now, 0.05);
        }

        playBeep(freq, duration = 0.16, type = "sine", gainVal = 0.25) {
            if (!this.started || !this.ctx || this.muted) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        }

        playCountdownLight() {
            this.playBeep(440, 0.18, "triangle", 0.28);
        }

        playLightsOut() {
            this.playBeep(880, 0.36, "sawtooth", 0.24);
            this.playBeep(1174.66, 0.28, "triangle", 0.18);
        }

        playLapComplete() {
            this.playBeep(660, 0.14, "triangle", 0.22);
            setTimeout(() => this.playBeep(990, 0.22, "triangle", 0.24), 110);
        }

        playFinishFanfare() {
            const notes = [523.25, 659.25, 783.99, 1046.5];
            notes.forEach((freq, i) => {
                setTimeout(() => this.playBeep(freq, 0.24, "triangle", 0.24), i * 115);
            });
        }

        playBump(intensity = 0.5) {
            if (!this.started || !this.ctx || this.muted) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = "square";
            osc.frequency.setValueAtTime(110, now);
            osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
            gain.gain.setValueAtTime(Math.min(0.28, 0.08 + intensity * 0.2), now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start(now);
            osc.stop(now + 0.16);
        }
    }

    // ---------------- DOM References ----------------
    const canvas = document.getElementById("gameCanvas");
    const ctx = canvas.getContext("2d");
    const minimapCanvas = document.getElementById("minimapCanvas");
    const minimapCtx = minimapCanvas.getContext("2d");

    const menuOverlay = document.getElementById("menuOverlay");
    const resultsOverlay = document.getElementById("resultsOverlay");
    const hud = document.getElementById("hud");
    const lightsGantry = document.getElementById("lightsGantry");
    const lightsBanner = document.getElementById("lightsBanner");
    const lightBulbs = Array.from(document.querySelectorAll(".light-bulb"));
    const toastBanner = document.getElementById("toastBanner");

    const hudPosition = document.getElementById("hudPosition");
    const hudLap = document.getElementById("hudLap");
    const timingTower = document.getElementById("timingTower");
    const hudCurrentLap = document.getElementById("hudCurrentLap");
    const hudBestLap = document.getElementById("hudBestLap");
    const hudTrackName = document.getElementById("hudTrackName");
    const hudSurfaceTag = document.getElementById("hudSurfaceTag");
    const hudGear = document.getElementById("hudGear");
    const hudSpeed = document.getElementById("hudSpeed");
    const hudDrsStatus = document.getElementById("hudDrsStatus");
    const hudDrsFill = document.getElementById("hudDrsFill");
    const rpmBar = document.getElementById("rpmBar");

    const trackCardsEl = document.getElementById("trackCards");
    const menuLbTrack = document.getElementById("menuLbTrack");
    const menuLeaderboard = document.getElementById("menuLeaderboard");
    const startRaceBtn = document.getElementById("startRaceBtn");
    const startAutoBtn = document.getElementById("startAutoBtn");
    const autopilotBtn = document.getElementById("autopilotBtn");
    const muteBtn = document.getElementById("muteBtn");
    const menuMuteBtn = document.getElementById("menuMuteBtn");
    const restartBtn = document.getElementById("restartBtn");
    const menuBtn = document.getElementById("menuBtn");

    const resultsSubtitle = document.getElementById("resultsSubtitle");
    const resultsPositionBadge = document.getElementById("resultsPositionBadge");
    const resultsTotalTime = document.getElementById("resultsTotalTime");
    const resultsBestLap = document.getElementById("resultsBestLap");
    const scoreForm = document.getElementById("scoreForm");
    const playerNameInput = document.getElementById("playerNameInput");
    const submitScoreBtn = document.getElementById("submitScoreBtn");
    const scoreFeedback = document.getElementById("scoreFeedback");
    const resultsLeaderboard = document.getElementById("resultsLeaderboard");
    const raceAgainBtn = document.getElementById("raceAgainBtn");
    const changeTrackBtn = document.getElementById("changeTrackBtn");

    // Build RPM LED elements once
    const rpmLeds = [];
    for (let i = 0; i < 14; i++) {
        const led = document.createElement("span");
        led.className = "rpm-led";
        rpmBar.appendChild(led);
        rpmLeds.push(led);
    }

    // ---------------- State ----------------
    const audio = new AudioEngine();
    const keys = new Set();

    let selectedTrack = window.APEX_TRACK_LIST[0];
    let gameState = "menu"; // "menu" | "countdown" | "racing" | "finished"
    let cars = [];
    let particles = [];
    let trackCanvas = null;
    let skidCanvas = null;
    let skidCtx = null;
    let worldOriginX = 0;
    let worldOriginY = 0;

    let raceTimeMs = 0;
    let countdownTimer = 0;
    let lightsLit = 0;
    let lightsGoTime = 0;
    let lightsHideAt = 0;
    let toastTimer = 0;
    let scoreSubmitted = false;
    let lastRaceResult = null;
    let menuCamAngle = 0;
    let autopilot = false;

    const camera = {
        x: 1200,
        y: 900,
        zoom: 1,
        shake: 0,
    };

    // ---------------- Helpers ----------------
    function formatTimeMs(ms) {
        if (ms == null || !Number.isFinite(ms) || ms <= 0) return "--:--.---";
        const total = Math.round(ms);
        const minutes = Math.floor(total / 60000);
        const seconds = Math.floor((total % 60000) / 1000);
        const millis = total % 1000;
        return `${minutes}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
    }

    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function showToast(text, duration = 1.8) {
        toastBanner.textContent = text;
        toastBanner.classList.remove("hidden");
        toastTimer = duration;
    }

    function updateMuteButtons() {
        muteBtn.textContent = audio.muted ? "🔇" : "🔊";
        menuMuteBtn.textContent = audio.muted ? "🔇 AUDIO OFF" : "🔊 AUDIO ON";
    }

    function updateAutopilotButton() {
        autopilotBtn.textContent = autopilot ? "AUTO ON" : "AUTO";
        autopilotBtn.classList.toggle("active", autopilot);
    }

    function toggleAutopilot() {
        autopilot = !autopilot;
        updateAutopilotButton();
        if (gameState === "racing" || gameState === "countdown") {
            showToast(autopilot ? "AUTO-DRIVE ENABLED" : "MANUAL CONTROL", 1.5);
        }
    }

    function computeGearAndRpm(speedKmh, isReversing) {
        if (isReversing) {
            return { gear: "R", rpm: Math.min(1, Math.abs(speedKmh) / 90) };
        }
        if (speedKmh < 3) {
            return { gear: "N", rpm: 0.14 };
        }
        let gear = 1;
        for (let g = 1; g <= 8; g++) {
            gear = g;
            if (speedKmh <= GEAR_SPEEDS[g]) break;
        }
        const low = GEAR_SPEEDS[gear - 1];
        const high = GEAR_SPEEDS[gear];
        const rpm = Math.max(0.2, Math.min(1, (speedKmh - low) / Math.max(1, high - low)));
        return { gear: String(gear), rpm };
    }

    // ---------------- Leaderboard API ----------------
    async function fetchLeaderboard(trackId) {
        try {
            const res = await fetch(`/api/leaderboard/${encodeURIComponent(trackId)}`);
            if (!res.ok) throw new Error("Failed to fetch leaderboard");
            return await res.json();
        } catch {
            return null;
        }
    }

    function renderLeaderboard(container, entries) {
        container.innerHTML = "";
        if (entries === null) {
            const div = document.createElement("div");
            div.className = "lb-empty";
            div.textContent = "Leaderboard unavailable offline.";
            container.appendChild(div);
            return;
        }
        if (entries.length === 0) {
            const div = document.createElement("div");
            div.className = "lb-empty";
            div.textContent = "No lap records yet. Set the benchmark!";
            container.appendChild(div);
            return;
        }
        entries.forEach((entry, idx) => {
            const row = document.createElement("div");
            row.className = "lb-row";

            const rank = document.createElement("span");
            rank.className = "lb-rank";
            rank.textContent = String(idx + 1).padStart(2, "0");

            const name = document.createElement("span");
            name.className = "lb-name";
            name.textContent = entry.player_name;

            const time = document.createElement("span");
            time.className = "lb-time";
            time.textContent = formatTimeMs(entry.best_lap_ms);

            row.append(rank, name, time);
            container.appendChild(row);
        });
    }

    async function refreshMenuLeaderboard() {
        menuLbTrack.textContent = selectedTrack.country;
        const entries = await fetchLeaderboard(selectedTrack.id);
        renderLeaderboard(menuLeaderboard, entries);
    }

    // ---------------- Track Rendering (Offscreen Cache) ----------------
    function drawTrackPreview(previewCanvas, track) {
        const pctx = previewCanvas.getContext("2d");
        const w = previewCanvas.width;
        const h = previewCanvas.height;
        pctx.clearRect(0, 0, w, h);

        const b = track.bounds;
        const pad = 12;
        const scale = Math.min(
            (w - pad * 2) / Math.max(1, b.maxX - b.minX),
            (h - pad * 2) / Math.max(1, b.maxY - b.minY)
        );
        const ox = (w - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
        const oy = (h - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;

        pctx.beginPath();
        track.points.forEach((pt, idx) => {
            const px = pt.x * scale + ox;
            const py = pt.y * scale + oy;
            if (idx === 0) pctx.moveTo(px, py);
            else pctx.lineTo(px, py);
        });
        pctx.closePath();
        pctx.lineJoin = "round";
        pctx.lineCap = "round";
        pctx.strokeStyle = "rgba(255,255,255,0.18)";
        pctx.lineWidth = 8;
        pctx.stroke();

        pctx.strokeStyle = track.accentColor;
        pctx.lineWidth = 3.2;
        pctx.stroke();

        // Start marker
        const s = track.points[0];
        pctx.fillStyle = "#fff";
        pctx.beginPath();
        pctx.arc(s.x * scale + ox, s.y * scale + oy, 3.2, 0, Math.PI * 2);
        pctx.fill();
    }

    function traceCenterline(c, points, ox, oy) {
        c.beginPath();
        for (let i = 0; i < points.length; i++) {
            const x = points[i].x - ox;
            const y = points[i].y - oy;
            if (i === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
        }
        c.closePath();
    }

    function buildTrackLayers(track) {
        const margin = 520;
        const b = track.bounds;
        worldOriginX = Math.floor(b.minX - margin);
        worldOriginY = Math.floor(b.minY - margin);
        const width = Math.ceil(b.maxX - b.minX + margin * 2);
        const height = Math.ceil(b.maxY - b.minY + margin * 2);

        trackCanvas = document.createElement("canvas");
        trackCanvas.width = width;
        trackCanvas.height = height;
        const tc = trackCanvas.getContext("2d");

        skidCanvas = document.createElement("canvas");
        skidCanvas.width = width;
        skidCanvas.height = height;
        skidCtx = skidCanvas.getContext("2d");

        // 1. Base ground with subtle diagonal stripes
        tc.fillStyle = track.grassColor;
        tc.fillRect(0, 0, width, height);
        tc.fillStyle = track.grassStripe;
        const stripeW = 86;
        for (let x = -height; x < width + height; x += stripeW * 2) {
            tc.beginPath();
            tc.moveTo(x, 0);
            tc.lineTo(x + stripeW, 0);
            tc.lineTo(x + stripeW - height * 0.35, height);
            tc.lineTo(x - height * 0.35, height);
            tc.closePath();
            tc.fill();
        }

        // Monaco harbor water accent along southern edge
        if (track.theme === "street") {
            const waterY = (track.bounds.maxY - worldOriginY) + 140;
            const waterGrad = tc.createLinearGradient(0, waterY - 40, 0, height);
            waterGrad.addColorStop(0, "#0b5283");
            waterGrad.addColorStop(1, "#062b4d");
            tc.fillStyle = waterGrad;
            tc.fillRect(0, waterY, width, height - waterY);

            // Harbor quay edge
            tc.fillStyle = "#cbd5e1";
            tc.fillRect(0, waterY - 12, width, 12);

            // Stylized docked yachts
            for (let yx = 420; yx < width - 420; yx += 260) {
                tc.save();
                tc.translate(yx, waterY + 62);
                tc.fillStyle = "rgba(0,0,0,0.28)";
                tc.beginPath();
                tc.ellipse(4, 6, 46, 15, 0, 0, Math.PI * 2);
                tc.fill();
                tc.fillStyle = "#f8fafc";
                tc.beginPath();
                tc.moveTo(-46, 0);
                tc.quadraticCurveTo(0, -17, 48, 0);
                tc.quadraticCurveTo(0, 17, -46, 0);
                tc.fill();
                tc.fillStyle = "#0ea5e9";
                tc.fillRect(-18, -6, 26, 12);
                tc.restore();
            }
        }

        const pts = track.points;
        const ox = worldOriginX;
        const oy = worldOriginY;

        tc.lineJoin = "round";
        tc.lineCap = "round";

        // 2. Outer barrier shadow & wall
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "rgba(0,0,0,0.42)";
        tc.lineWidth = (track.halfWidth + track.barrierMargin + 14) * 2;
        tc.stroke();

        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "#cbd5e1";
        tc.lineWidth = (track.halfWidth + track.barrierMargin + 6) * 2;
        tc.stroke();

        // 3. Gravel / Runoff shoulder
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = track.runoffColor;
        tc.lineWidth = (track.halfWidth + track.barrierMargin - 3) * 2;
        tc.stroke();

        // Subtle gravel speckle texture inside runoff
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "rgba(0,0,0,0.12)";
        tc.setLineDash([4, 14]);
        tc.lineWidth = (track.halfWidth + track.offtrackMargin - 4) * 2;
        tc.stroke();
        tc.setLineDash([]);

        // 4. Asphalt edge border
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "#e5e7eb";
        tc.lineWidth = (track.halfWidth + 5) * 2;
        tc.stroke();

        // 5. Main asphalt surface
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = track.asphaltColor;
        tc.lineWidth = track.width;
        tc.stroke();

        // Darker rubbered racing groove
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "rgba(10, 12, 16, 0.24)";
        tc.lineWidth = track.width * 0.56;
        tc.stroke();

        // Subtle dashed racing line hint
        traceCenterline(tc, pts, ox, oy);
        tc.strokeStyle = "rgba(255, 255, 255, 0.14)";
        tc.lineWidth = 2.5;
        tc.setLineDash([18, 28]);
        tc.stroke();
        tc.setLineDash([]);

        // 6. Red-and-white corner kerbs on corners
        const kerbW = 11;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (!p.isCorner) continue;
            const pNext = pts[(i + 1) % pts.length];
            const isRed = Math.floor(i / 2) % 2 === 0;
            tc.strokeStyle = isRed ? "#e10600" : "#f8fafc";
            tc.lineWidth = kerbW;
            tc.lineCap = "butt";

            // Draw kerbs on both sides at corners for sharp visual definition
            for (const side of [-1, 1]) {
                const offset = track.halfWidth + 2;
                tc.beginPath();
                tc.moveTo(p.x - ox + p.nx * side * offset, p.y - oy + p.ny * side * offset);
                tc.lineTo(pNext.x - ox + pNext.nx * side * offset, pNext.y - oy + pNext.ny * side * offset);
                tc.stroke();
            }
        }

        // 7. DRS Zone subtle green edge strips
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (!p.drsZone) continue;
            const pNext = pts[(i + 1) % pts.length];
            tc.strokeStyle = "rgba(34, 197, 94, 0.7)";
            tc.lineWidth = 4;
            for (const side of [-1, 1]) {
                const offset = track.halfWidth - 2;
                tc.beginPath();
                tc.moveTo(p.x - ox + p.nx * side * offset, p.y - oy + p.ny * side * offset);
                tc.lineTo(pNext.x - ox + pNext.nx * side * offset, pNext.y - oy + pNext.ny * side * offset);
                tc.stroke();
            }
        }

        // 8. Checkered Start / Finish Line
        const start = pts[0];
        const startAngle = Math.atan2(start.ty, start.tx);
        tc.save();
        tc.translate(start.x - ox, start.y - oy);
        tc.rotate(startAngle);
        const sq = 11;
        const rows = Math.floor(track.width / sq);
        for (let col = 0; col < 2; col++) {
            for (let r = 0; r < rows; r++) {
                const y = -track.halfWidth + r * sq;
                tc.fillStyle = (col + r) % 2 === 0 ? "#ffffff" : "#111827";
                tc.fillRect(-sq + col * sq, y, sq, sq);
            }
        }
        tc.restore();

        // 9. Painted Starting Grid Boxes
        tc.strokeStyle = "rgba(255,255,255,0.68)";
        tc.lineWidth = 2.5;
        for (const slot of track.gridSlots) {
            tc.save();
            tc.translate(slot.x - ox, slot.y - oy);
            tc.rotate(slot.angle);
            tc.beginPath();
            tc.moveTo(8, -14);
            tc.lineTo(22, -14);
            tc.lineTo(22, 14);
            tc.lineTo(8, 14);
            tc.stroke();
            tc.restore();
        }

        // 10. Grandstands
        for (const g of track.grandstands) {
            tc.save();
            tc.translate(g.x - ox, g.y - oy);
            tc.rotate(g.angle);

            tc.fillStyle = "rgba(0,0,0,0.34)";
            tc.fillRect(-g.length / 2 + 5, -g.depth / 2 + 6, g.length, g.depth);

            tc.fillStyle = "#1f2937";
            tc.fillRect(-g.length / 2, -g.depth / 2, g.length, g.depth);

            // Spectator seat stripes
            for (let r = 0; r < 4; r++) {
                tc.fillStyle = r % 2 === 0 ? "rgba(255,255,255,0.16)" : "rgba(225,6,0,0.22)";
                tc.fillRect(-g.length / 2 + 6, -g.depth / 2 + 5 + r * 7, g.length - 12, 4);
            }

            // Canopy accent strip
            tc.fillStyle = g.roofColor;
            tc.fillRect(-g.length / 2, -g.depth / 2, g.length, 6);
            tc.restore();
        }

        // 11. Trees (Park circuits) or Buildings (Street circuit)
        const treeShades = ["#1b4328", "#225433", "#153620"];
        for (const t of track.trees) {
            const tx = t.x - ox;
            const ty = t.y - oy;
            tc.fillStyle = "rgba(0,0,0,0.26)";
            tc.beginPath();
            tc.arc(tx + 5, ty + 6, t.r, 0, Math.PI * 2);
            tc.fill();

            tc.fillStyle = treeShades[t.shade % treeShades.length];
            tc.beginPath();
            tc.arc(tx, ty, t.r, 0, Math.PI * 2);
            tc.fill();

            tc.fillStyle = "rgba(134, 239, 172, 0.14)";
            tc.beginPath();
            tc.arc(tx - t.r * 0.25, ty - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
            tc.fill();
        }

        const buildingShades = ["#374151", "#475569", "#2c3543"];
        for (const bld of track.buildings) {
            tc.save();
            tc.translate(bld.x - ox, bld.y - oy);
            tc.rotate(bld.angle);
            tc.fillStyle = "rgba(0,0,0,0.34)";
            tc.fillRect(-bld.w / 2 + 6, -bld.h / 2 + 7, bld.w, bld.h);
            tc.fillStyle = buildingShades[bld.shade % buildingShades.length];
            tc.fillRect(-bld.w / 2, -bld.h / 2, bld.w, bld.h);
            tc.strokeStyle = "rgba(255,255,255,0.14)";
            tc.lineWidth = 2;
            tc.strokeRect(-bld.w / 2 + 4, -bld.h / 2 + 4, bld.w - 8, bld.h - 8);
            tc.restore();
        }
    }

    // ---------------- Track Spatial Lookup ----------------
    function findClosestTrackPoint(car, track) {
        const pts = track.points;
        const count = track.count;
        const windowSize = 18;
        let bestIdx = car.wpIndex;
        let bestDistSq = Infinity;

        for (let offset = -windowSize; offset <= windowSize; offset++) {
            const idx = (car.wpIndex + offset + count) % count;
            const dx = car.x - pts[idx].x;
            const dy = car.y - pts[idx].y;
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestIdx = idx;
            }
        }

        // Fallback full scan if car somehow teleported or jumped far away
        if (bestDistSq > 360 * 360) {
            for (let i = 0; i < count; i++) {
                const dx = car.x - pts[i].x;
                const dy = car.y - pts[i].y;
                const dSq = dx * dx + dy * dy;
                if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    bestIdx = i;
                }
            }
        }

        const p = pts[bestIdx];
        const lateral = (car.x - p.x) * p.nx + (car.y - p.y) * p.ny;
        return { index: bestIdx, point: p, lateral, absLateral: Math.abs(lateral) };
    }

    // ---------------- Car Creation ----------------
    function createCars(track) {
        const list = [];
        // Place 5 AI cars in slots 0..4 and Player in slot 5 (P6) for exciting overtakes
        const lineup = [
            ...AI_TEAMS.map((team, idx) => ({ isPlayer: false, team, slot: track.gridSlots[idx], aiIdx: idx })),
            { isPlayer: true, team: PLAYER_TEAM, slot: track.gridSlots[5], aiIdx: -1 },
        ];

        for (const entry of lineup) {
            list.push({
                isPlayer: entry.isPlayer,
                code: entry.team.code,
                team: entry.team,
                x: entry.slot.x,
                y: entry.slot.y,
                vx: 0,
                vy: 0,
                angle: entry.slot.angle,
                steerVisual: 0,
                speed: 0, // px/s
                speedKmh: 0,
                wpIndex: entry.slot.index,
                surface: "asphalt",
                drsMeter: 100,
                drsActive: false,
                drsZone: false,
                skill: entry.isPlayer ? 1 : entry.team.skill,
                preferredLane: entry.isPlayer ? 0 : ((entry.aiIdx - 2) * 14),
                lap: 1,
                nextCheckpoint: 1,
                checkpointsCleared: 0,
                lapStartMs: 0,
                currentLapMs: 0,
                bestLapMs: null,
                finishTimeMs: null,
                finished: false,
                totalProgress: 0,
                position: entry.isPlayer ? 6 : entry.aiIdx + 1,
                isReversing: false,
                lastBumpTime: 0,
                skidLeftPrev: null,
                skidRightPrev: null,
            });
        }
        return list;
    }

    // ---------------- Particles & Skid Marks ----------------
    function spawnParticle(x, y, vx, vy, color, size, life) {
        if (particles.length > 260) return;
        particles.push({ x, y, vx, vy, color, size, life, maxLife: life });
    }

    function drawSkidMark(car, active) {
        if (!skidCtx || !active) {
            car.skidLeftPrev = null;
            car.skidRightPrev = null;
            return;
        }
        const cos = Math.cos(car.angle);
        const sin = Math.sin(car.angle);
        const rear = -11;
        const trackHalf = 7.5;

        const lx = car.x + cos * rear - sin * trackHalf - worldOriginX;
        const ly = car.y + sin * rear + cos * trackHalf - worldOriginY;
        const rx = car.x + cos * rear + sin * trackHalf - worldOriginX;
        const ry = car.y + sin * rear - cos * trackHalf - worldOriginY;

        skidCtx.strokeStyle =
            car.surface === "offtrack" ? "rgba(120, 92, 54, 0.25)" : "rgba(15, 17, 22, 0.28)";
        skidCtx.lineWidth = 3.2;
        skidCtx.lineCap = "round";

        if (car.skidLeftPrev) {
            skidCtx.beginPath();
            skidCtx.moveTo(car.skidLeftPrev.x, car.skidLeftPrev.y);
            skidCtx.lineTo(lx, ly);
            skidCtx.stroke();
        }
        if (car.skidRightPrev) {
            skidCtx.beginPath();
            skidCtx.moveTo(car.skidRightPrev.x, car.skidRightPrev.y);
            skidCtx.lineTo(rx, ry);
            skidCtx.stroke();
        }

        car.skidLeftPrev = { x: lx, y: ly };
        car.skidRightPrev = { x: rx, y: ry };
    }

    // ---------------- Physics Update ----------------
    function getAiControls(car, track) {
        const pts = track.points;
        const count = track.count;
        const lookAhead = 7 + Math.min(8, Math.floor(Math.abs(car.speed) / 85));
        const targetIdx = (car.wpIndex + lookAhead) % count;
        const target = pts[targetIdx];

        const laneDrift = Math.sin(raceTimeMs * 0.0007 + car.skill * 31) * 14;
        const laneOffset = Math.max(
            -track.halfWidth * 0.52,
            Math.min(track.halfWidth * 0.52, car.preferredLane + laneDrift)
        );
        const tx = target.x + target.nx * laneOffset;
        const ty = target.y + target.ny * laneOffset;

        const desiredAngle = Math.atan2(ty - car.y, tx - car.x);
        const angleDiff = normalizeAngle(desiredAngle - car.angle);
        const steer = Math.max(-1, Math.min(1, angleDiff * 2.9));

        // Inspect upcoming curvature to brake smartly into hairpins/chicanes
        let maxCurv = 0;
        for (let k = 2; k <= 16; k += 2) {
            const p = pts[(car.wpIndex + k) % count];
            if (p.absCurvature > maxCurv) maxCurv = p.absCurvature;
        }

        const cornerFactor = Math.max(0.46, Math.min(1, 1 - maxCurv * 82));
        const targetSpeed = 590 * car.skill * cornerFactor;

        let throttle = 0;
        let brake = 0;
        if (car.speed < targetSpeed) {
            throttle = Math.min(1, (targetSpeed - car.speed) / 70 + 0.35);
        } else if (car.speed > targetSpeed + 28) {
            brake = Math.min(1, (car.speed - targetSpeed) / 140);
        }

        // Occasional AI DRS usage on straights
        const boost =
            car.drsZone &&
            Math.abs(angleDiff) < 0.14 &&
            car.drsMeter > 48 &&
            throttle > 0.7 &&
            car.speed > 260;

        return { throttle, brake, steer, boost };
    }

    function getPlayerControls() {
        const up = keys.has("ArrowUp") || keys.has("KeyW");
        const down = keys.has("ArrowDown") || keys.has("KeyS");
        const left = keys.has("ArrowLeft") || keys.has("KeyA");
        const right = keys.has("ArrowRight") || keys.has("KeyD");
        const boost = keys.has("Space");
        return {
            throttle: up ? 1 : 0,
            brake: down ? 1 : 0,
            steer: (right ? 1 : 0) - (left ? 1 : 0),
            boost,
        };
    }

    function updateCarPhysics(car, controls, dt, track, allowMotion) {
        if (!allowMotion) {
            car.steerVisual = controls.steer * 0.35;
            return;
        }

        const closest = findClosestTrackPoint(car, track);
        car.wpIndex = closest.index;
        car.drsZone = closest.point.drsZone;

        // Determine surface
        if (closest.absLateral <= track.halfWidth + 5) {
            car.surface = "asphalt";
        } else {
            car.surface = "offtrack";
        }

        // DRS / Turbo boost handling
        const canBoost = controls.boost && car.drsMeter > 1 && controls.throttle > 0;
        car.drsActive = canBoost;
        if (car.drsActive) {
            car.drsMeter = Math.max(0, car.drsMeter - 36 * dt);
        } else {
            const rechargeRate = car.drsZone ? 16 : 6.5;
            car.drsMeter = Math.min(100, car.drsMeter + rechargeRate * dt);
        }

        // Basis vectors
        const fx = Math.cos(car.angle);
        const fy = Math.sin(car.angle);
        const rx = -fy;
        const ry = fx;

        let forwardVel = car.vx * fx + car.vy * fy;
        let lateralVel = car.vx * rx + car.vy * ry;

        // Speed & grip tuned per surface
        const baseMaxSpeed = car.isPlayer ? 600 : 592 * car.skill;
        const surfaceSpeedMult = car.surface === "asphalt" ? 1 : 0.6;
        const drsMult = car.drsActive ? 1.22 : 1;
        const maxSpeed = baseMaxSpeed * surfaceSpeedMult * drsMult;

        const accelForce = (car.surface === "asphalt" ? 410 : 220) * (car.drsActive ? 1.42 : 1);
        const brakeForce = 560;
        const reverseMax = -165;

        // Forward acceleration / braking / reverse
        car.isReversing = false;
        if (controls.throttle > 0) {
            const speedRatio = Math.max(0, forwardVel / Math.max(1, maxSpeed));
            const powerCurve = Math.max(0.28, 1 - speedRatio * 0.68);
            forwardVel += accelForce * controls.throttle * powerCurve * dt;
        }
        if (controls.brake > 0) {
            if (forwardVel > 18) {
                forwardVel = Math.max(0, forwardVel - brakeForce * controls.brake * dt);
            } else {
                forwardVel -= 260 * controls.brake * dt;
                car.isReversing = true;
            }
        }

        // Natural drag / rolling resistance
        const drag = car.surface === "asphalt" ? 0.58 : 2.1;
        forwardVel -= forwardVel * drag * dt;
        forwardVel = Math.max(reverseMax, Math.min(maxSpeed, forwardVel));

        // Steering scales with speed for momentum-based F1 handling
        const steerDir = forwardVel >= -5 ? 1 : -1;
        const speedNorm = Math.min(1, Math.abs(forwardVel) / 160);
        const highSpeedStability = 1 - Math.min(0.32, Math.abs(forwardVel) / 1150);
        const steerRate = 3.05 * speedNorm * highSpeedStability * steerDir;
        car.angle = normalizeAngle(car.angle + controls.steer * steerRate * dt);
        car.steerVisual += (controls.steer * 0.42 - car.steerVisual) * Math.min(1, 14 * dt);

        // Lateral friction (drift mechanics)
        const lateralGrip = car.surface === "asphalt" ? (car.drsActive ? 6.2 : 7.6) : 3.4;
        lateralVel *= Math.exp(-lateralGrip * dt);

        // Reconstruct velocity from updated heading
        const nfx = Math.cos(car.angle);
        const nfy = Math.sin(car.angle);
        const nrx = -nfy;
        const nry = nfx;

        car.vx = nfx * forwardVel + nrx * lateralVel;
        car.vy = nfy * forwardVel + nry * lateralVel;

        // Integrate position
        car.x += car.vx * dt;
        car.y += car.vy * dt;

        // Barrier collision check & smooth bounce
        const post = findClosestTrackPoint(car, track);
        const maxAllowedLat = track.halfWidth + track.barrierMargin - 10;
        if (post.absLateral > maxAllowedLat) {
            const sign = post.lateral >= 0 ? 1 : -1;
            const push = post.absLateral - maxAllowedLat;
            car.x -= post.point.nx * sign * push;
            car.y -= post.point.ny * sign * push;

            const outwardVel = car.vx * (post.point.nx * sign) + car.vy * (post.point.ny * sign);
            if (outwardVel > 0) {
                car.vx -= post.point.nx * sign * outwardVel * 1.45;
                car.vy -= post.point.ny * sign * outwardVel * 1.45;
                car.vx *= 0.82;
                car.vy *= 0.82;

                if (outwardVel > 45 && raceTimeMs - car.lastBumpTime > 160) {
                    car.lastBumpTime = raceTimeMs;
                    if (car.isPlayer && gameState === "racing") {
                        camera.shake = Math.min(9, outwardVel * 0.032);
                        audio.playBump(outwardVel / 220);
                    }
                    // Sparks
                    for (let i = 0; i < 6; i++) {
                        spawnParticle(
                            car.x + post.point.nx * sign * 10,
                            car.y + post.point.ny * sign * 10,
                            -post.point.nx * sign * (40 + Math.random() * 90) + (Math.random() - 0.5) * 60,
                            -post.point.ny * sign * (40 + Math.random() * 90) + (Math.random() - 0.5) * 60,
                            Math.random() > 0.4 ? "#fde047" : "#fb923c",
                            2.5 + Math.random() * 1.8,
                            0.25 + Math.random() * 0.18
                        );
                    }
                }
            }
        }

        car.speed = Math.hypot(car.vx, car.vy);
        car.speedKmh = Math.min(358, Math.round(car.speed * 0.52));

        // Skid marks on hard cornering drift or heavy braking
        const isDrifting = Math.abs(lateralVel) > 58 || (car.surface === "offtrack" && car.speed > 75);
        drawSkidMark(car, isDrifting);

        // Off-track dust / gravel particles
        if (car.surface === "offtrack" && car.speed > 60 && Math.random() < 0.72) {
            spawnParticle(
                car.x - nfx * 14 + (Math.random() - 0.5) * 14,
                car.y - nfy * 14 + (Math.random() - 0.5) * 14,
                -car.vx * 0.25 + (Math.random() - 0.5) * 55,
                -car.vy * 0.25 + (Math.random() - 0.5) * 55,
                track.theme === "street" ? "#94a3b8" : "#b59d6d",
                3 + Math.random() * 3.5,
                0.35 + Math.random() * 0.25
            );
        }

        // DRS exhaust flame particles
        if (car.drsActive && car.speed > 90) {
            spawnParticle(
                car.x - nfx * 21,
                car.y - nfy * 21,
                -car.vx * 0.15 + (Math.random() - 0.5) * 28,
                -car.vy * 0.15 + (Math.random() - 0.5) * 28,
                Math.random() > 0.4 ? "#38bdf8" : "#f97316",
                3.2 + Math.random() * 2.4,
                0.14 + Math.random() * 0.08
            );
        }
    }

    function resolveCarCollisions() {
        const minDist = 26;
        for (let i = 0; i < cars.length; i++) {
            for (let j = i + 1; j < cars.length; j++) {
                const a = cars[i];
                const b = cars[j];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 0 && dist < minDist) {
                    const nx = dx / dist;
                    const ny = dy / dist;
                    const overlap = (minDist - dist) * 0.5;
                    a.x -= nx * overlap;
                    a.y -= ny * overlap;
                    b.x += nx * overlap;
                    b.y += ny * overlap;

                    const rvx = b.vx - a.vx;
                    const rvy = b.vy - a.vy;
                    const sepVel = rvx * nx + rvy * ny;
                    if (sepVel < 0) {
                        const impulse = -sepVel * 0.55;
                        a.vx -= nx * impulse;
                        a.vy -= ny * impulse;
                        b.vx += nx * impulse;
                        b.vy += ny * impulse;

                        if ((a.isPlayer || b.isPlayer) && gameState === "racing" && -sepVel > 40) {
                            camera.shake = Math.min(6, -sepVel * 0.025);
                            audio.playBump(-sepVel / 240);
                        }
                    }
                }
            }
        }
    }

    // ---------------- Checkpoint & Lap Progress ----------------
    function updateRaceProgress(car, track) {
        if (car.finished) return;
        const count = track.count;
        const cps = track.checkpoints;
        const targetCpIdx = cps[car.nextCheckpoint];

        // Distance along cyclic track index
        let delta = car.wpIndex - targetCpIdx;
        if (delta > count / 2) delta -= count;
        if (delta < -count / 2) delta += count;

        if (Math.abs(delta) <= Math.max(9, Math.floor(count * 0.04))) {
            if (car.nextCheckpoint === 0 && car.checkpointsCleared >= cps.length - 1) {
                // Completed a valid lap!
                const lapDuration = raceTimeMs - car.lapStartMs;
                car.lapStartMs = raceTimeMs;
                car.currentLapMs = 0;

                if (car.bestLapMs === null || lapDuration < car.bestLapMs) {
                    car.bestLapMs = lapDuration;
                }

                if (car.lap >= TOTAL_LAPS) {
                    car.finished = true;
                    car.finishTimeMs = raceTimeMs;
                    if (car.isPlayer && gameState === "racing") {
                        finishPlayerRace(car);
                    }
                } else {
                    car.lap += 1;
                    if (car.isPlayer && gameState === "racing") {
                        audio.playLapComplete();
                        const label = car.lap === TOTAL_LAPS ? "FINAL LAP!" : `LAP ${car.lap}/${TOTAL_LAPS}`;
                        showToast(`${label}  ·  ${formatTimeMs(lapDuration)}`, 2.2);
                    }
                }
                car.nextCheckpoint = 1;
                car.checkpointsCleared = 0;
            } else if (car.nextCheckpoint !== 0) {
                car.checkpointsCleared += 1;
                car.nextCheckpoint = (car.nextCheckpoint + 1) % cps.length;
            }
        }

        // Wrapped progress relative to start line (starting grid cars sit just behind 0)
        const adjustedIdx =
            car.checkpointsCleared === 0 && car.wpIndex > count * 0.85
                ? car.wpIndex - count
                : car.wpIndex;
        car.totalProgress = car.finished
            ? (TOTAL_LAPS + 1) * count - car.finishTimeMs * 0.001
            : (car.lap - 1) * count + adjustedIdx;
        car.currentLapMs = raceTimeMs - car.lapStartMs;
    }

    function updatePositions() {
        const sorted = [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
        sorted.forEach((car, idx) => {
            car.position = idx + 1;
        });
        return sorted;
    }

    // ---------------- Drawing World & Cars ----------------
    function drawCar(c, car) {
        c.save();
        c.translate(car.x, car.y);
        c.rotate(car.angle);

        // Player highlight ring underneath car
        if (car.isPlayer && gameState !== "menu") {
            c.strokeStyle = car.drsActive ? "rgba(34, 197, 94, 0.7)" : "rgba(255, 255, 255, 0.35)";
            c.lineWidth = 2;
            c.beginPath();
            c.arc(0, 0, 26, 0, Math.PI * 2);
            c.stroke();
        }

        // Drop shadow
        c.fillStyle = "rgba(0, 0, 0, 0.42)";
        c.beginPath();
        c.roundRect(-20, -10 + 3, 40, 22, 6);
        c.fill();

        // DRS Exhaust flame
        if (car.drsActive && car.speed > 70) {
            const flameLen = 14 + Math.random() * 14;
            const grad = c.createLinearGradient(-20, 0, -20 - flameLen, 0);
            grad.addColorStop(0, "#ffffff");
            grad.addColorStop(0.35, "#38bdf8");
            grad.addColorStop(1, "rgba(249, 115, 22, 0)");
            c.fillStyle = grad;
            c.beginPath();
            c.moveTo(-19, -4);
            c.lineTo(-20 - flameLen, 0);
            c.lineTo(-19, 4);
            c.closePath();
            c.fill();
        }

        // Tires (rear static, front steer slightly)
        c.fillStyle = "#111318";
        // Rear tires
        c.fillRect(-16, -12.5, 9, 5);
        c.fillRect(-16, 7.5, 9, 5);

        // Front tires
        for (const side of [-1, 1]) {
            c.save();
            c.translate(10, side * 10);
            c.rotate(car.steerVisual);
            c.fillRect(-4.5, -2.5, 9, 5);
            c.restore();
        }

        // Rear wing
        c.fillStyle = "#0f172a";
        c.fillRect(-20, -9.5, 5.5, 19);
        c.fillStyle = car.team.secondary;
        c.fillRect(-19, -9.5, 2, 19);

        // Chassis & sidepods
        c.fillStyle = car.team.primary;
        c.beginPath();
        c.moveTo(22, 0);
        c.lineTo(13, -3.5);
        c.lineTo(4, -7.8);
        c.lineTo(-11, -7.5);
        c.lineTo(-16, -4.5);
        c.lineTo(-16, 4.5);
        c.lineTo(-11, 7.5);
        c.lineTo(4, 7.8);
        c.lineTo(13, 3.5);
        c.closePath();
        c.fill();

        // Livery stripe
        c.fillStyle = car.team.secondary;
        c.beginPath();
        c.moveTo(20, 0);
        c.lineTo(5, -2.4);
        c.lineTo(-14, -2.2);
        c.lineTo(-14, 2.2);
        c.lineTo(5, 2.4);
        c.closePath();
        c.fill();

        // Front wing
        c.fillStyle = car.team.primary;
        c.fillRect(15.5, -10.5, 4.5, 21);
        c.fillStyle = car.team.secondary;
        c.fillRect(18, -10.5, 2, 21);

        // Cockpit recess + halo + helmet
        c.fillStyle = "#0a0c10";
        c.beginPath();
        c.ellipse(-2, 0, 5.5, 3.3, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = car.team.helmet;
        c.beginPath();
        c.arc(-3, 0, 2.5, 0, Math.PI * 2);
        c.fill();

        // Subtle wing endplate shine
        c.strokeStyle = "rgba(255,255,255,0.28)";
        c.lineWidth = 0.8;
        c.strokeRect(-20, -9.5, 5.5, 19);

        c.restore();
    }

    function renderWorld() {
        const vw = canvas.clientWidth;
        const vh = canvas.clientHeight;
        ctx.save();
        ctx.fillStyle = selectedTrack.grassColor;
        ctx.fillRect(0, 0, vw, vh);

        const shakeX = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 2 : 0;
        const shakeY = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake * 2 : 0;

        ctx.translate(vw / 2 + shakeX, vh / 2 + shakeY);
        ctx.scale(camera.zoom, camera.zoom);
        ctx.translate(-camera.x, -camera.y);

        // Static cached track + persistent skid marks
        if (trackCanvas) {
            ctx.drawImage(trackCanvas, worldOriginX, worldOriginY);
        }
        if (skidCanvas) {
            ctx.drawImage(skidCanvas, worldOriginX, worldOriginY);
        }

        // Particles
        for (const p of particles) {
            const alpha = Math.max(0, p.life / p.maxLife);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (0.6 + (1 - alpha) * 0.7), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Draw AI cars first, player on top
        for (const car of cars) {
            if (!car.isPlayer) drawCar(ctx, car);
        }
        const player = cars.find((c) => c.isPlayer);
        if (player) drawCar(ctx, player);

        ctx.restore();
    }

    function renderMinimap() {
        const w = minimapCanvas.width;
        const h = minimapCanvas.height;
        minimapCtx.clearRect(0, 0, w, h);

        const b = selectedTrack.bounds;
        const pad = 14;
        const scale = Math.min(
            (w - pad * 2) / Math.max(1, b.maxX - b.minX),
            (h - pad * 2) / Math.max(1, b.maxY - b.minY)
        );
        const ox = (w - (b.maxX - b.minX) * scale) / 2 - b.minX * scale;
        const oy = (h - (b.maxY - b.minY) * scale) / 2 - b.minY * scale;

        minimapCtx.beginPath();
        selectedTrack.points.forEach((pt, idx) => {
            const px = pt.x * scale + ox;
            const py = pt.y * scale + oy;
            if (idx === 0) minimapCtx.moveTo(px, py);
            else minimapCtx.lineTo(px, py);
        });
        minimapCtx.closePath();
        minimapCtx.strokeStyle = "rgba(255,255,255,0.28)";
        minimapCtx.lineWidth = 6;
        minimapCtx.lineJoin = "round";
        minimapCtx.stroke();

        // Start line dot
        const s = selectedTrack.points[0];
        minimapCtx.fillStyle = "#ffffff";
        minimapCtx.fillRect(s.x * scale + ox - 2, s.y * scale + oy - 2, 4, 4);

        // AI dots
        for (const car of cars) {
            if (car.isPlayer) continue;
            minimapCtx.fillStyle = car.team.primary;
            minimapCtx.beginPath();
            minimapCtx.arc(car.x * scale + ox, car.y * scale + oy, 3.2, 0, Math.PI * 2);
            minimapCtx.fill();
        }

        // Player dot (on top)
        const player = cars.find((c) => c.isPlayer);
        if (player) {
            const px = player.x * scale + ox;
            const py = player.y * scale + oy;
            minimapCtx.fillStyle = "rgba(255,255,255,0.85)";
            minimapCtx.beginPath();
            minimapCtx.arc(px, py, 5.8, 0, Math.PI * 2);
            minimapCtx.fill();
            minimapCtx.fillStyle = "#e10600";
            minimapCtx.beginPath();
            minimapCtx.arc(px, py, 3.6, 0, Math.PI * 2);
            minimapCtx.fill();
        }
    }

    // ---------------- HUD Update ----------------
    function updateHud(sortedCars) {
        const player = cars.find((c) => c.isPlayer);
        if (!player) return;

        hudPosition.innerHTML = `P${player.position}<small>/6</small>`;
        hudLap.innerHTML = `${Math.min(player.lap, TOTAL_LAPS)}<small>/${TOTAL_LAPS}</small>`;
        hudCurrentLap.textContent = formatTimeMs(player.currentLapMs);
        hudBestLap.textContent = formatTimeMs(player.bestLapMs);
        hudTrackName.textContent = selectedTrack.name.toUpperCase();

        if (player.surface === "asphalt") {
            hudSurfaceTag.textContent = player.drsZone ? "DRS ZONE" : "ASPHALT";
            hudSurfaceTag.classList.remove("offtrack");
        } else {
            hudSurfaceTag.textContent = "OFF TRACK";
            hudSurfaceTag.classList.add("offtrack");
        }

        const { gear, rpm } = computeGearAndRpm(player.speedKmh, player.isReversing);
        hudGear.textContent = gear;
        hudSpeed.textContent = String(player.speedKmh);

        const litCount = Math.round(rpm * rpmLeds.length);
        for (let i = 0; i < rpmLeds.length; i++) {
            const led = rpmLeds[i];
            led.className = "rpm-led";
            if (i < litCount) {
                if (i < 6) led.classList.add("green");
                else if (i < 11) led.classList.add("red");
                else led.classList.add("blue");
            }
        }

        hudDrsFill.style.width = `${player.drsMeter.toFixed(1)}%`;
        if (player.drsActive) {
            hudDrsFill.classList.add("active");
            hudDrsStatus.textContent = "BOOST ON";
            hudDrsStatus.className = "drs-badge active";
        } else if (player.drsMeter >= 15) {
            hudDrsFill.classList.remove("active");
            hudDrsStatus.textContent = player.drsZone ? "FAST CHARGE" : "READY";
            hudDrsStatus.className = "drs-badge";
        } else {
            hudDrsFill.classList.remove("active");
            hudDrsStatus.textContent = "CHARGING";
            hudDrsStatus.className = "drs-badge low";
        }

        // Update compact timing tower
        timingTower.innerHTML = sortedCars
            .map(
                (car, idx) =>
                    `<div class="tower-row${car.isPlayer ? " player" : ""}">` +
                    `<span class="tower-pos">${idx + 1}</span>` +
                    `<span class="tower-bar" style="background:${car.team.primary}"></span>` +
                    `<span class="tower-code">${car.code}</span>` +
                    `<span class="tower-lap">L${Math.min(car.lap, TOTAL_LAPS)}</span>` +
                    `</div>`
            )
            .join("");

        renderMinimap();
        audio.updateEngine(player.speedKmh, rpm, gameState === "racing", player.drsActive);
    }

    // ---------------- Countdown & Race Lifecycle ----------------
    function resetGantry() {
        lightBulbs.forEach((b) => b.classList.remove("on"));
        lightsBanner.textContent = "";
        lightsBanner.className = "lights-banner";
    }

    function startRace(enableAuto = autopilot) {
        audio.unlock();
        autopilot = Boolean(enableAuto);
        updateAutopilotButton();
        menuOverlay.classList.add("hidden");
        resultsOverlay.classList.add("hidden");
        hud.classList.remove("hidden");
        lightsGantry.classList.remove("hidden");

        buildTrackLayers(selectedTrack);
        cars = createCars(selectedTrack);
        particles = [];
        raceTimeMs = 0;
        countdownTimer = 0;
        lightsLit = 0;
        lightsGoTime = 5.4 + Math.random() * 0.9; // Realistic F1 randomized hold after 5th light
        lightsHideAt = 0;
        scoreSubmitted = false;
        lastRaceResult = null;
        resetGantry();

        const player = cars.find((c) => c.isPlayer);
        if (player) {
            camera.x = player.x;
            camera.y = player.y;
            camera.zoom = 0.92;
        }
        gameState = "countdown";
    }

    function returnToMenu() {
        gameState = "menu";
        hud.classList.add("hidden");
        lightsGantry.classList.add("hidden");
        resultsOverlay.classList.add("hidden");
        toastBanner.classList.add("hidden");
        menuOverlay.classList.remove("hidden");
        audio.updateEngine(0, 0, false, false);
        refreshMenuLeaderboard();
    }

    async function finishPlayerRace(player) {
        gameState = "finished";
        audio.updateEngine(0, 0, false, false);
        audio.playFinishFanfare();
        lightsGantry.classList.add("hidden");

        const bestLapMs = Math.round(player.bestLapMs || player.finishTimeMs / TOTAL_LAPS);
        const totalTimeMs = Math.round(player.finishTimeMs);
        lastRaceResult = {
            trackName: selectedTrack.id,
            position: player.position,
            bestLapMs,
            totalTimeMs,
        };

        resultsPositionBadge.textContent = `P${player.position}`;
        resultsSubtitle.textContent = `${selectedTrack.name.toUpperCase()} · ${TOTAL_LAPS} LAPS`;
        resultsTotalTime.textContent = formatTimeMs(totalTimeMs);
        resultsBestLap.textContent = formatTimeMs(bestLapMs);
        scoreFeedback.textContent = "";
        scoreFeedback.className = "score-feedback";
        submitScoreBtn.disabled = false;
        submitScoreBtn.textContent = "SAVE SCORE";

        resultsOverlay.classList.remove("hidden");

        const entries = await fetchLeaderboard(selectedTrack.id);
        renderLeaderboard(resultsLeaderboard, entries);
        setTimeout(() => playerNameInput.focus(), 60);
    }

    // ---------------- Main Loop ----------------
    function stepSimulation(dt) {
        if (toastTimer > 0) {
            toastTimer -= dt;
            if (toastTimer <= 0) toastBanner.classList.add("hidden");
        }

        if (camera.shake > 0) {
            camera.shake = Math.max(0, camera.shake - 22 * dt);
        }

        // Update particles
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vx *= Math.exp(-3.5 * dt);
            p.vy *= Math.exp(-3.5 * dt);
            p.life -= dt;
            if (p.life <= 0) particles.splice(i, 1);
        }

        if (gameState === "menu") {
            // Subtle attract mode camera drifting around the selected circuit
            menuCamAngle += dt * 0.14;
            const b = selectedTrack.bounds;
            const cx = (b.minX + b.maxX) / 2;
            const cy = (b.minY + b.maxY) / 2;
            camera.x = cx + Math.cos(menuCamAngle) * 180;
            camera.y = cy + Math.sin(menuCamAngle * 1.1) * 110;
            camera.zoom = Math.min(canvas.clientWidth / 2500, canvas.clientHeight / 1650) * 1.12;
            return;
        }

        if (gameState === "countdown") {
            countdownTimer += dt;
            const targetLights = Math.min(5, Math.floor(countdownTimer / 0.85));
            if (targetLights > lightsLit) {
                lightsLit = targetLights;
                lightBulbs.forEach((b) => {
                    if (Number(b.dataset.pod) < lightsLit) b.classList.add("on");
                });
                lightsBanner.textContent = "GET READY";
                audio.playCountdownLight();
            }

            if (countdownTimer >= lightsGoTime) {
                // Lights out and away we go!
                lightBulbs.forEach((b) => b.classList.remove("on"));
                lightsBanner.textContent = "LIGHTS OUT AND AWAY WE GO!";
                lightsBanner.className = "lights-banner go";
                audio.playLightsOut();
                gameState = "racing";
                lightsHideAt = 1.9;
                cars.forEach((c) => {
                    c.lapStartMs = 0;
                });
            }

            // Gentle revving feedback while waiting on the grid
            const player = cars.find((c) => c.isPlayer);
            const revving = keys.has("ArrowUp") || keys.has("KeyW");
            audio.updateEngine(revving ? 110 : 0, revving ? 0.55 : 0.14, true, false);
            if (player) {
                camera.x += (player.x - camera.x) * Math.min(1, 6 * dt);
                camera.y += (player.y - camera.y) * Math.min(1, 6 * dt);
            }
            const sorted = updatePositions();
            updateHud(sorted);
            return;
        }

        if (gameState === "racing") {
            raceTimeMs += dt * 1000;
            if (lightsHideAt > 0) {
                lightsHideAt -= dt;
                if (lightsHideAt <= 0) lightsGantry.classList.add("hidden");
            }

            for (const car of cars) {
                const controls =
                    car.isPlayer && !autopilot
                        ? getPlayerControls()
                        : getAiControls(car, selectedTrack);
                updateCarPhysics(car, controls, dt, selectedTrack, true);
                updateRaceProgress(car, selectedTrack);
            }

            resolveCarCollisions();
            const sorted = updatePositions();

            const player = cars.find((c) => c.isPlayer);
            if (player) {
                const lookX = player.x + player.vx * 0.24;
                const lookY = player.y + player.vy * 0.24;
                camera.x += (lookX - camera.x) * Math.min(1, 7.5 * dt);
                camera.y += (lookY - camera.y) * Math.min(1, 7.5 * dt);
                const targetZoom = 0.96 - Math.min(0.24, player.speed / 2450);
                camera.zoom += (targetZoom - camera.zoom) * Math.min(1, 4.5 * dt);
            }

            updateHud(sorted);
        } else if (gameState === "finished") {
            // Let cars coast smoothly after finish line
            for (const car of cars) {
                const controls = car.isPlayer
                    ? { throttle: 0, brake: 0.35, steer: 0, boost: false }
                    : getAiControls(car, selectedTrack);
                updateCarPhysics(car, controls, dt, selectedTrack, true);
            }
            resolveCarCollisions();
        }
    }

    function resizeCanvas() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ---------------- UI Setup ----------------
    function renderTrackCards() {
        trackCardsEl.innerHTML = "";
        window.APEX_TRACK_LIST.forEach((track) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `track-card${track.id === selectedTrack.id ? " selected" : ""}`;

            const prevCanvas = document.createElement("canvas");
            prevCanvas.className = "track-preview-canvas";
            prevCanvas.width = 200;
            prevCanvas.height = 90;
            drawTrackPreview(prevCanvas, track);

            const country = document.createElement("span");
            country.className = "track-card-country";
            country.textContent = `${track.country} · ${track.lengthLabel}`;

            const name = document.createElement("span");
            name.className = "track-card-name";
            name.textContent = track.name;

            const meta = document.createElement("span");
            meta.className = "track-card-meta";
            meta.textContent = track.subtitle;

            btn.append(prevCanvas, country, name, meta);
            btn.addEventListener("click", () => {
                audio.unlock();
                selectedTrack = track;
                buildTrackLayers(selectedTrack);
                renderTrackCards();
                refreshMenuLeaderboard();
            });
            trackCardsEl.appendChild(btn);
        });
    }

    // ---------------- Event Listeners ----------------
    window.addEventListener("resize", resizeCanvas);

    window.addEventListener("keydown", (e) => {
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
            if (document.activeElement !== playerNameInput) {
                e.preventDefault();
            }
        }
        if (document.activeElement === playerNameInput) return;

        audio.unlock();
        keys.add(e.code);

        if (e.code === "KeyM") {
            audio.toggleMute();
            updateMuteButtons();
        } else if (e.code === "KeyP" && (gameState === "racing" || gameState === "countdown")) {
            toggleAutopilot();
        } else if (e.code === "KeyR" && (gameState === "racing" || gameState === "countdown")) {
            startRace(autopilot);
        }
    });

    window.addEventListener("keyup", (e) => {
        keys.delete(e.code);
    });

    startRaceBtn.addEventListener("click", () => startRace(false));
    startAutoBtn.addEventListener("click", () => startRace(true));
    autopilotBtn.addEventListener("click", toggleAutopilot);
    restartBtn.addEventListener("click", () => startRace(autopilot));
    raceAgainBtn.addEventListener("click", () => startRace(autopilot));
    menuBtn.addEventListener("click", returnToMenu);
    changeTrackBtn.addEventListener("click", returnToMenu);

    const handleMuteToggle = () => {
        audio.unlock();
        audio.toggleMute();
        updateMuteButtons();
    };
    muteBtn.addEventListener("click", handleMuteToggle);
    menuMuteBtn.addEventListener("click", handleMuteToggle);

    scoreForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (scoreSubmitted || !lastRaceResult) return;

        const name = playerNameInput.value.trim();
        if (!name) {
            scoreFeedback.textContent = "Please enter a driver name.";
            scoreFeedback.className = "score-feedback error";
            return;
        }

        submitScoreBtn.disabled = true;
        submitScoreBtn.textContent = "SAVING...";
        try {
            const res = await fetch("/api/leaderboard", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    player_name: name,
                    track_name: lastRaceResult.trackName,
                    best_lap_ms: lastRaceResult.bestLapMs,
                    total_time_ms: lastRaceResult.totalTimeMs,
                }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || "Could not save score.");
            }
            scoreSubmitted = true;
            submitScoreBtn.textContent = "SAVED";
            scoreFeedback.textContent = "Lap time saved to leaderboard!";
            scoreFeedback.className = "score-feedback";

            const entries = await fetchLeaderboard(lastRaceResult.trackName);
            renderLeaderboard(resultsLeaderboard, entries);
        } catch (err) {
            submitScoreBtn.disabled = false;
            submitScoreBtn.textContent = "SAVE SCORE";
            scoreFeedback.textContent = err.message || "Error saving score.";
            scoreFeedback.className = "score-feedback error";
        }
    });

    // ---------------- Initialize & Loop ----------------
    resizeCanvas();
    buildTrackLayers(selectedTrack);
    renderTrackCards();
    updateMuteButtons();
    updateAutopilotButton();
    refreshMenuLeaderboard();

    let lastTime = performance.now();
    let accumulator = 0;

    function frame(now) {
        const dt = Math.min(MAX_DT, (now - lastTime) / 1000);
        lastTime = now;
        accumulator += dt;

        while (accumulator >= FIXED_DT) {
            stepSimulation(FIXED_DT);
            accumulator -= FIXED_DT;
        }

        renderWorld();
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
})();
