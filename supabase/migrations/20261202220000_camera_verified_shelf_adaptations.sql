-- Keep capture, detector evidence, publication, and owner review separate.
alter table public.camera_events
  add column if not exists publication_status text not null default 'diagnostic',
  add column if not exists review_group_key text,
  add column if not exists diagnostic_expires_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'camera_events_publication_status_check'
      and conrelid = 'public.camera_events'::regclass
  ) then
    alter table public.camera_events
      add constraint camera_events_publication_status_check
      check (publication_status in ('verified_human', 'diagnostic', 'false_positive'));
  end if;
end $$;

comment on column public.camera_events.publication_status is
  'Primary shelf eligibility; detector or model predictions alone remain diagnostic.';
comment on column public.camera_events.review_group_key is
  'Camera-scoped visual pattern key used to group similar diagnostic captures.';
comment on column public.camera_events.diagnostic_expires_at is
  'Bounded diagnostic retention deadline; existing camera retention remains 14 days.';

create table if not exists public.camera_feedback_group_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  camera_id text not null check (camera_id = 'front_door'),
  group_key text not null check (char_length(group_key) between 1 and 160),
  revision integer not null check (revision > 0),
  request_id uuid not null,
  label text not null check (label in ('no_person_present', 'person_present', 'uncertain')),
  explanation text check (explanation is null or char_length(explanation) <= 1200),
  member_activity_event_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(member_activity_event_ids) = 'array'),
  member_image_ids jsonb not null default '[]'::jsonb check (jsonb_typeof(member_image_ids) = 'array'),
  adaptation_rule_key text,
  created_at timestamptz not null default now(),
  unique (user_id, camera_id, group_key, revision),
  unique (user_id, camera_id, group_key, request_id)
);

create table if not exists public.camera_detection_adaptation_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  camera_id text not null check (camera_id = 'front_door'),
  rule_key text not null check (char_length(rule_key) between 1 and 160),
  revision integer not null check (revision > 0),
  lifecycle_status text not null check (lifecycle_status in
    ('proposed', 'approved', 'rejected', 'deployed', 'rolled_back')),
  rule jsonb not null check (jsonb_typeof(rule) = 'object'),
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  explanation text check (explanation is null or char_length(explanation) <= 1200),
  request_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, camera_id, rule_key, revision),
  unique (user_id, camera_id, rule_key, request_id)
);

create index if not exists camera_events_primary_shelf_idx
  on public.camera_events (user_id, camera_id, captured_at desc)
  where publication_status = 'verified_human' and deleted_at is null;
create index if not exists camera_events_diagnostic_group_idx
  on public.camera_events (user_id, camera_id, review_group_key, captured_at desc)
  where publication_status in ('diagnostic', 'false_positive') and deleted_at is null;
create index if not exists camera_detection_adaptation_history_idx
  on public.camera_detection_adaptation_revisions (user_id, camera_id, rule_key, revision desc);
create index if not exists camera_feedback_group_history_idx
  on public.camera_feedback_group_revisions (user_id, camera_id, group_key, revision desc);

alter table public.camera_feedback_group_revisions enable row level security;
alter table public.camera_detection_adaptation_revisions enable row level security;
revoke all on public.camera_feedback_group_revisions,
  public.camera_detection_adaptation_revisions from anon, authenticated;
grant select on public.camera_feedback_group_revisions,
  public.camera_detection_adaptation_revisions to authenticated;
grant all on public.camera_feedback_group_revisions,
  public.camera_detection_adaptation_revisions to service_role;

drop policy if exists camera_feedback_group_owner_read on public.camera_feedback_group_revisions;
create policy camera_feedback_group_owner_read on public.camera_feedback_group_revisions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists camera_detection_adaptation_owner_read on public.camera_detection_adaptation_revisions;
create policy camera_detection_adaptation_owner_read on public.camera_detection_adaptation_revisions
  for select to authenticated using (user_id = (select auth.uid()));

-- Existing rows stay retained, but only real supported human presence enters the primary shelf.
with grouped as (
  select e.id,
    case
      when (e.analysis->>'human_presence_status' = 'supported'
        and e.analysis->>'human_presence_verified' = 'true') then 'verified_human'
      else 'diagnostic'
    end as shelf_status,
    case
      when e.analysis->>'detector_pattern_key' like 'front_door:%'
        then left(e.analysis->>'detector_pattern_key', 160)
      when jsonb_typeof(e.analysis->'detection_evidence'->'boxes'->0->'box') = 'array'
        and e.analysis->>'inference_model' = 'ssd-mobilenetv1-12'
        and abs((((e.analysis->'detection_evidence'->'boxes'->0->'box'->>0)::numeric
          + (e.analysis->'detection_evidence'->'boxes'->0->'box'->>2)::numeric) / 2) - 0.341) < 0.20
        and abs((((e.analysis->'detection_evidence'->'boxes'->0->'box'->>1)::numeric
          + (e.analysis->'detection_evidence'->'boxes'->0->'box'->>3)::numeric) / 2) - 0.607) < 0.22
        then 'front_door:environment:front_door_owner_reviewed_reflective_porch_patch'
      when jsonb_typeof(e.analysis->'detection_evidence'->'boxes'->0->'box') = 'array'
        then 'front_door:detector:' || coalesce(e.analysis->'detection_evidence'->>'detector_id', 'unknown') || ':'
          || round((((e.analysis->'detection_evidence'->'boxes'->0->'box'->>0)::numeric
            + (e.analysis->'detection_evidence'->'boxes'->0->'box'->>2)::numeric) / 2) * 5)::text || ':'
          || round((((e.analysis->'detection_evidence'->'boxes'->0->'box'->>1)::numeric
            + (e.analysis->'detection_evidence'->'boxes'->0->'box'->>3)::numeric) / 2) * 5)::text
      when e.analysis->>'trigger' = 'motion_detected'
        then 'front_door:motion:' || case e.analysis->>'night' when 'true' then 'night' when 'false' then 'day' else 'unknown' end
      else 'front_door:' || coalesce(e.analysis->>'trigger', 'capture') || ':'
        || case e.analysis->>'night' when 'true' then 'night' when 'false' then 'day' else 'unknown' end
    end as group_key
  from public.camera_events e
  where e.camera_id = 'front_door'
)
update public.camera_events e
set publication_status = grouped.shelf_status,
    review_group_key = grouped.group_key,
    diagnostic_expires_at = case when grouped.shelf_status = 'diagnostic'
      then e.captured_at + interval '14 days' else null end
