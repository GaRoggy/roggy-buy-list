import webpush from 'npm:web-push@3.6.7';
import { cameraGroupSceneSignature, eligibleCameraGroupMembers, hasSupportedCameraHumanPresence } from './camera-evidence.ts';

type Json = Record<string, unknown>;
type User = { id: string };
type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  failure_count: number;
  last_success_at?: string | null;
  updated_at?: string | null;
};

class PushError extends Error {
  code: string;
  status: number;
  operation: string | null;
  cause: string | null;
  retryable: boolean;
  details: Record<string, unknown>;
  constructor(code: string, status = 500, options: {
    message?: string; operation?: string; cause?: unknown; retryable?: boolean;
    details?: Record<string, unknown>;
  } = {}) {
    super(options.message || code.replaceAll('_', ' ').toLowerCase());
    this.code = code; this.status = status; this.operation = options.operation || null;
    this.cause = bounded(options.cause, 512);
    this.retryable = options.retryable ?? (status === 408 || status === 429 || status >= 500);
    this.details = options.details || {};
  }
  toJSON(requestId: string | null = null) {
    return { error_code: this.code, code: this.code, subsystem: 'push_notifications', operation: this.operation,
      message: this.message, cause: this.cause, status_code: this.status, target: null,
      retryable: this.retryable, timestamp: new Date().toISOString(), correlation_id: requestId,
      details: this.details };
  }
}
function bounded(value: unknown, limit = 1024): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length <= limit ? text : `${text.slice(0, limit - 14).trimEnd()}… [truncated]`;
}

const PROJECT_ORIGIN = 'https://garoggy.github.io';
const ALLOWED_HEADERS = 'authorization, apikey, content-type, x-client-info, x-supabase-api-version';
const json = (body: Json, status = 200, origin = PROJECT_ORIGIN) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'access-control-allow-origin': origin,
    'access-control-allow-headers': ALLOWED_HEADERS,
    'access-control-allow-methods': 'POST, OPTIONS',
    vary: 'Origin',
  },
});

function env(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new PushError(`MISSING_${name}`, 503);
  return value;
}

function pushConfiguration(): { subject: string; publicKey: string; privateKey: string } {
  try {
    const subject = env('VAPID_SUBJECT');
    const publicKey = env('VAPID_PUBLIC_KEY');
    const privateKey = env('VAPID_PRIVATE_KEY');
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return { subject, publicKey, privateKey };
  } catch (error) {
    const missing = error instanceof PushError && error.code.startsWith('MISSING_VAPID_');
    throw new PushError(missing ? 'PUSH_CONFIGURATION_MISSING' : 'PUSH_CONFIGURATION_INVALID', 503, {
      operation: 'push.config',
      cause: error instanceof Error ? error.name : 'ConfigurationError',
      retryable: false,
    });
  }
}

function safeProviderBody(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  return bounded(String(value)
    .replace(/https?:\/\/\S+/gi, '[url redacted]')
    .replace(/(authorization|token|secret|private[_ -]?key)\s*[:=]\s*[^,\s]+/gi, '$1=[redacted]'));
}

function providerStatusCode(error: unknown): number {
  const candidate = error as { statusCode?: unknown; status?: unknown };
  const status = Number(candidate?.statusCode ?? candidate?.status ?? 0);
  return Number.isInteger(status) ? status : 0;
}

function providerError(error: unknown, subscription: PushSubscriptionRow): PushError {
  const status = providerStatusCode(error);
  const name = error instanceof Error ? error.name : 'ProviderError';
  const body = safeProviderBody((error as { body?: unknown })?.body);
  const details = {
    provider_status: status || null,
    provider_body: body,
    exception_type: name,
    subscription_endpoint: safeEndpointLog(subscription.endpoint),
  };
  if (status === 404 || status === 410) return new PushError('PUSH_SUBSCRIPTION_EXPIRED', 410, {
    message: 'The push provider rejected this subscription as expired.', operation: 'push.send',
    cause: `${name}${status ? ` (${status})` : ''}`, retryable: false, details,
  });
  if (status === 401 || status === 403) return new PushError('PUSH_AUTH_REJECTED', 502, {
    message: 'The push provider rejected Layne authentication credentials.', operation: 'push.send',
    cause: `${name}${status ? ` (${status})` : ''}`, retryable: false, details,
  });
  if (status === 400 || status === 422) return new PushError('PUSH_SUBSCRIPTION_INVALID', 502, {
    message: 'The push provider rejected this subscription as invalid.', operation: 'push.send',
    cause: `${name}${status ? ` (${status})` : ''}`, retryable: false, details,
  });
  if (name === 'TimeoutError' || name === 'AbortError') return new PushError('PUSH_PROVIDER_TIMEOUT', 504, {
    message: 'The push provider timed out before accepting the notification.', operation: 'push.send',
    cause: name, retryable: true, details,
  });
  return new PushError('PUSH_PROVIDER_ERROR', 502, {
    message: 'The push provider rejected the notification.', operation: 'push.send',
    cause: `${name}${status ? ` (${status})` : ''}`, retryable: status >= 500 || status === 0, details,
  });
}

function groupedKey(groupedName: string, legacyName: string): string {
  const grouped = Deno.env.get(groupedName)?.trim();
  if (grouped) {
    try {
      const parsed = JSON.parse(grouped);
      if (typeof parsed.default === 'string' && parsed.default) return parsed.default;
    } catch {}
  }
  return env(legacyName);
}

function supabaseUrl(): string { return env('SUPABASE_URL').replace(/\/$/, ''); }
function publicKey(): string {
  return groupedKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
}

function databaseHeaders(): Record<string, string> {
  const grouped = Deno.env.get('SUPABASE_SECRET_KEYS')?.trim();
  if (grouped) {
    try {
      const parsed = JSON.parse(grouped);
      if (typeof parsed.default === 'string' && parsed.default) {
        return { apikey: parsed.default, 'content-type': 'application/json' };
      }
    } catch {}
  }
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY');
  return { apikey: legacy, authorization: `Bearer ${legacy}`, 'content-type': 'application/json' };
}

function originFor(req: Request): string {
  const origin = req.headers.get('origin') || PROJECT_ORIGIN;
  if (origin !== PROJECT_ORIGIN) throw new PushError('ORIGIN_NOT_ALLOWED', 403);
  return origin;
}

async function readBody(req: Request): Promise<Json> {
  const raw = await req.text();
  if (raw.length > 32768) throw new PushError('REQUEST_TOO_LARGE', 413);
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return body as Json;
  } catch {
    throw new PushError('INVALID_JSON', 400);
  }
}

async function authenticatedUser(req: Request): Promise<User> {
  const authorization = req.headers.get('authorization') || '';
  const token = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!token || token.length > 4096) throw new PushError('AUTHENTICATION_REQUIRED', 401);
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      signal: AbortSignal.timeout(10000),
      headers: { apikey: publicKey(), authorization: `Bearer ${token}` },
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new PushError(timeout ? 'AUTHENTICATION_TIMEOUT' : 'AUTHENTICATION_UNAVAILABLE', timeout ? 504 : 503, {
      operation: 'auth.user', cause: error instanceof Error ? error.name : 'FetchError', retryable: true,
    });
  }
  if (!response.ok) throw new PushError('AUTHENTICATION_REQUIRED', 401, {
    operation: 'auth.user', retryable: false, cause: bounded(await response.text().catch(() => ''), 512),
  });
  const user = await response.json().catch(() => null);
  if (!user || typeof user.id !== 'string') throw new PushError('AUTHENTICATION_REQUIRED', 401);
  return { id: user.id };
}

async function db(path: string, options: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
      ...options,
      signal: options.signal || AbortSignal.timeout(15000),
      headers: {
        ...databaseHeaders(),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new PushError(timeout ? 'DATABASE_TIMEOUT' : 'DATABASE_UNAVAILABLE', timeout ? 504 : 503, {
      operation: 'supabase.rest', cause: error instanceof Error ? error.name : 'FetchError', retryable: true,
    });
  }
  if (!response.ok) throw new PushError(`DATABASE_HTTP_${response.status}`, response.status >= 500 ? 503 : 400, {
    operation: 'supabase.rest', retryable: response.status === 429 || response.status >= 500,
    cause: bounded(await response.text().catch(() => ''), 512),
  });
  if (response.status === 204) return null;
  return await response.json().catch(() => null);
}

