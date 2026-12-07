export const GRAPH_WINDOW_MS = 96 * 60 * 60 * 1000;

const adaptiveTheme = role => {
  const accent = `var(--chart-accent-${role},#cbd5e1)`;
  const area = `var(--chart-${role}-area,${accent})`;
  return Object.freeze({
    role,
    colors: Object.freeze([
      `var(--chart-${role}-gradient-start,${accent})`, `var(--chart-${role}-gradient-mid,${accent})`,
      `var(--chart-${role}-gradient-end,${accent})`, `var(--chart-${role}-glow,${accent})`
    ]),
    areaStops: Object.freeze([
      {offset: 0, color: area, opacity: 1}, {offset: 32, color: area, opacity: 0.58},
      {offset: 68, color: area, opacity: 0.24}, {offset: 100, color: area, opacity: 0}
    ]),
    areaOpacity: 0.30
  });
};

export const TIMESERIES_THEMES = Object.freeze({
  primary: adaptiveTheme('primary'), secondary: adaptiveTheme('secondary'), tertiary: adaptiveTheme('tertiary'),
  neutral: Object.freeze({colors: Object.freeze(['#7B8491', '#9CA3AF', '#CBD5E1', '#F1F5F9']), areaOpacity: 0.30})
});

export const DEFAULT_TIMESERIES_OPTIONS = Object.freeze({
  width: 480, height: 220, windowMs: GRAPH_WINDOW_MS, unit: '%',
  axisMode: 'adaptive', minimumRange: 28, axisPadding: 0.10, tickCount: 5,
  plot: Object.freeze({left: 46, right: 462, top: 30, bottom: 181}),
  gridOpacity: 0.10, lineWidth: 2.25, glowIntensity: 1, areaOpacity: 0.30, minimumAreaWidth: 16,
  thresholdColor: '#FB7185', thresholdOpacity: 0.78, thresholdLabel: 'Check line'
});

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fixed = value => Number(value).toFixed(3);
const bounded = (value, min, max) => Math.max(min, Math.min(max, value));
const safeId = value => String(value || 'graph').replace(/[^a-zA-Z0-9_-]/g, '-');

function niceStep(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const power = Math.floor(Math.log10(value));
  const magnitude = 10 ** power;
  const fraction = value / magnitude;
  const choices = [1, 2, 2.5, 5, 10];
  return (choices.find(item => item >= fraction) || 10) * magnitude;
}

export function adaptiveAxis(history = [], threshold = null, options = {}) {
  const minBound = Number.isFinite(options.min) ? options.min : 0;
  const maxBound = Number.isFinite(options.max) ? options.max : 100;
  const range = Math.max(1, maxBound - minBound);
  const fixedRange = options.axisRange;
  if (Array.isArray(fixedRange) && fixedRange.length === 2) {
    const min = bounded(Number(fixedRange[0]), minBound, maxBound);
    const max = bounded(Number(fixedRange[1]), min, maxBound);
    const step = niceStep((max - min) / Math.max(1, (options.tickCount || 5) - 1));
    return {min, max, step, ticks: makeTicks(min, max, step)};
  }
  if (options.axisMode === 'fixed') {
    const min = minBound, max = maxBound, step = niceStep(range / 4);
    return {min, max, step, ticks: makeTicks(min, max, step)};
  }

  const values = history.map(point => point?.value).filter(value => Number.isFinite(value) && value >= minBound && value <= maxBound);
  if (Number.isFinite(threshold) && threshold >= minBound && threshold <= maxBound) values.push(threshold);
  if (!values.length) {
    const min = minBound, max = maxBound, step = niceStep(range / 4);
    return {min, max, step, ticks: makeTicks(min, max, step)};
  }

  const low = Math.min(...values), high = Math.max(...values);
  const minimumRange = bounded(Number(options.minimumRange) || 28, 1, range);
  const padding = bounded(Number(options.axisPadding) || 0, 0, 0.5);
  const dataRange = high - low;
  const wantedRange = Math.min(range, Math.max(minimumRange, dataRange * (1 + padding * 2)));
  const center = (low + high) / 2;
  let paddedLow = center - wantedRange / 2;
  let paddedHigh = center + wantedRange / 2;
  if (paddedLow < minBound) { paddedHigh += minBound - paddedLow; paddedLow = minBound; }
  if (paddedHigh > maxBound) { paddedLow -= paddedHigh - maxBound; paddedHigh = maxBound; }
  paddedLow = bounded(paddedLow, minBound, maxBound);
  paddedHigh = bounded(paddedHigh, minBound, maxBound);

  const targetTicks = bounded(Number(options.tickCount) || 5, 4, 6);
  const step = niceStep((paddedHigh - paddedLow) / (targetTicks - 1));
  let min = Math.max(minBound, Math.floor(paddedLow / step) * step);
  let max = Math.min(maxBound, Math.ceil(paddedHigh / step) * step);
  if (max - min < Math.min(minimumRange, range)) {
    const needed = Math.min(minimumRange, range);
    if (min <= minBound) max = Math.min(maxBound, min + needed);
    else if (max >= maxBound) min = Math.max(minBound, max - needed);
    else { min = Math.max(minBound, center - needed / 2); max = Math.min(maxBound, center + needed / 2); }
  }
  return {min, max, step, ticks: makeTicks(min, max, step)};
}

