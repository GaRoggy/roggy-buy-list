# Plants shelf

## Scope and evidence

The Tracking drawer now contains a Plants shelf for the six requested types: Episcia cupreata, Begonia maculata, Epipremnum aureum, Chrysanthemum spp., Tradescantia spp. (species pending confirmation), and presumed Coffea arabica. No individual plant pots, sensor links, watering events, readings, or growth observations are prefilled. A user can add multiple pots of one species, including coffee plants.

The supplied coffee research was copied unchanged to `knowledge/plants/coffee-cedar-rapids-research.md` and is deployed with the PWA so the full document remains available in the coffee detail view. Its original citation markers were kept; the pasted document did not include the referenced bibliography URLs. Coffee target values are labeled owner-supplied research or provisional assumptions, not established universal optima. The DLI range is derived from the proposed PPFD and 13-hour duration.

The other species have concise extension and botanical-reference guidance with source links, applicability, limitations, and confidence labels. A genus-level Chrysanthemum or Tradescantia profile is not presented as a confirmed species identification. Some qualitative advice is sourced extension guidance rather than controlled growth experiments. Unsupported pH, VPD, fertilizer, PPFD, or substrate-EC optima are left unspecified.

Six optimized local JPEGs were generated as representative botanical illustrations. The shelf labels them as representative and distinguishes them from optional, private owner plant photos.

## Data and privacy

The additive migrations are:

- `20261203070600_add_plants_intelligence.sql`: species catalog, research sources/findings/targets, owner plants, sensors, assignments, calibrations, measurements, care history, photos, learned relationships, recommendations, owner policies, and private `plant-photos` storage.
- `20261203072500_plants_source_findings_and_sensor_assignment.sql`: additional species-linked findings and an atomic owner-scoped sensor assignment RPC.
- `20261203073500_distinct_plant_ec_metrics.sql`: separate source-water EC and substrate EC measurement types. Fertilizer-solution EC is stored on fertilization events.

Public access is read-only for the sourced species catalog and research records. Every personal table has RLS enabled with an `auth.uid() = user_id` owner policy and browser grants only for the signed-in role. Plant photos are in a private bucket under an owner-specific storage path. Watering and sensor-assignment RPCs use `SECURITY INVOKER`, a fixed empty search path, and the signed-in owner. No service key is used by the browser.

Each pot is an individual `plants` row. Sensor assignment, raw measurements, calibrated VWC, available-water depletion, calibration, availability, battery status, watering-event origin, fertilization, repotting, growth observations, and private photos are stored separately. Source-water EC, fertilizer-solution EC, and substrate EC are distinct fields/types.

## Moisture and forecasts

Moisture color interpolates across a continuous gradient, but the text state uses the selected pot's calibrated available-water-depletion trigger. It never converts an uncalibrated raw reading into a universal 0–100 moisture score. The status remains gray when there is no linked sensor, no recent reading, invalid data, missing calibration, or no plant-specific trigger. Measurements older than 24 hours are treated as stale for watering status. A recent watering log is displayed independently and does not change measured moisture.

When the platform supplies calibrated VWC and calibration endpoints, depletion can be derived relative to that pot's measured field-capacity VWC and calibrated dry endpoint. This is a sensor-scaled depletion estimate, not a lab-measured water-retention curve. The coffee 30–45% band remains provisional and applies only after individual substrate calibration. Raw output, calibrated VWC, and depletion remain separately visible.

A watering forecast appears only with at least three valid, fresh measurements spanning at least 12 hours and a positive depletion trend. Otherwise it says that history is insufficient. The app does not poll sensors or start irrigation.

## Care and Layne

The popup supports per-pot plant registration, confirmed watering logs, optional water volume and fertilizer details, growth observations, repotting history, private growth photos, and future sensor identity assignment. An assigned sensor identity is explicitly not shown as live until readings arrive. An owner can link Zigbee2MQTT or Home Assistant identifiers later; no integration, device credentials, or automatic watering are enabled yet.

Layne's Local AI text UI retrieves a bounded plant reference only for plant questions. It includes the matching sourced species record and, where available, owner-pot sensor state and watering history. Missing readings are explicitly described as unavailable. The established voice command path, wake-word detection, and voice service are unchanged.

## Remaining setup

After moisture sensors are purchased and paired, add one record per physical pot, link the device ID, add substrate-specific dry/wet and field-capacity calibration, and connect an authorized local integration that writes timestamped measurements. Confirm calibration and source suitability before treating research ranges as plant-specific targets. No care or sensor test records were retained in the production database.