function textField(value: unknown, name: string, max: number, required = false): string | null {
  if (typeof value !== 'string') {
    if (required) throw new PushError(`${name.toUpperCase()}_REQUIRED`, 400);
    return null;
  }
  const clean = value.trim();
  if (required && !clean) throw new PushError(`${name.toUpperCase()}_REQUIRED`, 400);
  if (clean.length > max) throw new PushError(`${name.toUpperCase()}_TOO_LONG`, 400);
  return clean || null;
}

function localUrl(value: unknown): string {
  const url = textField(value, 'url', 512) || '/';
  if (!url.startsWith('/') || url.startsWith('//')) throw new PushError('URL_MUST_BE_LOCAL', 400);
  return url;
}

function subscriptionInput(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('SUBSCRIPTION_REQUIRED', 400);
  const item = value as Json;
  const endpoint = textField(item.endpoint, 'endpoint', 2048, true)!;
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { throw new PushError('ENDPOINT_INVALID', 400); }
  if (parsed.protocol !== 'https:') throw new PushError('ENDPOINT_INVALID', 400);
  const p256dh = textField(item.keys && typeof item.keys === 'object' ? (item.keys as Json).p256dh : null, 'p256dh', 256, true)!;
  const auth = textField(item.keys && typeof item.keys === 'object' ? (item.keys as Json).auth : null, 'auth', 256, true)!;
  if (!/^[A-Za-z0-9_-]+$/.test(p256dh) || !/^[A-Za-z0-9_-]+$/.test(auth)) throw new PushError('SUBSCRIPTION_KEYS_INVALID', 400);
  if (p256dh.length < 40 || auth.length < 8) throw new PushError('SUBSCRIPTION_KEYS_INVALID', 400);
  return {
    endpoint, p256dh, auth,
    user_agent: textField(item.userAgent, 'user_agent', 512),
    device_label: textField(item.deviceLabel, 'device_label', 80),
  };
}

function optionalEndpoint(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  const endpoint = textField(value, 'endpoint', 2048, true)!;
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { throw new PushError('ENDPOINT_INVALID', 400); }
  if (parsed.protocol !== 'https:') throw new PushError('ENDPOINT_INVALID', 400);
  return endpoint;
}

function safeEndpointLog(endpoint: string): string {
  try { return `${new URL(endpoint).origin}/…${endpoint.slice(-12)}`; } catch { return 'endpoint'; }
}

async function saveSubscription(user: User, value: unknown): Promise<Json> {
  const sub = subscriptionInput(value);
  await db('push_subscriptions?on_conflict=user_id%2Cendpoint', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ ...sub, user_id: user.id, enabled: true, failure_count: 0, updated_at: new Date().toISOString() }]),
  });
  console.info(JSON.stringify({ event: 'subscription_saved', user_id: user.id, endpoint: safeEndpointLog(sub.endpoint) }));
  return { enabled: true };
}

async function removeSubscription(user: User, value: unknown): Promise<Json> {
  const endpoint = textField(value, 'endpoint', 2048, true)!;
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { throw new PushError('ENDPOINT_INVALID', 400); }
  if (parsed.protocol !== 'https:') throw new PushError('ENDPOINT_INVALID', 400);
  const query = new URLSearchParams({ user_id: `eq.${user.id}`, endpoint: `eq.${endpoint}` });
  await db(`push_subscriptions?${query}`, { method: 'DELETE' });
  console.info(JSON.stringify({ event: 'subscription_removed', user_id: user.id, endpoint: safeEndpointLog(endpoint) }));
  return { enabled: false };
}

function notificationInput(value: unknown): { title: string; body: string; url: string; icon: string; badge: string; tag: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('NOTIFICATION_REQUIRED', 400);
  const item = value as Json;
  return {
    title: textField(item.title, 'title', 120, true)!,
    body: textField(item.body, 'body', 500, true)!,
    url: localUrl(item.url),
    icon: '/roggy-buy-list/icon.svg',
    badge: '/roggy-buy-list/icon.svg',
    tag: textField(item.tag, 'tag', 80) || 'roggy-lists',
  };
}

function isoField(value: unknown, name: string, required = true): string | null {
  const text = textField(value, name, 64, required);
  if (!text) return null;
  const date = new Date(text);
  if (!Number.isFinite(date.getTime())) throw new PushError(`${name.toUpperCase()}_INVALID`, 400);
  return date.toISOString();
}

function uuidField(value: unknown, name: string): string {
  const id = textField(value, name, 64, true)!;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new PushError(`${name.toUpperCase()}_INVALID`, 400);
  }
  return id;
}

function enumField<T extends string>(value: unknown, name: string, allowed: readonly T[], required = false): T | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new PushError(`${name.toUpperCase()}_REQUIRED`, 400);
    return null;
  }
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new PushError(`${name.toUpperCase()}_INVALID`, 400);
  }
  return value as T;
}

function firstRecord(value: unknown): Json | null {
  if (!Array.isArray(value) || !value.length) return null;
  const row = value[0];
  return row && typeof row === 'object' && !Array.isArray(row) ? row as Json : null;
}

function cameraEventInput(value: unknown, requireVerifiedPerson = true): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_EVENT_REQUIRED', 400);
  const item = value as Json;
  const cameraId = textField(item.camera_id, 'camera_id', 64, true);
  if (cameraId !== 'front_door') throw new PushError('CAMERA_NOT_ALLOWED', 400);
  const eventKey = textField(item.event_key, 'event_key', 160, true)!;
  if (!/^front_door_[0-9_-]+\.jpg$/.test(eventKey)) throw new PushError('EVENT_KEY_INVALID', 400);
  const snapshotName = textField(item.snapshot_name, 'snapshot_name', 160, true)!;
  if (snapshotName !== eventKey) throw new PushError('SNAPSHOT_NAME_INVALID', 400);
  const capturedAt = isoField(item.captured_at, 'captured_at')!;
  const analysis = item.analysis && typeof item.analysis === 'object' && !Array.isArray(item.analysis)
    ? { ...(item.analysis as Json) } : {};
  const verifiedPerson = hasSupportedCameraHumanPresence(analysis, snapshotName, capturedAt);
  if (requireVerifiedPerson && !verifiedPerson) {
    throw new PushError('CAMERA_PERSON_EVIDENCE_REQUIRED', 400);
  }
  delete analysis.snapshot_path;
  if (JSON.stringify(analysis).length > 24000) throw new PushError('ANALYSIS_TOO_LARGE', 400);
  const imageHash = textField(item.image_sha256, 'image_sha256', 64, true)!;
  if (!/^[0-9a-f]{64}$/.test(imageHash)) throw new PushError('IMAGE_SHA256_INVALID', 400);
  const sourceEventId = textField(item.source_event_id, 'source_event_id', 160) || eventKey;
  const patternKey = textField(analysis.detector_pattern_key, 'detector_pattern_key', 160)
    || (analysis.trigger === 'motion_detected' ? `front_door:motion:${analysis.night === true ? 'night' : 'day'}` : `front_door:${String(analysis.trigger || 'capture').slice(0, 40)}`);
  return {
    event_key: eventKey,
    camera_id: cameraId,
    camera_name: textField(item.camera_name, 'camera_name', 128, true)!,
    location: textField(item.location, 'location', 128, true)!,
    captured_at: capturedAt,
    analysis_completed_at: isoField(item.analysis_completed_at, 'analysis_completed_at', false),
    short_description: textField(item.short_description, 'short_description', 80, true)!,
    full_description: textField(item.full_description, 'full_description', 600, true)!,
    summary: textField(item.summary, 'summary', 1000, true)!,
    snapshot_name: snapshotName,
    analysis,
    source_event_id: sourceEventId,
    image_sha256: imageHash,
    camera_captured_at: isoField(item.camera_captured_at, 'camera_captured_at', false),
    capture_requested_at: isoField(item.capture_requested_at, 'capture_requested_at', false),
    frame_selection_timestamp: isoField(item.frame_selection_timestamp, 'frame_selection_timestamp', false),
    capture_timestamp_origin: textField(item.capture_timestamp_origin, 'capture_timestamp_origin', 64) || 'layne_observed_utc',
    selection_method: textField(item.selection_method, 'selection_method', 80) || 'recorded_frame',
    verified_person: verifiedPerson,
    publication_status: verifiedPerson ? 'verified_human' : 'diagnostic',
    review_group_key: patternKey,
    diagnostic_expires_at: verifiedPerson ? null : new Date(Date.parse(capturedAt) + 14 * 86400000).toISOString(),
  };
}

