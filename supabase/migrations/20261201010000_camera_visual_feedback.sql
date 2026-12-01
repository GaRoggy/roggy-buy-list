-- Camera captures, image evidence, event truth, and review feedback are separate records.
-- Images remain in the existing private local snapshot store; Supabase stores metadata only.

alter table public.camera_events
  add constraint camera_events_id_user_unique unique (id, user_id);

create table if not exists public.camera_activity_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  camera_id text not null check (camera_id = 'front_door'),
  source_event_id text not null check (char_length(source_event_id) between 1 and 160),
  triggered_at timestamptz,
  trigger_type text,
  trigger_evidence jsonb not null default '{}'::jsonb,
  actual_person_presence text not null default 'unknown'
    check (actual_person_presence in ('unknown', 'person_present', 'no_person_present')),
  detection_correctness text not null default 'unknown'
    check (detection_correctness in ('unknown', 'correct', 'incorrect', 'uncertain')),
  created_at timestamptz not null default now(),
  unique (user_id, camera_id, source_event_id),
  unique (id, user_id)
);

create table if not exists public.camera_images (
  image_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_event_id uuid not null,
  camera_event_record_id uuid not null,
  camera_id text not null check (camera_id = 'front_door'),
  frame_id text not null check (char_length(frame_id) between 1 and 160),
  snapshot_name text not null check (snapshot_name = frame_id and snapshot_name ~ '^front_door_[0-9_-]+\.jpg$'),
  source_event_id text not null check (char_length(source_event_id) between 1 and 160),
  content_sha256 text check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$'),
  original_image_timestamp timestamptz,
  capture_requested_at timestamptz,
  frame_selection_timestamp timestamptz,
  capture_timestamp_origin text,
  selection_method text,
  is_selected boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (activity_event_id, user_id)
    references public.camera_activity_events(id, user_id) on delete cascade,
  foreign key (camera_event_record_id, user_id)
    references public.camera_events(id, user_id) on delete cascade,
  unique (user_id, camera_id, frame_id),
  unique (image_id, activity_event_id, user_id),
  unique (image_id, user_id)
);

create table if not exists public.camera_image_predictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_id uuid not null,
  prediction_kind text not null check (prediction_kind in ('image_person_detection', 'vision_description')),
  revision integer not null default 1 check (revision > 0),
  model_name text not null check (char_length(model_name) between 1 and 128),
  model_version text not null default 'unknown' check (char_length(model_version) between 1 and 128),
  result jsonb not null default '{}'::jsonb,
  short_description text,
  full_description text,
  confidence numeric check (confidence is null or confidence between 0 and 1),
  bounding_boxes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (image_id, user_id) references public.camera_images(image_id, user_id) on delete cascade,
  unique (user_id, image_id, prediction_kind, model_name, model_version, revision)
);

create table if not exists public.camera_image_feedback_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_id uuid not null,
  activity_event_id uuid not null,
  revision integer not null check (revision > 0),
  request_id uuid not null,
  person_visibility text check (person_visibility is null or person_visibility in
    ('person_visible', 'no_person_visible', 'partially_visible', 'unsure')),
  description_accuracy text check (description_accuracy is null or description_accuracy in
    ('correct', 'mostly_correct', 'incorrect')),
  description_comment text check (description_comment is null or char_length(description_comment) <= 1200),
  capture_effectiveness text check (capture_effectiveness is null or capture_effectiveness in
    ('activity_captured', 'missed_person_or_activity', 'too_early', 'too_late', 'poor_frame', 'unknown')),
  capture_comment text check (capture_comment is null or char_length(capture_comment) <= 1200),
  is_deleted boolean not null default false,
  interpretation_status text not null default 'pending' check (interpretation_status in
    ('pending', 'candidate', 'validated', 'deployed', 'failed', 'not_applicable')),
  created_at timestamptz not null default now(),
  foreign key (image_id, activity_event_id, user_id)
    references public.camera_images(image_id, activity_event_id, user_id) on delete cascade,
  unique (user_id, image_id, revision),
  unique (user_id, image_id, request_id),
  unique (id, user_id)
);

create table if not exists public.camera_event_feedback_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_event_id uuid not null,
  revision integer not null check (revision > 0),
  request_id uuid not null,
  person_presence text not null default 'unknown' check (person_presence in
    ('unknown', 'person_present', 'no_person_present')),
  detector_correctness text not null default 'unknown' check (detector_correctness in
    ('unknown', 'correct', 'incorrect', 'uncertain')),
  event_comment text check (event_comment is null or char_length(event_comment) <= 1200),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (activity_event_id, user_id)
    references public.camera_activity_events(id, user_id) on delete cascade,
  unique (user_id, activity_event_id, revision),
  unique (user_id, activity_event_id, request_id)
);

