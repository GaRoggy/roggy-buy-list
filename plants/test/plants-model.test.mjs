import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMoisture, deriveAvailableWaterDepletion, interpolateColor, predictWateringTime, relativeTime } from '../../plants-model.mjs';

const now = Date.parse('2026-12-03T12:00:00Z');
const sensor = { availability: 'online' };
const calibration = { vwc_dry_percent: 15, vwc_wet_percent: 55, field_capacity_vwc_percent: 45 };
const target = { target_min: 30, target_max: 45 };
const reading = (value, extra = {}) => ({ raw_value: value, raw_unit: 'raw', available_water_depletion_percent: value, quality: 'valid', observed_at: new Date(now - 60_000).toISOString(), ...extra });

test('missing, uncalibrated, stale, and invalid readings stay neutral', () => {
  assert.equal(classifyMoisture({}).status, 'No sensor connected');
  assert.equal(classifyMoisture({ sensor, reading: reading(22), target, now }).status, 'Calibration required');
  assert.equal(classifyMoisture({ sensor, reading: reading(22, { observed_at: new Date(now - 25 * 3600000).toISOString() }), calibration, target, now }).status, 'Reading is stale');
  assert.equal(classifyMoisture({ sensor, reading: reading(22, { quality: 'invalid' }), calibration, target, now }).status, 'Check sensor data');
  assert.equal(classifyMoisture({ sensor: { availability: 'offline' }, reading: reading(22), calibration, target, now }).status, 'Sensor offline');
});

test('moisture status follows plant-specific depletion thresholds', () => {
  const status = value => classifyMoisture({ sensor, reading: reading(value), calibration, target, now }).status;
  assert.equal(status(0), 'Excessively wet');
  assert.equal(status(10), 'Healthy moisture');
  assert.equal(status(25), 'Beginning to dry');
  assert.equal(status(35), 'Approaching watering threshold');
  assert.equal(status(48), 'Watering recommended soon');
  assert.equal(status(60), 'Water required');
  assert.equal(status(80), 'Critically dry');
  const recently = classifyMoisture({ sensor, reading: reading(-1), calibration, target, lastWateredAt: new Date(now - 20 * 60000).toISOString(), now });
  assert.equal(recently.status, 'Recently watered');
});

test('calibrated VWC converts to available-water depletion, distinct from raw output', () => {
  const value = deriveAvailableWaterDepletion({ calibrated_vwc_percent: 30 }, calibration);
  assert.equal(value, 50);
  const state = classifyMoisture({ sensor, reading: reading(101, { available_water_depletion_percent: null, calibrated_vwc_percent: 30 }), calibration, target, now });
  assert.equal(state.value, 50);
  assert.match(state.detail, /30\.0% VWC/);
  assert.match(state.detail, /raw 101 raw/);
});

test('depletion color interpolates continuously between threshold stops', () => {
  const stops = [{ at: 0, color: '#000000' }, { at: 100, color: '#ffffff' }];
  assert.equal(interpolateColor(stops, 50), '#808080');
  const a = classifyMoisture({ sensor, reading: reading(30), calibration, target, now }).color;
  const b = classifyMoisture({ sensor, reading: reading(31), calibration, target, now }).color;
  assert.notEqual(a, b);
});

test('forecast needs three fresh readings spanning twelve hours and a rising trend', () => {
  const history = [
    { observed_at: new Date(now - 16 * 3600000).toISOString(), available_water_depletion_percent: 20 },
    { observed_at: new Date(now - 8 * 3600000).toISOString(), available_water_depletion_percent: 25 },
    { observed_at: new Date(now - 3600000).toISOString(), available_water_depletion_percent: 30 },
  ];
  assert.equal(predictWateringTime(history.slice(0, 2), 45, now), null);
  assert.ok(predictWateringTime(history, 45, now).hours > 0);
  assert.equal(predictWateringTime(history.map(item => ({ ...item, available_water_depletion_percent: 20 })), 45, now), null);
});

test('watering time text does not invent an event', () => {
  assert.equal(relativeTime(null, now), 'No watering logged');
  assert.equal(relativeTime(new Date(now - 2 * 3600000).toISOString(), now), '2 hrs ago');
});
