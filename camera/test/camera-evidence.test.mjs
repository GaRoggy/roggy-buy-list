import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { cameraGroupSceneSignature, eligibleCameraGroupMembers, hasVerifiedCameraPerson, hasSupportedCameraHumanPresence } from '../../supabase/functions/push-notifications/camera-evidence.ts';

const source = await readFile(new URL('../../front-door-evidence.js', import.meta.url), 'utf8');
const context = { module: { exports: {} }, Date, Number, Array };
vm.runInNewContext(source, context);
const { hasVerifiedPerson, hasSupportedHumanPresence, shouldIncludeLocalEvent } = context.module.exports;

const file = 'front_door_20261123_230000_000000.jpg';
const stamp = '2026-11-24T05:00:00.000Z';
const valid = {
  camera_id: 'front_door',
  person_verified: true,
  human_presence_status: 'supported',
  human_presence_verified: true,
  human_presence_evidence: { supported: true, support_mode: 'local_detector_temporal_plus_scene_change' },
  detection_evidence: {
    verified: true,
    detector_id: 'ssd-mobilenetv1-12',
    frame_id: file,
    frame_timestamp: stamp,
    verification_method: 'temporal_2_of_3',
    supporting_frames: 2,
    boxes: [{ class: 'person', confidence: 0.72, box: [0.2, 0.1, 0.65, 0.95] }],
  },
};

test('accepts frame-bound temporally verified person evidence', () => {
  assert.equal(hasVerifiedPerson(valid, file, stamp), true);
  assert.equal(hasSupportedHumanPresence(valid, file, stamp), true);
  assert.equal(hasVerifiedCameraPerson(valid, file, stamp), true);
  assert.equal(shouldIncludeLocalEvent('camera.person_event', valid, file, stamp), true);
  assert.equal(shouldIncludeLocalEvent('camera.frame_captured', { ...valid, person_verified: false }, file, stamp), true);
  assert.equal(shouldIncludeLocalEvent('camera.frame_analyzed', { ...valid, person_verified: false }, file, stamp), true);
});

test('does not publish an unverified detector candidate or stale Home Assistant signal', () => {
  assert.equal(shouldIncludeLocalEvent('camera.person_event', { ...valid, human_presence_status: 'potential' }, file, stamp), false);
  assert.equal(shouldIncludeLocalEvent('camera.person_event', {
    ...valid, trigger: 'person_detected', human_presence_evidence: {
      supported: true, support_mode: 'ha_person_sensor_plus_vision_model',
      ha_person_sensor_active: true, ha_person_sensor_observed_at: '2026-11-24T04:55:00.000Z',
    },
  }, file, stamp), false);
  assert.equal(hasSupportedHumanPresence({ ...valid, human_presence_verified: false }, file, stamp), false);
});

test('server shelf gate requires supported presence and frame-bound detector evidence', () => {
  assert.equal(hasSupportedCameraHumanPresence(valid, file, stamp), true);
  assert.equal(hasSupportedCameraHumanPresence({ ...valid, human_presence_status: 'potential' }, file, stamp), false);
  assert.equal(hasSupportedCameraHumanPresence({
    ...valid,
    trigger: 'person_detected', person_detected: true,
    human_presence_evidence: { supported: true, support_mode: 'ha_person_sensor_plus_vision_model',
      ha_person_sensor_active: true, ha_person_sensor_observed_at: '2026-11-24T04:55:00.000Z' },
  }, file, stamp), false);
});

