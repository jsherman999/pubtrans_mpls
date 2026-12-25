/* Scheduled rail service. All times after import are seconds from the 07:00 reset. */
'use strict';
function seeded(seed) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

const rail = {
  enabled: true, seed: 42, Blue: 0, Green: 0, perTrain: false, arrivals: 4,
  outbound: 15, capacity: 120, walk: 500, tolerance: 10, transfer: 3,
  publicSpaces: 40, fleetSpaces: 4, staging: 10, parkShare: 45,
  stations: [], patterns: [], runs: [], live: [], journeys: new Set(),
  colors: { Blue: '#509bff', Green: '#42df94' }
};
// Illustrative dollars. A scheduled fare covers the whole linked journey.
const pricing = { ride:6, feeder:2, transit:2, sensitivity:2 };
const money = amount => '$'+amount.toFixed(2);

function quoteFare(request) {
  const j = request.journey;
  if (!j) return pricing.ride;
  const feeders = Number(j.a?.walk === false) + Number(j.b?.walk === false);
  return request.party * pricing.transit + feeders * pricing.feeder;
}

const DAY = 86400, START = 7 * 3600, JUNCTION = 4;
const clockDay = () => Math.floor((simTime + START) / DAY);
const stationAt = id => rail.stations[id];
const lineFor = id => id < 5 ? null : id < 7 ? 'Blue' : 'Green';
const separation = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Walking follows connected street segments in either direction, not a line
// across the river. Directed tables estimate motor access to/from each curb.
function stationDistances(graph, start, offset = 0, limit = Infinity) {
  const dist = new Float32Array(graph.length).fill(Infinity);
  const parent = new Int32Array(graph.length).fill(-1);
  const heap = new MinHeap();
  dist[start] = offset; heap.push(start, dist[start]);
  while (heap.length) {
    const [cost, node] = heap.pop();
    if (cost !== dist[node]) continue;
    for (const [to, meters] of graph[node]) {
      const next = Math.fround(cost + meters);
      if (next > limit || next >= dist[to]) continue;
      dist[to] = next; parent[to] = node; heap.push(to, next);
    }
  }
  return { dist, parent };
}

function initRail(snapshot, busData) {
  rail.bounds = snapshot.bounds;
  rail.stations = snapshot.stations;
  rail.patterns = Object.values(snapshot.patterns);
  const graph = () => data.nodes.map(() => []);
  const walk = graph(), forward = graph(), reverse = graph();
  for (const [a,b,m,,oneWay,speed] of data.edges) {
    forward[a].push([b,m]); reverse[b].push([a,m]);
    if (!oneWay) { forward[b].push([a,m]); reverse[a].push([b,m]); }
    if (speed <= 55) { walk[a].push([b,m]); walk[b].push([a,m]); }
  }
  rail.forward = forward;
  rail.stations.forEach((s, id) => {
    s.id = id;
    s.walk = stationDistances(walk, s.curb, separation(s.xy, data.nodes[s.curb]));
    s.to = stationDistances(reverse, s.curb).dist;
    s.from = stationDistances(forward, s.curb).dist;
    s.lotWalk = Math.ceil((s.walk.dist[s.entrance] + separation(s.parking, data.nodes[s.entrance])) / 1.3);
  });
  for (const p of rail.patterns) {
    p.inbound = p.calls[0].station === null;
    p.first = p.calls.findIndex(c => c.station !== null);
    p.full = p.calls.length >= 20;
    p.outside = p.calls.filter(c => c.station === null);
  }
  initBuses(busData,walk);
  bindRailUI();
}

function resetRail() {
  rail.localRandom = seeded(rail.seed);
  rail.preferenceRandom = seeded(rail.seed + 404);
  rail.driverRandom = seeded(rail.seed + 101);
  rail.parkingRandom = seeded(rail.seed + 202);
  rail.visitRandom = seeded(rail.seed + 203);
  rail.modeRandom = seeded(rail.seed + 303);
  rail.journeys.clear(); rail.runs = []; rail.live = []; rail.second = -1; rail.direct = new Map();
  rail.stats = { quotes:0, quoted:0, direct:0, finished: 0, legs: 0, missed: 0, denied: 0, boarded: 0, wait: 0,
    staged: 0, km: 0, turnaways: 0, parked: 0, retrieved: 0, local: [0,0,0],
    inbound: 0, outbound: 0, feederWait: 0, feeders: 0, pooled: 0, duration: 0 };
  rail.inspectedTrain = null; rail.serial = 0;
  rebuildSchedule(true);
}

