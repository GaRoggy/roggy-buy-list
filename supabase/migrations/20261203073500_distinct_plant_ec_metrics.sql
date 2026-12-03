alter table public.plant_sensor_measurements
  drop constraint plant_sensor_measurements_metric_check,
  add constraint plant_sensor_measurements_metric_check
    check (metric in ('soil_moisture','soil_temperature','ambient_temperature','relative_humidity','illuminance','ppfd','dli','battery','substrate_ec'));

alter table public.plant_environment_measurements
  drop constraint plant_environment_measurements_metric_check,
  add constraint plant_environment_measurements_metric_check
    check (metric in ('soil_moisture','soil_temperature','ambient_temperature','relative_humidity','illuminance','ppfd','dli','source_water_ec','substrate_ec'));
