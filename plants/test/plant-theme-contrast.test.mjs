import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const [plantsCss, stylesCss, indexHtml, serviceWorker] = await Promise.all([
  readFile(new URL('plants.css', root), 'utf8'),
  readFile(new URL('styles.css', root), 'utf8'),
  readFile(new URL('index.html', root), 'utf8'),
  readFile(new URL('sw.js', root), 'utf8'),
]);

function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...plantsCss.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'g'))];
  assert.ok(matches.length, `Missing CSS rule for ${selector}`);
  return matches.at(-1)[1];
}

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16) / 255);
  const linear = channels.map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test('plant detail text and panels use paired light/dark theme tokens', () => {
  const dialog = rule('.plant-detail-dialog');
  assert.match(dialog, /--plant-surface:\s*var\(--surface2,#fff\)/);
  assert.match(dialog, /--plant-ink:\s*var\(--ink,#24143d\)/);
  assert.match(dialog, /--plant-muted:\s*var\(--muted,#756987\)/);

  assert.match(rule('.plant-detail-content'), /color:\s*var\(--plant-ink\)/);
  assert.match(rule('.plant-detail-body'), /color:\s*var\(--plant-ink\)/);
  for (const selector of [
    '.plant-detail-head', '.plant-detail-section', '.plant-fact',
    '.plant-condition-card', '.plant-target', '.plant-evidence', '.plant-empty',
  ]) {
    const declarations = rule(selector);
    assert.match(declarations, /background:[^;]*var\(--plant-surface\)/,
      `${selector} must use the mode-aware panel surface`);
  }
  for (const selector of ['.plant-detail-head', '.plant-fact', '.plant-condition-card',
    '.plant-target', '.plant-evidence', '.plant-empty']) {
    assert.match(rule(selector), /color:\s*var\(--plant-ink\)/,
      `${selector} must use the matching foreground`);
  }
});

test('plant text colors meet 4.5:1 contrast in both supported modes', () => {
  assert.match(stylesCss, /--ink:#24143d/);
  assert.match(stylesCss, /--muted:#756987/);
  assert.match(stylesCss, /--ink:#f4f4f7/);
  assert.match(stylesCss, /--muted:#a7a6b0/);
  assert.match(stylesCss, /--surface2:#211d29/);

  for (const [foreground, background, label] of [
    ['#24143d', '#ffffff', 'light primary'],
    ['#756987', '#ffffff', 'light secondary'],
    ['#f4f4f7', '#211d29', 'dark primary'],
    ['#a7a6b0', '#211d29', 'dark secondary'],
  ]) {
    assert.ok(contrast(foreground, background) >= 4.5, `${label} contrast is too low`);
  }
});

test('the installed PWA receives the corrected Plants stylesheet', () => {
  assert.match(indexHtml, /plants\.css\?v=3/);
  const cacheVersion = Number(serviceWorker.match(/const CACHE='roggy-lists-v(\d+)'/)?.[1]);
  assert.ok(cacheVersion >= 108, 'The service-worker cache cannot predate the corrected stylesheet.');
  assert.match(serviceWorker, /plants\.css\?v=3/);
});
