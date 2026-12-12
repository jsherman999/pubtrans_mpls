# Light rail and station transfers — plan for review

**Design and research · 12 December 2026.** See the [README](README.md#light-rail-experiments) for the implemented controls and `scripts/prepare_rail.py` for final curb and parking selections. The rail geography and example times below come from Metro Transit. Demand, walking times, train capacity and fleet parking allocations are simulation settings, not measured ridership or operating policy.

## What a rider would experience

- **Across town:** A rider near Stadium Village walks to the Green Line, rides to Target Field and walks the last block. A rider farther away can take a sedan to the train and walk from the destination station. Neither journey requires a car downtown.
- **Park and ride:** A driver parks near Prospect Park, takes the train downtown, visits an office, returns by rail and retrieves the same car. The space stays occupied throughout the visit.
- **Leaving Minneapolis:** A party near East Bank requests a trip to MSP Terminal 1. The dispatcher sends a shuttle to take them to a **Blue Line** stop, not simply the closest Green Line platform. They walk from the curb, board the next eligible train and finish their journey at Terminal 1, beyond the map. If road traffic delays them, they wait for a later train.
- **Arriving in Minneapolis:** A Green Line train from Saint Paul stops at East Bank. Eight parties getting off need local rides. After the walk to the pickup area, one orange circle appears with **8**. Assigning shuttles does not reduce it. A shuttle boarding three parties changes it to **5**. Other parties remain queued or await their assigned vehicles.
- **Testing a surge:** Select a station, see the next arrivals, and set a one-time pickup count for a particular arriving train. Compare waiting times with vehicles staged nearby versus all vehicles starting at Nicollet & 7th.

## 1. Track, stations and off-map gateways

I checked the repository's `data/minneapolis.json` bounds (44.962–44.997° N, 93.287–93.213° W) against the scheduled stops and route shapes of **METRO Blue (901)** and **Green (902)**. The two lines together serve **11 station complexes** inside the map. There are **12 distinct outbound stop positions** because trains serve both Target Field platforms in sequence. Preserve separate directional stop IDs. Show Target Field once in the station list with both platforms in its details.

```text
Target Field P2 → P1 → Warehouse District/Hennepin Ave → Nicollet Mall
  → Government Plaza → U.S. Bank Stadium
       ├─ Blue  → Cedar-Riverside → Franklin Ave │ Lake St/Midtown → MSP → Mall of America
       └─ Green → West Bank → East Bank → Stadium Village → Prospect Park │ Westgate → Union Depot
│ = map boundary on each branch
```

Both lines run in both directions. Follow the shared downtown 5th Street corridor. Blue turns south toward the Hiawatha corridor; Green crosses the Mississippi on the Washington Avenue Bridge and runs through campus. The Blue shape exits the **south** edge at approximately 44.9620, −93.24665; Green exits the **east** edge at approximately 44.9701, −93.2130. Franklin Avenue is only about 58 m inside the map. Keep its station and label visible. Target Field is the downtown terminus in this snapshot. Exclude the Green Line extension to Eden Prairie, [scheduled to open June 12, 2027](https://metrotransit.org/news/green-line-opening-date/).

### Station and parking inventory

Coordinates are outbound GTFS stop points, rounded for review. **Gap** is the straight-line distance to the nearest node in the app's current street graph, measured using `scripts/prepare_data.py`'s projection. It is a screening measurement, not a verified curb or walking distance. Parking entries are **candidates** for the map; no public lot is assumed to be a designated Metro Transit Park & Ride or to reserve fleet spaces.

| Station | Lines | Outbound stop ID · latitude, longitude | Gap | Nearby parking to check for staging |
|---|---|---|---:|---|
| Target Field P2 / P1 | Both | 56334 · 44.98344, −93.27862 / 56335 · 44.98291, −93.27740 | 10 / 29 m | 4th Street North lot, 601 N 4th St; Ramp B |
| Warehouse District / Hennepin Ave | Both | 56336 · 44.98007, −93.27324 | 27 m | Ramp B, 516 2nd Ave N; Ramp C, 318 2nd Ave N |
| Nicollet Mall | Both | 51408 · 44.97854, −93.26996 | 53 m | Gaviidae Common garage, 61 S 6th St; verify entrance |
| Government Plaza | Both | 51409 · 44.97680, −93.26590 | 59 m | Jerry Haaf Memorial Ramp, 424 S 4th St |
| U.S. Bank Stadium | Both | 56338 · 44.97496, −93.25966 | 54 m | Factory Motor Parts Parking Garage, 740 S 4th St |
| Cedar-Riverside | Blue | 51411 · 44.96840, −93.25106 | 24 m | 16th Avenue Lot, 1500 S 4th St |
| Franklin Avenue | Blue | 51412 · 44.96252, −93.24707 | 12 m | Proposed simulated staging lot on the in-map side; no public facility confirmed |
| West Bank | Green | 56001 · 44.97194, −93.24613 | 19 m | 19th Avenue Ramp or Riverside Lot, 1819 Riverside Ave |
| East Bank | Green | 56002 · 44.97365, −93.23106 | 52 m | Washington Avenue Ramp |
| Stadium Village | Green | 56003 · 44.97475, −93.22276 | 31 m | University Avenue Ramp or stadium lots |
| Prospect Park | Green | 56004 · 44.97175, −93.21530 | 5 m | Prospect Park Ramp; check entrance against east map edge |

**Map design:** Use actual `shapes.txt` polylines clipped at the map edges, not straight lines between stations or road routes. Draw the shared corridor as parallel blue and green strokes. Keep rail separate from street adjacency, road speeds, signals and congestion. Use the existing map projection and camera. A station has distinct platform coordinates, passenger curb node(s), and a parking entrance. Review curb access manually, especially elevated Franklin, West Bank, transit-only Washington Avenue and divided roads. Do not move existing landmark pins to stand in for platforms.

### Station parking: human drivers and fleet staging

Show a `P` marker with occupied, reserved and free spaces by use. Verify entrances, directed road access in both directions and walking access. Where no usable lot lies inside the map, label the alternative **Simulated station lot**. A lot serving two stations has one inventory. Proposed initial allocation: **40 public spaces and four fleet spaces per facility**, adjustable independently. These are simulated allocations, not surveyed capacities.

- **Human drivers:** Give existing drivers a park-and-ride option instead of generating extra cars. Compare driving directly with driving to a lot, parking, walking to the platform and using rail. Check for a return connection after the planned visit. If full, try another reachable lot or continue driving.
- **Return trip:** Link driver, car, lot and return itinerary by ID. Remove the parked car from moving traffic. Keep its space occupied throughout the rail journey, errand and return. Replan missed connections back to the **same lot**, retaining the space overnight if necessary. Release it on vehicle departure, then resume driving to a boundary exit. Do not count returning drivers as new pickup surges.
- **Fleet:** Stage idle sedans and shuttles ahead of arrivals. Reserve a fleet space en route, release on departure or canceled staging, and send overflow to another lot or the hub. Load passengers at curbs, not in parking spaces or rail lanes. A curb-only transfer needs no parking space.

## 2. Train service: published weekday or custom frequency

Use **Tuesday, December 15, 2026** in `America/Chicago`, repeated for simulation days. The existing 07:00 start is useful for peak-period testing. This avoids a network dependency, captures uneven service and short turns, and gives reproducible comparisons. Do not advertise it as real-time service.

**Published examples from the feed** (local times; intermediate stops abbreviated):

| Line / trip ID | Direction | Selected times |
|---|---|---|
| Green 866509 | Eastbound | Target Field P2 07:05 → U.S. Bank 07:13 → West Bank 07:16 → East Bank 07:18 → Stadium Village 07:20 → Prospect Park 07:23 → Union Depot 07:54 |
| Blue 864329 | Southbound | Target Field P2 07:10 → U.S. Bank 07:18 → Cedar-Riverside 07:20 → Franklin 07:21 → MSP T1 07:37 → Mall of America 07:50 |
| Blue 860213 | Northbound | Mall of America 07:04 → Franklin 07:32 → Cedar-Riverside 07:34 → U.S. Bank 07:36 → Target Field P2 07:45 |
| Green 878054 | Westbound | Union Depot 07:11 → Prospect Park 07:40 → Stadium Village 07:43 → East Bank 07:45 → West Bank 07:48 → U.S. Bank 07:51 → Target Field P2 08:00 |

Morning departures from Target Field P2: **Green 07:05, :17, :29, :41, :53; Blue 07:10, :22, :34, :46, :58**. That is 12 minutes per line and alternating 5/7-minute gaps on the shared trunk. At 20:00 the sampled departures are 15 minutes apart per line. Use stop times throughout the day, not a constant six-minute service or evenly spaced arrivals at every stop.

### Frequency experiment controls

- Provide **Published schedule** (default) and **Custom frequency**. Give Blue and Green independent **minutes between trains** sliders, proposed range **3–30 minutes** in one-minute steps. Show trains per hour per direction alongside each. Allow either line to stay on its published schedule while changing the other. **Restore published schedule** clears both overrides.
- Preserve each direction's service hours, route, station order and typical scheduled travel times. Change departure spacing, not speed. Stagger shared downtown service where possible; show actual combined gaps rather than assuming perfectly even spacing. Mark custom service as simulated, not a statement of track capacity.
- Apply changes to future departures only. Trains already underway, including those approaching from outside the map, finish their runs. Update predictions, transfer options and staging immediately. Rebook affected waiting parties without losing their queue position or duplicating boarding events. Reset day starts a fresh run with the selected settings.
- **Hold hourly demand constant** by default: distribute the same seeded inbound parties over available trains by corridor and time period. Carry overflow forward. Alternatively, **Hold parties per train constant** to stress-test growing demand. At four parties per train, changing one line from 12 to 6 minutes changes inbound demand from 20 to 40 parties/hour in that mode; fixed hourly mode keeps 20 and averages two per train.
- Compare identical seeded runs on the published schedule, Blue-only frequency changes and both lines at six minutes. Report platform and curb wait, missed connections, trips completed, road distance, parking occupancy and train loads. Show the settings with each result.

### Data and clock design

1. Later, add an offline importer for a dated Metro Transit GTFS ZIP. Filter `routes`, `trips`, `calendar` and `calendar_dates` for the service date. Keep each eligible stop sequence, boarding/alighting restrictions and direction. Include short turns only where they actually serve the requested stops. Ignore services that never enter the map.
2. Join `stops`, `stop_times` and `shapes` by ID and sequence, using `shape_dist_traveled` for progress. Project and clip for rendering only; retain the full off-map stop times and names. Store a compact, versioned JSON snapshot plus reviewed curb/parking associations. Keep the raw ZIP outside the published site. Record source, terms, service date and checksum in the credits.
3. Use the existing fixed simulation clock. Initialize trains already moving at 07:00, including trains that departed off-map earlier. Process each arrival and departure exactly once across a time step, even at 12× playback. Handle times beyond 24:00 (the sample has a 24:10 departure). Use service-day + trip + stop sequence as the event key. Reset restores the initial state with no duplicate events.
4. Interpolate between timed positions. When arrival equals departure, process alighting before boarding and show a brief visual stop without accumulating timetable drift. Trains disappear at the clip boundary, while off-map passengers continue on the timetable. No train icon should drive along a road or teleport between terminals.

## 3. Connect rail to existing road dispatch

**Accounting unit:** A journey is one party; a party contains 1–4 people. Keep one journey ID across its road, transfer and rail legs. Seats count people. Queue counts, surge bubbles and completions count parties. A completed road leg is not necessarily a completed journey.

### Local journeys: prefer light rail before dispatching a car

Evaluate trips even when **both endpoints are on the map**. Plan the whole journey for ordinary demand and manual location surges. A train arrival's last-mile request is already a planned leg; never send it back into the planner as a new journey.

| Access to rail | After rail | Example | Fleet legs |
|---|---|---|---:|
| Walk | Walk | Stadium Village → Green → Target Field | 0 |
| Sedan or shuttle | Walk | Home beyond walking range → East Bank → Green → downtown office near Nicollet Mall | 1 |
| Walk | Sedan or shuttle | Near Government Plaza → Blue → Franklin Avenue → local destination beyond walking range | 1 |
| Sedan or shuttle | Sedan or shuttle | Home → station → train → different station → local destination away from rail | 2 |

1. Find plausible stations at each end. Prefer walking over a redundant fleet leg. Start with an adjustable **500 m walk per end**, using pedestrian links and actual entrances. Do not infer walks across the river, freeways or tracks from straight-line distance or car routing alone.
2. Compare scheduled trains, including a Blue–Green transfer when useful (e.g. Cedar-Riverside → U.S. Bank Stadium → East Bank). Allow time to change platforms. On the shared corridor, use the first suitable train of either color. Exclude circular transfers and treating Target Field's two platforms as a separate trip.
3. Estimate door-to-door time including walks, road and platform waits, connections and final access. Proposed preference: choose rail when it reduces fleet distance and arrives within **10 minutes** of a direct ride, even if driving is slightly faster. Make the tolerance adjustable. Consider feasible rail journeys even with zero fleet vehicles. Fall back to direct service when rail is unavailable or impractical.
4. Dispatch only the next required road leg. A sedan dropping passengers at East Bank becomes available immediately. Forecast later pickups for staging but only queue them once passengers reach the destination curb. If the destination is walkable, finish on foot without a pickup request. Replan disruptions from the party's current position, never from a completed leg.
5. Keep **journey demand** separate from **road dispatch demand**. A party walking to a train appears in Active trips but is not waiting for a car. Preserve a road-only surge option for fleet stress tests.

### Outbound: building → walk, sedan or shuttle → platform → off-map destination

1. Add an **Off-map share** control, default **15% of automatic requests**, replacing rather than adding to the current demand. At 120 requests/hour that averages 18 outbound and 102 local journeys/hour. Leave right-click road surges local unless explicitly configured. Offer named off-map destinations on both lines, initially weighted equally by corridor, with examples Lake St/Midtown, MSP terminals, Mall of America, Westgate, Snelling Avenue and Union Depot.
2. Apply the same planner to the full timetable. For MSP, require a southbound Blue train serving the correct terminal. A Green-only station is valid only with a feasible connection to Blue; compare with a direct feeder to Blue.
3. **Sedans and shuttles are eligible immediately at both ends.** Rank by pickup time, connection reliability, added road distance and available seats. Keep sedan consent and shuttle pooling rules. Do not impose a shuttle-first delay. If no vehicle is available, queue the leg without blocking unrelated requests. Check pooled detours against existing riders' train connections.
4. On curb drop-off, release the road vehicle. Allow **3 minutes** for walking and boarding, adjustable by station. Board only if the party is ready and fits together. If late or full, retain its place for the next suitable departure and record the reason. If service has ended, show the next service-day option before dispatch. Never silently complete a missed ride.
5. Complete the journey at the scheduled off-map stop, not when the shuttle arrives or the train crosses the map boundary. Example: ready at U.S. Bank by 07:18 → Blue 864329 → Terminal 1 at 07:37. A 07:16 curb drop-off plus three minutes misses that train.

### Inbound: off-map origin → train → station pickup surge → local building

1. For each inbound train crossing into the network, generate **one** manifest of local pickup demand. Default mean **4 parties per train**, adjustable from zero, distributed across served in-map stations using time-of-day weights. At five trains/hour per line, that averages 40 extra road requests/hour across both lines. This represents riders needing a vehicle, not all train passengers. Assign distinct party sizes and weighted local destinations. Do not count the same party at both Target Field platforms.
2. Release only parties assigned to that station when the train actually stops. After a proposed **60-second platform-to-curb walk**, enqueue them together at the reviewed pickup node using the existing surge mechanism. A manual next-arrival override replaces that stop's generated count for that train, once. It must not duplicate the manifest or overbook the train.
3. Keep the train and direction attached to each request. Combine simultaneous releases at one curb into one orange count. Include unassigned and assigned-but-not-boarded parties; decrement on actual road boarding. Keep the graph for **unassigned road requests** separate from the platform queue and curb count. Fleet removal and reassignment must not duplicate riders.
4. Dispatch either a sedan or shuttle and complete at the local destination. Let both types pre-position from the hub or other lots using the next **10 minutes** of predicted arrivals, without reserving a ride before the party is ready. Live work takes priority over staging.

**Capacity assumption:** Start with **120 available passenger places per train** for modeled parties after background occupancy, adjustable for testing. This is a scenario budget, not a published vehicle capacity. Alighting frees places before boarding. Keep parties together and report denied boardings. Keep generated inbound loads and manual overrides within budget.

## 4. Interface and measurement

- Separate **Rail service** on/off from visibility toggles for tracks, trains, stations and parking. Default service on for the demonstration; offer a road-only baseline at reset. Hiding a layer must not stop service. Preserve all current map views, right-click surges and the queue chart.
- Select a station to see next departures by line and destination, incoming pickup counts, waiting parties at the curb versus platform, and nearby lot usage. Select a train to see its direction, train ID, occupancy, next stop and estimated arrival.
- Extend **Active trips** with one row per journey, not one per leg. Show `To station → Walking → Waiting for train → On train → Arrived` or `Inbound train → Walking → Waiting for pickup → On board → Arrived`. Highlight street and rail sections separately, with an edge arrow and destination label for off-map portions. Show progress by leg rather than using road distance for train progress.
- Show each full itinerary, including walks, line changes, parking and remaining road legs. Break out local rail journeys by zero, one or two fleet legs. Report completed journeys, completed road legs, missed connections, capacity delays, platform wait, curb wait, pooled feeder rides, staging distance, parking turnaways and peak pickup backlog. Compare with a road-only baseline using the same demand seed.

## 5. Delivery order and acceptance checks

| Phase | Deliverable after approval | Review gate |
|---|---|---|
| 1. Geography | Offline data extraction, rail layer, curb and parking inventory | All 11 complexes and both Target Field platforms appear; verify crossings and labels, road routes to/from every curb and lot, and no duplicate lot capacity. |
| 2. Service | Timetable, moving trains, station details | Reproduce all four sample trips above; check 07:00 warm start, pause, fast-forward, midnight, last service and reset. |
| 3. Local and outbound | Walking, both feeder types, train connections | Test all four local combinations, a Blue–Green transfer, airport vs Saint Paul, missed train, full train, immediate sedan selection with shuttles present and zero fleet. Exactly one completion at the final destination. |
| 4. Inbound | Manifests, arrival surges and staging | Force 8 parties off at East Bank: 8 after walking, 8 after assignment, 5 after three board, zero after final pickup. Verify simultaneous trains, a full parking lot, and a delayed shuttle. |
| 5. Human parking | Driver round trips, parking and retrieval | Verify full-lot diversion, a missed return train, one parked car per driver, no duplicate surge, and release of the correct space on departure. |
| 6. Experiments and integration | Frequency controls, Active trips, comparison reports and guide | Change each line independently mid-run, restore published times, verify hourly vs per-train demand, no lost or doubled parties, road-only baseline, mobile and desktop, and responsive 12× playback. Publish only after review. |

## 6. Review status

**Confirmed:** Human drivers and fleet vehicles use station parking. Sedans and shuttles are both eligible for station transfers from the outset. Local trips favor practical light rail journeys, using road service only for the legs that need it. Train frequency is adjustable for experiments alongside the published baseline.

**Proposed defaults:** Published weekday service, 15% outbound demand and four inbound pickup parties per scheduled train before frequency changes. Walking limits, rail preference, parking allocations and demand rates are tunable simulation assumptions.

## Research sources and reproducibility

- [Metro Transit schedule feeds and archive instructions](https://svc.metrotransit.org/) · [Current GTFS ZIP](https://svc.metrotransit.org/mtgtfs/gtfs.zip) · [Weekly archive](https://svc.metrotransit.org/mtgtfs/archive/). Reviewed December 12, 2026. Feed version `1796832125`, valid December 12, 2026–January 29, 2027. ZIP SHA-256 `476069f70daf8491fb332209874cf9a748f493aeb9e141f142d510b235a8d657`. Current URL rotates; use the matching dated archive when available. Full-length shape IDs: Blue NB/SB `680901005` / `680901006`; Green EB/WB `680902001` / `680902002`. Recheck IDs on future imports.
- [Metro Transit Blue Line](https://www.metrotransit.org/route/blue) · [Green Line](https://www.metrotransit.org/route/green) · [Franklin Avenue station](https://metrotransit.org/franklin) · [Official Park & Ride finder](https://www.metrotransit.org/park-rides/).
- [MPLS Parking municipal ramps and surface lots](https://www.mplsparking.com/) · [ABC Ramps Mobility Hub](https://www.dot.state.mn.us/abcramps/) · [Nicollet area parking directions](https://fredlaw.com/contact-minneapolis) · [U.S. Bank Stadium parking](https://www.usbankstadium.com/plan-your-visit/directions).
- [University of Minnesota parking facilities](https://pts.umn.edu/park-and-drive/general-information/facilities) · [19th Avenue Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/19th-avenue-ramp) · [University Avenue Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/university-avenue-ramp) · [Prospect Park Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/prospect-park-ramp).