async function saveCameraEvent(user: User, value: unknown, sendNotification: boolean): Promise<Json> {
  const event = cameraEventInput(value, sendNotification);
  const priorRows = await db(`camera_events?select=publication_status&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&event_key=eq.${encodeURIComponent(String(event.event_key))}&limit=1`);
  const prior = firstRecord(priorRows);
  const publicationStatus = ['verified_human', 'false_positive'].includes(String(prior?.publication_status))
    ? prior?.publication_status : event.publication_status;
  const eventRows = await db('camera_events?on_conflict=user_id%2Cevent_key', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{
      event_key: event.event_key,
      camera_id: event.camera_id,
      camera_name: event.camera_name,
      location: event.location,
      captured_at: event.captured_at,
      analysis_completed_at: event.analysis_completed_at,
      short_description: event.short_description,
      full_description: event.full_description,
      summary: event.summary,
      snapshot_name: event.snapshot_name,
      analysis: event.analysis,
      publication_status: publicationStatus,
      review_group_key: event.review_group_key,
      diagnostic_expires_at: publicationStatus === 'verified_human' ? null : event.diagnostic_expires_at,
      user_id: user.id,
    }]),
  });
  const eventRecord = firstRecord(eventRows);
  if (typeof eventRecord?.id !== 'string') throw new PushError('CAMERA_EVENT_ID_MISSING', 503);

  const sourceEventId = String(event.source_event_id);
  const activityEventRows = await db('camera_activity_events?on_conflict=user_id%2Ccamera_id%2Csource_event_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{
      user_id: user.id,
      camera_id: event.camera_id,
      source_event_id: sourceEventId,
      triggered_at: isoField((event.analysis as Json).triggered_at, 'triggered_at', false),
      trigger_type: (event.analysis as Json).trigger || null,
      trigger_evidence: {
        source: (event.analysis as Json).source || 'unknown',
        trigger: (event.analysis as Json).trigger || null,
        home_assistant_state_changed_at: (event.analysis as Json).home_assistant_state_changed_at || null,
      },
    }]),
  });
  const activityEvent = firstRecord(activityEventRows);
  if (typeof activityEvent?.id !== 'string') throw new PushError('CAMERA_ACTIVITY_EVENT_ID_MISSING', 503);

  const existingImages = await db(`camera_images?select=image_id,activity_event_id,content_sha256&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.${encodeURIComponent(String(event.camera_id))}&frame_id=eq.${encodeURIComponent(String(event.snapshot_name))}`);
  const existingImage = firstRecord(existingImages);
  if (existingImage && (existingImage.activity_event_id !== activityEvent.id
      || (typeof existingImage.content_sha256 === 'string' && existingImage.content_sha256 !== event.image_sha256))) {
    throw new PushError('CAMERA_IMAGE_IDENTITY_CONFLICT', 409, {
      message: 'This frame identifier already points to different visual evidence.',
      operation: 'camera.image_association', retryable: false,
    });
  }
  const imageRows = await db('camera_images?on_conflict=user_id%2Ccamera_id%2Cframe_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{
      user_id: user.id,
      activity_event_id: activityEvent.id,
      camera_event_record_id: eventRecord.id,
      camera_id: event.camera_id,
      frame_id: event.snapshot_name,
      snapshot_name: event.snapshot_name,
      source_event_id: sourceEventId,
      content_sha256: event.image_sha256,
      original_image_timestamp: event.camera_captured_at,
      capture_requested_at: event.capture_requested_at,
      frame_selection_timestamp: event.frame_selection_timestamp,
      capture_timestamp_origin: event.capture_timestamp_origin,
      selection_method: event.selection_method,
      is_selected: true,
    }]),
  });
  const imageRecord = firstRecord(imageRows);
  if (typeof imageRecord?.image_id !== 'string') throw new PushError('CAMERA_IMAGE_ID_MISSING', 503);
  const analysis = event.analysis as Json;
  const modelName = textField(analysis.inference_model, 'inference_model', 128) || 'unknown';
  const modelVersion = textField(analysis.model_version, 'model_version', 128) || 'unknown';
  const visionDescription = {
    user_id: user.id,
    image_id: imageRecord.image_id,
    prediction_kind: 'vision_description',
    revision: 1,
    model_name: modelName,
    model_version: modelVersion,
    result: { analysis, vision_mode: analysis.vision_mode || null },
    short_description: event.short_description,
    full_description: event.full_description,
    confidence: null,
    bounding_boxes: [],
  };
  const evidence = analysis.detection_evidence && typeof analysis.detection_evidence === 'object'
    ? analysis.detection_evidence as Json : {};
  const boxes = Array.isArray(evidence.boxes) ? evidence.boxes : [];
  const confidences = boxes.flatMap(value => value && typeof value === 'object'
    && typeof (value as Json).confidence === 'number' ? [(value as Json).confidence as number] : []);
  const detection = {
    user_id: user.id,
    image_id: imageRecord.image_id,
    prediction_kind: 'image_person_detection',
    revision: 1,
    model_name: textField(evidence.detector_id, 'detector_id', 128) || modelName,
    model_version: textField(evidence.detector_version, 'detector_version', 128) || 'unknown',
    short_description: null,
    full_description: null,
    result: {
      person_detected: typeof analysis.person_detected === 'boolean' ? analysis.person_detected : null,
      person_verified: analysis.person_verified === true,
      people_count: typeof analysis.people_count === 'number' ? analysis.people_count : null,
      detection_evidence: evidence,
      analysis_status: analysis.analysis_status || 'pending',
    },
    confidence: confidences.length ? Math.max(...confidences) : null,
    bounding_boxes: boxes,
  };
  await db('camera_image_predictions?on_conflict=user_id%2Cimage_id%2Cprediction_kind%2Cmodel_name%2Cmodel_version%2Crevision', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([visionDescription, detection]),
  });

  if (!sendNotification || event.verified_person !== true) {
    return { ok: true, event_key: event.event_key, event_id: eventRecord.id, image_id: imageRecord.image_id, notification_sent: false };
  }
  let push: Json;
  try {
    const result = await sendPushNotification(user.id, notificationInput({
      title: 'Front Door Cam',
      body: event.short_description,
      url: `/roggy-buy-list/?page=front-door&event=${encodeURIComponent(String(event.event_key))}`,
      tag: `front-door-${event.event_key}`,
    }));
    const failed = Number(result.failed) || 0;
    const sent = Number(result.sent) || 0;
    push = { attempted: true, ...result, delivered: sent > 0, retryable: failed > 0 };
  } catch (error) {
    const code = error instanceof PushError ? error.code : 'PUSH_SEND_FAILED';
    const retryable = error instanceof PushError ? error.retryable : true;
    push = { attempted: true, delivered: false, error: code, retryable };
    console.error(JSON.stringify({ event: 'camera_event_push_failed', user_id: user.id, error_code: code, retryable }));
  }
  console.info(JSON.stringify({ event: 'camera_event_persisted', user_id: user.id, event_key: event.event_key }));
  return { ok: true, event_key: event.event_key, event_id: eventRecord.id, image_id: imageRecord.image_id, push };
}

