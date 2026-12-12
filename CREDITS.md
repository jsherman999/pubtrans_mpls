# Credits

## Geographic data

- Rail schedule, stop coordinates and route shapes: [Metro Transit / Metropolitan Council GTFS](https://svc.metrotransit.org/), routes 901 and 902, feed version `1796832125` (December 12, 2026–January 29, 2027), sampled service date December 15, 2026. [Weekly archives](https://svc.metrotransit.org/mtgtfs/archive/), ZIP SHA-256 `476069f70daf8491fb332209874cf9a748f493aeb9e141f142d510b235a8d657`. Trimmed and projected using `scripts/prepare_rail.py`. Simulation is independent of Metro Transit and does not report current service.
- Parking reference names: local building data and the facility directories in [station research](LIGHT_RAIL_PLAN.md). Lot access, parking supply, station curb choices, passenger flows and alternative schedules are illustrative.

- **OpenStreetMap contributors** — road and building source data, ODbL 1.0: https://www.openstreetmap.org/copyright
- **Osyanne/CitiesSkylines2-osm-toolkit** — compact Minneapolis OSM-derived road and building extracts used as importer inputs: https://github.com/Osyanne/CitiesSkylines2-osm-toolkit
- Road input: `visualizer/cities/minneapolis/datos_vial.json` (source extract generated 2026-05-20)
- Building input: `visualizer/cities/minneapolis/datos_zonificacion.json` (source extract generated 2026-10-01)

No source application's code or visual assets are copied. The preparation script reads the published data format and produces a new compact graph and rendering dataset. The resulting geographic database remains subject to ODbL 1.0, including attribution and share-alike requirements.

## Simulation inspiration

Architecture is informed by `jsherman999/pubtrans_15_minute_city`, but this implementation uses a new Minneapolis-specific data pipeline and application.
