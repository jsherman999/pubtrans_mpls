# PubTrans Minneapolis

[Open the live simulation](https://jsherman999.github.io/pubtrans_mpls/)

A browser simulation of trips across downtown Minneapolis and the University of Minnesota. Compare a self-driving electric vehicle (SDEV) fleet, private cars, the Blue and Green light rail lines, and four scheduled bus routes on a frozen street graph.

### Try an experiment

- [Ride in a live SDEV](https://jsherman999.github.io/pubtrans_mpls/?view=street) or [preview the stadium loop](https://jsherman999.github.io/pubtrans_mpls/?view=stadium).
- [Set up a football game](https://jsherman999.github.io/pubtrans_mpls/?view=events). Select **Leaving the venue**, then **Start surge**. Leave the 15-minute delay in place to watch SDEVs drive to the four pickup areas. Compare the number ready at the first request, kilometers driven to the venue and peak queue with automatic staging on and off.
- [Test the charging queue](https://jsherman999.github.io/pubtrans_mpls/?view=energy). Set starting charge to 20% and choose **Reset day**. Compare one plug with four, watching how quickly vehicles become available for pickup.
- [Change passenger preferences](https://jsherman999.github.io/pubtrans_mpls/?view=riders) or [choose bus routes](https://jsherman999.github.io/pubtrans_mpls/?view=buses). Pause, reset the day and start the same event again. Keep the seed, clock and party count fixed when comparing runs.

The simulation uses published schedules and illustrative passenger behavior. The event presets represent a sample of local trips. They do not model total attendance or predict real traffic.

## Run the application

Serve the repository root over HTTP, then open the shown local URL:

```sh
python3 -m http.server 8000
# http://localhost:8000
```

No installation, build step, account, API key, runtime map tiles, backend, or geographic download is required. Opening `index.html` through `file://` is not supported because browsers restrict loading the JSON dataset from local files.

### Publish with GitHub Pages

GitHub Pages serves the root of `gh-pages`. To publish a tested local `main` to both branches, run:

```sh
git push origin main main:gh-pages
```

Track deployment under [Actions](https://github.com/jsherman999/pubtrans_mpls/actions). The Pages build reads `_config.yml` to omit the transfer archives and offline tools.

### Explore the map

- Starts fitted to the complete downtown and campus street network.
- Drag to pan; use the mouse wheel, pinch, or **+/−** controls to zoom continuously.
- Saved views jump to the entire area, Downtown, West Bank, or East Bank. **Fit** restores the startup extent.
- Click a vehicle to inspect its state, occupancy, destination, and distance; optionally follow it.
- Toggle **Active trips** above the map to replace fleet settings and metrics with active and queued requests. Progress measures distance from dispatch through pickup to drop-off. Select a row to fit the route: solid cyan is the traveled path, dashes show the remaining route, the amber circle marks pickup, and the green square marks drop-off. Queued trips show an amber preview until assigned. Select the row again to clear the route.
- Keyboard users can focus the map and use arrow keys to pan, **+/−** to zoom, and **0** to fit.
- Layer switches independently control roads, buildings, labels, water, and live traffic pressure.
- Named building labels appear as you zoom in, with collision-aware placement. Residence halls such as Frontier Hall are prioritized; apartments, townhomes, shops, campus, and workplace labels appear at closer zoom levels.

### SDEV street view

Click **SDEV street view** on the map to ride in the selected vehicle or a moving fleet vehicle. The vehicle card also has **Ride in this SDEV**. The camera follows its live position, route and stops. Use the vehicle menu to switch rides or choose **Landmark loop** for a separate preview SDEV that drives a directed route from South 4th Street past U.S. Bank Stadium and through downtown. The preview does not affect fleet metrics.

- Drag to look around. **Face forward** re-centers the camera. The small map rotates with the car and marks the remaining route in cyan.
- Street view runs at 1, 4 or 8 simulated seconds per real second. Pause and resume affect the shared simulation. Close with **×** or Escape to return to the original map speed. The map uses accelerated time even at its default setting.
- WebGL 2 is required for this view. The renderer uses local street centerlines and building footprints with procedural windows, road markings, trees and traffic. Selected places have custom silhouettes, including City Hall, the IDS Center, Wells Fargo Center, Foshay Tower, Capella Tower, Target Field and U.S. Bank Stadium. Heights, façades and lanes are illustrative. Directional labels can point to buildings hidden by nearer ones. Bridges and grade separations are flattened.

### Scheduled buses

Open **Buses** to see trips on Routes 3 and 22 and the D and E lines. Click an orange bus to see departures at its next stop, or zoom in and choose a stop. The board shows the last modeled stop in the direction of travel. The published weekday repeats daily. Service switches reset the day. Map visibility switches leave routing and service unchanged. Capacity changes apply when a bus enters the modeled area.

Parties open to transit compare a direct fleet trip with scheduled bus, light rail and combined itineraries. The planner checks street walking distances, departure times, ride times and the final walk. A walk to the first bus includes a 15-second boarding allowance. The planner looks up to an hour ahead for buses from each stop.

**Bus ↔ rail transfers** let a party take one bus before or after a rail journey. For local trips combining both services, passengers walk at both ends. The planner allows up to 450 m between platforms by default, using a separate walk limit under **Buses**. It adds the transfer buffer under **Rail** (three minutes by default) to the walk at 1.3 m/s. Changes to the transfer switch and walk limit affect new trips.

Select a bus stop to see nearby rail connections. **Inspect active transfer** opens a passenger's itinerary on the map when a connecting trip is underway. Each vehicle needs seats for the whole party. After a delay, the party walks from the actual alighting time and waits for the next compatible departure if it misses the connection. Each journey counts once at its final destination. The bus panel reports boardings by transfer direction, missed connections and completed linked trips.

Scheduled buses follow published paths between in-map stops. The simulation omits bus-to-bus connections, through-passengers from outside the map and traffic delays to scheduled buses. Magenta **on-demand buses** remain a separate fleet resource.

### Light rail experiments

1. Choose **Rail**, or select a train, station (white dot) or parking marker on the map. Select a station and **Locate** to zoom in. The board shows next calls, incoming batch sizes (`+`), waiting parties and parking use. Parking markers appear on zoom or station selection.
2. Start with **Published**: Metro Transit's Tuesday, December 15, 2026 schedule repeated on the simulation clock, including overnight trips. Enable **Custom Blue Line** or **Custom Green Line** to set 3–30 minutes between trains in each direction. Future departures use typical running times; in-progress trains finish. Short turns keep their scheduled times. **Restore published schedule** cancels custom intervals.
3. **Constant parties per hour** redistributes the baseline inbound parties across trains by corridor and hour. **Constant parties per train** makes demand grow with frequency. Use **Set an arrival surge** for a one-time replacement batch at a station, subject to capacity. Inbound passengers walk 60 seconds before joining the orange curb count. Right-click surges default to road-only; clear that checkbox to include both scheduled modes.
4. Adjust walking and extra travel time under **Riders**. The expandable rail controls cover transfer time, outbound share, inbound demand, train capacity and parking. **Save run for comparison** keeps metric snapshots until the page closes or reloads. Use **Reset day** with the same demand seed between experiments. Switching rail service on/off resets the day; visibility controls do not affect service.

**Routing:** Parties can walk to/from rail or use a pooled shuttle or eligible sedan on either end, including local trips and transfers between lines. Estimates compare up to four station candidates per end, directed road distance, fleet availability, walking, published times and an adjustable rail preference. Walking is approximated using connected road segments up to 55 km/h in either direction plus platform access, not verified pedestrian navigation. Active trips tracks the current leg and shows the full itinerary. A journey completes once at the final destination, even off-map; road legs and rail boardings are counted separately. Trains and private drivers have separate accounting from fleet journey completions.

**Parking:** Some existing human drivers choose park-and-ride when it reduces driving and a return is feasible. Their cars stay in the same lot until retrieved. Idle sedans and shuttles can reserve fleet parking in anticipation of pickups. Facilities use building footprints or simulated locations and modeled entrances. Supplies, staging policies and train capacity are experiment settings, not real public parking or train availability. See [design and station research](LIGHT_RAIL_PLAN.md).

### Simulate and monitor the queue

**Venue events** let you schedule a crowd now or up to a day ahead. Set 1–1,000 parties per wave and choose arrivals, departures or both. A two-wave scenario generates two trips per party count, independently sampling each direction. Stopping cancels unreleased trips only. Reset clears the scenario. Each venue has four modeled curb locations. Arrival requests go from weighted buildings to the venue, and departures reverse that direction. Each wave uses a seeded triangular distribution with the peak 72% through arrivals and 16% through departures. Background demand continues.

| Scenario | Arrival window | Event duration | Departure window |
| --- | ---: | ---: | ---: |
| Football at U.S. Bank Stadium | 90 min | 195 min | 45 min |
| Baseball at Target Field | 60 min | 165 min | 40 min |
| Concert at Target Center | 45 min | 120 min | 30 min |

**Pre-position SDEVs for departures** applies to waves of 40 or more departing parties. The default lead time is 15 minutes before the departure window. For two-wave events this is near the end of the game or show. Arrival pickups remain dispersed across the city. Every 15 simulated seconds until the first departure request, the planner checks for an empty road queue and idle sedans or shuttles free of station reservations. It targets one vehicle per 12 departing parties, rounded up, capped at 15% of the sedan and shuttle fleet by default. The cap rounds down to a whole vehicle. Raise it for a small fleet if the target is zero.

Each reserved vehicle drives to one of the four loading areas, using battery energy and street capacity. It waits for a pickup at that location. Stopping the wave, disabling pre-positioning or releasing the last request sends any unused cars back to the hub. Vehicles already carrying or assigned to riders continue their trips. The event panel shows average wait for direct departing parties already picked up. Check the pickup count alongside the average while trips are still queued. A larger reserve can increase waits elsewhere in the city.

**Instant surges** work anywhere. Right-click or long-press anywhere on the map, enter 1–1,000 rides and select **Queue rides**. With keyboard focus on the map, Shift+F10 targets the center. The pickup snaps to the nearest street node. The amber circle counts surge parties still waiting there, including those with a vehicle on the way. It drops by one per party as they board and disappears after the last pickup. The queue graph counts only unassigned requests. Pause before adding a surge to inspect every request in **Active trips** before dispatch.

Background demand continues at the configured rate. Surge rides use the same destination weights, party sizes, sharing preferences and queue as automatic requests. Vehicles use Dijkstra routing over the directed graph; congestion-aware routing adds live vehicle pressure to edge costs and can be disabled for free-flow routes.

A running graph beneath the map shows queued requests over the last 30 simulated minutes. Large digits show the current queue, while a dashed amber threshold and separate peak digits show the maximum queue reached during the current run. Resetting the service day clears the graph and peak.

The on-demand simulation includes sedans, shuttles, and buses with different capacities; pickup and drop-off states; queued requests; distance- and speed-based movement; and live wait, ride, completion, and pressure metrics. Sedan, shuttle, and bus counts adjust independently from 0–60 each, with live per-type and total counts in the fleet legend. Controls also adjust demand, playback speed, pause/resume, and reset. Fleet reductions return affected requests to the queue. Empty vehicles without a compatible dispatch automatically route to the **Central Transit Hub at Nicollet & 7th** and wait there; newly added vehicles also enter service from the hub. Every vehicle has a persistent numeric ID. Activity events identify the vehicle type and ID, including pickup party size and intended destination and arrival events.

### Ride sharing and scheduling

Each request represents a party of 1–4 people traveling together. In **Riders**, set willingness to share sedans and shuttles independently from 0–100% (defaults of 50% and 100%). Every party in a pooled vehicle must opt in for that vehicle type. Consent, transit openness and detour allowances are sampled or stored when a request is created. Reset the day to apply new settings to initial requests. Inbound train manifests remain separate demand and sample pooling preferences when released.

**Open to buses or rail** controls how many new parties consider scheduled service. The walk limit applies at each end. Increase **Extra transit time allowed** to let riders accept a longer journey by transit. These are eligibility settings, not quotas. Road-only instant surges bypass the comparison.

Dispatch considers the oldest eligible request first. It tries a compatible shared ride before assigning a nearby available vehicle. Station legs compare directed approaches for up to three nearby sedan/shuttle positions. When all vehicles are busy, dispatch checks a rotating batch of up to six queued requests every 10 simulated seconds. A vehicle heading to a rail station can be diverted. A vehicle reserved for a venue serves its assigned pickup area. A hub-bound vehicle returns to service after arriving and completing any required charging. This is a heuristic, not a fleet-wide optimizer.

- Matching reserves seats for all assigned parties, including pending pickups (4 sedan seats, 8 shuttle seats). The new pickup and drop-off must be within 350 m and 600 m of remaining route nodes, respectively, in that order.
- The dispatcher checks up to three nearby candidates using directed shortest paths. It keeps the current edge and existing stop order. The parties must overlap on board. The pooling slider allows 0–50% extra ride distance (default 25%). The first rider’s baseline is the original planned ride and additional riders use their direct shortest distance. Later insertions recheck those budgets. Existing parties also have a dispatch-to-drop-off allowance at the same rate capped at 600 m extra. Traffic can still delay arrival.
- **Active trips** shows separate rows, progress and destinations for each party. A shared assignment is marked **Shared**. The live sharing counters count actual overlap: vehicles currently carrying multiple parties and completed requests that rode with another party for part of the journey. A party of four riding alone is not a shared trip.

### Fares and passenger choice

Under **Riders**, set a direct ride price per party ($6 by default), a transit fare per rider ($2) and the price per party for each SDEV ride to or from rail ($2). A single transit fare covers all bus and rail boardings in the journey. These are illustrative prices. Existing requests retain their quotes, visible in **Active trips**.

**Time per dollar saved** converts the difference in the whole party's fares into minutes. At the default two minutes per dollar, a solo rider saving $4 on a bus can accept eight more minutes beyond the usual extra-time allowance. A party of four paying $8 for that bus would require a trip four minutes faster than the usual cutoff. Set the slider to zero to ignore price. Trips to off-map rail destinations have no comparable direct drive. Inbound train batches are separate from the local fare choice and quote statistics.

### Batteries and charging

**Energy** controls the on-demand fleet. Each vehicle starts at 65% charge by default. Changes to starting charge apply on the next reset. Switching battery limits on or off resets the day. The model uses illustrative, constant energy use per kilometer driven, including empty trips.

| Vehicle | Pack capacity | Consumption |
| --- | ---: | ---: |
| Sedan | 60 kWh | 0.20 kWh/km |
| Shuttle | 95 kWh | 0.36 kWh/km |
| On-demand bus | 260 kWh | 1.20 kWh/km |

Dispatch checks the route through all proposed pickups and drop-offs, the shortest directed return to Nicollet & 7th and a 10% reserve. This also applies to shared rides and staging. If a new assignment would put an empty car below its reserve, dispatch sends it to charge and tries another vehicle. Vehicles finish their assigned trips before returning at or below 20%.

The hub starts with four plugs at 90 kW each. Change plug count or power during a run. Vehicles wait in arrival order, charge at constant power to 85% and rejoin dispatch. Select a vehicle in **Energy** to locate it. **Save run for comparison** under **Rail** includes charging, staging, fare and transfer metrics.

### Signals, human drivers, and avoidance

Directed one-way streets constrain fleet and human routes. Timed synthetic signals at 686 selected intersections create red-light stops. Human drivers enter from the area boundary, route to a shop or workplace, dwell for an errand, and leave through a boundary exit. Their entry rate defaults to **20 cars/hour** and adjusts up to **200 cars/hour**. Human cars are orange on the map and contribute to traffic pressure.

Fleet and human vehicles use right-hand offsets within directed lanes. Same-lane traffic slows following vehicles and stops them at close following distance, while opposing and crossing streams are excluded from lane-following braking. Signalized intersections use single-agent reservations to prevent conflicting streams from entering together. Vehicles that remain stuck reroute and receive 15 seconds of temporary recovery priority so queues can discharge. The interface includes live fleet-yield and active-human counters. Lane geometry, signal timing, human demand, right-of-way, and recovery behavior are illustrative rather than calibrated field measurements.

Demand defaults to **120 requests/hour** and can be raised to **600 requests/hour (10/minute)**. Requests are distributed across 933 real named buildings rather than only the 14 map landmarks. Apartments, townhomes, shops, employers, campus buildings, and large dorms have distinct trip-generation weights. Frontier, Territorial, Centennial, Pioneer, Sanford, and 17th Avenue residence halls each generate dozens of hourly requests at maximum demand. Morning demand favors residential origins and campus/employment destinations; evening demand reverses that pattern. Amber rings show waiting pickups on the map.

Desktop uses a three-column operational workspace. At narrower widths the map and controls stack, with panel shortcuts and touch-friendly controls. The interface supports 375–430px mobile viewports without horizontal overflow.

## Frozen geographic data

`data/minneapolis.json` contains:

- 22,645 projected graph nodes and 24,768 directed base street segments
- 8,615 building footprints
- 14 snapped, mutually reachable map landmarks
- 933 connected, building-weighted demand locations, including six large campus dorms
- A 512.1 km directed street network
- Local meter coordinates, street names, road classes, default speeds, source timestamps, labels, and approximate water geometry

`data/rail.json` contains 352 scheduled trips on eight patterns, directional stop data, track geometry and 11 station complexes. `data/buses.json` contains 710 local runs across 114 stops. The browser loads all three checked-in datasets without contacting any external service.

### Import different bus routes

Use a scheduled GTFS ZIP for the Minneapolis area with explicit arrival and departure times. The [Metro Transit archive](https://svc.metrotransit.org/mtgtfs/archive/GTFS20261212.zip) matches the checked-in data. Find the desired bus `route_id` values in `routes.txt`. Use a date covered by the feed. The first command reproduces the included set. The second builds an alternate set with Route 7 in a separate file.

```sh
python3 scripts/prepare_buses.py path/to/gtfs.zip --date 20261215 --routes 3 22 924 925
python3 scripts/prepare_buses.py path/to/gtfs.zip --date 20261215 --routes 3 7 22 924 925 --output alternate.json
```

The default output is `data/buses.json`. Reload after replacing that file. Route switches, stops, departure boards and routing derive from the snapshot without code changes. The importer resolves calendars and exceptions, trims garage calls, respects boarding and alighting restrictions, splits at off-map stops and projects shapes to the street graph. It connects stops with straight segments when shape distances are missing. It requires scheduled stop times and does not expand frequency-only trips. Update attribution for a new feed. Rail uses its own snapshot, so keep the dates aligned for timetable comparisons.

### Rebuild and validate

Python 3.10+ is sufficient; no packages are required.

```sh
python3 scripts/prepare_data.py --download
python3 tests/validate_data.py
```

The importer downloads the OSM-derived compact extracts listed in `CREDITS.md`, clips them to `44.962,-93.287,44.997,-93.213`, projects coordinates to meters, constructs the largest strongly connected road component, and snaps destinations. Existing local extracts can be supplied with `--roads` and `--buildings`.

The standard-library test suite checks schema and counts, edge references, destination reachability in both directions, demand-building connectivity and land-use coverage, high-volume dorm weighting, and a sensible West Bank–Northrop route.

To regenerate rail data, run `python3 scripts/prepare_rail.py path/to/gtfs.zip` with the specific snapshot in `CREDITS.md`. Station curb IDs refer to the checked-in road graph; review these after changing the roads. A later feed requires reviewing service dates, IDs, patterns and timing assumptions.

Optional browser checks require Node.js, Playwright and Google Chrome. With the local server running on port 8000, run `npm install --no-save --no-package-lock playwright`, `node tests/sharing.cjs`, `node tests/rail.cjs`, `node tests/lab.cjs` and `node tests/operations.cjs`. Pass a site URL as an argument to test a deployment instead.

## Implementation

- `index.html` — semantic application shell, controls, and guide
- `styles.css` — responsive operational interface
- `app.js` — Canvas renderer, camera, directed Dijkstra router, requests, vehicles, and UI state
- `events.js` — seeded venue demand, wave timing, pre-positioning and trip attribution
- `energy.js` — battery range checks, hub routing, plug queues and charging
- `buses.js`, `scripts/prepare_buses.py` — scheduled bus routing, bus–rail connections, display and GTFS extraction
- `street.js`, `city.js` — live SDEV camera, WebGL renderer and landmark models
- `lab.css` — passenger, event, bus, energy and street-view controls
- `rail.js` — timetables, connections, passenger lifecycle, parking and staging
- `rail-ui.js`, `rail.css` — rail map, station board, controls and experiments
- `scripts/prepare_data.py` — reproducible offline data importer
- `tests/validate_data.py` — geographic graph validation

Roads use viewport culling and level-of-detail rendering. The camera uses device-pixel-ratio-aware Canvas transforms. Simulation movement is independent of camera zoom and uses fixed time steps.

## Accuracy boundary

Street and building geometry is data-derived. Local street direction defaults and speeds are illustrative assumptions, not a verified municipal traffic rule set. Demand, fleet behavior, congestion pressure, signal placement/timing, human-driver behavior, and operations are synthetic. River geometry is a cartographic approximation. This is an illustrative simulation, not a navigation service or calibrated municipal traffic forecast. See `data/minneapolis.json` for source timestamps and assumptions.

## License and attribution

Map data © OpenStreetMap contributors, available under ODbL 1.0. Source details are in `CREDITS.md`. The frozen derived dataset retains ODbL share-alike terms. No source application code or visual assets were copied from the conceptual reference repository.