async function cleanupCameraEvents(user: User): Promise<Json> {
  const now = Date.now();
  const imageBefore = new Date(now - 14 * 86400000).toISOString();
  const trashBefore = new Date(now).toISOString();
  const oldImages = await db(`camera_events?user_id=eq.${encodeURIComponent(user.id)}&captured_at=lt.${encodeURIComponent(imageBefore)}`, {
    method: 'DELETE', headers: { Prefer: 'return=representation' },
  });
  const expiredTrash = await db(`camera_events?user_id=eq.${encodeURIComponent(user.id)}&deleted_at=not.is.null&trash_expires_at=lte.${encodeURIComponent(trashBefore)}`, {
    method: 'DELETE', headers: { Prefer: 'return=representation' },
  });
  return { ok: true, removed: (Array.isArray(oldImages) ? oldImages.length : 0) + (Array.isArray(expiredTrash) ? expiredTrash.length : 0) };
}

async function saveCameraFeedback(user: User, value: unknown): Promise<Json> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_FEEDBACK_REQUIRED', 400);
  const input = value as Json;
  const imageId = uuidField(input.image_id, 'image_id');
  const activityEventId = uuidField(input.activity_event_id, 'activity_event_id');
  const requestId = input.request_id === undefined ? crypto.randomUUID() : uuidField(input.request_id, 'request_id');
  const imageHash = textField(input.image_sha256, 'image_sha256', 64, true)!;
  if (!/^[0-9a-f]{64}$/.test(imageHash)) throw new PushError('IMAGE_SHA256_INVALID', 400);
  const images = await db(`camera_images?select=image_id,activity_event_id,user_id,content_sha256,camera_event_record_id&image_id=eq.${encodeURIComponent(imageId)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&user_id=eq.${encodeURIComponent(user.id)}&limit=1`);
  const imageRecord = firstRecord(images);
  if (!imageRecord) throw new PushError('CAMERA_IMAGE_NOT_FOUND', 404, { retryable: false });
  if (typeof imageRecord.content_sha256 === 'string' && imageRecord.content_sha256 !== imageHash) {
    throw new PushError('CAMERA_IMAGE_IDENTITY_CONFLICT', 409, { retryable: false });
  }
  if (imageRecord.content_sha256 === null) {
    await db(`camera_images?image_id=eq.${encodeURIComponent(imageId)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&user_id=eq.${encodeURIComponent(user.id)}&content_sha256=is.null`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ content_sha256: imageHash }),
    });
  }

  const personVisibility = enumField(input.person_visibility, 'person_visibility',
    ['person_visible', 'no_person_visible', 'partially_visible', 'unsure'] as const);
  const descriptionAccuracy = enumField(input.description_accuracy, 'description_accuracy',
    ['correct', 'mostly_correct', 'incorrect'] as const);
  const descriptionComment = textField(input.description_comment, 'description_comment', 1200);
  const captureEffectiveness = enumField(input.capture_effectiveness, 'capture_effectiveness',
    ['activity_captured', 'missed_person_or_activity', 'too_early', 'too_late', 'poor_frame', 'unknown'] as const);
  const captureComment = textField(input.capture_comment, 'capture_comment', 1200);
  const isDeleted = input.is_deleted === true;
  if (!isDeleted && !personVisibility && !descriptionAccuracy && !captureEffectiveness
      && !descriptionComment && !captureComment && input.update_event_feedback !== true) {
    throw new PushError('CAMERA_FEEDBACK_EMPTY', 400);
  }
  const latestRows = await db(`camera_image_feedback_revisions?select=id,revision,person_visibility,description_accuracy,description_comment,capture_effectiveness,capture_comment,is_deleted&user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&order=revision.desc&limit=1`);
  const latest = firstRecord(latestRows);
  const latestEventRows = await db(`camera_event_feedback_revisions?select=id,revision,person_presence,detector_correctness,event_comment,is_deleted&user_id=eq.${encodeURIComponent(user.id)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&order=revision.desc&limit=1`);
  const latestEvent = firstRecord(latestEventRows);
  const updateEventFeedback = input.update_event_feedback === true;
  const eventPresence = updateEventFeedback
    ? enumField(input.event_person_presence, 'event_person_presence', ['person_present', 'no_person_present', 'unknown'] as const)
      || (String(latestEvent?.person_presence || 'unknown') as 'unknown' | 'person_present' | 'no_person_present')
    : null;
  const detectorCorrectness = updateEventFeedback
    ? enumField(input.detector_correctness, 'detector_correctness', ['correct', 'incorrect', 'uncertain', 'unknown'] as const)
      || (String(latestEvent?.detector_correctness || 'unknown') as 'unknown' | 'correct' | 'incorrect' | 'uncertain')
    : null;
  const eventComment = updateEventFeedback
    ? (Object.prototype.hasOwnProperty.call(input, 'event_comment')
      ? textField(input.event_comment, 'event_comment', 1200)
      : (typeof latestEvent?.event_comment === 'string' ? latestEvent.event_comment : null))
    : null;
  const eventChanged = updateEventFeedback && (latestEvent?.person_presence !== eventPresence
    || latestEvent?.detector_correctness !== detectorCorrectness || latestEvent?.event_comment !== eventComment
    || Boolean(latestEvent?.is_deleted));
  const syncEventTruthProjection = async () => {
    if (!updateEventFeedback) return;
    await db(`camera_activity_events?id=eq.${encodeURIComponent(activityEventId)}&user_id=eq.${encodeURIComponent(user.id)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({
        actual_person_presence: eventPresence,
        detection_correctness: detectorCorrectness,
      }),
    });
    if (eventPresence === 'no_person_present') {
      await db(`camera_events?user_id=eq.${encodeURIComponent(user.id)}&id=in.(${encodeURIComponent(String(imageRecord.camera_event_record_id || ''))})`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ publication_status: 'false_positive' }),
      });
    } else if (eventPresence === 'person_present') {
      await db(`camera_events?user_id=eq.${encodeURIComponent(user.id)}&id=in.(${encodeURIComponent(String(imageRecord.camera_event_record_id || ''))})`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ publication_status: 'verified_human', diagnostic_expires_at: null }),
      });
    }
  };
  const duplicateRows = await db(`camera_image_feedback_revisions?select=id,revision&user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&request_id=eq.${encodeURIComponent(requestId)}&limit=1`);
  const duplicate = firstRecord(duplicateRows);
  if (duplicate && !eventChanged) {
    await syncEventTruthProjection();
    return { ok: true, duplicate: true, feedback_revision: duplicate };
  }
  const sameCurrent = latest && Boolean(latest.is_deleted) === isDeleted
    && latest.person_visibility === (isDeleted ? null : personVisibility)
    && latest.description_accuracy === (isDeleted ? null : descriptionAccuracy)
    && latest.description_comment === (isDeleted ? null : descriptionComment)
    && latest.capture_effectiveness === (isDeleted ? null : captureEffectiveness)
    && latest.capture_comment === (isDeleted ? null : captureComment);
  if (sameCurrent && !eventChanged) {
    await syncEventTruthProjection();
    return { ok: true, duplicate: true, feedback_revision: latest };
  }

  let feedbackRevision = latest;
  let imageFeedbackChanged = !sameCurrent;
  if (imageFeedbackChanged) {
    const revision = (Number(latest?.revision) || 0) + 1;
    const savedRows = await db('camera_image_feedback_revisions?select=id,revision,image_id,activity_event_id,interpretation_status', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify([{
        user_id: user.id,
        image_id: imageId,
        activity_event_id: activityEventId,
        revision,
        request_id: requestId,
        person_visibility: isDeleted ? null : personVisibility,
        description_accuracy: isDeleted ? null : descriptionAccuracy,
        description_comment: isDeleted ? null : descriptionComment,
        capture_effectiveness: isDeleted ? null : captureEffectiveness,
        capture_comment: isDeleted ? null : captureComment,
        is_deleted: isDeleted,
        interpretation_status: isDeleted ? 'not_applicable' : 'pending',
      }]),
    });
    feedbackRevision = firstRecord(savedRows);
    if (typeof feedbackRevision?.id !== 'string') throw new PushError('CAMERA_FEEDBACK_SAVE_FAILED', 503);

    await db(`camera_learning_examples?user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&lifecycle_status=in.(candidate,validated,deployed)`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lifecycle_status: 'invalidated' }),
    });
    await db(`camera_feedback_interpretations?user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&status=in.(candidate,validated,deployed)`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ status: 'invalidated' }),
    });
  }
  if (!feedbackRevision || typeof feedbackRevision.id !== 'string') {
    throw new PushError('CAMERA_FEEDBACK_REQUIRED', 400);
  }

  let eventRevision: Json | null = null;
  if (eventChanged) {
    const eventRequestId = input.event_request_id === undefined ? requestId : uuidField(input.event_request_id, 'event_request_id');
    const eventRevisionNumber = (Number(latestEvent?.revision) || 0) + 1;
    const eventRows = await db('camera_event_feedback_revisions?select=id,revision,person_presence,detector_correctness', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify([{
        user_id: user.id,
        activity_event_id: activityEventId,
        revision: eventRevisionNumber,
        request_id: eventRequestId,
        person_presence: eventPresence,
        detector_correctness: detectorCorrectness,
        event_comment: eventComment,
        is_deleted: false,
      }]),
    });
    eventRevision = firstRecord(eventRows);
    await syncEventTruthProjection();
    await db(`camera_learning_examples?user_id=eq.${encodeURIComponent(user.id)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&example_kind=in.(event_person_presence,event_detection_correctness)&lifecycle_status=eq.candidate`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ lifecycle_status: 'invalidated' }),
    });
  } else if (updateEventFeedback) {
    await syncEventTruthProjection();
  }

  return {
    ok: true,
    feedback_revision: feedbackRevision,
    image_feedback_changed: imageFeedbackChanged,
    event_feedback_revision: eventRevision,
  };
}

function inFilter(values: string[]): string { return `in.(${values.map(encodeURIComponent).join(',')})`; }

async function dbRowsByIds(baseQuery: string, field: string, ids: string[], suffix = ''): Promise<Json[]> {
  const rows: Json[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const result = await db(`${baseQuery}&${field}=${inFilter(ids.slice(offset, offset + 100))}${suffix}`);
    if (Array.isArray(result)) rows.push(...result.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) as Json[]);
  }
  return rows;
}

async function dbPatchByIds(baseQuery: string, field: string, ids: string[], body: Json): Promise<void> {
  for (let offset = 0; offset < ids.length; offset += 100) {
    await db(`${baseQuery}&${field}=${inFilter(ids.slice(offset, offset + 100))}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(body),
    });
  }
}

