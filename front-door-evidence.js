(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FrontDoorEvidence = api;
})(globalThis, function () {
  function hasVerifiedPerson(analysis, snapshotName, capturedAt) {
    if (!analysis || analysis.person_verified !== true) return false;
    const evidence = analysis.detection_evidence;
    if (!evidence || typeof evidence !== "object" || evidence.verified !== true
        || evidence.detector_id !== "ssd-mobilenetv1-12" || evidence.frame_id !== snapshotName) return false;
    const frameTime = Date.parse(evidence.frame_timestamp || ""), eventTime = Date.parse(capturedAt || "");
    if (!Number.isFinite(frameTime) || !Number.isFinite(eventTime) || Math.abs(frameTime - eventTime) > 1000) return false;
    const supporting = Number(evidence.supporting_frames), method = evidence.verification_method;
    if (!Number.isInteger(supporting) || !Array.isArray(evidence.boxes)) return false;
    return evidence.boxes.slice(0, 8).some(item => {
      if (!item || item.class !== "person" || !Number.isFinite(item.confidence) || item.confidence < 0.35) return false;
      if (!Array.isArray(item.box) || item.box.length !== 4 || !item.box.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return false;
      const [left, top, right, bottom] = item.box;
      if (right <= left || bottom <= top) return false;
      return (method === "temporal_2_of_3" && supporting >= 2)
        || (method === "high_confidence_single" && supporting >= 1 && item.confidence >= 0.93);
    });
  }

  function hasSupportedHumanPresence(analysis, snapshotName, capturedAt) {
    if (!analysis || analysis.human_presence_status !== "supported" || analysis.human_presence_verified !== true) return false;
    const support = analysis.human_presence_evidence;
    if (!support || support.supported !== true) return false;
    if (support.support_mode === "ha_person_sensor_plus_vision_model") {
      const observed = Date.parse(support.ha_person_sensor_observed_at || ""), captured = Date.parse(capturedAt || "");
      return support.ha_person_sensor_active === true && analysis.trigger === "person_detected"
        && analysis.person_detected === true && Number.isFinite(observed) && Number.isFinite(captured)
        && Math.abs(observed - captured) <= 60000;
    }
    return ["ha_person_sensor_plus_local_detector", "local_detector_temporal_plus_scene_change",
      "local_detector_temporal_outside_reviewed_background"].includes(support.support_mode)
      && hasVerifiedPerson(analysis, snapshotName, capturedAt);
  }

  function shouldIncludeLocalEvent(eventType, data, snapshotName, capturedAt) {
    if (!/^front_door_[0-9_-]+\.jpg$/.test(String(snapshotName || ""))) return false;
    if (!Number.isFinite(Date.parse(capturedAt || ""))) return false;
    if (!data || data.camera_id !== "front_door") return false;
    if (eventType === "camera.person_event") return hasSupportedHumanPresence(data, snapshotName, capturedAt);
    return eventType === "camera.frame_captured" || eventType === "camera.frame_analyzed";
  }

  return { hasVerifiedPerson, hasSupportedHumanPresence, shouldIncludeLocalEvent };
});
