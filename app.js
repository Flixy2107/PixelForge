(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ---------- Toast ----------
  let toastTimer = null;
  function showToast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 1900);
  }

  async function copyText(text, label = "Copied to clipboard") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(label);
    }
  }

  // ---------- Theme ----------
  const rootEl = document.documentElement;
  const savedTheme = localStorage.getItem("pixelforge-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    rootEl.setAttribute("data-theme", savedTheme);
  }
  $("#theme-toggle").addEventListener("click", () => {
    const next = rootEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
    rootEl.setAttribute("data-theme", next);
    localStorage.setItem("pixelforge-theme", next);
  });

  // ---------- Navigation Tabs ----------
  function activateTab(tabName) {
    $$(".nav-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.tab === tabName);
    });
    $$(".tool-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.panel === tabName);
    });
    if (history.replaceState) {
      history.replaceState(null, "", `#${tabName}`);
    }
  }

  $$(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => activateTab(btn.dataset.tab));
  });

  const initialHash = location.hash.replace("#", "");
  if (["colors", "gradients", "fonts", "components", "contrast", "shadows", "radius", "playground", "inspiration"].includes(initialHash)) {
    activateTab(initialHash);
  }

  // ---------- Color Utilities ----------
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function isValidHex(str) {
    return /^#[0-9a-fA-F]{6}$/.test(str);
  }

  function hexToRgb(hex) {
    const clean = hex.replace("#", "");
    const num = parseInt(clean, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function rgbToHex(r, g, b) {
    const toHex = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        default: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  function relLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const chan = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
  }

  function contrastRatio(hexA, hexB) {
    const l1 = relLuminance(hexA);
    const l2 = relLuminance(hexB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function bestTextColor(hex) {
    const dark = "#141413";
    const light = "#FFFFFF";
    const cDark = contrastRatio(hex, dark);
    const cLight = contrastRatio(hex, light);
    return cDark >= cLight
      ? { color: dark, ratio: cDark, isLightInk: false }
      : { color: light, ratio: cLight, isLightInk: true };
  }

  function formatColor(hex, format) {
    if (format === "rgb") {
      const { r, g, b } = hexToRgb(hex);
      return `rgb(${r}, ${g}, ${b})`;
    }
    if (format === "hsl") {
      const { r, g, b } = hexToRgb(hex);
      const { h, s, l } = rgbToHsl(r, g, b);
      return `hsl(${h}, ${s}%, ${l}%)`;
    }
    return hex.toUpperCase();
  }

  // ---------- 1. COLOR GENERATOR ----------
  const colorState = {
    baseHex: "#0F6E6E",
    harmony: "random",
    count: 5,
    format: "hex",
    swatches: [],
  };

  function generateHarmonyHexes(baseHex, harmony, count) {
    const { r, g, b } = hexToRgb(baseHex);
    const base = rgbToHsl(r, g, b);
    const result = [];

    if (harmony === "random") {
      const startH = Math.floor(Math.random() * 360);
      const step = 30 + Math.floor(Math.random() * 48);
      for (let i = 0; i < count; i++) {
        const h = (startH + i * step) % 360;
        const s = clamp(42 + Math.floor(Math.random() * 38), 32, 84);
        const l = clamp(24 + (i / Math.max(1, count - 1)) * 56 + (Math.random() * 10 - 5), 18, 88);
        result.push(hslToHex(h, s, l));
      }
      return result;
    }

    if (harmony === "analogous") {
      const spread = 24;
      const mid = (count - 1) / 2;
      for (let i = 0; i < count; i++) {
        const h = base.h + (i - mid) * spread;
        const l = clamp(base.l + (i - mid) * 7, 18, 86);
        result.push(hslToHex(h, clamp(base.s, 30, 82), l));
      }
      return result;
    }

    if (harmony === "complementary") {
      for (let i = 0; i < count; i++) {
        const isComp = i >= Math.ceil(count / 2);
        const h = isComp ? base.h + 180 : base.h;
        const slot = isComp ? i - Math.ceil(count / 2) : i;
        const l = clamp(32 + slot * 18, 22, 84);
        result.push(hslToHex(h, clamp(base.s, 28, 82), l));
      }
      return result;
    }

    if (harmony === "triadic") {
      const offsets = [0, 120, 240];
      for (let i = 0; i < count; i++) {
        const h = base.h + offsets[i % 3];
        const tier = Math.floor(i / 3);
        const l = clamp(base.l + tier * 20 - (tier > 0 ? 6 : 0), 22, 84);
        result.push(hslToHex(h, clamp(base.s, 32, 80), l));
      }
      return result;
    }

    if (harmony === "split") {
      const offsets = [0, 150, 210];
      for (let i = 0; i < count; i++) {
        const h = base.h + offsets[i % 3];
        const tier = Math.floor(i / 3);
        const l = clamp(base.l + tier * 22, 20, 85);
        result.push(hslToHex(h, clamp(base.s, 30, 80), l));
      }
      return result;
    }

    // Monochromatic
    for (let i = 0; i < count; i++) {
      const l = 18 + (i / Math.max(1, count - 1)) * 70;
      const s = clamp(base.s + (i % 2 === 0 ? 4 : -4), 16, 85);
      result.push(hslToHex(base.h, s, l));
    }
    return result;
  }

  function buildPalette(forceBaseUpdate = false) {
    if (colorState.harmony === "random" && !forceBaseUpdate) {
      colorState.baseHex = hslToHex(Math.floor(Math.random() * 360), 58, 42);
      $("#base-color-input").value = colorState.baseHex;
      $("#base-color-hex").value = colorState.baseHex;
    }
    const generated = generateHarmonyHexes(colorState.baseHex, colorState.harmony, colorState.count);
    const next = [];
    for (let i = 0; i < colorState.count; i++) {
      const existing = colorState.swatches[i];
      if (existing && existing.locked) {
        next.push(existing);
      } else {
        next.push({ hex: generated[i], locked: false });
      }
    }
    colorState.swatches = next;
    renderPalette();
  }

  function paletteCssVars() {
    const lines = [":root {"];
    colorState.swatches.forEach((sw, i) => {
      lines.push(`  --color-${i + 1}: ${sw.hex};`);
    });
    lines.push("}");
    return lines.join("\n");
  }

  function renderPalette() {
    const strip = $("#palette-strip");
    strip.innerHTML = "";
    colorState.swatches.forEach((sw, idx) => {
      const ink = bestTextColor(sw.hex);
      const grade = ink.ratio >= 7 ? "AAA" : ink.ratio >= 4.5 ? "AA" : "Low";
      const formatted = formatColor(sw.hex, colorState.format);
      const card = document.createElement("div");
      card.className = `swatch-card${ink.isLightInk ? " is-light-ink" : ""}`;
      card.setAttribute("role", "listitem");
      card.style.backgroundColor = sw.hex;
      card.style.color = ink.color;

      card.innerHTML = `
        <div class="swatch-top">
          <span class="contrast-pill" title="Best text contrast ratio">${ink.ratio.toFixed(1)}:1 · ${grade}</span>
          <div class="swatch-actions">
            <button class="swatch-icon-btn btn-lock" type="button" title="${sw.locked ? "Unlock" : "Lock"} color" aria-label="${sw.locked ? "Unlock" : "Lock"} color">
              ${sw.locked
                ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`
                : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.7-1.4"/></svg>`}
            </button>
            <label class="swatch-icon-btn" title="Edit color" style="position:relative">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              <input class="swatch-color-input" type="color" value="${sw.hex}" aria-label="Edit swatch ${idx + 1}" />
            </label>
          </div>
        </div>
        <div class="swatch-bottom">
          <div class="swatch-value">${formatted}</div>
          <div class="swatch-sub">Click card to copy</div>
        </div>
      `;

      card.addEventListener("click", (e) => {
        if (e.target.closest(".swatch-actions")) return;
        copyText(formatted, `Copied ${formatted}`);
      });

      $(".btn-lock", card).addEventListener("click", (e) => {
        e.stopPropagation();
        colorState.swatches[idx].locked = !colorState.swatches[idx].locked;
        renderPalette();
      });

      $(".swatch-color-input", card).addEventListener("input", (e) => {
        colorState.swatches[idx].hex = e.target.value.toUpperCase();
        renderPalette();
      });

      strip.appendChild(card);
    });

    $("#palette-css-output").textContent = paletteCssVars();
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  $("#base-color-input").addEventListener("input", (e) => {
    colorState.baseHex = e.target.value.toUpperCase();
    $("#base-color-hex").value = colorState.baseHex;
    if (colorState.harmony === "random") {
      colorState.harmony = "analogous";
      $("#harmony-select").value = "analogous";
    }
    buildPalette(true);
  });

  $("#base-color-hex").addEventListener("input", (e) => {
    let val = e.target.value.trim();
    if (!val.startsWith("#")) val = "#" + val;
    if (isValidHex(val)) {
      colorState.baseHex = val.toUpperCase();
      $("#base-color-input").value = colorState.baseHex;
      if (colorState.harmony === "random") {
        colorState.harmony = "analogous";
        $("#harmony-select").value = "analogous";
      }
      buildPalette(true);
    }
  });

  $("#harmony-select").addEventListener("change", (e) => {
    colorState.harmony = e.target.value;
    buildPalette(true);
  });

  $("#swatch-count").addEventListener("change", (e) => {
    colorState.count = parseInt(e.target.value, 10);
    buildPalette(true);
  });

  $("#color-format").addEventListener("change", (e) => {
    colorState.format = e.target.value;
    renderPalette();
  });

  $("#btn-generate-palette").addEventListener("click", () => buildPalette(false));
  $("#btn-copy-palette-css").addEventListener("click", () => copyText(paletteCssVars(), "CSS variables copied"));
  $("#btn-copy-vars-inline").addEventListener("click", () => copyText(paletteCssVars(), "CSS variables copied"));

  $("#btn-export-palette-json").addEventListener("click", () => {
    const data = JSON.stringify({ palette: colorState.swatches.map((s) => s.hex) }, null, 2);
    downloadFile("pixelforge-palette.json", data, "application/json");
    showToast("Downloaded JSON palette");
  });

  $("#btn-export-palette-svg").addEventListener("click", () => {
    const w = 1000, h = 400;
    const sw = w / colorState.swatches.length;
    const rects = colorState.swatches
      .map((s, i) => {
        const ink = bestTextColor(s.hex).color;
        const x = i * sw;
        return `<rect x="${x}" y="0" width="${sw}" height="${h}" fill="${s.hex}"/><text x="${x + sw / 2}" y="${h - 28}" fill="${ink}" font-family="monospace" font-size="22" font-weight="600" text-anchor="middle">${s.hex}</text>`;
      })
      .join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${rects}</svg>`;
    downloadFile("pixelforge-palette.svg", svg, "image/svg+xml");
    showToast("Downloaded SVG palette");
  });

  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (["input", "textarea", "select", "button"].includes(tag)) return;
    if (!$("#panel-colors").classList.contains("is-active")) return;
    e.preventDefault();
    buildPalette(false);
  });

  // ---------- 2. GRADIENT MAKER ----------
  const gradientPresets = [
    { name: "Lagoon", type: "linear", angle: 135, stops: [{ color: "#0F6E6E", pos: 0 }, { color: "#4EB5A8", pos: 55 }, { color: "#E9F5E9", pos: 100 }] },
    { name: "Terracotta", type: "linear", angle: 120, stops: [{ color: "#B83B28", pos: 0 }, { color: "#E67E45", pos: 55 }, { color: "#F7D9AA", pos: 100 }] },
    { name: "Atlantic", type: "linear", angle: 145, stops: [{ color: "#0F2942", pos: 0 }, { color: "#1D5B8A", pos: 52 }, { color: "#68B5C9", pos: 100 }] },
    { name: "Moss", type: "radial", angle: 135, stops: [{ color: "#DCE6C8", pos: 0 }, { color: "#557A56", pos: 58 }, { color: "#1C2E24", pos: 100 }] },
    { name: "Brass", type: "linear", angle: 110, stops: [{ color: "#2D2A26", pos: 0 }, { color: "#7B6143", pos: 55 }, { color: "#DFC398", pos: 100 }] },
    { name: "Prism", type: "conic", angle: 45, stops: [{ color: "#0F6E6E", pos: 0 }, { color: "#E07A5F", pos: 38 }, { color: "#F2CC8F", pos: 72 }, { color: "#0F6E6E", pos: 100 }] },
  ];

  const gradState = {
    type: "linear",
    angle: 135,
    stops: [
      { color: "#0F6E6E", pos: 0 },
      { color: "#4EB5A8", pos: 55 },
      { color: "#F2D49B", pos: 100 },
    ],
  };

  function getGradientValue(state = gradState) {
    const ordered = [...state.stops].sort((a, b) => a.pos - b.pos);
    const stopStr = ordered.map((s) => `${s.color.toUpperCase()} ${s.pos}%`).join(", ");
    if (state.type === "radial") {
      return `radial-gradient(circle at center, ${stopStr})`;
    }
    if (state.type === "conic") {
      return `conic-gradient(from ${state.angle}deg at center, ${stopStr})`;
    }
    return `linear-gradient(${state.angle}deg, ${stopStr})`;
  }

  function renderGradientPresets() {
    const wrap = $("#gradient-presets");
    wrap.innerHTML = "";
    gradientPresets.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-btn";
      btn.title = p.name;
      btn.setAttribute("aria-label", `Preset ${p.name}`);
      btn.style.background = getGradientValue(p);
      btn.addEventListener("click", () => {
        gradState.type = p.type;
        gradState.angle = p.angle;
        gradState.stops = p.stops.map((s) => ({ ...s }));
        syncGradientControls();
        renderGradient();
      });
      wrap.appendChild(btn);
    });
  }

  function syncGradientControls() {
    $$(".seg-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.gtype === gradState.type));
    $("#gradient-angle").value = gradState.angle;
    $("#gradient-angle-value").textContent = `${gradState.angle}deg`;
    $("#angle-control").style.display = gradState.type === "radial" ? "none" : "flex";
  }

  function renderGradientStops() {
    const list = $("#gradient-stops");
    list.innerHTML = "";
    gradState.stops.forEach((stop, i) => {
      const row = document.createElement("div");
      row.className = "stop-row";
      row.innerHTML = `
        <input type="color" value="${stop.color}" aria-label="Stop ${i + 1} color" />
        <input type="range" min="0" max="100" value="${stop.pos}" aria-label="Stop ${i + 1} position" />
        <span class="stop-pos">${stop.pos}%</span>
        <button class="stop-remove" type="button" title="Remove stop" ${gradState.stops.length <= 2 ? "disabled" : ""}>×</button>
      `;

      const [colorInput, rangeInput] = $$("input", row);
      const posSpan = $(".stop-pos", row);
      colorInput.addEventListener("input", (e) => {
        gradState.stops[i].color = e.target.value.toUpperCase();
        updateGradientOutput();
      });
      rangeInput.addEventListener("input", (e) => {
        const val = parseInt(e.target.value, 10);
        gradState.stops[i].pos = val;
        posSpan.textContent = `${val}%`;
        updateGradientOutput();
      });
      $(".stop-remove", row).addEventListener("click", () => {
        if (gradState.stops.length <= 2) return;
        gradState.stops.splice(i, 1);
        renderGradient();
      });
      list.appendChild(row);
    });
    $("#btn-add-stop").disabled = gradState.stops.length >= 5;
  }

  function updateGradientOutput() {
    const val = getGradientValue();
    $("#gradient-stage").style.background = val;
    $("#gradient-css-output").textContent = `background: ${val};`;
  }

  function renderGradient() {
    syncGradientControls();
    renderGradientStops();
    updateGradientOutput();
  }

  $$(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      gradState.type = btn.dataset.gtype;
      syncGradientControls();
      updateGradientOutput();
    });
  });

  $("#gradient-angle").addEventListener("input", (e) => {
    gradState.angle = parseInt(e.target.value, 10);
    $("#gradient-angle-value").textContent = `${gradState.angle}deg`;
    updateGradientOutput();
  });

  $("#btn-add-stop").addEventListener("click", () => {
    if (gradState.stops.length >= 5) return;
    gradState.stops.push({ color: hslToHex(Math.floor(Math.random() * 360), 62, 58), pos: 50 });
    renderGradient();
  });

  $("#btn-random-gradient").addEventListener("click", () => {
    const baseH = Math.floor(Math.random() * 360);
    gradState.angle = Math.floor(Math.random() * 360);
    gradState.stops = [
      { color: hslToHex(baseH, 68, 34), pos: 0 },
      { color: hslToHex(baseH + 42, 62, 54), pos: 52 },
      { color: hslToHex(baseH + 86, 72, 76), pos: 100 },
    ];
    renderGradient();
  });

  $("#btn-copy-gradient-css").addEventListener("click", () => copyText($("#gradient-css-output").textContent, "Gradient CSS copied"));
  $("#btn-copy-gradient-inline").addEventListener("click", () => copyText($("#gradient-css-output").textContent, "Gradient CSS copied"));

  $("#btn-download-gradient-png").addEventListener("click", () => {
    const w = 1600, h = 1000;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const ordered = [...gradState.stops].sort((a, b) => a.pos - b.pos);

    let g;
    if (gradState.type === "radial") {
      g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
    } else if (gradState.type === "conic" && typeof ctx.createConicGradient === "function") {
      g = ctx.createConicGradient(((gradState.angle - 90) * Math.PI) / 180, w / 2, h / 2);
    } else {
      const rad = ((gradState.angle - 90) * Math.PI) / 180;
      const len = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
      const cx = w / 2, cy = h / 2;
      g = ctx.createLinearGradient(
        cx - (Math.cos(rad) * len) / 2,
        cy - (Math.sin(rad) * len) / 2,
        cx + (Math.cos(rad) * len) / 2,
        cy + (Math.sin(rad) * len) / 2
      );
    }
    ordered.forEach((s) => g.addColorStop(clamp(s.pos / 100, 0, 1), s.color));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pixelforge-gradient.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Downloaded 1600×1000 PNG");
    }, "image/png");
  });

  // ---------- 3. FONT PAIRINGS ----------
  const fontPairings = [
    { name: "Newsroom", cat: "editorial", heading: "Playfair Display", body: "Source Sans 3", hWeight: 700, bWeight: 400 },
    { name: "Quiet Luxury", cat: "editorial", heading: "Instrument Serif", body: "Inter", hWeight: 400, bWeight: 400 },
    { name: "Field Notes", cat: "editorial", heading: "Fraunces", body: "Work Sans", hWeight: 600, bWeight: 400 },
    { name: "SaaS Studio", cat: "modern", heading: "Plus Jakarta Sans", body: "Inter", hWeight: 700, bWeight: 400 },
    { name: "Product Launch", cat: "modern", heading: "Space Grotesk", body: "DM Sans", hWeight: 700, bWeight: 400 },
    { name: "Clean Geometric", cat: "minimal", heading: "Outfit", body: "Manrope", hWeight: 600, bWeight: 400 },
    { name: "Swiss Grid", cat: "minimal", heading: "Inter", body: "Lora", hWeight: 700, bWeight: 400 },
    { name: "Maker Brand", cat: "playful", heading: "Bricolage Grotesque", body: "DM Sans", hWeight: 700, bWeight: 400 },
    { name: "Friendly App", cat: "playful", heading: "Outfit", body: "Work Sans", hWeight: 700, bWeight: 400 },
    { name: "Dev Docs", cat: "mono", heading: "Space Grotesk", body: "IBM Plex Mono", hWeight: 700, bWeight: 400 },
  ];

  const fontState = {
    cat: "all",
    size: 32,
    lineHeight: 1.6,
    headline: $("#preview-heading-input").value,
    body: $("#preview-body-input").value,
  };

  function googleFontsLink(p) {
    const h = p.heading.replace(/ /g, "+");
    const b = p.body.replace(/ /g, "+");
    const q = p.heading === p.body
      ? `family=${h}:wght@${p.hWeight};${p.bWeight}`
      : `family=${h}:wght@${p.hWeight}&family=${b}:wght@${p.bWeight}`;
    return `<link href="https://fonts.googleapis.com/css2?${q}&display=swap" rel="stylesheet">`;
  }

  function renderFontPairings() {
    const grid = $("#font-grid");
    grid.innerHTML = "";
    const filtered = fontPairings.filter((p) => fontState.cat === "all" || p.cat === fontState.cat);

    filtered.forEach((p) => {
      const card = document.createElement("article");
      card.className = "font-card";
      const safeH = p.heading === "Instrument Serif" ? `"Instrument Serif", Georgia, serif` : `"${p.heading}", sans-serif`;
      const safeB = p.body === "Lora" ? `"Lora", Georgia, serif` : p.body.includes("Mono") ? `"${p.body}", monospace` : `"${p.body}", sans-serif`;

      card.innerHTML = `
        <div>
          <div class="font-meta">
            <span>${p.name}</span>
            <span class="font-tag">${p.cat}</span>
          </div>
          <h3 class="font-sample-heading"></h3>
          <p class="font-sample-body"></p>
        </div>
        <div class="font-card-footer">
          <div class="font-names"><strong>${p.heading}</strong> + ${p.body}</div>
          <div class="font-actions">
            <button class="btn btn-secondary btn-sm btn-copy-link" type="button">&lt;link&gt;</button>
            <button class="btn btn-primary btn-sm btn-copy-css" type="button">Copy CSS</button>
          </div>
        </div>
      `;

      const hEl = $(".font-sample-heading", card);
      const bEl = $(".font-sample-body", card);
      hEl.textContent = fontState.headline;
      hEl.style.fontFamily = safeH;
      hEl.style.fontWeight = String(p.hWeight);
      hEl.style.fontSize = `${fontState.size}px`;

      bEl.textContent = fontState.body;
      bEl.style.fontFamily = safeB;
      bEl.style.fontWeight = String(p.bWeight);
      bEl.style.lineHeight = String(fontState.lineHeight);

      $(".btn-copy-link", card).addEventListener("click", () => {
        copyText(googleFontsLink(p), `Copied Google Fonts <link> for ${p.name}`);
      });

      $(".btn-copy-css", card).addEventListener("click", () => {
        const css = `h1, h2, h3 {\n  font-family: '${p.heading}', sans-serif;\n  font-weight: ${p.hWeight};\n}\n\nbody {\n  font-family: '${p.body}', sans-serif;\n  font-weight: ${p.bWeight};\n  line-height: ${fontState.lineHeight};\n}`;
        copyText(css, `Copied CSS for ${p.name}`);
      });

      grid.appendChild(card);
    });
  }

  $$("#font-filters .chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      fontState.cat = chip.dataset.cat;
      $$("#font-filters .chip").forEach((c) => c.classList.toggle("is-active", c === chip));
      renderFontPairings();
    });
  });

  $("#font-size-slider").addEventListener("input", (e) => {
    fontState.size = parseInt(e.target.value, 10);
    $("#font-size-val").textContent = `${fontState.size}px`;
    renderFontPairings();
  });

  $("#line-height-slider").addEventListener("input", (e) => {
    fontState.lineHeight = parseFloat(e.target.value);
    $("#line-height-val").textContent = fontState.lineHeight.toFixed(2).replace(/\.00$/, "");
    renderFontPairings();
  });

  $("#preview-heading-input").addEventListener("input", (e) => {
    fontState.headline = e.target.value || "Preview headline";
    renderFontPairings();
  });

  $("#preview-body-input").addEventListener("input", (e) => {
    fontState.body = e.target.value || "Preview paragraph text.";
    renderFontPairings();
  });

  // ---------- 4. UI COMPONENTS ----------
  const compState = {
    accent: "#0F6E6E",
    radius: 8,
  };

  function getComponents(accent, radius) {
    const fg = bestTextColor(accent).color;
    return [
      {
        title: "Button Group",
        note: "Primary, secondary & ghost",
        html: `<div class="pf-btn-row">\n  <button class="pf-btn pf-btn-primary">Get Started</button>\n  <button class="pf-btn pf-btn-outline">Learn More</button>\n</div>`,
        css: `.pf-btn-row { display: flex; gap: 10px; flex-wrap: wrap; }\n.pf-btn { font: 600 14px/1 system-ui, sans-serif; padding: 11px 18px; border-radius: ${radius}px; border: 1px solid transparent; cursor: pointer; transition: opacity .15s; }\n.pf-btn-primary { background: ${accent}; color: ${fg}; }\n.pf-btn-primary:hover { opacity: .9; }\n.pf-btn-outline { background: transparent; color: ${accent}; border-color: ${accent}; }\n.pf-btn-outline:hover { background: ${accent}14; }`,
      },
      {
        title: "Email Capture",
        note: "Inline input + action button",
        html: `<form class="pf-form">\n  <input class="pf-input" type="email" placeholder="you@studio.com" />\n  <button class="pf-submit" type="submit">Join</button>\n</form>`,
        css: `.pf-form { display: flex; gap: 8px; width: 100%; max-width: 300px; }\n.pf-input { flex: 1; min-width: 0; font: 400 14px system-ui, sans-serif; padding: 10px 12px; border: 1px solid #d4d0c7; border-radius: ${radius}px; background: #fff; color: #161513; outline: none; }\n.pf-input:focus { border-color: ${accent}; }\n.pf-submit { font: 600 14px system-ui, sans-serif; padding: 10px 16px; border: 0; border-radius: ${radius}px; background: ${accent}; color: ${fg}; cursor: pointer; }`,
      },
      {
        title: "Callout Banner",
        note: "Subtle announcement or tip",
        html: `<div class="pf-alert">\n  <strong>Tip:</strong> Press Space to shuffle palettes without losing locked colors.\n</div>`,
        css: `.pf-alert { width: 100%; font: 400 13.5px/1.45 system-ui, sans-serif; padding: 12px 14px; border-radius: ${radius}px; background: ${accent}18; color: #161513; border: 1px solid ${accent}40; }\n.pf-alert strong { color: ${accent}; }`,
      },
      {
        title: "Feature Card",
        note: "Clean card with title & link",
        html: `<div class="pf-card">\n  <span class="pf-eyebrow">Toolkit</span>\n  <h4>Zero-API Speed</h4>\n  <p>Generate palettes and CSS directly in the browser with no billing surprises.</p>\n  <a href="#">Explore tool →</a>\n</div>`,
        css: `.pf-card { width: 100%; max-width: 280px; background: #fff; border: 1px solid #e3dfd6; border-radius: ${radius}px; padding: 18px; font-family: system-ui, sans-serif; color: #161513; }\n.pf-eyebrow { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; color: ${accent}; }\n.pf-card h4 { margin: 6px 0 6px; font-size: 17px; }\n.pf-card p { margin: 0 0 12px; font-size: 13px; color: #5f5b52; line-height: 1.5; }\n.pf-card a { font-size: 13px; font-weight: 600; color: ${accent}; text-decoration: none; }`,
      },
      {
        title: "Status Badges",
        note: "Compact semantic labels",
        html: `<div class="pf-badges">\n  <span class="pf-badge pf-b-solid">New</span>\n  <span class="pf-badge pf-b-soft">Free Forever</span>\n  <span class="pf-badge pf-b-line">v1.0</span>\n</div>`,
        css: `.pf-badges { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }\n.pf-badge { font: 600 12px/1 system-ui, sans-serif; padding: 6px 10px; border-radius: ${Math.min(radius, 999)}px; }\n.pf-b-solid { background: ${accent}; color: ${fg}; }\n.pf-b-soft { background: ${accent}1a; color: ${accent}; }\n.pf-b-line { background: transparent; color: ${accent}; border: 1px solid ${accent}66; }`,
      },
      {
        title: "Navbar Strip",
        note: "Minimal responsive header",
        html: `<nav class="pf-nav">\n  <span class="pf-brand">Brand</span>\n  <div class="pf-links"><a href="#">Docs</a><a href="#">Pricing</a></div>\n  <button class="pf-cta">Start</button>\n</nav>`,
        css: `.pf-nav { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; background: #fff; border: 1px solid #e3dfd6; border-radius: ${radius}px; font-family: system-ui, sans-serif; }\n.pf-brand { font-weight: 700; font-size: 14px; color: #161513; }\n.pf-links { display: flex; gap: 12px; }\n.pf-links a { font-size: 13px; color: #5f5b52; text-decoration: none; }\n.pf-cta { font: 600 12px/1 system-ui, sans-serif; padding: 7px 12px; border: 0; border-radius: ${Math.max(4, radius - 2)}px; background: ${accent}; color: ${fg}; cursor: pointer; }`,
      },
    ];
  }

  let dynamicStyleEl = document.getElementById("pf-comp-live-style");
  if (!dynamicStyleEl) {
    dynamicStyleEl = document.createElement("style");
    dynamicStyleEl.id = "pf-comp-live-style";
    document.head.appendChild(dynamicStyleEl);
  }

  function renderComponents() {
    const comps = getComponents(compState.accent, compState.radius);
    dynamicStyleEl.textContent = comps.map((c) => c.css).join("\n\n");

    const grid = $("#components-grid");
    grid.innerHTML = "";
    comps.forEach((c) => {
      const card = document.createElement("article");
      card.className = "comp-card";
      card.innerHTML = `
        <div class="comp-card-head">
          <h3>${c.title}</h3>
          <button class="btn btn-primary btn-sm btn-copy-both" type="button">Copy All</button>
        </div>
        <div class="comp-preview">${c.html}</div>
        <div class="comp-card-foot">
          <span class="comp-note">${c.note}</span>
          <div class="comp-actions">
            <button class="btn btn-secondary btn-sm btn-copy-html" type="button">HTML</button>
            <button class="btn btn-secondary btn-sm btn-copy-css" type="button">CSS</button>
          </div>
        </div>
      `;
      $(".btn-copy-html", card).addEventListener("click", () => copyText(c.html, `Copied ${c.title} HTML`));
      $(".btn-copy-css", card).addEventListener("click", () => copyText(c.css, `Copied ${c.title} CSS`));
      $(".btn-copy-both", card).addEventListener("click", () => {
        copyText(`${c.html}\n\n<style>\n${c.css}\n</style>`, `Copied ${c.title} HTML + CSS`);
      });
      grid.appendChild(card);
    });
  }

  function setComponentAccent(hex) {
    compState.accent = hex.toUpperCase();
    $("#comp-accent-input").value = compState.accent;
    $("#comp-accent-hex").value = compState.accent;
    renderComponents();
  }

  $("#comp-accent-input").addEventListener("input", (e) => setComponentAccent(e.target.value));
  $("#comp-accent-hex").addEventListener("input", (e) => {
    let val = e.target.value.trim();
    if (!val.startsWith("#")) val = "#" + val;
    if (isValidHex(val)) setComponentAccent(val);
  });
  $("#comp-radius-slider").addEventListener("input", (e) => {
    compState.radius = parseInt(e.target.value, 10);
    $("#comp-radius-val").textContent = `${compState.radius}px`;
    renderComponents();
  });
  $$(".dot-swatch").forEach((dot) => {
    dot.addEventListener("click", () => setComponentAccent(dot.dataset.color));
  });


  // ---------- 5. CONTRAST CHECKER ----------
  const contrastState = { fg: "#FFFFFF", bg: "#6D45D9" };
  function renderContrast() {
    const ratio = contrastRatio(contrastState.fg, contrastState.bg);
    const pass = (value) => value ? "Pass" : "Needs work";
    const normal = ratio >= 4.5, large = ratio >= 3, aaa = ratio >= 7;
    $("#contrast-preview").style.background = contrastState.bg;
    $("#contrast-preview").style.color = contrastState.fg;
    $("#contrast-ratio").textContent = `${ratio.toFixed(2)}:1`;
    $("#contrast-normal").textContent = pass(normal);
    $("#contrast-large").textContent = pass(large);
    $("#contrast-aaa").textContent = pass(aaa);
    [ ["#contrast-normal", normal], ["#contrast-large", large], ["#contrast-aaa", aaa] ].forEach(([id, ok]) => $(id).className = ok ? "status-pass" : "status-fail");
    $("#contrast-fg").value = contrastState.fg; $("#contrast-fg-hex").value = contrastState.fg;
    $("#contrast-bg").value = contrastState.bg; $("#contrast-bg-hex").value = contrastState.bg;
  }
  function bindColorPair(colorId, textId, key, render) {
    $(colorId).addEventListener("input", e => { contrastState[key] = e.target.value.toUpperCase(); render(); });
    $(textId).addEventListener("change", e => { let v=e.target.value.trim(); if(!v.startsWith("#"))v="#"+v; if(isValidHex(v)){contrastState[key]=v.toUpperCase();render();}else showToast("Enter a valid 6-digit HEX color"); });
  }
  bindColorPair("#contrast-fg", "#contrast-fg-hex", "fg", renderContrast);
  bindColorPair("#contrast-bg", "#contrast-bg-hex", "bg", renderContrast);
  $("#contrast-swap").addEventListener("click", () => { [contrastState.fg, contrastState.bg] = [contrastState.bg, contrastState.fg]; renderContrast(); });

  // ---------- 6. SHADOW GENERATOR ----------
  const shadowDefaults = { x:0, y:14, blur:32, spread:0, opacity:18, color:"#6D45D9" };
  function shadowValue() {
    const rgba = hexToRgb(shadowDefaults.color);
    return `${shadowDefaults.x}px ${shadowDefaults.y}px ${shadowDefaults.blur}px ${shadowDefaults.spread}px rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${(shadowDefaults.opacity/100).toFixed(2)})`;
  }
  function renderShadow() {
    ["x","y","blur","spread","opacity"].forEach(k => $(`#shadow-${k}-value`).textContent = `${shadowDefaults[k]}${k === "opacity" ? "%" : "px"}`);
    const css = `box-shadow: ${shadowValue()};`;
    $("#shadow-preview").style.boxShadow = shadowValue();
    $("#shadow-css-output").textContent = css;
  }
  ["x","y","blur","spread","opacity"].forEach(k => $(`#shadow-${k}`).addEventListener("input", e => { shadowDefaults[k]=Number(e.target.value); renderShadow(); }));
  $("#shadow-color").addEventListener("input", e => { shadowDefaults.color=e.target.value.toUpperCase(); renderShadow(); });
  $("#shadow-copy").addEventListener("click", () => copyText($("#shadow-css-output").textContent, "Shadow CSS copied"));
  $("#shadow-reset").addEventListener("click", () => { Object.assign(shadowDefaults,{x:0,y:14,blur:32,spread:0,opacity:18,color:"#6D45D9"}); ["x","y","blur","spread","opacity"].forEach(k=>$(`#shadow-${k}`).value=shadowDefaults[k]); $("#shadow-color").value=shadowDefaults.color; renderShadow(); });

  // ---------- 7. BORDER RADIUS GENERATOR ----------
  const radiusDefaults = { tl:24, tr:24, br:24, bl:24 };
  function renderRadius() {
    const vals = ["tl","tr","br","bl"].map(k => `${radiusDefaults[k]}%`);
    ["tl","tr","br","bl"].forEach((k,i) => { $(`#radius-${k}`).value=radiusDefaults[k]; $(`#radius-${k}-value`).textContent=vals[i]; });
    const css = `border-radius: ${vals.join(" ")};`;
    $("#radius-shape").style.borderRadius = vals.join(" ");
    $("#radius-css-output").textContent = css;
  }
  ["tl","tr","br","bl"].forEach(k => $(`#radius-${k}`).addEventListener("input", e => {radiusDefaults[k]=Number(e.target.value);renderRadius();}));
  $("#radius-copy").addEventListener("click", () => copyText($("#radius-css-output").textContent,"Border-radius CSS copied"));
  $("#radius-uniform").addEventListener("click", () => { const v=radiusDefaults.tl; Object.keys(radiusDefaults).forEach(k=>radiusDefaults[k]=v); renderRadius(); });
  $("#radius-random").addEventListener("click", () => { Object.keys(radiusDefaults).forEach(k=>radiusDefaults[k]=Math.floor(Math.random()*46)+5); renderRadius(); });
  renderRadius();

  // ---------- 8. CSS PLAYGROUND ----------
  const defaultPlaygroundCss = $("#playground-css").value;
  function renderPlayground() {
    const styleId = "pf-playground-live-style";
    let style = document.getElementById(styleId);
    if (!style) { style=document.createElement("style"); style.id=styleId; document.head.appendChild(style); }
    // Scope user CSS to the preview card to avoid changing the PixelForge interface.
    const scoped = $("#playground-css").value.replace(/(^|})\s*([^@}][^{]*)\{/g, (m, close, selector) => `${close} #playground-preview ${selector.trim().split(",").map(s=>s.trim()).join(", #playground-preview ")} {`);
    style.textContent = scoped;
  }
  $("#playground-css").addEventListener("input", renderPlayground);
  $("#playground-copy").addEventListener("click", () => copyText($("#playground-css").value,"Playground CSS copied"));
  $("#playground-reset").addEventListener("click", () => { $("#playground-css").value=defaultPlaygroundCss; renderPlayground(); showToast("Default CSS restored"); });

  // ---------- 9. DESIGN INSPIRATION ----------
  const inspirationSets = [
    {name:"Violet Studio", mood:"Modern · Creative", colors:["#6D45D9","#A78BFA","#EDE9FE","#21143D","#FFFFFF"]},
    {name:"Ocean Calm", mood:"Fresh · Focused", colors:["#155E75","#0891B2","#A5F3FC","#164E63","#F0FDFA"]},
    {name:"Sunset Club", mood:"Warm · Bold", colors:["#BE4B36","#F08A5D","#F7C873","#532B2B","#FFF7ED"]},
    {name:"Soft Minimal", mood:"Quiet · Neutral", colors:["#343A40","#ADB5BD","#E9ECEF","#F8F9FA","#FFFFFF"]},
    {name:"Forest Works", mood:"Natural · Grounded", colors:["#315C43","#6B8F71","#B7C9A8","#24352A","#F4F5EC"]},
    {name:"Electric Pop", mood:"Playful · Digital", colors:["#5B21B6","#C026D3","#F0ABFC","#111827","#FDF4FF"]}
  ];
  function renderInspiration() {
    const grid=$("#inspiration-grid"); grid.innerHTML="";
    inspirationSets.forEach(set=>{
      const card=document.createElement("article"); card.className="inspiration-card";
      const swatches=set.colors.map(c=>`<button type="button" class="inspiration-swatch" data-color="${c}" title="Copy ${c}" style="background:${c}"></button>`).join("");
      card.innerHTML=`<div class="inspiration-swatches">${swatches}</div><div class="inspiration-card-info"><div><h3>${set.name}</h3><p>${set.mood}</p></div><button class="btn btn-primary btn-sm apply-inspiration" type="button">Use palette</button></div>`;
      $$(".inspiration-swatch",card).forEach(btn=>btn.addEventListener("click",()=>copyText(btn.dataset.color,`Copied ${btn.dataset.color}`)));
      $(".apply-inspiration",card).addEventListener("click",()=>{
        colorState.swatches=set.colors.map(hex=>({hex,locked:false})); colorState.count=5; colorState.harmony="analogous";
        $("#swatch-count").value="5"; $("#harmony-select").value="analogous"; colorState.baseHex=set.colors[0]; $("#base-color-input").value=set.colors[0]; $("#base-color-hex").value=set.colors[0]; renderPalette(); activateTab("colors"); showToast(`${set.name} palette applied`);
      });
      grid.appendChild(card);
    });
  }

  // ---------- Init ----------
  buildPalette(true);
  renderGradientPresets();
  renderGradient();
  renderFontPairings();
  renderComponents();
  renderContrast();
  renderShadow();
  renderRadius();
  renderPlayground();
  renderInspiration();
})();
