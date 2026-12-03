-- Plants shelf: public, evidence-labelled species knowledge plus owner-scoped care records.
create table public.plant_species (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  common_name text not null,
  scientific_name text not null,
  identification_note text not null default '',
  image_path text not null,
  knowledge jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.plant_research_sources (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  title text not null,
  organization text not null,
  url text,
  source_kind text not null check (source_kind in ('user_document','extension','botanical_database','university','other')),
  accessed_on date,
  limitations text not null default '',
  created_at timestamptz not null default now()
);
create table public.plant_research_findings (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  species_id text not null references public.plant_species(id) on delete cascade,
  source_id text not null references public.plant_research_sources(id) on delete restrict,
  topic text not null,
  finding text not null,
  evidence_class text not null check (evidence_class in ('primary_experiment','peer_reviewed','extension_guidance','botanical_reference','owner_supplied_research','engineering_assumption','extrapolation')),
  confidence text not null check (confidence in ('high','moderate','low','provisional')),
  applicability text not null,
  assumptions text not null default '',
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  unique(id, species_id)
);
create table public.plant_environment_targets (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  species_id text not null references public.plant_species(id) on delete cascade,
  metric text not null,
  target_min numeric,
  target_max numeric,
  trigger_value numeric,
  unit text not null,
  target_kind text not null check (target_kind in ('growth_target','care_guidance','provisional_trigger','general_guidance')),
  evidence_class text not null check (evidence_class in ('primary_experiment','peer_reviewed','extension_guidance','botanical_reference','owner_supplied_research','engineering_assumption','extrapolation')),
  confidence text not null check (confidence in ('high','moderate','low','provisional')),
  source_id text not null references public.plant_research_sources(id) on delete restrict,
  applicability text not null,
  assumptions text not null default '',
  revision integer not null default 1 check (revision > 0),
  recorded_at timestamptz not null default now(),
  check (target_min is not null or target_max is not null or trigger_value is not null),
  check (target_min is null or target_max is null or target_min <= target_max)
);

-- Each physical pot is an independent, owner-private plant; species can have any number of pots.
create table public.plants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  species_id text not null references public.plant_species(id) on delete restrict,
  nickname text not null default '',
  cultivar text,
  identification_confidence text not null default 'provisional' check (identification_confidence in ('confirmed','probable','provisional','unknown')),
  acquired_at date,
  planted_at date,
  active boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, user_id)
);
create table public.plant_sensors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  provider text not null check (provider in ('zigbee2mqtt','home_assistant','manual','other')),
  external_id text,
  display_name text not null default '',
  availability text not null default 'unknown' check (availability in ('online','offline','unknown')),
  battery_percent numeric check (battery_percent between 0 and 100),
  last_seen_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(id, user_id),
  unique(user_id, provider, external_id)
);
create table public.plant_sensor_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  sensor_id uuid not null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (sensor_id,user_id) references public.plant_sensors(id,user_id) on delete cascade,
  check (ended_at is null or ended_at >= assigned_at)
);
create unique index plant_sensor_one_active_assignment on public.plant_sensor_assignments(sensor_id) where ended_at is null;
create unique index plant_one_active_sensor on public.plant_sensor_assignments(plant_id) where ended_at is null;
create table public.plant_sensor_calibrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  sensor_id uuid not null,
  substrate text not null,
  raw_dry numeric not null,
  raw_wet numeric not null,
  vwc_dry_percent numeric not null default 0 check (vwc_dry_percent between 0 and 100),
  vwc_wet_percent numeric not null check (vwc_wet_percent between 0 and 100),
  field_capacity_vwc_percent numeric check (field_capacity_vwc_percent between 0 and 100),
  calibration_method text not null,
  calibrated_at timestamptz not null default now(),
  retired_at timestamptz,
  notes text not null default '',
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (sensor_id,user_id) references public.plant_sensors(id,user_id) on delete cascade,
  check (raw_wet <> raw_dry), check (vwc_wet_percent > vwc_dry_percent),
  unique(id,user_id)
);
create unique index plant_one_active_sensor_calibration on public.plant_sensor_calibrations(plant_id,sensor_id) where retired_at is null;
create table public.plant_sensor_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  sensor_id uuid not null,
  observed_at timestamptz not null,
  metric text not null check (metric in ('soil_moisture','soil_temperature','ambient_temperature','relative_humidity','illuminance','ppfd','dli','battery')),
  raw_value numeric not null,
  raw_unit text not null,
  calibrated_vwc_percent numeric check (calibrated_vwc_percent between 0 and 100),
  available_water_depletion_percent numeric check (available_water_depletion_percent between 0 and 100),
  calibration_id uuid,
  quality text not null default 'valid' check (quality in ('valid','stale','invalid','suspect')),
  source_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (sensor_id,user_id) references public.plant_sensors(id,user_id) on delete cascade,
  foreign key (calibration_id,user_id) references public.plant_sensor_calibrations(id,user_id) on delete restrict,
  unique(id,user_id),
  unique(sensor_id,metric,observed_at)
);
create index plant_sensor_measurements_plant_time on public.plant_sensor_measurements(plant_id,metric,observed_at desc);
create table public.plant_environment_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  source_sensor_id uuid,
  observed_at timestamptz not null default now(),
  metric text not null check (metric in ('soil_moisture','soil_temperature','ambient_temperature','relative_humidity','illuminance','ppfd','dli')),
  value numeric not null,
  unit text not null,
  method text not null default 'manual' check (method in ('manual','sensor','derived')),
  quality text not null default 'valid' check (quality in ('valid','stale','invalid','suspect')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (source_sensor_id,user_id) references public.plant_sensors(id,user_id) on delete restrict
);
create table public.plant_watering_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  event_at timestamptz not null default now(),
  event_origin text not null default 'manual' check (event_origin in ('manual','inferred','automated')),
  confidence numeric check (confidence between 0 and 1),
  water_volume_ml numeric check (water_volume_ml > 0),
  water_source text,
  water_temperature_c numeric,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  unique(id,user_id)
);
create index plant_watering_events_plant_time on public.plant_watering_events(plant_id,event_at desc);
create table public.plant_fertilization_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  watering_event_id uuid,
  event_at timestamptz not null default now(),
  product text not null default '',
  npk text,
  solution_ec_ms_cm numeric,
  volume_ml numeric check (volume_ml > 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (watering_event_id,user_id) references public.plant_watering_events(id,user_id) on delete restrict
);
create table public.plant_repotting_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  event_at timestamptz not null default now(),
  previous_pot_volume_l numeric,
  new_pot_volume_l numeric,
  substrate text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade
);
create table public.plant_growth_observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  observed_at timestamptz not null default now(),
  plant_height_cm numeric,
  canopy_width_cm numeric,
  leaf_count integer check (leaf_count >= 0),
  new_leaves integer check (new_leaves >= 0),
  leaf_length_cm numeric,
  leaf_width_cm numeric,
  stem_length_cm numeric,
  branch_count integer check (branch_count >= 0),
  stolon_count integer check (stolon_count >= 0),
  root_observation text,
  health_observation text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  unique(id,user_id)
);
create table public.plant_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  storage_path text not null,
  captured_at timestamptz not null default now(),
  growth_observation_id uuid,
  caption text not null default '',
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (growth_observation_id,user_id) references public.plant_growth_observations(id,user_id) on delete restrict,
  unique(storage_path)
);
create table public.plant_learned_relationships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  relationship text not null,
  estimate jsonb not null,
  method text not null,
  confidence text not null default 'low' check (confidence in ('high','moderate','low','provisional')),
  status text not null default 'draft' check (status in ('draft','reviewed','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  unique(id,user_id)
);
create table public.plant_learned_relationship_evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  relationship_id uuid not null,
  plant_id uuid not null,
  measurement_id uuid,
  watering_event_id uuid,
  growth_observation_id uuid,
  research_finding_id text references public.plant_research_findings(id) on delete restrict,
  evidence_note text not null default '',
  created_at timestamptz not null default now(),
  foreign key (relationship_id,user_id) references public.plant_learned_relationships(id,user_id) on delete cascade,
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  foreign key (measurement_id,user_id) references public.plant_sensor_measurements(id,user_id) on delete restrict,
  foreign key (watering_event_id,user_id) references public.plant_watering_events(id,user_id) on delete restrict,
  foreign key (growth_observation_id,user_id) references public.plant_growth_observations(id,user_id) on delete restrict,
  check (measurement_id is not null or watering_event_id is not null or growth_observation_id is not null or research_finding_id is not null)
);
create table public.plant_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plant_id uuid not null,
  recommendation text not null,
  action text not null default 'monitor' check (action in ('monitor','water','adjust_light','adjust_environment','repot','fertilize','inspect')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  status text not null default 'active' check (status in ('active','completed','dismissed')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (plant_id,user_id) references public.plants(id,user_id) on delete cascade,
  unique(id,user_id)
);
create table public.plant_recommendation_evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recommendation_id uuid not null,
  measurement_id uuid,
  watering_event_id uuid,
  growth_observation_id uuid,
  research_finding_id text references public.plant_research_findings(id) on delete restrict,
  target_id text references public.plant_environment_targets(id) on delete restrict,
  evidence_note text not null default '',
  created_at timestamptz not null default now(),
  foreign key (recommendation_id,user_id) references public.plant_recommendations(id,user_id) on delete cascade,
  foreign key (measurement_id,user_id) references public.plant_sensor_measurements(id,user_id) on delete restrict,
  foreign key (watering_event_id,user_id) references public.plant_watering_events(id,user_id) on delete restrict,
  foreign key (growth_observation_id,user_id) references public.plant_growth_observations(id,user_id) on delete restrict
);