async function saveCameraFeedbackGroup(user: User, value: unknown): Promise<Json> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_FEEDBACK_GROUP_REQUIRED', 400);
  const input = value as Json;
  const groupKey = textField(input.group_key, 'group_key', 160, true)!;
  const requestId = input.request_id === undefined ? crypto.randomUUID() : uuidField(input.request_id, 'request_id');
  const label = enumField(input.label, 'label', ['no_person_present', 'uncertain'] as const)!;
  const explanation = textField(input.explanation, 'explanation', 1200);
  const sceneSignature = cameraGroupSceneSignature(groupKey);
  const adaptationRuleKey = groupKey.startsWith('front_door:environment:')
    ? groupKey.slice('front_door:environment:'.length) : groupKey;
  const groupFilter = sceneSignature
    ? `&${encodeURIComponent('analysis->>scene_signature')}=eq.${sceneSignature}`
    : `&review_group_key=eq.${encodeURIComponent(groupKey)}`;
  const groupEventRows = await db(`camera_events?select=id,event_key,snapshot_name,analysis,review_group_key,publication_status&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door${groupFilter}&order=captured_at.desc&limit=1000`);
  const allEvents = Array.isArray(groupEventRows) ? groupEventRows.filter((row) => row && typeof row.id === 'string') as Json[] : [];
  if (allEvents.length >= 1000) throw new PushError('CAMERA_GROUP_TOO_LARGE', 413, { retryable: false });
  const recordIds = [...new Set(allEvents.map((row) => String(row.id)))];
  const images = allEvents.length ? await dbRowsByIds(
    `camera_images?select=image_id,activity_event_id,camera_event_record_id&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door`,
    'camera_event_record_id', recordIds,
  ) : [];
  const validImages = images.filter((row) => typeof row.image_id === 'string');
  if (!validImages.length) throw new PushError('CAMERA_GROUP_IMAGES_NOT_FOUND', 404, { retryable: false });
  const activityIds = [...new Set(validImages.map((row) => String(row.activity_event_id)).filter(Boolean))];
  const validActivities = await dbRowsByIds(
    `camera_activity_events?select=id,camera_id&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door`,
    'id', activityIds,
  );
  if (validActivities.length !== activityIds.length) throw new PushError('CAMERA_GROUP_MEMBERS_NOT_FOUND', 404, { retryable: false });
  // A visual detector group can contain both false candidates and verified visits.
  // Never apply a bulk review to a visit that contains any verified human event.
  const eligible = eligibleCameraGroupMembers(validImages, allEvents);
  const eligibleImages = eligible.images;
  const eligibleActivityIds = eligible.activityEventIds;
  const eligibleRecordIds = eligible.cameraEventRecordIds;
  const events = eligible.events;
  if (!eligibleImages.length || !eligibleActivityIds.length || !events.length) {
    throw new PushError('CAMERA_GROUP_NO_DIAGNOSTIC_MEMBERS', 409, { retryable: false });
  }
  const duplicateRows = await db(`camera_feedback_group_revisions?select=id,revision&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&group_key=eq.${encodeURIComponent(groupKey)}&request_id=eq.${encodeURIComponent(requestId)}&limit=1`);
  const duplicate = firstRecord(duplicateRows);
  if (duplicate) return { ok: true, duplicate: true, group_revision: duplicate };
  const latestGroupRows = await db(`camera_feedback_group_revisions?select=revision&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&group_key=eq.${encodeURIComponent(groupKey)}&order=revision.desc&limit=1`);
  const latestGroup = firstRecord(latestGroupRows);
  const groupRevisionRows = await db('camera_feedback_group_revisions?select=id,revision,group_key,label,adaptation_rule_key', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify([{ user_id: user.id, camera_id: 'front_door', group_key: groupKey,
      revision: (Number(latestGroup?.revision) || 0) + 1, request_id: requestId, label, explanation,
      member_activity_event_ids: eligibleActivityIds, member_image_ids: eligibleImages.map((row) => row.image_id),
      adaptation_rule_key: label === 'no_person_present' ? adaptationRuleKey : null }]),
  });
  const groupRevision = firstRecord(groupRevisionRows);
  if (!groupRevision) throw new PushError('CAMERA_GROUP_FEEDBACK_SAVE_FAILED', 503);

  const imageIds = eligibleImages.map((row) => String(row.image_id));
  const latestImageRows = await dbRowsByIds(
    `camera_image_feedback_revisions?select=image_id,revision&user_id=eq.${encodeURIComponent(user.id)}`,
    'image_id', imageIds, '&order=revision.desc&limit=1000',
  );
  const imageRevisionById = new Map<string, number>();
  if (Array.isArray(latestImageRows)) for (const row of latestImageRows as Json[]) if (typeof row.image_id === 'string' && !imageRevisionById.has(row.image_id)) imageRevisionById.set(row.image_id, Number(row.revision) || 0);
  const imageFeedbackRows = await db('camera_image_feedback_revisions?select=id,image_id,revision', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify(eligibleImages.map((row) => ({ user_id: user.id, image_id: row.image_id,
      activity_event_id: row.activity_event_id, revision: (imageRevisionById.get(String(row.image_id)) || 0) + 1,
      request_id: crypto.randomUUID(), person_visibility: label === 'no_person_present' ? 'no_person_visible' : 'unsure',
      description_accuracy: label === 'no_person_present' ? 'incorrect' : null, description_comment: explanation,
      capture_effectiveness: null, capture_comment: null, is_deleted: false, interpretation_status: 'not_applicable' }))),
  });
  const latestEventRows = await dbRowsByIds(
    `camera_event_feedback_revisions?select=activity_event_id,revision&user_id=eq.${encodeURIComponent(user.id)}`,
    'activity_event_id', eligibleActivityIds, '&order=revision.desc&limit=1000',
  );
  const eventRevisionById = new Map<string, number>();
  if (Array.isArray(latestEventRows)) for (const row of latestEventRows as Json[]) if (typeof row.activity_event_id === 'string' && !eventRevisionById.has(row.activity_event_id)) eventRevisionById.set(row.activity_event_id, Number(row.revision) || 0);
  const eventFeedbackRows = await db('camera_event_feedback_revisions?select=id,activity_event_id,revision', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify(eligibleActivityIds.map((id) => ({ user_id: user.id, activity_event_id: id,
      revision: (eventRevisionById.get(id) || 0) + 1, request_id: crypto.randomUUID(),
      person_presence: label === 'no_person_present' ? 'no_person_present' : 'unknown',
      detector_correctness: label === 'no_person_present' ? 'incorrect' : 'uncertain',
      event_comment: explanation, is_deleted: false }))),
  });
  const presence = label === 'no_person_present' ? 'no_person_present' : 'unknown';
  const correctness = label === 'no_person_present' ? 'incorrect' : 'uncertain';
  await dbPatchByIds(`camera_activity_events?user_id=eq.${encodeURIComponent(user.id)}`, 'id', eligibleActivityIds,
    { actual_person_presence: presence, detection_correctness: correctness });
  await dbPatchByIds(`camera_events?user_id=eq.${encodeURIComponent(user.id)}`, 'id', eligibleRecordIds,
    { publication_status: label === 'no_person_present' ? 'false_positive' : 'diagnostic',
      diagnostic_expires_at: new Date(Date.now() + 14 * 86400000).toISOString() });

  let adaptation: Json | null = null;
  if (label === 'no_person_present' && events.length >= 3) {
    const prior = await db(`camera_detection_adaptation_revisions?select=revision&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&rule_key=eq.${encodeURIComponent(adaptationRuleKey)}&order=revision.desc&limit=1`);
    if (!firstRecord(prior)) {
      const representative = events[0];
      const analysis = representative.analysis && typeof representative.analysis === 'object' ? representative.analysis as Json : {};
      const detection = analysis.detection_evidence && typeof analysis.detection_evidence === 'object' ? analysis.detection_evidence as Json : {};
      const boxes = Array.isArray(detection.boxes) ? detection.boxes : [];
      const firstBox = boxes.find((row) => row && typeof row === 'object' && Array.isArray((row as Json).box)) as Json | undefined;
      const rule = { kind: 'owner_reviewed_negative_background_patch', anchor_snapshot_name: representative.snapshot_name,
        anchor_box: Array.isArray(firstBox?.box) ? firstBox.box : [0.15, 0.2, 0.85, 0.9],
        gray_correlation_min: 0.94, edge_correlation_min: 0.80, box_overlap_min: 0.20,
        scene_duplicate_hamming_max: 8, scene_duplicate_window_hours: 48 };
      const rows = await db('camera_detection_adaptation_revisions?select=id,rule_key,revision,lifecycle_status', {
        method: 'POST', headers: { Prefer: 'return=representation' },
        body: JSON.stringify([{ user_id: user.id, camera_id: 'front_door', rule_key: adaptationRuleKey, revision: 1,
          lifecycle_status: 'proposed', rule,
          evidence: { group_key: groupKey, false_feedback_member_count: events.length,
            positive_validation: { status: 'pending', minimum_samples: 5 }, member_event_keys: events.map((row) => row.event_key) },
          explanation: explanation || 'Owner marked this visually grouped pattern as containing no person.', request_id: crypto.randomUUID() }]),
      });
      adaptation = firstRecord(rows);
    }
  }
  return { ok: true, group_revision: groupRevision,
    image_feedback_count: Array.isArray(imageFeedbackRows) ? imageFeedbackRows.length : 0,
    event_feedback_count: Array.isArray(eventFeedbackRows) ? eventFeedbackRows.length : 0,
    group_image_count: eligibleImages.length, group_activity_count: eligibleActivityIds.length, adaptation };
}