function makeRun(p, day, id, times, shift = 0) {
  const t = times.map(sec => sec + shift + day * DAY - START);
  return { p, day, id, t, start: t[0], end: t.at(-1), riders: [], load: 0, capacity:rail.capacity,
    manifest: new Map(), overrides: new Map(), next: 0 };
}

function dayRuns(p, day) {
  const interval = rail[p.line] * 60;
  if (!interval || !p.full) return p.runs.map(([id, times]) => makeRun(p, day, id, times));
  const first = p.runs[0][1][0], last = p.runs.at(-1)[1][0];
  const template = p.runs.find(([,t]) => t[0] >= START)[1];
  const result = [];
  let start = first;
  if (p.line === 'Green' && rail.Blue === rail.Green) {
    const blue = rail.patterns.find(b => b.full && b.line === 'Blue' && b.inbound === p.inbound);
    const trunk = q => q.inbound ? q.calls.findIndex(c => c.station === JUNCTION) : 0;
    const gap = blue.runs[0][1][trunk(blue)] + interval / 2 - (first + template[trunk(p)] - template[0]);
    start += ((gap % interval) + interval) % interval;
  }
  for (let time = start; time <= last; time += interval) {
    result.push(makeRun(p, day, `${p.direction}-${time / 60}`, template, time - template[0]));
  }
  return result;
}

// Distribute a common, seeded stream of parties over the inbound runs. In
// fixed-demand mode the published service sets the budget, not custom headways.
function allocateArrivals(p, day, runs) {
  const published = p.runs.map(([, t]) => t[p.first]);
  let carry = [];
  for (let hour = 0; hour <= 25; hour++) {
    const group = runs.filter(r => Math.floor((r.t[p.first] + START - day * DAY) / 3600) === hour);
    const count = rail.arrivals * (rail.perTrain ? group.length : published.filter(t => Math.floor(t / 3600) === hour).length);
    const random = seeded(rail.seed + 10007 * hour + 2903 * day + (p.line === 'Blue' ? 19 : 103));
    const stations = [...new Set(p.calls.slice(p.first).map(c => c.station))];
    const weights = stations.map(id => id === 8 || id === 2 || id === 4 ? (hour < 10 ? 4 : 2) : 1);
    for (let i = 0; i < count; i++) {
      let roll = random() * weights.reduce((a,b) => a+b, 0);
      const station = stations[weights.findIndex(w => (roll -= w) <= 0)];
      carry.push({ station, party: 1 + Math.floor(random() * Math.min(4, rail.capacity)), seed: Math.floor(random() * 2 ** 31) });
    }
    if (!group.length) continue;
    const pending = [];
    carry.forEach((item, i) => {
      const run = group[i % group.length];
      if (run.load + item.party > rail.capacity) { pending.push(item); return; }
      run.load += item.party;
      if (!run.manifest.has(item.station)) run.manifest.set(item.station, []);
      run.manifest.get(item.station).push(item);
    });
    carry = pending;
  }
}

function rebuildSchedule(reset = false) {
  const retained = reset ? [] : rail.runs.filter(r => r.start <= simTime && r.end >= simTime && r.next < r.t.length);
  const overrides = rail.runs.filter(r => r.start > simTime && r.overrides.size);
  const future = [];
  if (rail.enabled) for (const p of rail.patterns) {
    for (let d = clockDay() - 1; d <= clockDay() + 1; d++) {
      const runs = dayRuns(p, d);
      if (p.inbound) allocateArrivals(p, d, runs);
      for (const r of runs) {
        if (r.end <= simTime || (!reset && r.start <= simTime)) continue;
        while (r.t[r.next] < simTime) {
          const id = p.calls[r.next++].station;
          for (const item of r.manifest.get(id) || []) r.load -= item.party;
          r.manifest.delete(id);
        }
        future.push(r);
      }
    }
  }
  rail.runs = retained.concat(future).sort((a,b) => a.start - b.start);
  rail.live = rail.runs.filter(r => r.start <= simTime);
  rail.cursor = rail.live.length; rail.day = clockDay();
  for (const s of rail.stations) s.calls = [];
  for (const run of rail.runs) run.p.calls.forEach((c, index) => {
    if (c.station !== null && run.t[index] >= simTime) stationAt(c.station).calls.push({ run, index, time: run.t[index] });
  });
  for (const s of rail.stations) s.calls.sort((a,b) => a.time - b.time);
  for (const old of overrides) for (const [id, count] of old.overrides) {
    const call = stationAt(id).calls.find(c => c.run.p === old.p && c.run.start >= old.start && !c.run.overrides.has(id));
    if (call) overrideArrival(call, count);
  }
  for (const j of rail.journeys) {
    if (['access','walkIn','waiting'].includes(j.phase)) {
      j.expected = nextRide(j.legs[j.step], Math.max(simTime, j.ready ?? j.eta))?.time;
    }
  }
}