create table if not exists public.camera_feedback_interpretations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feedback_revision_id uuid not null unique,
  image_id uuid not null,
  activity_event_id uuid not null,
  model_name text not null check (char_length(model_name) between 1 and 128),
  model_version text not null check (char_length(model_version) between 1 and 128),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  status text not null default 'candidate' check (status in ('candidate', 'validated', 'deployed', 'rejected', 'invalidated')),
  created_at timestamptz not null default now(),
  foreign key (feedback_revision_id, user_id)
    references public.camera_image_feedback_revisions(id, user_id) on delete cascade,
  foreign key (image_id, activity_event_id, user_id)
    references public.camera_images(image_id, activity_event_id, user_id) on delete cascade
);

create table if not exists public.camera_learning_examples (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feedback_revision_id uuid not null,
  image_id uuid not null,
  activity_event_id uuid not null,
  example_kind text not null check (example_kind in
    ('image_person_visibility', 'description_correction', 'capture_effectiveness', 'event_person_presence', 'event_detection_correctness', 'frame_selection')),
  source_event_id text not null check (char_length(source_event_id) between 1 and 160),
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 200),
  label jsonb not null check (jsonb_typeof(label) = 'object'),
  lifecycle_status text not null default 'candidate' check (lifecycle_status in
    ('candidate', 'validated', 'deployed', 'rejected', 'invalidated')),
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  deployed_at timestamptz,
  foreign key (image_id, activity_event_id, user_id)
    references public.camera_images(image_id, activity_event_id, user_id) on delete cascade,
  foreign key (feedback_revision_id, user_id)
    references public.camera_image_feedback_revisions(id, user_id) on delete cascade,
  unique (user_id, dedupe_key, example_kind)
);

create index if not exists camera_activity_events_owner_time_idx
  on public.camera_activity_events (user_id, triggered_at desc);
create index if not exists camera_images_owner_event_idx
  on public.camera_images (user_id, activity_event_id, created_at);
create index if not exists camera_image_feedback_owner_image_idx
  on public.camera_image_feedback_revisions (user_id, image_id, revision desc);
create index if not exists camera_event_feedback_owner_event_idx
  on public.camera_event_feedback_revisions (user_id, activity_event_id, revision desc);
create index if not exists camera_learning_examples_owner_state_idx
  on public.camera_learning_examples (user_id, lifecycle_status, created_at desc);

create or replace function public.delete_orphan_camera_activity_event()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (select 1 from public.camera_images i where i.activity_event_id = old.activity_event_id) then
    delete from public.camera_activity_events e
    where e.id = old.activity_event_id and e.user_id = old.user_id;
  end if;
  return old;
end;
$$;
revoke all on function public.delete_orphan_camera_activity_event() from public, anon, authenticated;
drop trigger if exists camera_images_remove_orphan_event on public.camera_images;
create trigger camera_images_remove_orphan_event
  after delete on public.camera_images
  for each row execute function public.delete_orphan_camera_activity_event();

-- Existing retained rows are one image each until a shared source capture ID is available.
insert into public.camera_activity_events
  (user_id, camera_id, source_event_id, triggered_at, trigger_type, trigger_evidence)
select user_id, camera_id, coalesce(nullif(analysis->>'source_event_id', ''), nullif(analysis->>'capture_id', ''), event_key),
       null, min(analysis->>'trigger'),
       jsonb_build_object('source', min(analysis->>'source'), 'legacy_event_record', true)
from public.camera_events
group by user_id, camera_id, coalesce(nullif(analysis->>'source_event_id', ''), nullif(analysis->>'capture_id', ''), event_key)
on conflict (user_id, camera_id, source_event_id) do nothing;

insert into public.camera_images
  (user_id, activity_event_id, camera_event_record_id, camera_id, frame_id, snapshot_name,
   source_event_id, content_sha256, original_image_timestamp, capture_requested_at,
   frame_selection_timestamp, capture_timestamp_origin, selection_method, is_selected)
select e.user_id, ae.id, e.id, e.camera_id, e.snapshot_name, e.snapshot_name,
        coalesce(nullif(e.analysis->>'source_event_id', ''), nullif(e.analysis->>'capture_id', ''), e.event_key), null, null, null, null,
       e.analysis->>'capture_timestamp_origin', null, true
