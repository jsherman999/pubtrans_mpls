# Light rail and station transfers — plan for review

**Status: proposal only · 12 December 2026.** No simulator or deployment changes. The rail geography and example times below come from Metro Transit. Demand, walking times, train capacity and fleet parking allocations are proposed simulation settings, not measured ridership or operating policy.

## What a rider would experience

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

**Parking behavior:** Show a `P` marker and available fleet spaces near each station. Verify entrance coordinates, two-way street-network reachability and walking access before accepting a real facility. Where no usable lot lies within the map, label a nearby connected alternative **Simulated staging lot**. One lot serving two stations has one shared inventory. Start with **four simulated fleet spaces per physical facility**, separate from real public capacity. Stage idle shuttles there ahead of arrivals; reserve a space en route, release on dispatch, and route overflow to another available lot or the central hub. Vehicles drive to passenger curbs; nobody boards in a rail lane. Model public parking as map context in this release, not private-car parking demand.

## 2. Recommended timetable: a frozen Metro Transit weekday

Use **Tuesday, December 15, 2026** in `America/Chicago`, repeated for simulation days. The existing 07:00 start is useful for peak-period testing. This avoids a network dependency, captures uneven service and short turns, and gives reproducible comparisons. Do not advertise it as real-time service.

**Published examples from the feed** (local times; intermediate stops abbreviated):

| Line / trip ID | Direction | Selected times |
|---|---|---|
| Green 866509 | Eastbound | Target Field P2 07:05 → U.S. Bank 07:13 → West Bank 07:16 → East Bank 07:18 → Stadium Village 07:20 → Prospect Park 07:23 → Union Depot 07:54 |
| Blue 864329 | Southbound | Target Field P2 07:10 → U.S. Bank 07:18 → Cedar-Riverside 07:20 → Franklin 07:21 → MSP T1 07:37 → Mall of America 07:50 |
| Blue 860213 | Northbound | Mall of America 07:04 → Franklin 07:32 → Cedar-Riverside 07:34 → U.S. Bank 07:36 → Target Field P2 07:45 |
| Green 878054 | Westbound | Union Depot 07:11 → Prospect Park 07:40 → Stadium Village 07:43 → East Bank 07:45 → West Bank 07:48 → U.S. Bank 07:51 → Target Field P2 08:00 |

Morning departures from Target Field P2: **Green 07:05, :17, :29, :41, :53; Blue 07:10, :22, :34, :46, :58**. That is 12 minutes per line and alternating 5/7-minute gaps on the shared trunk. At 20:00 the sampled departures are 15 minutes apart per line. Use stop times throughout the day, not a constant six-minute service or evenly spaced arrivals at every stop.

### Data and clock design

1. Later, add an offline importer for a dated Metro Transit GTFS ZIP. Filter `routes`, `trips`, `calendar` and `calendar_dates` for the service date. Keep each eligible stop sequence, boarding/alighting restrictions and direction. Include short turns only where they actually serve the requested stops. Ignore services that never enter the map.
2. Join `stops`, `stop_times` and `shapes` by ID and sequence, using `shape_dist_traveled` for progress. Project and clip for rendering only; retain the full off-map stop times and names. Store a compact, versioned JSON snapshot plus reviewed curb/parking associations. Keep the raw ZIP outside the published site. Record source, terms, service date and checksum in the credits.
3. Use the existing fixed simulation clock. Initialize trains already moving at 07:00, including trains that departed off-map earlier. Process each arrival and departure exactly once across a time step, even at 12× playback. Handle times beyond 24:00 (the sample has a 24:10 departure). Use service-day + trip + stop sequence as the event key. Reset restores the initial state with no duplicate events.
4. Interpolate between timed positions. When arrival equals departure, process alighting before boarding and show a brief visual stop without accumulating timetable drift. Trains disappear at the clip boundary, while off-map passengers continue on the timetable. No train icon should drive along a road or teleport between terminals.

## 3. Connect rail to existing road dispatch