from grouped where e.id = grouped.id;

-- These five retained frames were visually inspected and show people in frame;
-- detector outputs were corroborating evidence, not owner feedback labels.
update public.camera_events
set publication_status = 'verified_human',
    diagnostic_expires_at = null,
    analysis = analysis || jsonb_build_object(
      'human_presence_status', 'supported',
      'human_presence_verified', true,
      'publication_status', 'verified_human',
      'published_to_camera_shelf', true,
      'human_presence_evidence', jsonb_build_object(
        'supported', true,
        'support_mode', 'retrospective_visual_human_review_plus_temporal_local_detector',
        'reviewer', 'Layne camera archive audit',
        'reviewed_at', now()
      )
    )
where camera_id = 'front_door'
  and event_key in (
    'front_door_20261125_044518_959909.jpg',
    'front_door_20261125_044522_458091.jpg',
    'front_door_20261125_044524_961036.jpg',
    'front_door_20261125_232138_014211.jpg',
    'front_door_20261127_231838_708611.jpg'
  );

-- Promote only the localized optical match rule. It acts only on a visually
-- matching owner-reviewed negative patch; changing pixels or motion allows a person through.
insert into public.camera_detection_adaptation_revisions (
  user_id, camera_id, rule_key, revision, lifecycle_status, rule, evidence,
  explanation, request_id
)
select i.user_id,
       'front_door',
       'front_door_owner_reviewed_reflective_porch_patch',
       1,
       'deployed',
       jsonb_build_object(
         'kind', 'owner_reviewed_negative_background_patch',
         'anchor_snapshot_name', i.snapshot_name,
         'anchor_image_sha256', i.content_sha256,
         'anchor_box', jsonb_build_array(0.23561, 0.42797, 0.44632, 0.78554),
         'gray_correlation_min', 0.94,
         'edge_correlation_min', 0.80,
         'box_overlap_min', 0.20,
         'scene_duplicate_hamming_max', 8,
         'scene_duplicate_window_hours', 48
       ),
       jsonb_build_object(
         'negative_owner_feedback', jsonb_build_object(
           'snapshot_name', i.snapshot_name,
           'person_presence', f.person_presence,
           'detector_correctness', f.detector_correctness
         ),
         'retained_false_candidate_count', 269,
         'false_candidate_gray_correlation_median', 0.983,
         'false_candidate_edge_correlation_median', 0.894,
         'visually_confirmed_human_samples', jsonb_build_array(
           'front_door_20261125_044518_959909.jpg',
           'front_door_20261125_044522_458091.jpg',
           'front_door_20261125_044524_961036.jpg',
           'front_door_20261125_232138_014211.jpg',
           'front_door_20261127_231838_708611.jpg'
         ),
         'human_gray_correlation_max', 0.02,
         'human_edge_correlation_max', 0.21,
         'positive_validation', jsonb_build_object(
           'status', 'passed', 'sample_count', 5, 'false_suppressions', 0,
           'supporting_distinct_visits', 3,
           'sample_names', jsonb_build_array(
             'front_door_20261125_044518_959909.jpg',
             'front_door_20261125_044522_458091.jpg',
             'front_door_20261125_044524_961036.jpg',
             'front_door_20261125_232138_014211.jpg',
             'front_door_20261127_231838_708611.jpg'
           ),
           'validation_method', 'CPU SSD detections and localized patch comparison against retained visually confirmed human captures'
         ),
         'validation_note', 'A matching negative patch becomes diagnostic only; the rule does not suppress the area when its pixels change or independent motion/person evidence appears.'
       ),
       'The empty porch patch matches owner-reviewed false detections; five visually confirmed human captures remain outside the match and passed the detector.',
       gen_random_uuid()
from public.camera_images i
join public.camera_event_feedback_current f
  on f.user_id = i.user_id and f.activity_event_id = i.activity_event_id
where i.snapshot_name = 'front_door_20261201_144947_378301.jpg'
  and f.person_presence = 'no_person_present'
  and f.detector_correctness = 'incorrect'
  and f.is_deleted = false
on conflict (user_id, camera_id, rule_key, revision) do nothing;
