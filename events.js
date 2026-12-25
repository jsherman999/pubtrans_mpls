'use strict';

// Durations are scenario assumptions in minutes. Nodes refer to the frozen
// street graph. Distribute loading over four blocks, never the venue centroid.
const venues = [
  { name:'U.S. Bank Stadium', xy:[-612,668], nodes:[6783,2757,6800,9302], inbound:90, duration:195, outbound:45, parties:180 },
  { name:'Target Field', xy:[-2160,-250], nodes:[746,9204,8716,3848], inbound:60, duration:165, outbound:40, parties:120 },
  { name:'Target Center', xy:[-2070,15], nodes:[6955,872,8912,3345], inbound:45, duration:120, outbound:30, parties:90 }
];
let venueEvent = null;

function locatePoint(xy) {
  [camera.x,camera.y] = xy; camera.scale = camera.fit*4; following = false;
  setActiveView(null); updateZoomLabel(); $('map-shell').scrollIntoView({block:'nearest'});
}

// Inverse triangular CDF with jitter within each quantile. A few early
// arrivals, a peak before the start, then a sharper burst after the finish.
function waveTime(u, peak) {
  return u < peak ? Math.sqrt(peak*u) : 1-Math.sqrt((1-peak)*(1-u));
}

function scheduleEvent(venue, phase, count, delay) {
  releaseEventCars();
  const random = seeded(rail.seed + 8009 + venues.indexOf(venue));
  const start = simTime + delay*60, waves = [], jobs = [];
  function add(inbound, at, minutes) {
    const wave = {inbound, count, start:at, end:at + minutes*60};
    waves.push(wave);
    for (let i = 0; i < count; i++) {
      const offset = waveTime((i + random())/count, inbound ? .72 : .16);
      jobs.push({ time:at + Math.floor(offset*minutes*60), inbound, node:venue.nodes[Math.floor(random()*venue.nodes.length)] });
    }
  }
  if (phase !== 'out') add(true,start,venue.inbound);
  if (phase !== 'in') add(false,start + (phase === 'both' ? (venue.inbound+venue.duration)*60 : 0),venue.outbound);
  venueEvent = { venue, start, waves, jobs, random, issued:0, rail:0, bus:0, people:0, finished:0,
    departures:waves.find(w=>!w.inbound), firstDeparture:jobs.find(job=>!job.inbound)?.time,
    readyAtStart:null, stagingKm:0, servedFromGate:0, nextStage:simTime, target:0, transfers:0,
    directDepartures:0, gatePickups:0, gateWait:0 };
  updateEventTarget();
  logActivity(venue.name + ' · ' + jobs.length + ' event trips scheduled');
  return venueEvent;
}

function updateEventTarget() {
  const e = venueEvent;
  if (!e?.departures) return;
  const fleet = vehicles.filter(v=>v.type<2).length;
  e.target = Math.min(Math.ceil(e.departures.count/12), Math.floor(fleet*staging.percent/100));
  const reserved = vehicles.filter(v=>v.eventGate != null);
  for (const v of reserved.slice(e.target)) sendHome(v,false);
}

function stepEvent() {
  const e = venueEvent;
  if (!e || e.stopped) return;
  if (e.departures && e.readyAtStart === null && simTime >= e.firstDeparture) {
    e.readyAtStart = vehicles.filter(v=>v.state==='eventReady').length;
  }
  prepareDepartures(e);
  while (e.jobs[e.issued]?.time <= simTime) {
    const {inbound,node} = e.jobs[e.issued++];
    const gate = { name:e.venue.name, node, kind:'surge' };
    const other = weightedDemandPlace(inbound,gate,e.random);
    const r = createRequest(inbound ? other : gate, true, inbound ? gate : other, e);
    e.people += r.party;
    if (!inbound && !r.journey) e.directDepartures++;
    if (r.journey?.bus?.link) e.transfers++;
    if (r.journey?.kind === 'bus') e.bus++;
    else if (r.journey) e.rail++;
  }
  if (e.departures && e.issued === e.jobs.length && !e.released) {
    e.released = true; releaseEventCars();
  }
}

// Reversing a pickup when the fleet shrinks keeps the average consistent
// with the requeued party's next pickup. Leave station feeders out.
function recordGateWait(request, delta) {
  if (!request.event || request.journey || request.originKind !== 'surge') return;
  request.event.gatePickups += delta;
  request.event.gateWait += delta * (request.pickup-request.created);
}

function meanGateWait(e) {
  return e?.gatePickups ? (e.gateWait/e.gatePickups/60).toFixed(1)+' min' : '—';
}

function bindEventsPanel() {
  function describe() {
    const v = venues[$('event-venue').selectedIndex], phase = $('event-phase').value;
    $('event-model').textContent = (phase === 'out' ? '' : 'Arrivals build over ' + v.inbound + ' min. ') +
      (phase === 'both' ? 'Event lasts ' + v.duration + ' min. ' : '') +
      (phase === 'in' ? '' : 'Departures peak about ' + Math.round(.16*v.outbound) + ' min after the finish and taper over ' + v.outbound + ' min. ') +
      'Four loading areas. Riders can choose transit.';
  }
  $('event-venue').onchange = () => { $('event-count').value = venues[$('event-venue').selectedIndex].parties; describe(); };
  $('event-phase').onchange = describe; describe();
  $('event-form').onsubmit = event => {
    event.preventDefault();
    const e = scheduleEvent(venues[$('event-venue').selectedIndex], $('event-phase').value, +$('event-count').value, +$('event-delay').value);
    locatePoint(e.venue.xy); updateEventUI();
  };
  $('stop-event').onclick = () => { venueEvent.stopped = true; releaseEventCars(); updateEventUI(); };
  $('locate-event').onclick = () => locatePoint(venueEvent.venue.xy);
}