test('grouped false feedback excludes verified human events and their whole visits', () => {
  const images = [
    { image_id: 'image-false', activity_event_id: 'visit-mixed', camera_event_record_id: 'event-false' },
    { image_id: 'image-human', activity_event_id: 'visit-mixed', camera_event_record_id: 'event-human' },
    { image_id: 'image-diagnostic', activity_event_id: 'visit-false', camera_event_record_id: 'event-diagnostic' },
  ];
  const events = [
    { id: 'event-false', publication_status: 'diagnostic' },
    { id: 'event-human', publication_status: 'verified_human' },
    { id: 'event-diagnostic', publication_status: 'false_positive' },
  ];
  const members = eligibleCameraGroupMembers(images, events);
  assert.deepEqual(members.images.map((row) => row.image_id), ['image-diagnostic']);
  assert.deepEqual(members.activityEventIds, ['visit-false']);
  assert.deepEqual(members.cameraEventRecordIds, ['event-diagnostic']);
  assert.deepEqual(members.events.map((row) => row.id), ['event-diagnostic']);
});

test('visual review groups resolve by scene fingerprint across classifier labels', () => {
  assert.equal(cameraGroupSceneSignature('front_door:scene:0e06060707070707'), '0e06060707070707');
  assert.equal(cameraGroupSceneSignature('front_door:scene:0E06060707070707'), '0e06060707070707');
  assert.equal(cameraGroupSceneSignature('front_door:vision_candidate:0e06'), null);
  assert.equal(cameraGroupSceneSignature('front_door:scene:not-a-fingerprint'), null);
});

test('rejects motion-only, manual, and analysis-error events', () => {
  assert.equal(shouldIncludeLocalEvent('camera.motion_detected', valid, file, stamp), false);
  assert.equal(shouldIncludeLocalEvent('camera.analysis_completed', valid, file, stamp), false);
  assert.equal(shouldIncludeLocalEvent('camera.frame_captured', valid, 'front_door_invalid.jpg', stamp), false);
  assert.equal(shouldIncludeLocalEvent('camera.frame_analyzed', { ...valid, camera_id: 'garage' }, file, stamp), false);
  assert.equal(shouldIncludeLocalEvent('camera.frame_captured', valid, file, 'not-a-timestamp'), false);
  assert.equal(hasVerifiedPerson({ ...valid, person_verified: false }, file, stamp), false);
  assert.equal(hasVerifiedPerson({ ...valid, detection_evidence: { ...valid.detection_evidence, verified: false } }, file, stamp), false);
});

test('rejects evidence when the image or timestamp does not match', () => {
  assert.equal(hasVerifiedPerson(valid, 'front_door_other.jpg', stamp), false);
  assert.equal(hasVerifiedPerson(valid, file, '2026-11-24T05:00:02.000Z'), false);
  assert.equal(hasVerifiedCameraPerson(valid, 'front_door_other.jpg', stamp), false);
  assert.equal(hasVerifiedCameraPerson(valid, file, '2026-11-24T05:00:02.000Z'), false);
});

test('rejects non-person, weak, malformed, or unverified boxes', () => {
  for (const box of [
    { class: 'cat', confidence: 0.99, box: [0.1, 0.1, 0.9, 0.9] },
    { class: 'person', confidence: 0.2, box: [0.1, 0.1, 0.9, 0.9] },
    { class: 'person', confidence: 0.9, box: [0.1, 0.1, 1.4, 0.9] },
    { class: 'person', confidence: 0.9, box: [0.3, 0.2, 0.2, 0.9] },
  ]) {
    const value = { ...valid, detection_evidence: { ...valid.detection_evidence, boxes: [box] } };
    assert.equal(hasVerifiedPerson(value, file, stamp), false);
  }
  const unverified = { ...valid, detection_evidence: {
    ...valid.detection_evidence, verification_method: 'single_medium', supporting_frames: 1,
  } };
  assert.equal(hasVerifiedPerson(unverified, file, stamp), false);
});

test('accepts a very high single-frame person score only at the higher threshold', () => {
  const value = { ...valid, detection_evidence: {
    ...valid.detection_evidence,
    verification_method: 'high_confidence_single',
    supporting_frames: 1,
    boxes: [{ class: 'person', confidence: 0.94, box: [0.2, 0.1, 0.65, 0.95] }],
  } };
  assert.equal(hasVerifiedPerson(value, file, stamp), true);
});