async function reviewCameraAdaptation(user: User, value: unknown): Promise<Json> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_ADAPTATION_REVIEW_REQUIRED', 400);
  const input = value as Json;
  const ruleKey = textField(input.rule_key, 'rule_key', 160, true)!;
  const action = enumField(input.action, 'action', ['approve', 'reject', 'rollback'] as const)!;
  const requestId = input.request_id === undefined ? crypto.randomUUID() : uuidField(input.request_id, 'request_id');
  const rows = await db(`camera_detection_adaptation_revisions?select=rule_key,revision,rule,evidence,explanation&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&rule_key=eq.${encodeURIComponent(ruleKey)}&order=revision.desc&limit=1`);
  const latest = firstRecord(rows);
  if (!latest) throw new PushError('CAMERA_ADAPTATION_NOT_FOUND', 404, { retryable: false });
  const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'rolled_back';
  const saved = await db('camera_detection_adaptation_revisions?select=id,rule_key,revision,lifecycle_status', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify([{ user_id: user.id, camera_id: 'front_door', rule_key: ruleKey,
      revision: Number(latest.revision) + 1, lifecycle_status: status, rule: latest.rule,
      evidence: latest.evidence, explanation: textField(input.explanation, 'explanation', 1200) || latest.explanation,
      request_id: requestId }]),
  });
  return { ok: true, adaptation: firstRecord(saved), active_after_local_validation: false };
}

async function cameraLearningPolicy(user: User): Promise<Json> {
  const rows = await db(`camera_detection_adaptation_revisions?select=rule_key,revision,lifecycle_status,rule,evidence,explanation,created_at&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&order=revision.desc&limit=500`);
  const latest = new Map<string, Json>();
  if (Array.isArray(rows)) for (const row of rows as Json[]) if (typeof row.rule_key === 'string' && !latest.has(row.rule_key)) latest.set(row.rule_key, row);
  return { ok: true, policies: [...latest.values()] };
}

async function recordCameraAdaptationValidation(user: User, value: unknown): Promise<Json> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_ADAPTATION_VALIDATION_REQUIRED', 400);
  const input = value as Json;
  const ruleKey = textField(input.rule_key, 'rule_key', 160, true)!;
  const approvedRevision = Number(input.approved_revision);
  const validation = input.validation && typeof input.validation === 'object' && !Array.isArray(input.validation)
    ? input.validation as Json : {};
  if (!Number.isInteger(approvedRevision) || validation.status !== 'passed'
      || Number(validation.sample_count) < 5 || Number(validation.false_suppressions) !== 0) {
    throw new PushError('CAMERA_ADAPTATION_POSITIVE_VALIDATION_REQUIRED', 400, { retryable: false });
  }
  const rows = await db(`camera_detection_adaptation_revisions?select=rule_key,revision,lifecycle_status,rule,evidence,explanation&user_id=eq.${encodeURIComponent(user.id)}&camera_id=eq.front_door&rule_key=eq.${encodeURIComponent(ruleKey)}&order=revision.desc&limit=1`);
  const latest = firstRecord(rows);
  const currentEvidence = latest?.evidence && typeof latest.evidence === 'object' ? latest.evidence as Json : {};
  const currentValidation = currentEvidence.positive_validation && typeof currentEvidence.positive_validation === 'object'
    ? currentEvidence.positive_validation as Json : {};
  if (latest?.lifecycle_status === 'deployed' && Number(currentValidation.approved_revision) === approvedRevision) {
    return { ok: true, duplicate: true, revision: latest.revision };
  }
  if (latest?.lifecycle_status !== 'approved' || Number(latest.revision) !== approvedRevision) {
    throw new PushError('CAMERA_ADAPTATION_APPROVAL_STALE', 409, { retryable: false });
  }
  const evidence = { ...currentEvidence, positive_validation: { ...validation, approved_revision: approvedRevision, status: 'passed' } };
  const saved = await db('camera_detection_adaptation_revisions?select=rule_key,revision,lifecycle_status,evidence', {
    method: 'POST', headers: { Prefer: 'return=representation' },
    body: JSON.stringify([{ user_id: user.id, camera_id: 'front_door', rule_key: ruleKey,
      revision: Number(latest.revision) + 1, lifecycle_status: 'deployed', rule: latest.rule,
      evidence, explanation: latest.explanation,
      request_id: crypto.randomUUID() }]),
  });
  return { ok: true, adaptation: firstRecord(saved) };
}