function overrideArrival(call, count) {
  const {run, index} = call, id = run.p.calls[index].station;
  const old = run.manifest.get(id) || [];
  const other = run.load - old.reduce((n, r) => n + r.party, 0);
  if (other + count > run.capacity) return false;
  run.manifest.set(id, Array.from({length: count}, (_, i) => ({ station:id, party:1, seed:run.start + i + id * 997 })));
  run.load = other + count; run.overrides.set(id, count);
  return true;
}

function lowerBound(list, time) {
  let a = 0, b = list.length;
  while (a < b) {
    const m = (a+b) >> 1;
    if (list[m].time < time) a = m+1; else b = m;
  }
  return a;
}

function destinationIndex(run, index, to) {
  return run.p.calls.findIndex((c,i) => i > index && c.exit && (c.station ?? c.id) === to);
}

function nextRide(leg, ready) {
  const list = stationAt(leg.from).calls;
  for (let k = lowerBound(list, ready); k < list.length; k++) {
    const {run, index, time} = list[k];
    if (run.next > index || !run.p.calls[index].board || (leg.line && run.p.line !== leg.line)) continue;
    const end = destinationIndex(run, index, leg.to);
    if (end >= 0) return { run, index, time, end, arrival: run.t[end] };
  }
}

function itinerary(from, to, ready, outsideLine = null) {
  if (from === to) return null;
  const a = lineFor(from), b = outsideLine || lineFor(to);
  const legs = a && b && a !== b ? [{from, to:JUNCTION, line:a}, {from:JUNCTION, to, line:b}] : [{from, to, line:a || b}];
  for (const leg of legs) {
    const ride = nextRide(leg, ready);
    if (!ride) return null;
    leg.pattern = ride.run.p; leg.depart = ride.time; leg.arrive = ride.arrival;
    ready = leg.arrive + rail.transfer * 60;
  }
  return legs;
}

function accessOptions(node, first, available) {
  const options = rail.stations.map(s => {
    const walk = s.walk.dist[node];
    const meters = first ? s.to[node] : s.from[node];
    if (walk <= rail.walk) return { s, walk:true, meters:0, time:Math.ceil(walk / 1.3) + (first ? 30 : 0) };
    const wait = available ? 90 + Math.min(900, requests.length * 25 / available) : 3600;
    return { s, walk:false, meters, time:Math.ceil(wait + meters / 6 + (first ? rail.transfer * 60 : 60)) };
  });
  return options.sort((a,b) => a.time - b.time).slice(0, 4);
}

function planRail(request, outside, direct, deadline) {
  const available = vehicles.filter(v => v.type < 2 && !isCharging(v)).length;
  const starts = accessOptions(request.origin, true, available);
  const ends = outside ? [{s:outside, walk:true, meters:0, time:0}] : accessOptions(request.destination, false, available);
  let best;
  for (const a of starts) for (const b of ends) {
    const road = a.meters + b.meters;
    if (road >= direct || (!available && (!a.walk || !b.walk))) continue;
    const legs = itinerary(a.s.id, b.s.id, simTime + a.time, outside?.line);
    if (!legs) continue;
    const arrival = legs.at(-1).arrive + b.time;
    const feederCost = (Number(!a.walk)+Number(!b.walk))*pricing.feeder*pricing.sensitivity*60;
    const score = arrival + road / 12 + feederCost;
    if (arrival + feederCost <= deadline && (!best || score < best.score)) best = { a, b, legs, score };
  }
  return best;
}