from public.camera_events e
join public.camera_activity_events ae
  on ae.user_id = e.user_id and ae.camera_id = e.camera_id
  and ae.source_event_id = coalesce(nullif(e.analysis->>'source_event_id', ''), nullif(e.analysis->>'capture_id', ''), e.event_key)
on conflict (user_id, camera_id, frame_id) do nothing;

insert into public.camera_image_predictions
  (user_id, image_id, prediction_kind, revision, model_name, model_version, result,
   short_description, full_description, confidence, bounding_boxes)
select e.user_id, i.image_id, 'vision_description', 1,
       coalesce(nullif(e.analysis->>'inference_model', ''), 'unknown'),
       coalesce(nullif(e.analysis->>'vision_mode', ''), 'unknown'), e.analysis,
       e.short_description, e.full_description, null, '[]'::jsonb
from public.camera_events e
join public.camera_images i on i.camera_event_record_id = e.id and i.user_id = e.user_id
on conflict (user_id, image_id, prediction_kind, model_name, model_version, revision) do nothing;

insert into public.camera_image_predictions
  (user_id, image_id, prediction_kind, revision, model_name, model_version, result,
   confidence, bounding_boxes)
select e.user_id, i.image_id, 'image_person_detection', 1,
       coalesce(nullif(e.analysis#>>'{detection_evidence,detector_id}', ''), 'camera_vision'),
       'recorded', jsonb_build_object('person_detected', e.analysis->'person_detected',
          'people_count', e.analysis->'people_count', 'detection_evidence', e.analysis->'detection_evidence'),
       null, coalesce(e.analysis#>'{detection_evidence,boxes}', '[]'::jsonb)
from public.camera_events e
join public.camera_images i on i.camera_event_record_id = e.id and i.user_id = e.user_id
on conflict (user_id, image_id, prediction_kind, model_name, model_version, revision) do nothing;

create or replace view public.camera_image_feedback_current
with (security_invoker = true) as
select * from (
  select distinct on (user_id, image_id) *
  from public.camera_image_feedback_revisions
  order by user_id, image_id, revision desc
) latest where not latest.is_deleted;

create or replace view public.camera_event_feedback_current
with (security_invoker = true) as
select * from (
  select distinct on (user_id, activity_event_id) *
  from public.camera_event_feedback_revisions
  order by user_id, activity_event_id, revision desc
) latest where not latest.is_deleted;

alter table public.camera_activity_events enable row level security;
alter table public.camera_images enable row level security;
alter table public.camera_image_predictions enable row level security;
alter table public.camera_image_feedback_revisions enable row level security;
alter table public.camera_event_feedback_revisions enable row level security;
alter table public.camera_feedback_interpretations enable row level security;
alter table public.camera_learning_examples enable row level security;

revoke all on public.camera_activity_events, public.camera_images, public.camera_image_predictions,
  public.camera_image_feedback_revisions, public.camera_event_feedback_revisions,
  public.camera_feedback_interpretations, public.camera_learning_examples from anon, authenticated;
grant select on public.camera_activity_events, public.camera_images, public.camera_image_predictions,
  public.camera_image_feedback_revisions, public.camera_event_feedback_revisions,
  public.camera_feedback_interpretations, public.camera_learning_examples to authenticated;
grant all on public.camera_activity_events, public.camera_images, public.camera_image_predictions,
  public.camera_image_feedback_revisions, public.camera_event_feedback_revisions,
  public.camera_feedback_interpretations, public.camera_learning_examples to service_role;

drop policy if exists camera_activity_events_owner_read on public.camera_activity_events;
create policy camera_activity_events_owner_read on public.camera_activity_events
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_images_owner_read on public.camera_images;
create policy camera_images_owner_read on public.camera_images
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_image_predictions_owner_read on public.camera_image_predictions;
create policy camera_image_predictions_owner_read on public.camera_image_predictions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_image_feedback_owner_read on public.camera_image_feedback_revisions;
create policy camera_image_feedback_owner_read on public.camera_image_feedback_revisions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_event_feedback_owner_read on public.camera_event_feedback_revisions;
create policy camera_event_feedback_owner_read on public.camera_event_feedback_revisions
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_feedback_interpretations_owner_read on public.camera_feedback_interpretations;
create policy camera_feedback_interpretations_owner_read on public.camera_feedback_interpretations
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists camera_learning_examples_owner_read on public.camera_learning_examples;
create policy camera_learning_examples_owner_read on public.camera_learning_examples
  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.camera_image_feedback_current, public.camera_event_feedback_current from anon, authenticated;
grant select on public.camera_image_feedback_current, public.camera_event_feedback_current to authenticated;
grant select on public.camera_image_feedback_current, public.camera_event_feedback_current to service_role;
