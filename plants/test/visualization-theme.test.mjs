import assert from 'node:assert/strict';
import test from 'node:test';

await import('../../visualization-theme.js');
const theme = globalThis.LayneVisualizationTheme;
const hexPattern = /^#[\da-f]{6}$/i;
const tokenHexes = palette => Object.entries(palette.tokens).filter(([, value]) => String(value).startsWith('#'));
const hueDistance = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test('OKLCH conversion round-trips familiar sRGB colors and maps out-of-gamut chroma', () => {
  const red = theme.rgbToOklch([1, 0, 0]);
  assert.ok(Math.abs(red.L - 0.628) < 0.003);
  assert.ok(Math.abs(red.C - 0.258) < 0.004);
  assert.ok(Math.abs(red.h - 29.2) < 0.8);
  const mapped = theme.gamutMapOklch(0.72, 0.5, 72);
  assert.ok(mapped.inGamut);
  assert.ok(mapped.C < 0.5);
  assert.ok(Math.abs(mapped.h - 72) < 1e-9);
  assert.match(mapped.hex, hexPattern);
});

test('legacy wheel hue/saturation preferences stay valid and brightness extends the same shape', () => {
  const legacy = theme.normalizeThemeSelection({h: 359, s: 0.8});
  assert.equal(legacy.h, 359);
  assert.equal(legacy.s, 0.8);
  assert.equal(legacy.v, 1);
  const dark = theme.normalizeThemeSelection({h: 359, s: 0.8, v: 0});
  assert.equal(dark.hex, '#000000');
  assert.equal(theme.normalizeThemeSelection('#fff').hex, '#ffffff');
  assert.equal(theme.normalizeThemeSelection({r: 0, g: 255, b: 0}).hex, '#00ff00');
  assert.equal(theme.normalizeThemeSelection({space: 'hsl', h: 240, s: 100, l: 50}).hex, '#0000ff');
  assert.equal(theme.normalizeThemeSelection(null).hex, theme.normalizeThemeSelection({h: 270, s: 0.72, v: 1}).hex);
});

test('all integer hues across low through maximum chroma and lightness generate finite in-gamut palettes', () => {
  const saturations = [0, 0.025, 0.2, 0.55, 1];
  const values = [0, 0.08, 0.28, 0.65, 1];
  for (let h = 0; h < 360; h++) {
    for (const s of saturations) for (const v of values) {
      const palette = theme.generateVisualizationPalette({h, s, v});
      assert.ok(Number.isFinite(palette.selection.oklch.L), `invalid L at ${h}/${s}/${v}`);
      assert.ok(Number.isFinite(palette.selection.oklch.C), `invalid C at ${h}/${s}/${v}`);
      for (const [name, color] of tokenHexes(palette)) assert.match(color, hexPattern, `${name} at ${h}/${s}/${v}`);
      assert.ok(palette.accents.primary.color !== palette.accents.secondary.color);
      assert.ok(palette.accents.secondary.color !== palette.accents.tertiary.color);
      assert.ok(theme.contrastRatio(palette.text.primary, palette.surfaces.highlight) >= 4.5);
      assert.ok(theme.contrastRatio(palette.text.secondary, palette.surfaces.highlight) >= 4.5);
      assert.ok(theme.contrastRatio(palette.text.muted, palette.surfaces.highlight) >= 4.5);
      assert.ok(theme.contrastRatio(palette.text.axis, palette.surfaces.plot) >= 4.5);
      for (const role of ['primary', 'secondary', 'tertiary']) {
        assert.ok(theme.contrastRatio(palette.accents[role].color, palette.surfaces.plot) >= 3);
      }
      for (const color of Object.values(palette.semantic)) assert.ok(theme.contrastRatio(color, palette.surfaces.plot) >= 3);
      assert.ok(theme.rgbToOklch(theme.normalizeThemeSelection(palette.surfaces.card).rgb).L >= 0.17);
      assert.ok(theme.rgbToOklch(theme.normalizeThemeSelection(palette.surfaces.highlight).rgb).L <= 0.34);
      assert.doesNotMatch(JSON.stringify(palette), /NaN|undefined|null/);
    }
  }
});

