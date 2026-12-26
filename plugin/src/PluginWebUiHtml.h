#pragma once

namespace inessa::ui {

// Self-contained Phase 1 minimal WebView UI served offline via JUCE 8 withResourceProvider.
// Zero network dependencies, system fonts only, crisp HiDPI rendering, Spacebar-safe for DAW hosts.
inline constexpr const char* kPhase1WebUiHtml = R"HTML(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>INESSA Harmonic Workstation — Phase 1</title>
<style>
  :root {
    --bg: #0b0d12;
    --panel: #131720;
    --panel-hi: #1a202d;
    --border: #263043;
    --text: #e6edf7;
    --muted: #8a96ad;
    --accent: #34d399;
    --amber: #fde047;
    --crimson: #fb7185;
  }
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: var(--bg); color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
  }
  .shell {
    display: flex; flex-direction: column; height: 100%; padding: 14px 16px; gap: 12px;
    background: radial-gradient(circle at 50% -20%, #182235 0%, #0b0d12 65%);
  }
  .header {
    display: flex; align-items: center; justify-content: space-between;
    border-bottom: 1px solid var(--border); padding-bottom: 10px;
  }
  .brand { display: flex; align-items: baseline; gap: 10px; }
  .brand-title {
    font-size: 16px; font-weight: 800; letter-spacing: 0.22em; color: #f8fafc;
  }
  .brand-tag {
    font-size: 10px; font-weight: 600; letter-spacing: 0.14em; color: var(--accent);
    background: rgba(52, 211, 153, 0.12); border: 1px solid rgba(52, 211, 153, 0.35);
    padding: 2px 7px; border-radius: 4px;
  }
  .header-actions { display: flex; align-items: center; gap: 8px; }
  .pill {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
    padding: 5px 10px; border-radius: 5px;
    background: var(--panel); border: 1px solid var(--border); color: var(--text);
    cursor: pointer; transition: background 0.12s, border-color 0.12s;
  }
  .pill:hover { background: var(--panel-hi); border-color: #3f506e; }
  .pill.active {
    background: rgba(52, 211, 153, 0.16); border-color: var(--accent); color: var(--accent);
  }
  .status-dot {
    display: inline-block; width: 7px; height: 7px; border-radius: 50%;
    margin-right: 6px; background: #475569; vertical-align: middle;
  }
  .status-dot.playing { background: var(--accent); box-shadow: 0 0 8px var(--accent); }

  .hero {
    display: grid; grid-template-columns: 160px 1fr 180px; gap: 12px;
    background: var(--panel); border: 1px solid var(--border); border-radius: 8px;
    padding: 12px 16px; align-items: center;
  }
  .hero-col { display: flex; flex-direction: column; gap: 4px; }
  .label {
    font-size: 9px; font-weight: 700; letter-spacing: 0.16em; color: var(--muted);
    text-transform: uppercase;
  }
  .bar-readout {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 28px; font-weight: 700; letter-spacing: 0.04em; color: #f8fafc;
  }
  .bar-sub {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 11px; color: var(--muted);
  }
  .roman-wrap { text-align: center; }
  .roman-readout {
    font-size: 42px; font-weight: 800; letter-spacing: 0.02em; line-height: 1.05;
    color: var(--accent); text-shadow: 0 0 18px rgba(52, 211, 153, 0.25);
  }
  .notes-readout {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 12px; color: #cbd5e1; margin-top: 4px; letter-spacing: 0.05em;
  }
  .midi-meta { text-align: right; }
  .midi-ch {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 12px; font-weight: 600; color: #93c5fd;
  }

  .strip {
    display: grid; grid-template-columns: repeat(16, 1fr); gap: 4px;
  }
  .bar-tile {
    background: var(--panel); border: 1px solid var(--border); border-radius: 5px;
    padding: 6px 2px; display: flex; flex-direction: column; align-items: center; gap: 3px;
    border-top: 3px solid var(--tile-color, #34d399);
    transition: transform 0.08s, border-color 0.08s, background 0.08s;
  }
  .bar-tile.current {
    background: #1f293b; border-color: #f8fafc;
    box-shadow: 0 0 12px rgba(248, 250, 252, 0.22);
    transform: translateY(-1px);
  }
  .tile-num {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 9px; color: var(--muted);
  }
  .tile-roman {
    font-size: 10px; font-weight: 700; color: var(--tile-color, #e6edf7);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
  }

  .controls {
    display: grid; grid-template-columns: 1fr 1fr 1.25fr; gap: 12px; flex: 1;
  }
  .ctrl-card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 8px;
    padding: 12px 14px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .ctrl-head {
    display: flex; justify-content: space-between; align-items: baseline;
  }
  .ctrl-val {
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 14px; font-weight: 700; color: #f8fafc;
  }
  input[type="range"] {
    width: 100%; accent-color: var(--accent); cursor: pointer; height: 6px; margin: 10px 0 4px;
  }
  select {
    width: 100%; margin-top: 8px; padding: 6px 8px; border-radius: 5px;
    background: #0e121a; color: #f8fafc; border: 1px solid var(--border);
    font-family: "SF Mono", ui-monospace, Menlo, monospace; font-size: 12px;
  }
  .ctrl-hint { font-size: 10px; color: var(--muted); }
  .footer {
    display: flex; justify-content: space-between; align-items: center;
    font-family: "SF Mono", ui-monospace, Menlo, monospace;
    font-size: 10px; color: var(--muted);
  }
</style>
</head>
<body>
<div class="shell">
  <div class="header">
    <div class="brand">
      <div class="brand-title">INESSA</div>
      <div class="brand-tag">PHASE 1 · MIDI ENGINE</div>
    </div>
    <div class="header-actions">
      <button id="btnKey" class="pill" title="Cycle Key (C Minor / G Major / D Minor / A Minor)">KEY: C MIN</button>
      <button id="btnAuto" class="pill" title="Cycle Conservatory AUTO Archetype Take">AUTO: SEED</button>
      <button id="btnPreview" class="pill" title="Standalone Preview Transport (DAW Host Sync overrides when playing)">
        <span id="statusDot" class="status-dot"></span><span id="statusText">HOST SYNC</span>
      </button>
    </div>
  </div>

  <div class="hero">
    <div class="hero-col">
      <div class="label">PLAYHEAD</div>
      <div id="barReadout" class="bar-readout">BAR 01</div>
      <div id="barSub" class="bar-sub">16-BAR LOOP · 4/4</div>
    </div>
    <div class="hero-col roman-wrap">
      <div class="label">ACTIVE HARMONY</div>
      <div id="romanReadout" class="roman-readout">i</div>
      <div id="notesReadout" class="notes-readout">C3 · G3 · Eb4 · C5</div>
    </div>
    <div class="hero-col midi-meta">
      <div class="label">MIDI OUTPUT</div>
      <div class="midi-ch">CH 1 · FULL SATB</div>
      <div id="voiceCount" class="bar-sub">4 VOICES · L1 6,148 B</div>
    </div>
  </div>

  <div id="barStrip" class="strip"></div>

  <div class="controls">
    <div class="ctrl-card">
      <div class="ctrl-head">
        <span class="label">SPREAD</span>
        <span id="valSpread" class="ctrl-val">60%</span>
      </div>
      <input id="slSpread" type="range" min="0" max="1" step="0.01" value="0.60" />
      <div class="ctrl-hint">Tight Keyboard ↔ Wide Orchestral</div>
    </div>

    <div class="ctrl-card">
      <div class="ctrl-head">
        <span class="label">DISSONANCE</span>
        <span id="valDis" class="ctrl-val">35%</span>
      </div>
      <input id="slDis" type="range" min="0" max="1" step="0.01" value="0.35" />
      <div class="ctrl-hint">Triads → 7ths → 9ths → 11ths</div>
    </div>

    <div class="ctrl-card">
      <div class="ctrl-head">
        <span class="label">CHORDS GLYPH</span>
        <span id="valGlyph" class="ctrl-val">01 LIN UP</span>
      </div>
      <select id="selGlyph"></select>
      <div class="ctrl-hint">16-Bar Soprano &amp; Register Contour</div>
    </div>
  </div>

  <div class="footer">
    <span>Ableton Routing: Put INESSA on Track 1 → Track 2 Synth: MIDI From = Track 1 / INESSA</span>
    <span id="verInfo">STATE v1</span>
  </div>
</div>

<script>
(() => {
  const GLYPHS = [
    "01 LIN UP", "02 LIN DN", "03 EXP DEC", "04 ARCH",
    "05 BOWL", "06 SINE", "07 STEP UP", "08 STEP DN",
    "09 SAW UP", "10 SAW CASC", "11 SAW DN", "12 TRI",
    "13 GATE", "14 M-LOBE", "15 W-LOBE", "16 RIPPLE"
  ];
  const KEYS = [
    { tonicPc: 0, isMajor: false, label: "C MIN" },
    { tonicPc: 0, isMajor: true,  label: "C MAJ" },
    { tonicPc: 9, isMajor: false, label: "A MIN" },
    { tonicPc: 2, isMajor: false, label: "D MIN" },
    { tonicPc: 7, isMajor: true,  label: "G MAJ" },
    { tonicPc: 5, isMajor: false, label: "F MIN" }
  ];

  const slSpread = document.getElementById("slSpread");
  const slDis = document.getElementById("slDis");
  const selGlyph = document.getElementById("selGlyph");
  const valSpread = document.getElementById("valSpread");
  const valDis = document.getElementById("valDis");
  const valGlyph = document.getElementById("valGlyph");
  const barReadout = document.getElementById("barReadout");
  const romanReadout = document.getElementById("romanReadout");
  const notesReadout = document.getElementById("notesReadout");
  const voiceCount = document.getElementById("voiceCount");
  const barStrip = document.getElementById("barStrip");
  const btnAuto = document.getElementById("btnAuto");
  const btnKey = document.getElementById("btnKey");
  const btnPreview = document.getElementById("btnPreview");
  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");
  const verInfo = document.getElementById("verInfo");

  GLYPHS.forEach((g, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx + 1);
    opt.textContent = g;
    selGlyph.appendChild(opt);
  });

  const tiles = [];
  for (let i = 0; i < 16; i++) {
    const t = document.createElement("div");
    t.className = "bar-tile";
    t.innerHTML = `<div class="tile-num">${String(i + 1).padStart(2, "0")}</div><div class="tile-roman">-</div>`;
    barStrip.appendChild(t);
    tiles.push(t);
  }

  function emit(eventId, payload) {
    if (window.__JUCE__ && window.__JUCE__.backend && window.__JUCE__.backend.emitEvent) {
      window.__JUCE__.backend.emitEvent(eventId, payload || {});
    }
  }

  // Never trap Spacebar inside WebView controls — let DAW host handle Play/Stop cleanly!
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
      emit("hostKey", { code: "Space" });
    }
  });

  function bindSlider(el, paramId) {
    let dragging = false;
    el.addEventListener("pointerdown", () => {
      dragging = true;
      emit("paramGesture", { id: paramId, begin: true });
    });
    el.addEventListener("input", () => {
      emit("setParam", { id: paramId, value: parseFloat(el.value) });
    });
    const finish = () => {
      if (dragging) {
        dragging = false;
        emit("paramGesture", { id: paramId, begin: false });
      }
      el.blur();
    };
    el.addEventListener("pointerup", finish);
    el.addEventListener("change", finish);
  }

  bindSlider(slSpread, "spread");
  bindSlider(slDis, "dissonance");

  selGlyph.addEventListener("change", () => {
    const v = parseInt(selGlyph.value, 10) || 1;
    emit("paramGesture", { id: "chordsGlyph", begin: true });
    emit("setParam", { id: "chordsGlyph", value: v });
    emit("paramGesture", { id: "chordsGlyph", begin: false });
    selGlyph.blur();
  });

  btnAuto.addEventListener("click", () => {
    emit("triggerAuto", {});
    btnAuto.blur();
  });

  let keyCycleIdx = 0;
  btnKey.addEventListener("click", () => {
    keyCycleIdx = (keyCycleIdx + 1) % KEYS.length;
    const k = KEYS[keyCycleIdx];
    emit("setKey", { tonicPc: k.tonicPc, isMajor: k.isMajor });
    btnKey.blur();
  });

  btnPreview.addEventListener("click", () => {
    emit("toggleStandalonePlay", {});
    btnPreview.blur();
  });

  function renderState(s) {
    if (!s) return;
    const barIdx = Math.max(0, Math.min(15, s.currentBar || 0));
    barReadout.textContent = "BAR " + String(barIdx + 1).padStart(2, "0");

    if (typeof s.spread === "number" && document.activeElement !== slSpread) {
      slSpread.value = s.spread.toFixed(2);
    }
    valSpread.textContent = Math.round((s.spread || 0) * 100) + "%";

    if (typeof s.dissonance === "number" && document.activeElement !== slDis) {
      slDis.value = s.dissonance.toFixed(2);
    }
    valDis.textContent = Math.round((s.dissonance || 0) * 100) + "%";

    const glyph = Math.max(1, Math.min(16, s.chordsGlyph || 1));
    if (document.activeElement !== selGlyph) {
      selGlyph.value = String(glyph);
    }
    valGlyph.textContent = GLYPHS[glyph - 1];

    btnKey.textContent = "KEY: " + (s.keyLabel || "C MIN");
    btnAuto.textContent = s.useAuto ? ("AUTO #" + (s.autoTake + 1)) : "AUTO: SEED";
    btnAuto.classList.toggle("active", Boolean(s.useAuto));

    const playing = Boolean(s.isPlaying);
    statusDot.classList.toggle("playing", playing);
    if (s.standalonePlaying) {
      statusText.textContent = "PREVIEW ON";
      btnPreview.classList.add("active");
    } else {
      statusText.textContent = playing ? "HOST PLAY" : "HOST SYNC";
      btnPreview.classList.toggle("active", playing);
    }

    if (Array.isArray(s.bars) && s.bars.length === 16) {
      for (let i = 0; i < 16; i++) {
        const b = s.bars[i];
        const t = tiles[i];
        t.style.setProperty("--tile-color", b.color || "#34d399");
        t.classList.toggle("current", i === barIdx);
        t.querySelector(".tile-roman").textContent = b.roman || "-";
      }
      const cur = s.bars[barIdx];
      if (cur) {
        romanReadout.textContent = cur.roman || "-";
        romanReadout.style.color = cur.color || "#34d399";
        notesReadout.textContent = cur.notes || "-";
        voiceCount.textContent = (cur.count || 0) + " VOICES · L1 6,148 B";
      }
    }
    verInfo.textContent = "SCHED v" + (s.scheduleVersion || 1);
  }

  if (window.__JUCE__ && window.__JUCE__.backend && window.__JUCE__.backend.addEventListener) {
    window.__JUCE__.backend.addEventListener("inessaState", renderState);
    emit("uiReady", {});
  }
})();
</script>
</body>
</html>
)HTML";

} // namespace inessa::ui