function makeTicks(min, max, step) {
  if (!Number.isFinite(step) || step <= 0) return [min, max];
  const ticks = [];
  const first = Math.ceil((min - 1e-9) / step) * step;
  for (let value = first, count = 0; value <= max + 1e-8 && count < 8; value += step, count++) {
    ticks.push(Number(value.toFixed(6)));
  }
  if (!ticks.length || ticks[0] > min + step * 0.25) ticks.unshift(Number(min.toFixed(3)));
  if (ticks.at(-1) < max - step * 0.25) ticks.push(Number(max.toFixed(3)));
  return [...new Set(ticks)];
}

/* The cubic control points remain inside adjacent measured values. */
export function measuredCurve(points) {
  if (points.length < 2) return '';
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangents = points.map((_, i) => {
    const left = slopes[i - 1] ?? slopes[i], right = slopes[i] ?? left;
    if (!Number.isFinite(left) || !Number.isFinite(right) || left * right <= 0) return 0;
    return Math.sign(left) * Math.min(Math.abs(left), Math.abs(right));
  });
  return 'M' + points[0].map(fixed).join(' ') + points.slice(1).map(([x, y], i) => {
    const [fromX, fromY] = points[i], step = (x - fromX) / 3;
    return 'C' + [fromX + step, fromY + tangents[i] * step, x - step, y - tangents[i + 1] * step, x, y].map(fixed).join(' ');
  }).join('');
}

export function nearestMeasurement(view, timestamp) {
  const points = view?.history || [];
  if (!points.length || !Number.isFinite(timestamp)) return null;
  let low = 0, high = points.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (points[middle].at < timestamp) low = middle + 1;
    else high = middle;
  }
  if (low === 0) return points[0];
  if (low === points.length) return points.at(-1);
  const before = points[low - 1], after = points[low];
  return timestamp - before.at <= after.at - timestamp ? before : after;
}

export function formatTimeseriesTooltip(point, options = {}) {
  if (!point || !Number.isFinite(point.at) || !Number.isFinite(point.value)) return null;
  if (typeof options.tooltipFormatter === 'function') return options.tooltipFormatter(point, options);
  const valueFormatter = typeof options.formatValue === 'function'
    ? options.formatValue
    : value => Number(value).toLocaleString(undefined, {maximumFractionDigits: 3}) + (options.unit || '');
  const dateFormatter = options.dateFormatter || new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric'});
  const timeFormatter = options.timeFormatter || new Intl.DateTimeFormat(undefined, {hour: 'numeric', minute: '2-digit'});
  return {label: String(options.label || ''), value: String(valueFormatter(point.value, point)), date: dateFormatter.format(point.at), time: timeFormatter.format(point.at), at: point.at};
}

function measurementPath(segment, x, y) {
  return measuredCurve(segment.map(point => [x(point.at), y(point.value)]));
}