**Accounting unit:** A journey is one party; a party contains 1–4 people. Keep one journey ID across its road, transfer and rail legs. Seats count people. Queue counts, surge bubbles and completions count parties. A completed road leg is not necessarily a completed journey.

### Outbound: building → shuttle → platform → off-map destination

1. Add an **Off-map share** control, default **15% of automatic requests**, replacing rather than adding to the current demand. At 120 requests/hour that averages 18 outbound and 102 local journeys/hour. Leave right-click road surges local unless explicitly configured. Offer named off-map destinations on both lines, initially weighted equally by corridor, with examples Lake St/Midtown, MSP terminals, Mall of America, Westgate, Snelling Avenue and Union Depot.
2. Consider only stations where a train actually serves the destination later in the correct direction. Rank a short list by projected final arrival, including vehicle availability, directed road travel to pickup and curb, walking time, timetable wait and train time. Prefer less road travel on ties. Never send an airport-bound passenger to a Green-only station. No rail-to-rail changes in version one.
3. Dispatch a shared shuttle using existing capacity, pooling and detour checks. Prefer a staged shuttle if it wins on arrival time. Proposed fallback: after **5 minutes** without assignment, or immediately when no shuttles exist, allow sedans under the existing consent rules. Keep the request queued if there is no eligible vehicle; do not block unrelated requests behind it. Recheck proposed pooled detours against promised train connections.
4. On curb drop-off, release the road vehicle. Allow **3 minutes** for walking and boarding, adjustable by station. Board only if the party is ready and fits together. If late or full, retain its place for the next suitable departure and record the reason. If service has ended, show the next service-day option before dispatch. Never silently complete a missed ride.
5. Complete the journey at the scheduled off-map stop, not when the shuttle arrives or the train crosses the map boundary. Example: ready at U.S. Bank by 07:18 → Blue 864329 → Terminal 1 at 07:37. A 07:16 curb drop-off plus three minutes misses that train.

### Inbound: off-map origin → train → station pickup surge → local building

1. For each inbound train crossing into the network, generate **one** manifest of local pickup demand. Default mean **4 parties per train**, adjustable from zero, distributed across served in-map stations using time-of-day weights. At five trains/hour per line, that averages 40 extra road requests/hour across both lines. This represents riders needing a vehicle, not all train passengers. Assign distinct party sizes and weighted local destinations. Do not count the same party at both Target Field platforms.
2. Release only parties assigned to that station when the train actually stops. After a proposed **60-second platform-to-curb walk**, enqueue them together at the reviewed pickup node using the existing surge mechanism. A manual next-arrival override replaces that stop's generated count for that train, once. It must not duplicate the manifest or overbook the train.
3. Keep the train and direction attached to each request. Combine simultaneous releases at one curb into one orange count. Include unassigned and assigned-but-not-boarded parties; decrement on actual road boarding. Keep the graph for **unassigned road requests** separate from the platform queue and curb count. Fleet removal and reassignment must not duplicate riders.
4. Dispatch through existing road rules and complete at the local destination. Let idle shuttles pre-position from the hub or other lots using the next **10 minutes** of predicted arrivals, without reserving a road ride before a passenger is ready. New live work takes priority over staging.

**Capacity assumption:** Start with **120 available passenger places per train** for modeled parties after background occupancy, adjustable for testing. This is a scenario budget, not a published vehicle capacity. Alighting frees places before boarding. Keep parties together and report denied boardings. Keep generated inbound loads and manual overrides within budget.

## 4. Interface and measurement