test('explicit OKLCH samples are gamut mapped across extreme lightness and chroma', () => {
  for (let h = 0; h < 360; h++) {
    for (const L of [0.01, 0.12, 0.28, 0.5, 0.76, 0.94, 1]) {
      for (const C of [0, 0.01, 0.08, 0.24, 0.48]) {
        const palette = theme.generateVisualizationPalette({space: 'oklch', L, C, h});
        for (const [name, color] of tokenHexes(palette)) assert.match(color, hexPattern, `${name} at ${h}/${L}/${C}`);
      }
    }
  }
});

test('white, black, gray, invalid input, wraparound and repeated selections are stable', () => {
  for (const [name, input] of [['white', '#ffffff'], ['black', '#000000'], ['gray', '#808080'], ['bad', 'not a color']]) {
    const palette = theme.generateVisualizationPalette(input);
    assert.equal(JSON.stringify(palette), JSON.stringify(theme.generateVisualizationPalette(input)), `${name} must be deterministic`);
    for (const [, color] of tokenHexes(palette)) assert.match(color, hexPattern);
  }
  assert.equal(
    JSON.stringify(theme.generateVisualizationPalette({h: -1, s: 0.9, v: 1}).accents),
    JSON.stringify(theme.generateVisualizationPalette({h: 359, s: 0.9, v: 1}).accents)
  );
  const white = theme.generateVisualizationPalette('#ffffff');
  const black = theme.generateVisualizationPalette('#000000');
  assert.equal(white.selection.s, 0);
  assert.equal(black.selection.v, 0);
  assert.equal(black.accents.primary.chroma, 0);
  assert.notEqual(black.accents.primary.color, black.accents.secondary.color);
});

test('semantic state colors stay fixed while red, yellow and green graph accents avoid collisions', () => {
  const semantic = {red: 5, yellow: 50, green: 145};
  for (const h of [0, 50, 145]) {
    const palette = theme.generateVisualizationPalette({h, s: 1, v: 1});
    assert.deepEqual(palette.semantic, {
      healthy: '#22c55e', caution: '#fbbf24', watering: '#fb7185',
      offline: '#9ca3af', error: '#ef4444', success: '#22c55e', warning: '#f59e0b'
    });
    for (const accent of Object.values(palette.accents)) {
      assert.ok(Math.min(...Object.values(semantic).map(colorHue => hueDistance(accent.hue, colorHue))) >= 18);
    }
  }
});

test('additional graph accents are stable by identity and remain restrained for neutral themes', () => {
  const chromatic = theme.generateVisualizationPalette({h: 212, s: 0.86, v: 0.82});
  const first = theme.generateAccentForKey(chromatic, 'cpu-utilization');
  assert.deepEqual(first, theme.generateAccentForKey(chromatic, 'cpu-utilization'));
  assert.notEqual(first.color, theme.generateAccentForKey(chromatic, 'humidity-history').color);
  assert.ok(hueDistance(first.hue, 50) >= 18);
  assert.ok(hueDistance(first.hue, 145) >= 18);
  assert.ok(theme.contrastRatio(first.color, chromatic.surfaces.plot) >= 3);

  const neutral = theme.generateVisualizationPalette('#808080');
  const neutralAccent = theme.generateAccentForKey(neutral, 'storage-history');
  assert.equal(neutralAccent.chroma, 0);
  assert.ok(theme.contrastRatio(neutralAccent.color, neutral.surfaces.plot) >= 3);
});

test('palette update API applies tokens on the existing root without needing graph data', () => {
  const values = new Map();
  const root = {style: {setProperty: (name, value) => values.set(name, value)}, dataset: {theme: 'blue'}, ownerDocument: {querySelector: () => null, getElementById: () => null}};
  const result = theme.applyVisualizationPalette(root, {h: 180, s: 0.8, v: 0.7});
  assert.equal(root.dataset.theme, 'blue');
  assert.ok(Math.abs(Number(values.get('--theme-hue')) - result.selection.oklch.h) < 1e-10);
  assert.equal(values.get('--chart-accent-primary'), result.accents.primary.color);
  assert.equal(values.get('--chart-accent-tertiary'), result.accents.tertiary.color);
  assert.equal(values.get('--theme-base-color'), result.selection.hex);
  assert.match(values.get('--surface-border'), /^rgba\(/);
});