async function saveCameraFeedbackInterpretation(user: User, value: unknown): Promise<Json> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PushError('CAMERA_INTERPRETATION_REQUIRED', 400);
  const input = value as Json;
  const feedbackRevisionId = uuidField(input.feedback_revision_id, 'feedback_revision_id');
  const imageId = uuidField(input.image_id, 'image_id');
  const activityEventId = uuidField(input.activity_event_id, 'activity_event_id');
  const revisionRows = await db(`camera_image_feedback_current?select=id,image_id,activity_event_id&user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&limit=1`);
  const current = firstRecord(revisionRows);
  if (current?.id !== feedbackRevisionId || current.activity_event_id !== activityEventId) {
    return { ok: true, stale: true, saved: false };
  }
  const sourceRows = await db(`camera_image_feedback_revisions?select=id,is_deleted&user_id=eq.${encodeURIComponent(user.id)}&id=eq.${encodeURIComponent(feedbackRevisionId)}&image_id=eq.${encodeURIComponent(imageId)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&limit=1`);
  const source = firstRecord(sourceRows);
  if (!source || source.is_deleted === true) return { ok: true, stale: true, saved: false };
  const modelName = textField(input.model_name, 'model_name', 128, true)!;
  const modelVersion = textField(input.model_version, 'model_version', 128, true)!;
  if (!input.result || typeof input.result !== 'object' || Array.isArray(input.result)) throw new PushError('CAMERA_INTERPRETATION_RESULT_INVALID', 400);
  const raw = input.result as Json;
  const categories = Array.isArray(raw.failure_categories)
    ? raw.failure_categories.filter((item): item is string => typeof item === 'string' &&
      ['person_detection', 'description_accuracy', 'capture_timing', 'frame_selection', 'image_quality', 'event_context', 'uncertain'].includes(item)).slice(0, 7)
    : [];
  const textList = (item: unknown, max: number) => Array.isArray(item)
    ? item.filter((part): part is string => typeof part === 'string').slice(0, max).map(part => bounded(part, 240) || '')
    : [];
  const result: Json = {
    failure_categories: [...new Set(categories)],
    correct_image_claims: textList(raw.correct_image_claims, 8),
    incorrect_image_claims: textList(raw.incorrect_image_claims, 8),
    event_presence_candidate: enumField(raw.event_presence_candidate, 'event_presence_candidate',
      ['unknown', 'person_present', 'no_person_present'] as const) || 'unknown',
    event_presence_evidence: bounded(raw.event_presence_evidence, 240) || null,
    generalizable_lesson: bounded(raw.generalizable_lesson, 240) || null,
    candidate_adaptation: bounded(raw.candidate_adaptation, 240) || null,
    requires_more_examples: raw.requires_more_examples !== false,
  };
  const interpretationRows = await db('camera_feedback_interpretations?on_conflict=feedback_revision_id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([{
      user_id: user.id,
      feedback_revision_id: feedbackRevisionId,
      image_id: imageId,
      activity_event_id: activityEventId,
      model_name: modelName,
      model_version: modelVersion,
      result,
      status: 'candidate',
    }]),
  });
  const interpretation = firstRecord(interpretationRows);
  if (!interpretation) throw new PushError('CAMERA_INTERPRETATION_SAVE_FAILED', 503);
  await db(`camera_image_feedback_revisions?id=eq.${encodeURIComponent(feedbackRevisionId)}&user_id=eq.${encodeURIComponent(user.id)}`, {
    method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ interpretation_status: 'candidate' }),
  });

  const imageRows = await db(`camera_images?select=source_event_id,content_sha256&user_id=eq.${encodeURIComponent(user.id)}&image_id=eq.${encodeURIComponent(imageId)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&limit=1`);
  const image = firstRecord(imageRows);
  if (!image) throw new PushError('CAMERA_IMAGE_NOT_FOUND', 404, { retryable: false });
  const dedupeKey = typeof image.content_sha256 === 'string'
    ? `sha256:${image.content_sha256}` : `frame:${String(image.source_event_id || imageId)}`;
  const examples: Array<{ kind: string; label: Json }> = [];
  const personVisibility = enumField(input.person_visibility, 'person_visibility',
    ['person_visible', 'no_person_visible', 'partially_visible', 'unsure'] as const);
  const descriptionAccuracy = enumField(input.description_accuracy, 'description_accuracy',
    ['correct', 'mostly_correct', 'incorrect'] as const);
  const captureEffectiveness = enumField(input.capture_effectiveness, 'capture_effectiveness',
    ['activity_captured', 'missed_person_or_activity', 'too_early', 'too_late', 'poor_frame', 'unknown'] as const);
  if (personVisibility && personVisibility !== 'unsure') examples.push({ kind: 'image_person_visibility', label: { person_visibility: personVisibility } });
  if (descriptionAccuracy) examples.push({ kind: 'description_correction', label: {
    description_accuracy: descriptionAccuracy,
    description_comment: bounded(input.description_comment, 1200),
    failure_categories: categories,
  } });
  if (captureEffectiveness && captureEffectiveness !== 'unknown') examples.push({ kind: 'capture_effectiveness', label: {
    capture_effectiveness: captureEffectiveness,
    capture_comment: bounded(input.capture_comment, 1200),
    failure_categories: categories,
  } });
  const eventRows = await db(`camera_event_feedback_current?select=person_presence,detector_correctness&user_id=eq.${encodeURIComponent(user.id)}&activity_event_id=eq.${encodeURIComponent(activityEventId)}&limit=1`);
  const eventFeedback = firstRecord(eventRows);
  if (eventFeedback && ['person_present', 'no_person_present'].includes(String(eventFeedback.person_presence))) {
    examples.push({ kind: 'event_person_presence', label: { person_presence: eventFeedback.person_presence } });
  }
  if (eventFeedback && ['correct', 'incorrect'].includes(String(eventFeedback.detector_correctness))) {
    examples.push({ kind: 'event_detection_correctness', label: { detector_correctness: eventFeedback.detector_correctness } });
  }
  if (categories.includes('frame_selection') && ['poor_frame', 'too_early', 'too_late'].includes(String(captureEffectiveness))) {
    examples.push({ kind: 'frame_selection', label: { capture_effectiveness: captureEffectiveness, failure_categories: categories } });
  }
  if (examples.length) {
    const sourceEventId = String(image.source_event_id || activityEventId);
    await db('camera_learning_examples?on_conflict=user_id%2Cdedupe_key%2Cexample_kind', {
      method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(examples.map(example => ({
        user_id: user.id,
        feedback_revision_id: feedbackRevisionId,
        image_id: imageId,
        activity_event_id: activityEventId,
        source_event_id: String(image.source_event_id || activityEventId),
        example_kind: example.kind,
        dedupe_key: ['event_person_presence', 'event_detection_correctness', 'frame_selection'].includes(example.kind)
          ? `event:${sourceEventId}` : dedupeKey,
        label: example.label,
        lifecycle_status: 'candidate',
      }))),
    });
  }
  return { ok: true, saved: true, interpretation_id: interpretation.id, example_count: examples.length };
}

async function subscriptionRows(userId: string, endpoint: string | null, enabledOnly = false): Promise<PushSubscriptionRow[]> {
  const query = new URLSearchParams({ select: 'id,endpoint,p256dh,auth,enabled,failure_count,last_success_at,updated_at', user_id: `eq.${userId}` });
  if (endpoint) query.set('endpoint', `eq.${endpoint}`);
  if (enabledOnly) query.set('enabled', 'eq.true');
  const rows = await db(`push_subscriptions?${query}`);
  return Array.isArray(rows) ? rows as PushSubscriptionRow[] : [];
}

