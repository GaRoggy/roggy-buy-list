export type CameraJson = Record<string, unknown>;

export function cameraGroupSceneSignature(groupKey: string): string | null {
  const match = /^front_door:scene:([0-9a-f]{16})$/i.exec(groupKey);
  return match ? match[1].toLowerCase() : null;
}

export function eligibleCameraGroupMembers(images: CameraJson[], events: CameraJson[]) {
  const eventById = new Map(events
    .filter((row) => typeof row.id === 'string')
    .map((row) => [String(row.id), row]));
  const protectedActivityIds = new Set(images
    .filter((row) => eventById.get(String(row.camera_event_record_id))?.publication_status === 'verified_human')
    .map((row) => String(row.activity_event_id)));
  const eligibleImages = images.filter((row) => {
    const event = eventById.get(String(row.camera_event_record_id));
    return !protectedActivityIds.has(String(row.activity_event_id)) &&
      (event?.publication_status === 'diagnostic' || event?.publication_status === 'false_positive');
  });
  const activityEventIds = [...new Set(eligibleImages.map((row) => String(row.activity_event_id)))];
  const cameraEventRecordIds = [...new Set(eligibleImages.map((row) => String(row.camera_event_record_id)))];
  const eligibleEvents = cameraEventRecordIds.map((id) => eventById.get(id)!).filter(Boolean);
  return {
    images: eligibleImages,
    activityEventIds,
    cameraEventRecordIds,
    events: eligibleEvents,
  };
}

export function hasVerifiedCameraPerson(
  analysis: CameraJson,
  snapshotName: string,
  capturedAt: string,
): boolean {
  if (analysis.person_verified !== true) return false;
  const evidence = analysis.detection_evidence;
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return false;
  const item = evidence as CameraJson;
  if (item.verified !== true || item.detector_id !== 'ssd-mobilenetv1-12'
      || item.frame_id !== snapshotName) return false;
  const frameTime = typeof item.frame_timestamp === 'string' ? Date.parse(item.frame_timestamp) : NaN;
  const eventTime = Date.parse(capturedAt);
  if (!Number.isFinite(frameTime) || !Number.isFinite(eventTime)
      || Math.abs(frameTime - eventTime) > 1000) return false;
  const supporting = item.supporting_frames;
  const method = item.verification_method;
  if (typeof supporting !== 'number' || !Number.isInteger(supporting)) return false;
  if (!Array.isArray(item.boxes)) return false;
  return item.boxes.slice(0, 8).some((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const boxItem = value as CameraJson;
    if (boxItem.class !== 'person' || typeof boxItem.confidence !== 'number'
        || !Number.isFinite(boxItem.confidence) || boxItem.confidence < 0.35
        || !Array.isArray(boxItem.box) || boxItem.box.length !== 4
        || !boxItem.box.every((coordinate) => typeof coordinate === 'number'
          && Number.isFinite(coordinate) && coordinate >= 0 && coordinate <= 1)) return false;
    const [left, top, right, bottom] = boxItem.box as number[];
    if (right <= left || bottom <= top) return false;
    return (method === 'temporal_2_of_3' && supporting >= 2)
      || (method === 'high_confidence_single' && supporting >= 1 && boxItem.confidence >= 0.93);
  });
}

export function hasSupportedCameraHumanPresence(
  analysis: CameraJson,
  snapshotName: string,
  capturedAt: string,
): boolean {
  if (analysis.human_presence_status !== 'supported'
      || analysis.human_presence_verified !== true) return false;
  const support = analysis.human_presence_evidence;
  if (!support || typeof support !== 'object' || Array.isArray(support)) return false;
  const evidence = support as CameraJson;
  if (evidence.supported !== true) return false;
  const mode = evidence.support_mode;
  if (mode === 'ha_person_sensor_plus_vision_model') {
    const observed = typeof evidence.ha_person_sensor_observed_at === 'string'
      ? Date.parse(evidence.ha_person_sensor_observed_at) : NaN;
    const event = Date.parse(capturedAt);
    return evidence.ha_person_sensor_active === true
      && analysis.trigger === 'person_detected'
      && analysis.person_detected === true
      && Number.isFinite(observed) && Number.isFinite(event)
      && Math.abs(event - observed) <= 60_000;
  }
  if (![
    'ha_person_sensor_plus_local_detector',
    'local_detector_temporal_plus_scene_change',
    'local_detector_temporal_outside_reviewed_background',
  ].includes(String(mode))) return false;
  const negative = evidence.negative_background_match;
  if (negative && typeof negative === 'object' && !Array.isArray(negative)) {
    const match = negative as CameraJson;
    if (typeof match.gray_correlation === 'number' && match.gray_correlation >= 0.94
        && typeof match.edge_correlation === 'number' && match.edge_correlation >= 0.80) return false;
  }
  return hasVerifiedCameraPerson(analysis, snapshotName, capturedAt);
}