function newJourney(request, legs, kind) {
  const j = { request, legs, kind, step:0, start:simTime, party:request.party, roads:0,
    origin:request.origin, destination:request.destination, from:request.originName, to:request.destinationName };
  request.journey = j; rail.journeys.add(j);
  return j;
}

function routeByTransit(request, automatic) {
  if (!rail.enabled && !buses.runs.length) return false;
  let outside;
  if (rail.enabled && automatic && rail.modeRandom() * 100 < rail.outbound) {
    const line = rail.modeRandom() < 0.5 ? 'Blue' : 'Green';
    const stops = rail.patterns.find(p => p.line === line && p.full && !p.inbound).outside;
    outside = { ...stops[Math.floor(rail.modeRandom() * stops.length)], line };
  }
  // Cache the distance trees for repeated departures from venue gates.
  let direct = Infinity;
  if (!outside && request.originKind === 'surge') {
    if (!rail.direct.has(request.origin)) {
      if (rail.direct.size >= 8) rail.direct.delete(rail.direct.keys().next().value);
      rail.direct.set(request.origin, stationDistances(rail.forward,request.origin).dist);
    }
    direct = rail.direct.get(request.origin)[request.destination];
  } else if (!outside) direct = findRoute(request.origin, request.destination, false).distance;
  // Express the difference in party fares as equivalent travel time. The
  // shared transit fare cancels out when comparing two scheduled options.
  const available = vehicles.filter(v => !isCharging(v)).length;
  const bonus = (pricing.ride - pricing.transit*request.party) * pricing.sensitivity * 60;
  const deadline = available ? simTime + direct/6 + 90 + Math.min(900,requests.length*25/available)
    + rail.tolerance*60 + bonus : Infinity;
  let plan = rail.enabled && planRail(request,outside,direct,deadline);
  const alternative = buses.runs.length && planBus(request,deadline,outside);
  if (alternative && (!plan || alternative.score < plan.score)) plan = alternative;
  if (plan && !plan.legs) {
    startBusTrip(request,plan.bus);
    return true;
  }
  if (!plan) return false;
  const {a,b,legs} = plan;
  const j = newJourney(request, legs, outside ? 'outbound' : 'local');
  j.a = a; j.b = b; j.eta = simTime + a.time; j.expected = legs[0].depart;
  if (outside) { j.to = outside.name; j.destination = null; }
  j.bus = plan.bus;
  if (j.bus?.first) { j.phase = 'busWalk'; j.phaseStart = simTime; j.ready = j.bus.ready; }
  else if (a.walk) { j.phase = 'walkIn'; j.phaseStart = simTime; j.ready = j.eta; }
  else {
    j.phase = 'access';
    request.destination = a.s.curb; request.destinationName = `${a.s.name} station`;
    enqueueRequest(request);
  }
  return true;
}

function finishJourney(j) {
  rail.journeys.delete(j);
  if (j.request.event) j.request.event.finished++;
  if (j.bus) {
    buses.stats.finished++;
    if (j.bus.link) buses.stats.connected++;
  }
  const stats = rail.stats;
  stats.finished++; stats.duration += simTime - j.start;
  if (j.kind === 'local') stats.local[j.roads]++;
  else if (j.kind === 'inbound' || j.kind === 'outbound') stats[j.kind]++;
}

function roadLegDone(r) {
  const j = r.journey, stats = rail.stats;
  stats.legs++;
  if (!j) { if (r.event) r.event.finished++; stats.finished++; stats.duration += simTime - r.created; return; }
  stats.feeders++; stats.feederWait += r.pickup - r.created;
  if (r.shared) stats.pooled++;
  j.roads++;
  if (j.phase === 'egress') { finishJourney(j); return; }
  j.accessPath = r.tripPath;
  j.phase = 'walkIn'; j.phaseStart = simTime; j.ready = simTime + rail.transfer * 60;
  if (j.ready > j.expected) stats.missed++;
}

function curbPickup(j) {
  const s = stationAt(j.legs.at(-1).to);
  j.phase = 'egress';
  Object.assign(j.request, { origin:s.curb, originName:`${s.name} station`, originKind:'surge',
    destination:j.destination, destinationName:j.to, pickup:null, created:simTime, shared:false, tripPath:null });
  enqueueRequest(j.request);
}