function storedSubscriptionIsValid(subscription: PushSubscriptionRow): boolean {
  try {
    const endpoint = new URL(subscription.endpoint);
    return endpoint.protocol === 'https:' && /^[A-Za-z0-9_-]{40,}$/.test(subscription.p256dh) && /^[A-Za-z0-9_-]{8,}$/.test(subscription.auth);
  } catch { return false; }
}

async function pushDiagnostics(userId: string, endpoint: string | null): Promise<Json> {
  let configuration: Json = { status: 'healthy' };
  try { pushConfiguration(); }
  catch (error) {
    const safe = error instanceof PushError ? error : new PushError('PUSH_CONFIGURATION_INVALID', 503, { operation: 'push.config', cause: error });
    configuration = { status: 'error', error_code: safe.code, message: safe.message };
  }
  const rows = await subscriptionRows(userId, endpoint, false);
  const match = endpoint ? rows[0] : null;
  const registration = match ? {
    status: match.enabled ? 'active' : 'disabled',
    structurally_valid: storedSubscriptionIsValid(match),
    failure_count: Number(match.failure_count) || 0,
    last_success_at: match.last_success_at || null,
    updated_at: match.updated_at || null,
  } : { status: 'missing', structurally_valid: false, failure_count: 0, last_success_at: null, updated_at: null };
  return {
    ok: true,
    push_backend: configuration,
    registration,
    stored_subscription_count: rows.length,
  };
}

async function sendPushNotification(userId: string, notification: ReturnType<typeof notificationInput>, endpoint: string | null = null): Promise<Json> {
  const subscriptions = await subscriptionRows(userId, endpoint, true);
  if (subscriptions.length === 0) {
    if (endpoint) {
      const matchingRows = await subscriptionRows(userId, endpoint, false);
      if (matchingRows.length > 0) throw new PushError('SUBSCRIPTION_DISABLED', 409, {
        message: 'This device subscription is disabled.', operation: 'push.lookup', retryable: false,
        details: { enabled: false, failure_count: Number(matchingRows[0].failure_count) || 0 },
      });
      throw new PushError('SUBSCRIPTION_NOT_REGISTERED', 409, {
        message: 'This browser subscription is not registered with Layne.', operation: 'push.lookup', retryable: false,
      });
    }
    throw new PushError('NO_ACTIVE_SUBSCRIPTION', 409, {
      message: 'No active push subscription is registered for this account.', operation: 'push.lookup', retryable: false,
    });
  }
  let sent = 0;
  let removed = 0;
  let failed = 0;
  let firstFailure: PushError | null = null;
  const payload = JSON.stringify({ title: notification.title, body: notification.body, icon: notification.icon, badge: notification.badge, tag: notification.tag, url: notification.url });
  pushConfiguration();
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload, { TTL: 300 });
      sent++;
      try {
        await db(`push_subscriptions?id=eq.${encodeURIComponent(subscription.id)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ last_success_at: new Date().toISOString(), failure_count: 0, enabled: true, updated_at: new Date().toISOString() }),
        });
      } catch (error) {
        console.error(JSON.stringify({ event: 'subscription_success_update_failed', user_id: userId, endpoint: safeEndpointLog(subscription.endpoint), error: error instanceof PushError ? error.code : 'DATABASE_ERROR' }));
      }
    } catch (error) {
      const status = providerStatusCode(error);
      if (status === 404 || status === 410) {
        removed++;
        try { await db(`push_subscriptions?id=eq.${encodeURIComponent(subscription.id)}`, { method: 'DELETE' }); }
        catch (cleanupError) { console.error(JSON.stringify({ event: 'expired_subscription_cleanup_failed', user_id: userId, endpoint: safeEndpointLog(subscription.endpoint), error: cleanupError instanceof PushError ? cleanupError.code : 'DATABASE_ERROR' })); }
      } else {
        failed++;
        const nextFailureCount = Math.max(0, Number(subscription.failure_count) || 0) + 1;
        try {
          await db(`push_subscriptions?id=eq.${encodeURIComponent(subscription.id)}`, {
            method: 'PATCH', headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ failure_count: nextFailureCount, enabled: nextFailureCount < 5, updated_at: new Date().toISOString() }),
          });
        } catch (updateError) { console.error(JSON.stringify({ event: 'subscription_failure_update_failed', user_id: userId, endpoint: safeEndpointLog(subscription.endpoint), error: updateError instanceof PushError ? updateError.code : 'DATABASE_ERROR' })); }
      }
      const classified = providerError(error, subscription);if(!firstFailure)firstFailure=classified;
    }
  }
  console.info(JSON.stringify({ event: 'push_send_complete', user_id: userId, sent, failed, removed, endpoint: endpoint ? safeEndpointLog(endpoint) : null, provider_status: firstFailure?.details?.provider_status || null }));
  if (firstFailure && sent === 0) {
    firstFailure.details = { ...firstFailure.details, sent, failed, removed, subscriptions: subscriptions.length };
    throw firstFailure;
  }
  return { sent, failed, removed, subscriptions: subscriptions.length };
}

async function handle(req: Request): Promise<Response> {
  const origin = originFor(req);
  const user = await authenticatedUser(req);
  const body = await readBody(req);
  const action = textField(body.action, 'action', 40, true);
  if (action === 'subscribe') return json(await saveSubscription(user, body.subscription), 200, origin);
  if (action === 'unsubscribe') return json(await removeSubscription(user, body.endpoint), 200, origin);
  if (action === 'diagnostics') return json(await pushDiagnostics(user.id, optionalEndpoint(body.endpoint)), 200, origin);
  if (action === 'send_test') {
    const result = await sendPushNotification(user.id, notificationInput({
      title: 'Roggy Lists', body: 'Push notifications are working.', url: '/', tag: 'roggy-test',
    }), optionalEndpoint(body.endpoint));
    return json({ ok: true, ...result }, 200, origin);
  }
  if (action === 'camera_event') return json(await saveCameraEvent(user, body.event, true), 200, origin);
  if (action === 'camera_capture') return json(await saveCameraEvent(user, body.event, false), 200, origin);
  if (action === 'camera_feedback') return json(await saveCameraFeedback(user, body.feedback), 200, origin);
  if (action === 'camera_feedback_group') return json(await saveCameraFeedbackGroup(user, body.feedback_group), 200, origin);
  if (action === 'camera_adaptation_review') return json(await reviewCameraAdaptation(user, body.adaptation), 200, origin);
  if (action === 'camera_learning_policy') return json(await cameraLearningPolicy(user), 200, origin);
  if (action === 'camera_adaptation_validation') return json(await recordCameraAdaptationValidation(user, body.validation), 200, origin);
  if (action === 'camera_feedback_interpretation') return json(await saveCameraFeedbackInterpretation(user, body.interpretation), 200, origin);
  if (action === 'cleanup_camera_events') return json(await cleanupCameraEvents(user), 200, origin);
  throw new PushError('ACTION_NOT_SUPPORTED', 400);
}

Deno.serve(async req => {
  const origin = req.headers.get('origin') || PROJECT_ORIGIN;
  // A 204 response cannot carry a body. Returning JSON here makes Deno reject
  // the Response before it reaches the browser, which breaks CORS preflight.
  if (req.method === 'OPTIONS') return new Response(null, {
    status: 204,
    headers: {
      'cache-control': 'no-store',
      'access-control-allow-origin': origin === PROJECT_ORIGIN ? origin : PROJECT_ORIGIN,
      'access-control-allow-headers': ALLOWED_HEADERS,
      'access-control-allow-methods': 'POST, OPTIONS',
      vary: 'Origin',
    },
  });
  if (req.method !== 'POST') return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405, PROJECT_ORIGIN);
  try { return await handle(req); }
  catch (error) {
    const safe = error instanceof PushError ? error : new PushError('UNEXPECTED_ERROR', 500, {
      operation: 'push.request', cause: error instanceof Error ? error.name : 'UnknownError',
    });
    const requestId = crypto.randomUUID();
    console.error(JSON.stringify({ event: 'push_request_failed', ...safe.toJSON(requestId) }));
    return json({ ok: false, error: safe.code, error_detail: safe.toJSON(requestId), requestId }, safe.status, origin === PROJECT_ORIGIN ? origin : PROJECT_ORIGIN);
  }
});