export function renderTimeseriesSvg(view, options = {}) {
  const config = {...DEFAULT_TIMESERIES_OPTIONS, ...options};
  const plot = {...DEFAULT_TIMESERIES_OPTIONS.plot, ...(options.plot || {})};
  const axis = adaptiveAxis(view.history, view.threshold, config);
  const key = safeId(config.key || view.id);
  const strokeId = 'soil-stroke-' + key, areaId = 'soil-area-' + key;
  const theme = config.theme && config.theme.colors ? config.theme : TIMESERIES_THEMES.primary;
  const colors = theme.colors;
  const accentRole = ['primary', 'secondary', 'tertiary'].includes(theme.role) ? theme.role : '';
  const x = timestamp => plot.left + bounded((timestamp - view.left) / config.windowMs, 0, 1) * (plot.right - plot.left);
  const y = value => plot.bottom - (bounded(value, axis.min, axis.max) - axis.min) / (axis.max - axis.min || 1) * (plot.bottom - plot.top);
  const format = typeof config.formatValue === 'function' ? config.formatValue : value => Number(value).toLocaleString(undefined, {maximumFractionDigits: 1}) + config.unit;
  const areaOpacity = bounded(Number.isFinite(Number(config.areaOpacity)) ? Number(config.areaOpacity) : (theme.areaOpacity ?? 0.30), 0, 0.5);
  const minimumAreaWidth = bounded(Number.isFinite(Number(config.minimumAreaWidth)) ? Number(config.minimumAreaWidth) : 16, 0, plot.right - plot.left);
  const glow = bounded(Number(config.glowIntensity) || 0, 0, 2);
  const lineWidth = bounded(Number(config.lineWidth) || 2.25, 1, 4);
  const gridOpacity = bounded(Number.isFinite(Number(config.gridOpacity)) ? Number(config.gridOpacity) : 0.10, 0, 0.3);
  const thresholdOpacity = bounded(Number.isFinite(Number(config.thresholdOpacity)) ? Number(config.thresholdOpacity) : 0.78, 0.25, 1);
  const thresholdColor = /^#[\da-f]{3,8}$/i.test(config.thresholdColor || '') ? config.thresholdColor : '#FB7185';
  const gridColor = /^#[\da-f]{3,8}$/i.test(config.gridColor || '') ? config.gridColor : '#A58BBF';
  const thresholds = Number.isFinite(view.threshold);
  const strokeStops = Array.isArray(config.strokeStops) && config.strokeStops.length
    ? config.strokeStops
    : colors.map((color, index) => ({offset: index * 100 / (colors.length - 1), color}));
  const areaStops = Array.isArray(config.areaStops)
    ? config.areaStops
    : Array.isArray(theme.areaStops) ? theme.areaStops
    : [{offset: 0, color: colors[2], opacity: 1}, {offset: 25, color: colors[1], opacity: 0.62},
      {offset: 50, color: colors[1], opacity: 0.32}, {offset: 75, color: colors[0], opacity: 0.12},
      {offset: 100, color: colors[0], opacity: 0}];
  const defs = '<defs>' +
    '<linearGradient id="' + strokeId + '" x1="0%" y1="0%" x2="100%" y2="0%">' +
    strokeStops.map(stop => {const color=esc(stop.color || colors[0]);return '<stop class="soil-stroke-stop" offset="' + bounded(Number(stop.offset) || 0, 0, 100) + '%" stop-color="' + color + '" style="stop-color:' + color + '"/>';}).join('') +
    '</linearGradient><linearGradient id="' + areaId + '" x1="0%" y1="0%" x2="0%" y2="100%">' +
    areaStops.map(stop => {const color=esc(stop.color || colors[0]);return '<stop class="soil-area-stop" offset="' + bounded(Number(stop.offset) || 0, 0, 100) + '%" stop-color="' + color + '" style="stop-color:' + color + '" stop-opacity="' + fixed(areaOpacity * bounded(Number(stop.opacity) || 0, 0, 1)) + '"/>';}).join('') +
    '</linearGradient></defs>';

  const thresholdY = thresholds ? y(view.threshold) : null;
  const band = thresholds && thresholdY < plot.bottom
    ? '<rect class="soil-slide-threshold-band" x="' + fixed(plot.left) + '" y="' + fixed(thresholdY) + '" width="' + fixed(plot.right - plot.left) + '" height="' + fixed(plot.bottom - thresholdY) + '"/>'
    : '';
  const areas = (view.segments || []).map(segment => {
    if (segment.length < 2) return '';
    const startX = x(segment[0].at), endX = x(segment.at(-1).at);
    if (endX - startX < minimumAreaWidth) return '';
    const path = measurementPath(segment, x, y);
    const firstX = fixed(startX), lastX = fixed(endX), baseY = fixed(plot.bottom);
    return '<path class="soil-slide-area" fill="url(#' + areaId + ')" d="' + path + 'L' + lastX + ' ' + baseY + 'L' + firstX + ' ' + baseY + 'Z"/>';
  }).join('');

  const hGrid = axis.ticks.map(value => {
    const yy = y(value), label = config.unit === '%' ? Number(value).toLocaleString(undefined, {maximumFractionDigits: 0}) + '%' : format(value);
    return '<line class="soil-slide-grid soil-slide-grid-horizontal" x1="' + plot.left + '" x2="' + plot.right + '" y1="' + fixed(yy) + '" y2="' + fixed(yy) + '"/>' +
      '<text class="soil-slide-axis-label" x="' + (plot.left - 9) + '" y="' + fixed(yy + 4) + '" text-anchor="end">' + esc(label) + '</text>';
  }).join('');
  const times = Array.from({length: 5}, (_, index) => {
    const xx = plot.left + (plot.right - plot.left) * index / 4;
    const label = ['4d ago', '3d ago', '2d ago', '1d ago', 'Now'][index];
    const anchor = index === 0 ? 'start' : index === 4 ? 'end' : 'middle';
    return '<line class="soil-slide-grid soil-slide-grid-vertical" x1="' + fixed(xx) + '" x2="' + fixed(xx) + '" y1="' + plot.top + '" y2="' + plot.bottom + '"/>' +
      '<text class="soil-slide-time-label soil-slide-time-' + index + '" x="' + fixed(xx) + '" y="' + (config.height - 8) + '" text-anchor="' + anchor + '">' + label + '</text>';
  }).join('');
  const threshold = thresholds
    ? '<line class="plant-moisture-threshold soil-slide-threshold" x1="' + plot.left + '" x2="' + plot.right + '" y1="' + fixed(thresholdY) + '" y2="' + fixed(thresholdY) + '"/>' +
      '<text class="soil-slide-threshold-label" x="' + (plot.right - 2) + '" y="' + fixed(bounded(thresholdY - 5, plot.top + 12, plot.bottom - 3)) + '" text-anchor="end">' + esc((config.thresholdLabel ? config.thresholdLabel + ' · ' : '') + format(view.threshold)) + '</text>'
    : '';
  const runs = (view.segments || []).map(segment => {
    if (segment.length < 2) return '';
    const d = measurementPath(segment, x, y);
    return '<path class="soil-slide-glow soil-slide-glow-outer" d="' + d + '" stroke="url(#' + strokeId + ')"/>' +
      '<path class="soil-slide-glow soil-slide-glow-middle" d="' + d + '" stroke="url(#' + strokeId + ')"/>' +
      '<path class="soil-slide-glow soil-slide-glow-inner" d="' + d + '" stroke="url(#' + strokeId + ')"/>' +
      '<path class="plant-moisture-trend soil-slide-trend" d="' + d + '" stroke="url(#' + strokeId + ')"/>';
  }).join('');
  const newest = view.history.at(-1);
  const singleton = (view.segments || []).filter(segment => segment.length === 1).map(segment => {
    const point = segment[0];
    if (point === newest) return '';
    return '<circle class="soil-slide-single-halo" cx="' + fixed(x(point.at)) + '" cy="' + fixed(y(point.value)) + '" r="5"/>' +
      '<circle class="soil-slide-single" cx="' + fixed(x(point.at)) + '" cy="' + fixed(y(point.value)) + '" r="2.6"/>';
  }).join('');
  const latest = newest
    ? '<circle class="soil-slide-latest-halo" cx="' + fixed(x(newest.at)) + '" cy="' + fixed(y(newest.value)) + '" r="7"/>' +
      '<circle class="plant-moisture-point soil-slide-end" cx="' + fixed(x(newest.at)) + '" cy="' + fixed(y(newest.value)) + '" r="3"/>'
    : '';
  const events = (view.moveEvents || []).map(at => '<circle class="plant-moisture-moved soil-slide-move" cx="' + fixed(x(at)) + '" cy="' + fixed(plot.bottom + 3) + '" r="2.6"><title>Probe moved</title></circle>').join('');
  const selection = '<g class="soil-slide-selection" hidden><line class="soil-slide-crosshair" x1="0" x2="0" y1="' + plot.top + '" y2="' + plot.bottom + '"/><circle class="soil-slide-selection-halo" cx="0" cy="0" r="7"/><circle class="soil-slide-selection-point" cx="0" cy="0" r="3.2"/></g>';
  const accessible = 'Soil moisture, past four days; ' + view.history.length + ' recorded reading' + (view.history.length === 1 ? '' : 's') +
    (view.incomplete ? '; data gaps shown' : '') + (thresholds ? '; ' + view.thresholdStatus + ' watering check line ' + format(view.threshold) : '') +
    ((view.moveEvents || []).length ? '; probe moved ' + view.moveEvents.length + ' time' + (view.moveEvents.length === 1 ? '' : 's') : '');
  const svgAccess = config.accessibleLabel
    ? ' role="img" aria-label="' + esc(config.accessibleLabel) + '"'
    : ' aria-hidden="true" focusable="false"';
  return '<svg class="plant-moisture-chart soil-slide-plot" viewBox="0 0 ' + config.width + ' ' + config.height + '" preserveAspectRatio="xMidYMid meet"' + svgAccess + (accentRole ? ' data-accent-role="' + accentRole + '"' : '') + ' style="--soil-line-width:' + lineWidth + 'px;--soil-glow-intensity:' + glow + ';--soil-grid-opacity:' + gridOpacity + ';--soil-grid-color:' + gridColor + ';--soil-threshold-color:' + thresholdColor + ';--soil-threshold-opacity:' + thresholdOpacity + '" data-axis-min="' + fixed(axis.min) + '" data-axis-max="' + fixed(axis.max) + '" data-plot-left="' + plot.left + '" data-plot-right="' + plot.right + '" data-plot-top="' + plot.top + '" data-plot-bottom="' + plot.bottom + '" data-window-ms="' + config.windowMs + '">' +
    defs + band + areas + hGrid + times + threshold + runs + singleton + latest + events + selection +
    '<title>' + esc(accessible) + '</title></svg>';
}