function releaseManifest(run, index, s) {
  const parties = run.manifest.get(s.id);
  if (!parties?.length) return;
  run.manifest.delete(s.id);
  for (const {party, seed} of parties) {
    run.load -= party;
    const random = seeded(seed), place = weightedDemandPlace(false, {node:s.curb}, random);
    const request = { party, origin:null, originName:run.p.calls[0].name, destination:place.node,
      destinationName:place.name, ...partyPreferences(random,random) };
    request.fare = pricing.transit*party + pricing.feeder;
    const j = newJourney(request, [{from:null, to:s.id, pattern:run.p, arrive:run.t[index]}], 'inbound');
    j.phase = 'toCurb'; j.phaseStart = simTime; j.ready = simTime + 60; j.trainId = run.id;
  }
  logActivity(`${run.p.line} · ${s.name}: ${parties.length} parties walking to pickup`);
}

function callStation(run, index) {
  const c = run.p.calls[index], id = c.station;
  if (id !== null) releaseManifest(run, index, stationAt(id));
  for (const j of run.riders.slice()) {
    if (j.exit !== index) continue;
    run.riders.splice(run.riders.indexOf(j), 1); run.load -= j.party; j.run = null;
    j.step++; j.phaseStart = simTime;
    if (j.step < j.legs.length) { j.phase = 'walkIn'; j.ready = simTime + rail.transfer * 60; }
    else if (j.driver) driverArrived(j);
    else if (j.kind === 'outbound') finishJourney(j);
    else if (j.bus && !j.bus.first) beginConnection(j,true);
    else { j.phase = j.b.walk ? 'walkOut' : 'toCurb'; j.ready = simTime + (j.b.walk ? j.b.time : 60); }
  }
  if (id === null || !c.board) return;
  const waiting = [...rail.journeys].filter(j => j.phase === 'waiting' && j.legs[j.step].from === id)
    .sort((a,b) => a.ready - b.ready);
  for (const j of waiting) {
    const leg = j.legs[j.step];
    if (leg.line && leg.line !== run.p.line) continue;
    const exit = destinationIndex(run, index, leg.to);
    if (exit < 0) continue;
    if (run.load + j.party > run.capacity) { rail.stats.denied++; continue; }
    if (j.bus?.first && !j.step) buses.stats.busFirst++;
    rail.stats.boarded++; rail.stats.wait += simTime - j.ready;
    j.phase = 'train'; j.run = run; j.exit = exit; j.trainId = run.id;
    leg.pattern = run.p; leg.depart = simTime; leg.arrive = run.t[exit];
    run.load += j.party; run.riders.push(j);
  }
}

function stepRail() {
  if (!rail.enabled || rail.second === Math.floor(simTime)) return;
  rail.second = Math.floor(simTime);
  if (rail.day !== clockDay()) rebuildSchedule();
  while (rail.runs[rail.cursor]?.start <= simTime) rail.live.push(rail.runs[rail.cursor++]);
  for (const j of rail.journeys) {
    if (j.ready > simTime) continue;
    if (j.phase === 'walkIn') j.phase = 'waiting';
    else if (j.phase === 'walkOut') finishJourney(j);
    else if (j.phase === 'toCurb') curbPickup(j);
    else if (j.phase === 'visit' || j.phase === 'retrieve') advanceDriver(j);
  }
  for (const run of rail.live) while (run.t[run.next] <= simTime) callStation(run, run.next++);
  rail.live = rail.live.filter(run => run.end > simTime);
  if (rail.second % 30 === 0) stageFleet();
}

// Reservations live on the actual car, so canceling a dispatch or removing
// a vehicle cannot leave a phantom reservation behind.
function parkingUsage(s) {
  const cars = humans.filter(h => h.lot === s);
  const fleet = vehicles.filter(v => v.lot === s);
  return { cars:cars.length, fleet:fleet.length, parked:cars.filter(h => h.state === 'parked').length,
    staged:fleet.filter(v => v.state === 'idle').length };
}

