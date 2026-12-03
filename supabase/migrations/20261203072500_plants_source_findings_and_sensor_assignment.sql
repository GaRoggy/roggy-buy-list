insert into public.plant_research_findings(id,species_id,source_id,topic,finding,evidence_class,confidence,applicability,assumptions) values
('episcia-light-habit','flame-violet','episcia-ncsu','light_and_habit','The profile describes Episcia cupreata as a creeping plant with showy foliage and flowers, grown in bright filtered conditions rather than strong direct sun.','extension_guidance','moderate','Episcia cupreata houseplant culture','General horticultural profile, not a controlled lighting trial.'),
('episcia-stolon-care','flame-violet','episcia-uaex','propagation','Flame violet forms trailing stolons; propagation by stolon cuttings can establish additional plants.','extension_guidance','moderate','Episcia cupreata','Propagation changes plant count/coverage, not necessarily growth of the original rosette.'),
('begonia-origin-habit','begonia-maculata','begonia-ufifas','origin_and_habit','The cited UF/IFAS profile describes polka-dot begonia as a Brazilian cane-forming plant, with cultivated dimensions around 2–3 ft tall and 1–2 ft wide.','extension_guidance','moderate','Begonia maculata profile; owner identity is provisional','Pruning and indoor conditions affect size.'),
('begonia-pruning','begonia-maculata','begonia-ufifas','pruning','Cane pruning and pinching can manage height and encourage side branching; this trades maximum upright height for a bushier form.','extension_guidance','moderate','Begonia maculata houseplant culture','The branching trade-off is horticultural guidance, not a measured biomass comparison.'),
('pothos-light-variegation','pothos','pothos-uw','light','The extension profile describes filtered light; low light can reduce variegation.','extension_guidance','moderate','Epipremnum aureum houseplant care','Cultivar, leaf age and acclimation affect appearance.'),
('pothos-watering','pothos','pothos-uw','watering','Allow the upper mix to dry between watering events while maintaining an aerated medium; timing depends on pot and environment.','extension_guidance','moderate','Epipremnum aureum houseplant care','A calendar interval is not a per-pot moisture threshold.'),
('pothos-climbing-size','pothos','pothos-uw','growth','A climbing support can guide upright growth and mature foliage; pruning and trailing optimize a different shape.','extension_guidance','moderate','Epipremnum aureum houseplant care','Leaf size and form vary with maturity and growing conditions.'),
('pothos-oxalate','pothos','pothos-uw','health_and_safety','Pothos contains insoluble calcium oxalate and can irritate if chewed.','extension_guidance','high','Epipremnum aureum','Keep away from chewing by children and pets.'),
('chrys-short-day','chrysanthemum','iowa-mums','photoperiod','Responsive mums flower when they receive suitable short days and uninterrupted long nights. Flower induction is a reproductive response and may conflict with maximizing vegetative growth.','extension_guidance','moderate','Cultivar/type dependent; owner plant is not identified','Do not set a photoperiod until the florist/garden type and cultivar are known.'),
('chrys-type-temperature','chrysanthemum','iowa-mums','temperature','Iowa State distinguishes florist mums from hardy garden mums and describes cooler indoor display conditions for florist mums; these display temperatures are not a verified vegetative-growth optimum for the unidentified owner plant.','extension_guidance','moderate','Florist mums only; owner plant type unresolved','The source contains type-specific horticultural advice.'),
('tradescantia-light-watering','tradescantia','tradescantia-uw','light_and_watering','The T. zebrina profile describes bright indoor light and drying between watering; low light can make plants leggy and less colorful.','extension_guidance','moderate','Only if the owner plant is T. zebrina','This does not identify the owner plant to species.'),
('tradescantia-node-rooting','tradescantia','tradescantia-uw','propagation','Horizontal nodes can root; pruning and node propagation can increase a creeping display.','extension_guidance','moderate','Only if the owner plant is T. zebrina','Genus-level owner identity remains unresolved.')
on conflict(id) do update set finding=excluded.finding,confidence=excluded.confidence,applicability=excluded.applicability,assumptions=excluded.assumptions;

insert into public.plant_environment_targets(id,species_id,metric,target_min,target_max,unit,target_kind,evidence_class,confidence,source_id,applicability,assumptions) values
('pothos-temperature-care','pothos','air_temperature',21.1,32.2,'°C','care_guidance','extension_guidance','moderate','pothos-uw','Broad indoor care range from UW Extension for Epipremnum aureum.','Converted from 70–90 °F; source guidance is not a controlled optimum.'),
('florist-mum-display-temperature','chrysanthemum','air_temperature',15.6,21.1,'°C','care_guidance','extension_guidance','low','iowa-mums','Cool indoor display guidance for florist mums only; owner plant type is unresolved.','Converted from 60–70 °F; do not apply to an unidentified garden mum or treat as vegetative optimum.')
on conflict(id) do update set target_min=excluded.target_min,target_max=excluded.target_max,unit=excluded.unit,applicability=excluded.applicability,assumptions=excluded.assumptions,recorded_at=now();

create or replace function public.record_plant_sensor_assignment(
  p_plant_id uuid,
  p_provider text,
  p_external_id text,
  p_display_name text default ''
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare owner_id uuid := auth.uid(); sensor_key uuid; assigned_plant uuid;
begin
  if owner_id is null then raise exception 'authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.plants where id=p_plant_id and user_id=owner_id) then
    raise exception 'plant not found for current owner' using errcode='23503';
  end if;
  insert into public.plant_sensors(user_id,provider,external_id,display_name,availability)
    values(owner_id,p_provider,trim(p_external_id),coalesce(nullif(trim(p_display_name),''),trim(p_external_id)),'unknown')
    on conflict(user_id,provider,external_id) do update
      set display_name=case when excluded.display_name<>excluded.external_id then excluded.display_name else public.plant_sensors.display_name end
    returning id into sensor_key;
  select plant_id into assigned_plant from public.plant_sensor_assignments
    where sensor_id=sensor_key and ended_at is null and plant_id<>p_plant_id limit 1;
  if assigned_plant is not null then raise exception 'sensor is already assigned to another pot' using errcode='23505'; end if;
  update public.plant_sensor_assignments set ended_at=now()
    where plant_id=p_plant_id and user_id=owner_id and ended_at is null;
  insert into public.plant_sensor_assignments(user_id,plant_id,sensor_id) values(owner_id,p_plant_id,sensor_key);
  return sensor_key;
end $$;
revoke all on function public.record_plant_sensor_assignment(uuid,text,text,text) from public,anon;
grant execute on function public.record_plant_sensor_assignment(uuid,text,text,text) to authenticated;