function updateEventUI() {
  const e = venueEvent, active = !!e && !e.stopped && e.issued < e.jobs.length;
  $('events-mode').dataset.live = active;
  $('event-form').hidden = active;
  $('event-progress').hidden = !e;
  $('stop-event').hidden = !active;
  updateStagingUI(e);
  if (!e) return;
  const wave = e.waves.find(w => w.end >= simTime) || e.waves.at(-1);
  const direction = wave.inbound ? 'Arrivals' : 'Departures';
  $('event-title').textContent = e.venue.name;
  $('event-status').textContent = !active ? (e.stopped ? 'Stopped' : 'All requests released') :
    direction + (simTime < wave.start ? ' start in ' + Math.ceil((wave.start-simTime)/60) + ' min' : ' through ' + railTime(wave.end));
  $('event-bar').max = e.jobs.length; $('event-bar').value = e.issued;
  $('event-stats').textContent = e.issued + ' / ' + e.jobs.length + ' parties · ' + e.people + ' people · ' +
    (e.issued-e.rail-e.bus) + ' direct · ' + e.rail + ' rail ('+e.transfers+' with bus) · ' + e.bus + ' bus only · ' + e.finished + ' completed';
}

function drawEvent() {
  const e = venueEvent;
  if (!e || ((e.stopped || e.issued === e.jobs.length) && e.finished === e.issued)) return;
  ctx.save(); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2;
  for (const node of e.venue.nodes) {
    const [x,y] = worldToScreen(...data.nodes[node]);
    ctx.beginPath(); ctx.arc(x,y,7,0,2*Math.PI); ctx.stroke();
    const ready = vehicles.filter(v=>v.eventGate===node && v.state==='eventReady').length;
    if (ready && camera.scale > camera.fit*2) {
      ctx.fillStyle = '#74f0d3'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
      ctx.fillText(ready+' ready',x,y+25);
    }
  }
  const [x,y] = worldToScreen(...e.venue.xy);
  ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#08111e'; ctx.lineWidth = 5; ctx.fillStyle = '#ffca53';
  const label = e.venue.name + ' · ' + e.issued + '/' + e.jobs.length;
  ctx.strokeText(label,x,y-30); ctx.fillText(label,x,y-30); ctx.restore();
}

// Reserve only part of the local fleet, and only for the concentrated
// outbound wave. Arrivals originate at dispersed buildings across town.
const staging = { enabled:true, lead:15, percent:15, minimum:40 };

function releaseEventCars() {
  for (const v of vehicles) if (v.eventGate != null) sendHome(v,false);
}

function prepareDepartures(e) {
  const wave = e.departures;
  if (!wave || wave.count < staging.minimum || !staging.enabled || e.stopped) return;
  if (simTime < wave.start-staging.lead*60 || simTime >= e.firstDeparture || simTime < e.nextStage) return;
  e.nextStage = simTime+15;
  if (requests.length) return;
  const free = vehicles.filter(v => v.state==='idle' && v.type<2 && !v.lot);
  const reserved = vehicles.filter(v => v.eventGate != null);
  const counts = new Map(e.venue.nodes.map(n => [n,reserved.filter(v=>v.eventGate===n).length]));
  let sent = 0;
  while (free.length && reserved.length+sent < e.target) {
    const gate = [...counts.keys()].sort((a,b)=>counts.get(a)-counts.get(b))[0];
    const xy = data.nodes[gate];
    free.sort((a,b) => separation([a.x,a.y],xy)-separation([b.x,b.y],xy));
    const v = free.shift();
    const route = findRoute(v.node,gate);
    if (!route || !canFinish(v,route.nodes.slice(1))) continue;
    v.eventGate = gate;
    v.links = route.links; v.route = route.nodes.slice(1);
    v.state = v.route.length ? 'toEvent' : 'eventReady';
    counts.set(gate,counts.get(gate)+1); sent++;
  }
  if (sent) logActivity(sent+' SDEVs heading to '+e.venue.name+' for departures');
}

function updateStagingUI(e) {
  const out = $('stage-summary');
  $('gate-wait').hidden = !e?.directDepartures;
  if (!e?.departures) { out.hidden = true; return; }
  out.hidden = e.stopped;
  $('gate-wait').textContent = 'Mean wait for a direct pickup · '+meanGateWait(e)+
    ' · '+e.gatePickups+' of '+e.directDepartures+' picked up';
  if (e.departures.count < staging.minimum) {
    out.textContent = 'Automatic staging starts at '+staging.minimum+' departing parties.';
  } else if (!staging.enabled) {
    out.textContent = 'Automatic staging off';
  } else {
    const heading = vehicles.filter(v=>v.state==='toEvent').length;
    const ready = vehicles.filter(v=>v.state==='eventReady').length;
    const start = e.departures.start-staging.lead*60;
    const when = simTime < start ? 'Staging begins at '+railTime(start) :
      simTime < e.firstDeparture ? 'Target '+e.target+' SDEVs' : e.readyAtStart+' ready at first request';
    out.textContent = when+' · '+heading+' en route · '+ready+' ready · '+e.servedFromGate+
      ' dispatched · '+e.stagingKm.toFixed(1)+' km staging';
  }
}