function parkAndRide(h, errand, exit, direct) {
  if (!rail.enabled || rail.parkingRandom() * 100 >= rail.parkShare) return;
  const ends = rail.stations.filter(s => s.walk.dist[errand.node] <= rail.walk);
  if (!ends.length) return;
  const lots = rail.stations.filter(s => Number.isFinite(s.lotWalk) && s.entrance !== h.node && s.entrance !== exit)
    .sort((a,b) => a.to[h.node] - b.to[h.node]);
  for (const s of lots) {
    if (s.to[h.node] > direct.distance * 0.85) break;
    if (parkingUsage(s).cars >= rail.publicSpaces) { rail.stats.turnaways++; continue; }
    const drive = findRoute(h.node, s.entrance);
    if (!drive || drive.distance >= direct.distance) continue;
    for (const end of ends) {
      const legs = itinerary(s.id, end.id, simTime + drive.duration * 1.5 + s.lotWalk);
      if (!legs || legs.at(-1).arrive > simTime + direct.duration * 1.5 + 1200) continue;
      const visit = 600 + Math.floor(rail.visitRandom() * 1200 + 2 * end.walk.dist[errand.node] / 1.3);
      if (!itinerary(end.id, s.id, legs.at(-1).arrive + visit)) continue;
      h.route = drive.nodes.slice(1); h.links = drive.links; h.state = 'toLot';
      h.lot = s; h.visit = visit; h.exitNode = exit; h.legs = legs;
      return;
    }
  }
}

function parkDriver(h) {
  h.state = 'parked'; rail.stats.parked++;
  const j = newJourney({party:1, origin:h.node, destination:null, originName:h.lot.lot, destinationName:h.errandName}, h.legs, 'driver');
  j.driver = h; j.phase = 'walkIn'; j.phaseStart = simTime; j.ready = simTime + h.lot.lotWalk;
}

function driverArrived(j) {
  const back = j.legs.at(-1).to === j.driver.lot.id;
  j.phase = back ? 'retrieve' : 'visit';
  j.ready = simTime + (back ? j.driver.lot.lotWalk : j.driver.visit);
}

function advanceDriver(j) {
  const h = j.driver;
  if (j.phase === 'visit') {
    const legs = itinerary(j.legs.at(-1).to, h.lot.id, simTime);
    if (!legs) { j.ready = simTime + 60; return; }
    j.legs = legs; j.step = 0; j.phase = 'waiting';
    j.from = h.errandName; j.to = h.lot.lot; j.origin = null; j.destination = h.node;
  } else {
    const route = findRoute(h.node, h.exitNode);
    h.route = route.nodes.slice(1); h.links = route.links; h.state = 'exiting'; h.lot = null;
    rail.journeys.delete(j); rail.stats.retrieved++;
  }
}

function stageFleet() {
  if (requests.length) return;
  const forecast = rail.stations.map(s => {
    let count = 0;
    for (let k = lowerBound(s.calls, simTime); k < s.calls.length; k++) {
      const call = s.calls[k];
      if (call.time > simTime + rail.staging * 60) break;
      if (call.run.p.calls[call.index].id !== 56339) count += call.run.manifest.get(s.id)?.length || 0;
    }
    for (const j of rail.journeys) {
      // Hold the staged car while a train passenger is walking to the curb.
      if (j.phase === 'toCurb' && j.legs.at(-1).to === s.id) count++;
      else if (j.b && !j.b.walk && j.b.s === s && j.phase !== 'egress' && j.legs.at(-1).arrive <= simTime + rail.staging*60) count++;
    }
    const desired = rail.staging ? Math.min(rail.fleetSpaces, count) : 0;
    const assigned = vehicles.filter(v => v.lot === s);
    for (const v of assigned.slice(desired)) {
      if (v.state === 'idle') v.lot = null;
    }
    return {s, need:desired - assigned.length};
  }).sort((a,b) => b.need - a.need);
  const free = vehicles.filter(v => v.state === 'idle' && !v.lot && v.type < 2);
  for (const {s, need} of forecast) {
    for (let i = 0; i < need && free.length; i++) {
      free.sort((a,b) => s.to[a.node] - s.to[b.node]);
      const v = free.shift(), route = findRoute(v.node, s.entrance);
      if (!route || !canFinish(v,route.nodes.slice(1))) continue;
      v.lot = s; v.route = route.nodes.slice(1); v.links = route.links;
      v.state = v.route.length ? 'staging' : 'idle';
    }
  }
}