-- Public read-only botanical knowledge; every personal record is private to its owner.
alter table public.plant_species enable row level security;
alter table public.plant_research_sources enable row level security;
alter table public.plant_research_findings enable row level security;
alter table public.plant_environment_targets enable row level security;
revoke all on public.plant_species,public.plant_research_sources,public.plant_research_findings,public.plant_environment_targets from anon,authenticated;
grant select on public.plant_species,public.plant_research_sources,public.plant_research_findings,public.plant_environment_targets to anon,authenticated;
create policy plant_species_read on public.plant_species for select to anon,authenticated using (true);
create policy plant_sources_read on public.plant_research_sources for select to anon,authenticated using (true);
create policy plant_findings_read on public.plant_research_findings for select to anon,authenticated using (true);
create policy plant_targets_read on public.plant_environment_targets for select to anon,authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['plants','plant_sensors','plant_sensor_assignments','plant_sensor_calibrations','plant_sensor_measurements','plant_environment_measurements','plant_watering_events','plant_fertilization_events','plant_repotting_events','plant_growth_observations','plant_photos','plant_learned_relationships','plant_learned_relationship_evidence','plant_recommendations','plant_recommendation_evidence'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select, insert, update, delete on public.%I to authenticated',t);
    execute format('create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',t || '_owner_all',t);
  end loop;
end $$;

create or replace function public.record_plant_watering(
  p_plant_id uuid,
  p_event_at timestamptz default now(),
  p_water_volume_ml numeric default null,
  p_fertilizer_product text default null,
  p_fertilizer_npk text default null,
  p_fertilizer_solution_ec_ms_cm numeric default null,
  p_notes text default ''
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare event_id uuid; owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  insert into public.plant_watering_events(user_id,plant_id,event_at,water_volume_ml,notes)
  values(owner_id,p_plant_id,p_event_at,p_water_volume_ml,coalesce(p_notes,'')) returning id into event_id;
  if nullif(trim(coalesce(p_fertilizer_product,'')),'') is not null then
    insert into public.plant_fertilization_events(user_id,plant_id,watering_event_id,event_at,product,npk,solution_ec_ms_cm,volume_ml,notes)
    values(owner_id,p_plant_id,event_id,p_event_at,p_fertilizer_product,p_fertilizer_npk,p_fertilizer_solution_ec_ms_cm,p_water_volume_ml,coalesce(p_notes,''));
  end if;
  return event_id;
end $$;
revoke all on function public.record_plant_watering(uuid,timestamptz,numeric,text,text,numeric,text) from public,anon;
grant execute on function public.record_plant_watering(uuid,timestamptz,numeric,text,text,numeric,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('plant-photos','plant-photos',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
create policy plant_photos_owner_select on storage.objects for select to authenticated using (bucket_id='plant-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy plant_photos_owner_insert on storage.objects for insert to authenticated with check (bucket_id='plant-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy plant_photos_owner_update on storage.objects for update to authenticated using (bucket_id='plant-photos' and (storage.foldername(name))[1]=(select auth.uid())::text) with check (bucket_id='plant-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy plant_photos_owner_delete on storage.objects for delete to authenticated using (bucket_id='plant-photos' and (storage.foldername(name))[1]=(select auth.uid())::text);

insert into public.plant_research_sources(id,title,organization,url,source_kind,accessed_on,limitations) values
('coffee-user-research','Maximizing Indoor Vegetative Growth of Coffee Plants in Cedar Rapids, Iowa','User-provided research document',null,'user_document',current_date,'Original document preserved locally with its original citation markers. The pasted text did not include the bibliography URLs needed to resolve those markers.'),
('episcia-ncsu','Episcia cupreata','North Carolina State Extension','https://plants.ces.ncsu.edu/plants/episcia-cupreata/','extension',current_date,'Horticultural profile; care ranges are not a controlled growth optimization trial.'),
('episcia-uaex','Flame Violet (Episcia cupreata)','University of Arkansas Cooperative Extension','https://www.uaex.uada.edu/yard-garden/resource-library/plant-week/Episcia-cupreata-Flame-Violet-03-22-2019.aspx','extension',current_date,'General cultivation profile.'),
('episcia-kew','Episcia cupreata','Royal Botanic Gardens, Kew','https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:380772-1','botanical_database',current_date,'Taxonomic and geographic reference.'),
('begonia-ufifas','Polka-Dot Begonia','University of Florida IFAS Extension','https://sfyl.ifas.ufl.edu/media/sfylifasufledu/santa-rosa/docs/pdfs/demo-garden-5/Polka-Dot-Begonia-final.pdf','extension',current_date,'Horticultural profile; pH range is generic source guidance and not a validated container optimum.'),
('begonia-kew','Begonia maculata','Royal Botanic Gardens, Kew','https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:105130-1','botanical_database',current_date,'Taxonomic and geographic reference.'),
('pothos-uw','Pothos (Epipremmum aureum)','University of Wisconsin-Madison Extension','https://hort.extension.wisc.edu/articles/pothos-epipremmum-aureum/','extension',current_date,'General indoor plant guidance; not a controlled growth optimization experiment.'),
('iowa-houseplants','How to Care for Houseplants','Iowa State University Extension and Outreach','https://yardandgarden.extension.iastate.edu/how-to/how-care-houseplants','extension',current_date,'General houseplant advice, not species-specific targets.'),
('iowa-supplemental-light','Growing Indoor Plants Under Supplemental Lights','Iowa State University Extension and Outreach','https://yardandgarden.extension.iastate.edu/how-to/growing-indoor-plants-under-supplemental-lights/important-considerations-providing-supplemental-light-indoor-plants','extension',current_date,'General indoor-light guidance; duration and DLI are not species-specific optima.'),
('iowa-mums','Growing Chrysanthemums in Iowa','Iowa State University Extension and Outreach','https://yardandgarden.extension.iastate.edu/how-to/growing-chrysanthemums-iowa','extension',current_date,'Covers garden and florist mums; species/cultivar and indoor growth response vary.'),
('tradescantia-uw','Tradescantia zebrina','University of Wisconsin-Madison Extension','https://hort.extension.wisc.edu/articles/tradescantia-zebrina/','extension',current_date,'May 2026 profile is one Tradescantia species and is not evidence that the owner plant is T. zebrina.'),
('tradescantia-ncsu','Tradescantia zebrina','North Carolina State Extension','https://plants.ces.ncsu.edu/plants/tradescantia-zebrina/','extension',current_date,'Example species profile only; owner identification remains unresolved.')
on conflict(id) do update set title=excluded.title,organization=excluded.organization,url=excluded.url,source_kind=excluded.source_kind,accessed_on=excluded.accessed_on,limitations=excluded.limitations;

insert into public.plant_species(id,common_name,scientific_name,identification_note,image_path,knowledge) values
('flame-violet','Flame Violet','Episcia cupreata','Representative species profile; actual cultivar and pot identity unconfirmed.','assets/plants/flame-violet.jpg',jsonb_build_object('confidence','probable','overview','Tropical creeping Gesneriad with colorful foliage and runners (stolons). Prioritize warm, stable conditions, bright filtered light, evenly moist but aerated substrate, and rooting selected stolons to increase plant mass.','range','Tropical Central and South America; taxonomic source profile should be consulted for precise range.','habitat','Humid tropical forest understory; avoid treating direct midday sun as equivalent to bright filtered light.','habit','Creeping rosette with trailing stolons.','dimensions','Variable in cultivation; no source-supported mature-size target stored.','watering','Keep substrate lightly and evenly moist with drainage and root aeration; use pot weight and substrate drying as cues. No calibrated moisture threshold is established.','light','Bright filtered or indirect light; acclimate gradually. General Iowa supplemental-light duration is context only, not a species optimum.','climate','Warm, humid, stable indoor conditions; avoid cold drafts and stagnant wet foliage. No validated numeric VPD target stored.','soil','Porous, moisture-retentive, freely draining medium; source-specific substrate recipe and pH were not verified.','fertilizer','Use conservative, complete fertilizer only during active growth; no verified concentration or EC target stored.','growth','Root selected stolons while attached, then separate after roots establish. This can increase plant count/coverage; it does not establish that one rosette grows larger faster.','health','Watch for limp foliage, stalled growth, bleaching/scorching, persistently wet mix, and pests. These symptoms are nonspecific; inspect roots and substrate before diagnosing.','limitations','No source-provided experimental growth optima; recommendations are extension-level horticulture and cautious synthesis.')),
('begonia-maculata','Begonia','Begonia maculata','Common name and species are a provisional identification pending owner confirmation.','assets/plants/begonia-maculata.jpg',jsonb_build_object('confidence','provisional','overview','Brazilian cane begonia with spotted leaves. Maintain bright indirect light, active growth, even moisture with drainage, and enough space/support for canes; prune selectively to manage height and encourage branching.','range','Brazil, based on the cited UF/IFAS profile.','habitat','Tropical forest conditions; exact species microhabitat not resolved in the cited horticultural source.','habit','Erect cane-forming shrub.','dimensions','UF/IFAS profile reports roughly 2–3 ft high and 1–2 ft wide; cultivated size depends on pruning and environment.','watering','Water thoroughly enough to wet the root zone, then allow some drying; do not leave standing water. No calibrated per-pot threshold.','light','Bright indirect light; avoid abrupt transfer to intense direct sun.','climate','Warm indoor conditions with airflow and moderate humidity; exact optimum and VPD not established here.','soil','Well-drained container medium. UF/IFAS pH guidance is not a demonstrated optimum for this pot.','fertilizer','Balanced dilute fertilizer during active growth; no verified concentration or substrate EC target stored.','growth','Cane pruning can control height and promote side shoots; supporting upright canes favors height, while pinching/pruning favors branching.','health','Leaf drop, crispy margins, pale foliage, spots or rot each have multiple possible causes. Check light, temperature, watering, pests and roots before concluding.','limitations','The UF/IFAS profile supplies general dimensions/care; no experimental lighting, VPD, substrate-EC, or fertilizer optima were verified.')),
('pothos','Pothos','Epipremnum aureum','Species name standardized to current botanical spelling; the cited UW page has a typographic variant in its URL/title.','assets/plants/pothos.jpg',jsonb_build_object('confidence','high','overview','Climbing/trailing aroid. More light generally supports stronger growth and variegation; provide a climbable support with attachment points for larger leaves, or prune/pin back for a compact trailing form. These are distinct growth goals.','range','Tropical French Polynesia origin is commonly reported, but no geographic source was ingested for this record; range omitted pending verification.','habitat','Tropical climbing growth habit; specific wild ecology requires a dedicated botanical source.','habit','Climbing or trailing vine.','dimensions','Potentially long in cultivation; no fixed mature dimension because support and pruning define shape.','watering','Allow the surface/upper mix to dry between waterings; avoid waterlogging. Watering interval depends on pot, light, temperature and season.','light','Filtered/indirect light; lower light can reduce variegation and growth. Acclimate to stronger light.','climate','UW extension describes warm conditions; use as broad care guidance, not a measured optimum for this home.','soil','Medium, aerated, freely draining potting mix.','fertilizer','Routine modest feeding during active growth; winter feeding reduced. No numeric dose stored.','growth','Attach a growing vine to a moist pole/board for climbing and potentially larger mature leaves; trailing/pruning favors a different form.','health','Yellowing, limpness, weak variegation and slow growth have several possible causes. Inspect light, root moisture and pests. Plant contains insoluble calcium oxalate and is irritating if chewed.','limitations','Guidance is extension horticulture, not a controlled optimization experiment.')),
('chrysanthemum','Chrysanthemum','Chrysanthemum spp.','Genus-level identity only; species, cultivar, florist/garden type and photoperiod response are unconfirmed.','assets/plants/chrysanthemum.jpg',jsonb_build_object('confidence','provisional','overview','Keep at genus level until cultivar/type is confirmed. Chrysanthemum flowering is photoperiod-sensitive; uninterrupted long nights can induce flowering in responsive cultivars. Manipulating photoperiod for flowers may reduce time allocated to vegetative growth.','range','Unresolved without species identification.','habitat','Unresolved at genus-level identification.','habit','Species and cultivar dependent; representative image is illustrative.','dimensions','Cultivar and pruning dependent; no target stored.','watering','Keep root zone evenly supplied while draining freely; check surface and pot weight. Avoid standing water.','light','Bright light is generally needed. Day length is a flowering control for responsive cultivars, not simply a brightness target.','climate','Iowa State distinguishes florist mums (cooler indoor display guidance) from hardy garden mums; owner plant type not known.','soil','Well-drained container medium; no verified species-level pH or EC target.','fertilizer','Active vegetative growth and flowering programs differ; do not apply a numeric program before type is known.','growth','Pinching can increase branching but delays flowering and can change total flower size/number. Photoperiod can shift resources from vegetative growth to reproduction.','health','Wilting, yellowing, leaf spots and poor flowering require checks for water, light, temperature, pests and disease; no symptom is diagnostic alone.','limitations','Taxon unresolved. Iowa State source discusses multiple mum types and cannot establish exact targets for this plant.')),
('tradescantia','Tradescantia','Tradescantia spp. (species pending confirmation)','Representative image depicts T. zebrina; owner plant has not been identified to species.','assets/plants/tradescantia-genus.jpg',jsonb_build_object('confidence','provisional','overview','Creeping/spreading Tradescantia; exact species remains to be confirmed. Bright indoor light supports compact, colorful growth in T. zebrina, but that species-specific observation must not be generalized as confirmed identity.','range','Unresolved at genus-level owner identification.','habitat','Species-dependent; not assigned until identification.','habit','Creeping or trailing; species-dependent.','dimensions','Pruning and node spacing determine spread; no numeric target stored.','watering','For the cited T. zebrina example, allow mix to dry between watering; verify owner species before adopting as exact requirement.','light','Bright indoor light in UW T. zebrina profile; low light is associated with straggly growth and reduced color in that example.','climate','Species-level temperature and humidity optima not stored.','soil','Freely draining potting medium; numeric pH/EC not verified.','fertilizer','No verified species-specific fertilizer dose stored.','growth','Horizontal node contact can root and spread; pruning can produce a fuller display. This optimizes spread/branching, not necessarily individual stem length.','health','Leggy growth, dull color, leaf loss or rot may reflect light, water, temperature or pests; symptoms are nonspecific.','limitations','The only detailed extension profile ingested is Tradescantia zebrina, an example species, not an identification of this specimen.')),
('coffee-arabica','Coffee Plant','Coffea arabica','Presumed identification only; species and each pot/seedling should be confirmed separately.','assets/plants/coffee-arabica.jpg',jsonb_build_object('confidence','provisional','overview','User supplied a detailed Cedar Rapids indoor vegetative-growth research document. Preserve it intact and keep its PPFD/moisture recommendations explicitly provisional where evidence or measurement assumptions are limited.','range','The supplied research identifies presumed C. arabica; a geographic-range citation was not provided in the pasted bibliography.','habitat','Research treats indoor cultivated plants; wild ecological context not independently verified.','habit','Evergreen woody shrub/small tree; growth form varies with pruning and seedling age.','dimensions','No universal indoor size goal. Maintain each pot separately; seedling separation and root volume are discussed in the supplied document.','watering','Use top watering to thoroughly wet the root zone and allow complete drainage; do not equate a manual water event with measured wetness. A 30–45% available-water-depletion band is a provisional engineering trigger, not an experimentally proven optimum.','light','The supplied document proposes about 300–350 µmol m⁻² s⁻¹ PPFD for approximately 13 h/day (about 14–16.4 mol m⁻² d⁻¹) as a growth-oriented starting range; acclimate and validate per plant. Lux conversion is spectrum-dependent and not stored as an equivalent.','climate','The supplied document proposes days around 23–26 °C, nights around 18–21 °C, and RH around 60–70% as a starting target. These remain research proposals, not measured home conditions or validated universal optima.','soil','Research discusses a moisture-retentive but aerated mix with coir/peat, bark and perlite. Use pot volume/root ball and drainage; exact proportions/pH/EC remain source-qualified in the full document.','fertilizer','Use the supplied research section and adjust only with growth/solution/substrate evidence. Do not confuse source-water EC, nutrient-solution EC and substrate EC.','growth','Optimize vegetative biomass while distinguishing plant size, branching, leaf size, and reproductive growth. Separate crowded seedlings and match pot/root volume; avoid interpreting generic pot size as a measured requirement.','health','Assess leaf symptoms together with root moisture, pH/EC, light, temperature and pests. A symptom alone does not diagnose a nutrient deficiency or disease.','limitations','Original citation markers were retained but bibliography URLs were absent from the supplied text. Numeric values are reported in the attached research and remain provisional pending source resolution and measurement/calibration.'))
on conflict(id) do update set common_name=excluded.common_name,scientific_name=excluded.scientific_name,identification_note=excluded.identification_note,image_path=excluded.image_path,knowledge=excluded.knowledge,updated_at=now();

insert into public.plant_research_findings(id,species_id,source_id,topic,finding,evidence_class,confidence,applicability,assumptions) values
('coffee-ppfd-proposal','coffee-arabica','coffee-user-research','light','The supplied research proposes PPFD 300–350 µmol m⁻² s⁻¹ for about 13 h/day, corresponding to DLI about 14.0–16.4 mol m⁻² d⁻¹.','owner_supplied_research','provisional','Indoor vegetative growth of presumed Coffea arabica in Cedar Rapids','Source bibliography markers were not resolvable from the pasted document; use as a starting hypothesis and acclimate.'),
('coffee-climate-proposal','coffee-arabica','coffee-user-research','temperature_humidity','The supplied research proposes daytime 23–26 °C, nighttime 18–21 °C and RH 60–70%.','owner_supplied_research','provisional','Indoor presumed Coffea arabica','Not a record of the owner home environment or controlled experiment.'),
('coffee-moisture-depletion-proposal','coffee-arabica','coffee-user-research','watering','About 30–45% available-water depletion is a provisional trigger band after substrate-specific calibration.','engineering_assumption','provisional','Each calibrated coffee pot only','Not absolute VWC; substrate, pot geometry and sensor calibration are required.'),
('pothos-climbing','pothos','pothos-uw','growth','A climbable support allows climbing growth; trailing/pruning creates a different plant form.','extension_guidance','moderate','Epipremnum aureum houseplant care','Leaf size depends on maturity and growing conditions.'),
('mum-photoperiod','chrysanthemum','iowa-mums','photoperiod','Responsive chrysanthemum cultivars flower under suitable short-day/long-night regimes; flowering control can trade off with vegetative growth.','extension_guidance','moderate','Cultivar-dependent; owner type unresolved','Do not apply a flowering schedule until cultivar/type is identified.'),
('tradescantia-example','tradescantia','tradescantia-uw','light_growth','The T. zebrina profile describes bright indoor light and associates low light with leggy, less colorful growth.','extension_guidance','moderate','Only if the owner plant is T. zebrina','Species identification is pending; representative profile is not proof of identity.')
on conflict(id) do update set finding=excluded.finding,confidence=excluded.confidence,applicability=excluded.applicability,assumptions=excluded.assumptions;

insert into public.plant_environment_targets(id,species_id,metric,target_min,target_max,trigger_value,unit,target_kind,evidence_class,confidence,source_id,applicability,assumptions) values
('coffee-ppfd-proposed','coffee-arabica','ppfd',300,350,null,'µmol m⁻² s⁻¹','growth_target','owner_supplied_research','provisional','coffee-user-research','Proposed starting point for indoor vegetative growth of presumed Coffea arabica.','Citation URLs unavailable in pasted source; not a proven cultivar-independent optimum.'),
('coffee-light-duration-proposed','coffee-arabica','photoperiod',13,13,null,'hours/day','growth_target','owner_supplied_research','provisional','coffee-user-research','Same proposed lighting setup as 300–350 PPFD.','Treat duration as a starting proposal; acclimate and observe.'),
('coffee-dli-proposed','coffee-arabica','dli',14,16.4,null,'mol m⁻² d⁻¹','growth_target','owner_supplied_research','provisional','coffee-user-research','Approximate DLI derived from supplied PPFD and 13-hour duration.','Calculated as PPFD × duration; range rounded.'),
('coffee-day-temp-proposed','coffee-arabica','day_temperature',23,26,null,'°C','growth_target','owner_supplied_research','provisional','coffee-user-research','Proposed indoor daytime target.','Needs validation against exact source and individual plant response.'),
('coffee-night-temp-proposed','coffee-arabica','night_temperature',18,21,null,'°C','growth_target','owner_supplied_research','provisional','coffee-user-research','Proposed indoor nighttime target.','Needs validation against exact source and individual plant response.'),
('coffee-rh-proposed','coffee-arabica','relative_humidity',60,70,null,'% RH','growth_target','owner_supplied_research','provisional','coffee-user-research','Proposed indoor RH target.','Does not imply measured humidity or a confirmed VPD optimum.'),
('coffee-moisture-depletion-proposed','coffee-arabica','available_water_depletion',30,45,null,'% depletion','provisional_trigger','engineering_assumption','provisional','coffee-user-research','Only after calibration for this individual pot/substrate.','Not raw sensor %, not VWC, and not a universal threshold.'),
('iowa-general-light-duration','flame-violet','photoperiod',12,14,null,'hours/day','general_guidance','extension_guidance','low','iowa-supplemental-light','General supplemental light context only; not an Episcia optimum.','One general source cannot define species-specific duration; do not use as hard target.')
on conflict(id) do update set target_min=excluded.target_min,target_max=excluded.target_max,unit=excluded.unit,assumptions=excluded.assumptions,recorded_at=now();
