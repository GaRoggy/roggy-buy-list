/* Layne's single-source adaptive color engine. The existing theme wheel remains
   authoritative; this file derives accessible visualization tokens from its
   persisted HSV selection before the page's stylesheets paint. */
(() => {
  'use strict';

  const DEFAULT_SELECTION = Object.freeze({h: 270, s: 0.72, v: 1});
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const wrapHue = value => ((value % 360) + 360) % 360;
  const angleDistance = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const linearize = value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const encode = value => value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  const byte = value => Math.round(clamp(value, 0, 1) * 255);
  const hex = rgb => '#' + rgb.map(value => byte(value).toString(16).padStart(2, '0')).join('');
  const rgba = (color, opacity) => {
    const channels = (parseHex(color) || [0.5, 0.5, 0.5]).map(value => byte(value));
    return `rgba(${channels.join(',')},${clamp(opacity, 0, 1)})`;
  };
  const parseHex = value => {
    const text = String(value || '').trim();
    const short = text.match(/^#([\da-f])([\da-f])([\da-f])$/i);
    if (short) return short.slice(1).map(part => parseInt(part + part, 16) / 255);
    const full = text.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
    return full ? full.slice(1).map(part => parseInt(part, 16) / 255) : null;
  };

  function hsvToRgb(h, s, v) {
    const hue = wrapHue(h) / 60, saturation = clamp(s, 0, 1), value = clamp(v, 0, 1);
    const chroma = value * saturation, x = chroma * (1 - Math.abs(hue % 2 - 1)), m = value - chroma;
    const sector = Math.floor(hue);
    const rgb = sector === 0 ? [chroma, x, 0] : sector === 1 ? [x, chroma, 0]
      : sector === 2 ? [0, chroma, x] : sector === 3 ? [0, x, chroma]
        : sector === 4 ? [x, 0, chroma] : [chroma, 0, x];
    return rgb.map(channel => channel + m);
  }

  function rgbToHsv(rgb) {
    const [r, g, b] = rgb, max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    let hue = 0;
    if (delta) hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
    return {h: wrapHue(hue * 60), s: max <= 0 ? 0 : delta / max, v: max};
  }

  function rgbToOklch(rgb) {
    const [r, g, b] = rgb.map(linearize);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const b2 = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const C = Math.hypot(a, b2);
    return {L, C, h: C < 1e-7 ? 0 : wrapHue(Math.atan2(b2, a) * 180 / Math.PI)};
  }

  function oklchToLinearRgb(L, C, h) {
    const radians = wrapHue(h) * Math.PI / 180, a = C * Math.cos(radians), b = C * Math.sin(radians);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    ];
  }

  function isInGamut(rgb) {
    return rgb.every(value => Number.isFinite(value) && value >= -1e-7 && value <= 1.0000001);
  }

  function gamutMapOklch(L, C, h) {
    L = clamp(Number.isFinite(L) ? L : 0.5, 0, 1);
    C = clamp(Number.isFinite(C) ? Math.abs(C) : 0, 0, 0.5);
    h = wrapHue(Number.isFinite(h) ? h : 0);
    let linear = oklchToLinearRgb(L, C, h), mappedC = C;
    if (!isInGamut(linear)) {
      let low = 0, high = C;
      for (let i = 0; i < 18; i++) {
        const mid = (low + high) / 2;
        if (isInGamut(oklchToLinearRgb(L, mid, h))) low = mid;
        else high = mid;
      }
      mappedC = low;
      linear = oklchToLinearRgb(L, mappedC, h);
    }
    const rgb = linear.map(value => clamp(encode(clamp(value, 0, 1)), 0, 1));
    return {L, C: mappedC, h, rgb, hex: hex(rgb), inGamut: isInGamut(linear)};
  }

  function ratio(a, b) {
    const luminance = color => {
      const rgb = typeof color === 'string' ? parseHex(color) : color;
      if (!rgb) return 0;
      const [r, g, bl] = rgb.map(linearize);
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const first = luminance(a), second = luminance(b);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  }

  function normalizeThemeSelection(input) {
    let h = DEFAULT_SELECTION.h, s = DEFAULT_SELECTION.s, v = DEFAULT_SELECTION.v, rgb, explicitOklch = null;
    let hsvInput = false;
    if (typeof input === 'string') rgb = parseHex(input);
    else if (Array.isArray(input) && input.length >= 3) rgb = input.slice(0, 3).map(value => clamp(Number(value) / 255, 0, 1));
    else if (input && typeof input === 'object') {
      if (input.space === 'oklch') {
        explicitOklch = gamutMapOklch(Number(input.L ?? input.l), Number(input.C ?? input.c), Number(input.h));
        rgb = explicitOklch.rgb;
        h = explicitOklch.h;
      } else if (['r', 'g', 'b'].every(key => Number.isFinite(Number(input[key])))) {
        rgb = [input.r, input.g, input.b].map(value => clamp(Number(value) / 255, 0, 1));
      } else if (input.space === 'hsl') {
        h = wrapHue(Number.isFinite(Number(input.h)) ? Number(input.h) : DEFAULT_SELECTION.h);
        s = clamp(Number(input.s) > 1 ? Number(input.s) / 100 : Number(input.s), 0, 1);
        const l = clamp(Number(input.l) > 1 ? Number(input.l) / 100 : Number(input.l), 0, 1);
        const chroma = (1 - Math.abs(2 * l - 1)) * s;
        const x = chroma * (1 - Math.abs((h / 60) % 2 - 1)), m = l - chroma / 2, sector = Math.floor(h / 60);
        const triplet = sector === 0 ? [chroma, x, 0] : sector === 1 ? [x, chroma, 0]
          : sector === 2 ? [0, chroma, x] : sector === 3 ? [0, x, chroma]
            : sector === 4 ? [x, 0, chroma] : [chroma, 0, x];
        rgb = triplet.map(value => value + m);
      } else if (Number.isFinite(Number(input.h)) || Number.isFinite(Number(input.s)) || Number.isFinite(Number(input.v))) {
        hsvInput = true;
        h = wrapHue(Number.isFinite(Number(input.h)) ? Number(input.h) : DEFAULT_SELECTION.h);
        s = clamp(Number.isFinite(Number(input.s)) ? (Number(input.s) > 1 ? Number(input.s) / 100 : Number(input.s)) : DEFAULT_SELECTION.s, 0, 1);
        v = clamp(Number.isFinite(Number(input.v)) ? (Number(input.v) > 1 ? Number(input.v) / 100 : Number(input.v)) : 1, 0, 1);
        rgb = hsvToRgb(h, s, v);
      }
    }
    if (!rgb || !rgb.every(Number.isFinite)) {
      hsvInput = true; h = DEFAULT_SELECTION.h; s = DEFAULT_SELECTION.s; v = 1; rgb = hsvToRgb(h, s, v);
    }
    const oklch = explicitOklch || rgbToOklch(rgb);
    if (!hsvInput) {
      const hsv = rgbToHsv(rgb);
      h = explicitOklch && explicitOklch.C > 1e-7 ? explicitOklch.h : hsv.h;
      s = hsv.s; v = hsv.v;
    }
    return {h, s, v, rgb, hex: hex(rgb), oklch};
  }

  const SEMANTIC_HUES = Object.freeze([
    Object.freeze({h: 5, radius: 23}),   // watering / error red
    Object.freeze({h: 50, radius: 18}),  // caution yellow
    Object.freeze({h: 145, radius: 22}) // healthy green
  ]);

  function separatedHue(target, occupied, chromatic) {
    target = wrapHue(target);
    if (!chromatic) return target;
    let best = target, bestCost = Infinity;
    for (let candidate = 0; candidate < 360; candidate++) {
      let cost = angleDistance(target, candidate);
      for (const semantic of SEMANTIC_HUES) {
        const distance = angleDistance(candidate, semantic.h);
        if (distance < semantic.radius) cost += 30 + (semantic.radius - distance) * 5;
      }
      for (const prior of occupied) {
        const distance = angleDistance(candidate, prior);
        if (distance < 28) cost += 20 + (28 - distance) * 4;
      }
      if (cost < bestCost) { best = candidate; bestCost = cost; }
    }
    return best;
  }

  function readableColor(L, h, background, minimum = 4.5) {
    const lowChroma = 0.008;
    for (let candidate = clamp(L, 0, 1); candidate <= 1.0001; candidate += 0.005) {
      const color = gamutMapOklch(candidate, lowChroma, h).hex;
      if (ratio(color, background) >= minimum) return color;
    }
    return '#ffffff';
  }

  function makeAccent(L, C, h, background, minimum = 3) {
    for (let candidate = clamp(L, 0, 1); candidate <= 0.98; candidate += 0.01) {
      const color = gamutMapOklch(candidate, C, h);
      if (ratio(color.hex, background) >= minimum) return color;
    }
    return gamutMapOklch(0.98, C, h);
  }

  function stableHash(value) {
    const identity = String(value || 'visualization').trim().toLowerCase();
    let hash = 2166136261;
    for (let i = 0; i < identity.length; i++) hash = Math.imul(hash ^ identity.charCodeAt(i), 16777619);
    return hash >>> 0;
  }

  function generateVisualizationPalette(input) {
    const selection = normalizeThemeSelection(input);
    const base = selection.oklch;
    const chromatic = base.C >= 0.018;
    const hue = chromatic ? base.h : selection.h;
    const surfaceC = chromatic ? Math.min(0.034, base.C * 0.16) : 0;
    const surface = {
      deep: gamutMapOklch(0.135, surfaceC, hue).hex,
      card: gamutMapOklch(0.185, surfaceC, hue).hex,
      raised: gamutMapOklch(0.225, surfaceC, hue).hex,
      elevated: gamutMapOklch(0.265, surfaceC, hue).hex,
      highlight: gamutMapOklch(0.305, surfaceC, hue).hex,
      plot: gamutMapOklch(0.115, surfaceC * 0.55, hue).hex,
      tooltip: gamutMapOklch(0.125, surfaceC * 0.65, hue).hex
    };
    const brightestSurface = surface.highlight;
    const text = {
      primary: readableColor(0.91, hue, brightestSurface),
      secondary: readableColor(0.84, hue, brightestSurface),
      muted: readableColor(0.79, hue, brightestSurface),
      axis: readableColor(0.83, hue, surface.plot),
      tooltip: readableColor(0.91, hue, surface.tooltip)
    };
    const occupied = [];
    const roleDefinitions = [
      ['primary', 0, 0.735], ['secondary', 25, 0.775], ['tertiary', -25, 0.695]
    ];
    const accents = {};
    for (const [role, offset, lightness] of roleDefinitions) {
      const roleHue = separatedHue(hue + offset, occupied, chromatic);
      if (chromatic) occupied.push(roleHue);
      const roleC = chromatic ? Math.min(0.205, base.C * 0.76) : 0;
      const stroke = makeAccent(lightness, roleC, roleHue, surface.plot);
      const start = makeAccent(Math.max(0.48, stroke.L - 0.095), stroke.C, roleHue, surface.plot);
      const middle = makeAccent(stroke.L + 0.045, stroke.C, roleHue, surface.plot);
      const end = makeAccent(Math.min(0.93, stroke.L + 0.13), stroke.C * 0.90, roleHue, surface.plot);
      const glow = makeAccent(Math.min(0.90, stroke.L + 0.105), stroke.C * 0.88, roleHue, surface.plot);
      accents[role] = Object.freeze({
        hue: roleHue, chroma: stroke.C, color: stroke.hex,
        start: start.hex, middle: middle.hex, end: end.hex, glow: glow.hex,
        area: stroke.hex
      });
    }
    const primary = accents.primary;
    surface.border = rgba(primary.color, 0.24);
    surface.borderSubtle = rgba(primary.color, 0.14);
    const semantic = Object.freeze({
      healthy: '#22c55e', caution: '#fbbf24', watering: '#fb7185',
      offline: '#9ca3af', error: '#ef4444', success: '#22c55e', warning: '#f59e0b'
    });
    const uiSaturation = clamp(selection.s * selection.v, 0, 1) * 100;
    const ui = {
      accent: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${26 + 12 * selection.v}%)`,
      accent2: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${38 + 17 * selection.v}%)`,
      soft: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${68 + 12 * selection.v}%)`,
      pale: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${94 + selection.v}%)`,
      wash: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${96 + selection.v}%)`,
      shadow: `hsl(${wrapHue(selection.h)} ${uiSaturation}% ${24 + 6 * selection.v}% / .24)`
    };
    const tokens = {
      '--theme-base-color': selection.hex, '--theme-hue': String(wrapHue(hue)), '--theme-chroma': String(Number(base.C.toFixed(5))),
      '--accent': ui.accent, '--accent2': ui.accent2, '--accent-soft': ui.soft,
      '--accent-pale': ui.pale, '--accent-wash': ui.wash, '--accent-shadow': ui.shadow,
      '--viz-surface-0': surface.deep, '--viz-surface-1': surface.card, '--viz-surface-2': surface.raised,
      '--viz-surface-3': surface.elevated, '--viz-surface-highlight': surface.highlight,
      '--viz-surface-plot': surface.plot, '--viz-surface-tooltip': surface.tooltip,
      '--surface-card': surface.card, '--surface-elevated': surface.elevated, '--surface-highlight': surface.highlight,
      '--surface-border': surface.border, '--surface-border-subtle': surface.borderSubtle,
      '--text-primary': text.primary, '--text-secondary': text.secondary, '--text-muted': text.muted,
      '--chart-grid': gamutMapOklch(0.405, surfaceC, hue).hex,
      '--chart-axis-label': text.axis,
      '--chart-tooltip-background': surface.tooltip,
      '--chart-tooltip-border': gamutMapOklch(0.46, Math.min(surfaceC * 1.25, 0.04), hue).hex,
      '--chart-accent-primary': primary.color,
      '--chart-accent-secondary': accents.secondary.color,
      '--chart-accent-tertiary': accents.tertiary.color,
      '--chart-gradient-start': primary.start, '--chart-gradient-mid': primary.middle, '--chart-gradient-end': primary.end,
      '--chart-glow': primary.glow, '--chart-area-fill': primary.area,
      '--chart-selected-measurement': primary.end,
      '--chart-crosshair': text.secondary, '--chart-hover': primary.end,
      '--chart-focus': makeAccent(0.84, primary.chroma, primary.hue, surface.elevated).hex,
      '--chart-primary-gradient-start': primary.start, '--chart-primary-gradient-mid': primary.middle,
      '--chart-primary-gradient-end': primary.end, '--chart-primary-glow': primary.glow, '--chart-primary-area': primary.area,
      '--chart-secondary-gradient-start': accents.secondary.start, '--chart-secondary-gradient-mid': accents.secondary.middle,
      '--chart-secondary-gradient-end': accents.secondary.end, '--chart-secondary-glow': accents.secondary.glow,
      '--chart-secondary-area': accents.secondary.area,
      '--chart-tertiary-gradient-start': accents.tertiary.start, '--chart-tertiary-gradient-mid': accents.tertiary.middle,
      '--chart-tertiary-gradient-end': accents.tertiary.end, '--chart-tertiary-glow': accents.tertiary.glow,
      '--chart-tertiary-area': accents.tertiary.area,
      '--status-healthy': semantic.healthy, '--status-caution': semantic.caution,
      '--status-watering': semantic.watering, '--status-offline': semantic.offline,
      '--status-error': semantic.error, '--status-success': semantic.success, '--status-warning': semantic.warning,
      '--app-hue': String(wrapHue(selection.h)), '--app-saturation': `${selection.s * 100}%`
    };
    return Object.freeze({selection, surfaces: Object.freeze(surface), text: Object.freeze(text), accents: Object.freeze(accents), semantic, tokens: Object.freeze(tokens)});
  }

  function generateAccentForKey(input, key) {
    const palette = input?.accents && input?.surfaces ? input : generateVisualizationPalette(input);
    const hash = stableHash(key);
    const base = palette.selection.oklch;
    const chromatic = base.C >= 0.018;
    const targetHue = base.h + ((hash % 241) - 120);
    const occupied = Object.values(palette.accents).map(accent => accent.hue);
    const hue = separatedHue(targetHue, occupied, chromatic);
    const chroma = chromatic ? Math.min(0.205, base.C * 0.76) : 0;
    const lightness = chromatic ? 0.66 + ((hash >>> 8) % 22) / 100 : 0.63 + ((hash >>> 8) % 29) / 100;
    const plot = palette.surfaces.plot;
    const stroke = makeAccent(lightness, chroma, hue, plot);
    const start = makeAccent(Math.max(0.48, stroke.L - 0.095), stroke.C, hue, plot);
    const middle = makeAccent(stroke.L + 0.045, stroke.C, hue, plot);
    const end = makeAccent(Math.min(0.93, stroke.L + 0.13), stroke.C * 0.90, hue, plot);
    const glow = makeAccent(Math.min(0.90, stroke.L + 0.105), stroke.C * 0.88, hue, plot);
    return Object.freeze({hue, chroma: stroke.C, color: stroke.hex, start: start.hex, middle: middle.hex,
      end: end.hex, glow: glow.hex, area: stroke.hex});
  }

  function applyVisualizationPalette(root, input) {
    if (!root?.style) return generateVisualizationPalette(input);
    const palette = generateVisualizationPalette(input);
    for (const [name, value] of Object.entries(palette.tokens)) root.style.setProperty(name, value);
    const meta = root.ownerDocument?.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', palette.selection.hex);
    const output = root.ownerDocument?.getElementById('themeColorValue');
    if (output) output.textContent = palette.selection.hex.toUpperCase();
    return palette;
  }

  function storedSelection() {
    try { return normalizeThemeSelection(JSON.parse(globalThis.localStorage?.getItem('roggy-custom-color') || 'null')); }
    catch { return normalizeThemeSelection(DEFAULT_SELECTION); }
  }

  const api = Object.freeze({
    DEFAULT_SELECTION, SEMANTIC_HUES, normalizeThemeSelection, rgbToOklch,
    oklchToLinearRgb, gamutMapOklch, contrastRatio: ratio,
    generateVisualizationPalette, generateAccentForKey, applyVisualizationPalette
  });
  globalThis.LayneVisualizationTheme = api;

  // Classic synchronous bootstrap avoids a purple flash before module startup.
  if (globalThis.document?.documentElement) {
    try { applyVisualizationPalette(document.documentElement, storedSelection()); } catch { /* CSS fallbacks remain usable. */ }
  }
})();