- Separate **Rail service** on/off from visibility toggles for tracks, trains, stations and parking. Default service on for the demonstration; offer a road-only baseline at reset. Hiding a layer must not stop service. Preserve all current map views, right-click surges and the queue chart.
- Select a station to see next departures by line and destination, incoming pickup counts, waiting parties at the curb versus platform, and nearby lot usage. Select a train to see its direction, train ID, occupancy, next stop and estimated arrival.
- Extend **Active trips** with one row per journey, not one per leg. Show `To station → Walking → Waiting for train → On train → Arrived` or `Inbound train → Walking → Waiting for pickup → On board → Arrived`. Highlight street and rail sections separately, with an edge arrow and destination label for off-map portions. Show progress by leg rather than using road distance for train progress.
- Report completed journeys, completed road legs, missed connections, capacity delays, platform wait, curb wait, pooled feeder rides, staging distance and peak pickup backlog. Compare runs using a reproducible demand seed. Keep existing road-only metrics comparable when rail is disabled.

## 5. Delivery order and acceptance checks

| Phase | Deliverable after approval | Review gate |
|---|---|---|
| 1. Geography | Offline data extraction, rail layer, curb and parking inventory | All 11 complexes and both Target Field platforms appear; verify crossings and labels, road routes to/from every curb and lot, and no duplicate lot capacity. |
| 2. Service | Timetable, moving trains, station details | Reproduce all four sample trips above; check 07:00 warm start, pause, fast-forward, midnight, last service and reset. |
| 3. Outbound | Journey tracking, station choice and boarding | Test airport vs Saint Paul, missed train, full train, zero shuttles and fleet reductions. Exactly one completion at the final destination. |
| 4. Inbound | Manifests, arrival surges and staging | Force 8 parties off at East Bank: 8 after walking, 8 after assignment, 5 after three board, zero after final pickup. Verify simultaneous trains, a full parking lot, and a delayed shuttle. |
| 5. Integration | Controls, Active trips, comparison reports and guide | Check no lost or doubled parties, existing sharing tests, road-only baseline, mobile and desktop, and responsive 12× playback with heavy demand. Publish only after review. |

## 6. Decisions to review

1. **Timetable:** Use the fixed weekday above for reproducibility, or add a weekend selector in the first release?
2. **Feeder policy:** Accept shuttle-first with the five-minute sedan fallback, or require shuttles exclusively?
3. **Parking:** Use nearby lots for fleet staging as proposed, or also simulate private drivers parking and transferring to trains? The latter needs separate car ownership, return-trip and parking-duration rules.
4. **Demand:** Start at 15% outbound and four inbound pickup parties per train, with station-specific overrides? These are tunable test inputs, not a ridership forecast.

## Research sources and reproducibility

- [Metro Transit schedule feeds and archive instructions](https://svc.metrotransit.org/) · [Current GTFS ZIP](https://svc.metrotransit.org/mtgtfs/gtfs.zip) · [Weekly archive](https://svc.metrotransit.org/mtgtfs/archive/). Reviewed December 12, 2026. Feed version `1796832125`, valid December 12, 2026–January 29, 2027. ZIP SHA-256 `476069f70daf8491fb332209874cf9a748f493aeb9e141f142d510b235a8d657`. Current URL rotates; use the matching dated archive when available. Full-length shape IDs: Blue NB/SB `680901005` / `680901006`; Green EB/WB `680902001` / `680902002`. Recheck IDs on future imports.
- [Metro Transit Blue Line](https://www.metrotransit.org/route/blue) · [Green Line](https://www.metrotransit.org/route/green) · [Franklin Avenue station](https://metrotransit.org/franklin) · [Official Park & Ride finder](https://www.metrotransit.org/park-rides/).
- [MPLS Parking municipal ramps and surface lots](https://www.mplsparking.com/) · [ABC Ramps Mobility Hub](https://www.dot.state.mn.us/abcramps/) · [Nicollet area parking directions](https://fredlaw.com/contact-minneapolis) · [U.S. Bank Stadium parking](https://www.usbankstadium.com/plan-your-visit/directions).
- [University of Minnesota parking facilities](https://pts.umn.edu/park-and-drive/general-information/facilities) · [19th Avenue Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/19th-avenue-ramp) · [University Avenue Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/university-avenue-ramp) · [Prospect Park Ramp](https://pts.umn.edu/park-and-drive/general-information/facilities/prospect-park-ramp).
