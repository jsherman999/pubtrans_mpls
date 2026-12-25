'use strict';

// Scheduled buses share the transit journey registry and service clock with
// light rail. They never consume an on-demand fleet vehicle or a rail seat.
const buses = {
  lines: new Map(), stops: new Map(), patterns: [], live: [], capacity: 40,
  transfers:true, maxWalk:450, hits: [], color: '#ff936c'
};

function initBuses(snapshot, walk) {
  $('bus-date').textContent = snapshot.date.replace(/(....)(..)(..)/, '$1-$2-$3');
  for (const [id, name] of Object.entries(snapshot.lines)) {
    const line = { id, name, enabled:true };
    buses.lines.set(id, line);
    const label = document.createElement('label'), toggle = document.createElement('input');
    label.className = 'toggle-row'; toggle.type = 'checkbox'; toggle.checked = true;
    toggle.dataset.line = id;
    toggle.onchange = () => { line.enabled = toggle.checked; $('reset').click(); };
    line.count = document.createElement('b');
    label.append(toggle, 'Route ' + name, line.count);
    $('bus-lines').append(label);
  }
  // Snap to the nearest walkable street, then use the same pedestrian graph
  // as the stations. Limit each search to the largest possible walk allowance.
  for (const [id, s] of Object.entries(snapshot.stops)) {
    let offset = Infinity;
    for (let n = 0; n < walk.length; n++) {
      if (!walk[n].length) continue;
      const point = data.nodes[n], dist = (point[0]-s.xy[0])**2 + (point[1]-s.xy[1])**2;
      if (dist < offset) { offset = dist; s.curb = n; }
    }
    s.walk = stationDistances(walk, s.curb, Math.sqrt(offset), 1200);
    // Include both curb offsets. The intervening walk follows the pedestrian
    // graph, so two close platforms separated by the river can be far apart.
    s.connections = [];
    for (const station of rail.stations) {
      const meters = station.walk.dist[s.curb] + Math.sqrt(offset);
      if (meters > 1200) continue;
      const link = {station,stop:s,meters};
      s.connections.push(link);
      (station.busLinks ??= []).push(link);
    }
    s.id = id; buses.stops.set(id,s);
  }
  buses.patterns = snapshot.patterns;
  for (const p of buses.patterns) {
    p.line = buses.lines.get(p.route);
    for (const c of p.calls) c.s = buses.stops.get(c.stop);
  }
  const sorted = [...buses.stops.values()].sort((a,b) => a.name.localeCompare(b.name));
  for (const s of sorted) $('bus-stop').add(new Option(s.name + ' · ' + s.id, s.id));
  $('bus-stop').value = sorted.find(s => /7th St & Nicollet/.test(s.name))?.id ?? sorted[0].id;
  $('bus-stop').onchange = updateBusUI;
  $('inspect-transfer').onclick = () => {
    const journey = [...rail.journeys].find(j=>j.bus?.link);
    if (!journey) return;
    $('toggle-trips').click();
    showTrip(journey.request); updateTrips();
    tripRows.get(journey.request)?.scrollIntoView({block:'nearest'});
    if (matchMedia('(max-width:900px)').matches) $('map-shell').scrollIntoView();
  };
  $('locate-bus').onclick = () => locatePoint(buses.stops.get($('bus-stop').value).xy);
  $('bus-capacity').oninput = e => {
    buses.capacity = +e.target.value;
    $('bus-capacity-output').value = buses.capacity;
  };
}

function resetBuses() {
  buses.live = []; buses.second = -1; buses.day = clockDay();
  buses.stats = { boarded:0, denied:0, finished:0, wait:0, connected:0, missed:0, busFirst:0, railFirst:0 };
  for (const s of buses.stops.values()) s.calls = [];
  buses.runs = [];
  for (let day = buses.day - 1; day <= buses.day + 1; day++) addBusDay(day);
  indexBuses();
}

function addBusDay(day) {
  const shift = time => time + day * DAY - START;
  for (const p of buses.patterns) if (p.line.enabled) {
    for (const [id, arrivals, departures] of p.runs) {
      const t = arrivals.map(shift), dep = departures ? departures.map(shift) : t;
      if (t.at(-1) <= simTime) continue;
      const run = { p, id, t, dep, start:t[0], end:t.at(-1), riders:[], load:0, next:0 };
      buses.runs.push(run);
      while (dep[run.next] < simTime) run.next++;
      for (let i = run.next; i < dep.length - 1; i++) {
        const c = p.calls[i];
        if (c.board) c.s.calls.push({run, index:i, time:dep[i]});
      }
    }
  }
}

function indexBuses() {
  buses.runs.sort((a,b) => a.start - b.start);
  buses.cursor = 0;
  while (buses.runs[buses.cursor]?.started) buses.cursor++;
  for (const s of buses.stops.values()) s.calls.sort((a,b) => a.time - b.time);
}

function busExit(run, index, stop) {
  return run.p.calls.findIndex((c,i) => i > index && c.exit && c.s === stop);
}

// Explore real departures rather than assuming a fixed headway. Keep the
// first useful run of each pattern, including its boarding restrictions.
function* busOptions(from, ready, deadline) {
  const seen = new Set();
  for (let k = lowerBound(from.calls,ready); k < from.calls.length; k++) {
    const {run,index,time} = from.calls[k];
    if (time > deadline || time > ready+3600) break;
    if (seen.has(run.p)) continue;
    seen.add(run.p);
    for (let end=index+1; end<run.p.calls.length; end++) {
      const call = run.p.calls[end], arrive = run.t[end];
      if (arrive > deadline) break;
      if (call.exit && arrive > time) {
        yield {from,to:call.s,ready,index,end,pattern:run.p,depart:time,arrive};
      }
    }
  }
}

function planBus(request, deadline, outside) {
  const connect = buses.transfers && rail.enabled;
  const ends = !connect ? [] : outside ? [outside] :
    rail.stations.filter(s => s.walk.dist[request.destination] <= rail.walk);
  let best;
  const foot = (s,node) => ({s,walk:true,time:Math.ceil(s.walk.dist[node]/1.3)});
  const transfer = link => Math.ceil(link.meters/1.3) + rail.transfer*60;
  function consider(bus, score, legs, a, b) {
    if (score > deadline || (best && score >= best.score)) return;
    best = {bus,score,legs,a,b};
  }
  // A walk-up bus may serve the entire trip or connect to light rail.
  for (const from of buses.stops.values()) {
    const meters = from.walk.dist[request.origin];
    if (!from.calls.length || meters > rail.walk) continue;
    const ready = simTime + Math.ceil(meters/1.3) + 15;
    for (const bus of busOptions(from,ready,best?.score ?? deadline)) {
      const last = bus.to.walk.dist[request.destination];
      if (!outside && last <= rail.walk) {
        const lastWalk = Math.ceil(last/1.3);
        consider({...bus,lastWalk},bus.arrive+lastWalk);
      }
      if (!ends.length) continue;
      for (const link of bus.to.connections) {
        if (link.meters > buses.maxWalk) continue;
        const change = transfer(link), at = bus.arrive+change;
        if (at >= (best?.score ?? deadline)) continue;
        for (const end of ends) {
          const legs = itinerary(link.station.id,end.id,at,outside?.line);
          if (!legs) continue;
          const b = outside ? {s:outside,walk:true,time:0} : foot(end,request.destination);
          consider({...bus,first:true,link,change},legs.at(-1).arrive+b.time,legs,
            {s:link.station,walk:true,time:at-simTime},b);
        }
      }
    }
  }
  if (!connect || outside) return best;
  // Also consider the reverse direction. Only search transfer stations
  // with walkable bus platforms and an actual rail service from this origin.
  for (const start of rail.stations) {
    if (start.walk.dist[request.origin] > rail.walk) continue;
    const a = foot(start,request.origin); a.time += 30;
    for (const station of rail.stations) {
      if (!station.busLinks?.length) continue;
      const legs = itinerary(start.id,station.id,simTime+a.time);
      if (!legs) continue;
      for (const link of station.busLinks) {
        if (link.meters > buses.maxWalk) continue;
        const change = transfer(link), at = legs.at(-1).arrive+change;
        if (at >= (best?.score ?? deadline)) continue;
        for (const bus of busOptions(link.stop,at,best?.score ?? deadline)) {
          const meters = bus.to.walk.dist[request.destination];
          if (meters > rail.walk) continue;
          const lastWalk = Math.ceil(meters/1.3);
          consider({...bus,first:false,link,change,lastWalk},bus.arrive+lastWalk,legs,
            a,{s:station,walk:true,time:change});
        }
      }
    }
  }
  return best;
}

function startBusTrip(request, leg) {
  const j = newJourney(request, [leg], 'bus');
  Object.assign(j, { bus:leg, phase:'busWalk', phaseStart:simTime, ready:leg.ready });
}

function beginConnection(j, toBus) {
  // Recalculate from actual alighting time. A full vehicle can delay the
  // first leg, so the original second departure may already have gone.
  j.phaseStart = simTime;
  j.ready = simTime + j.bus.change;
  j.phase = toBus ? 'busWalk' : 'walkIn';
  j.expected = toBus ? j.bus.depart : j.legs[0].depart;
  if (j.ready > j.expected) buses.stats.missed++;
}

function stepBuses() {
  if (buses.second === Math.floor(simTime)) return;
  buses.second = Math.floor(simTime);
  if (buses.day !== clockDay()) {
    buses.day = clockDay();
    buses.runs = buses.runs.filter(r => r.end >= simTime);
    for (const s of buses.stops.values()) s.calls = s.calls.filter(c => c.time >= simTime);
    addBusDay(buses.day + 1);
    indexBuses();
  }
  while (buses.runs[buses.cursor]?.start <= simTime) {
    const run = buses.runs[buses.cursor++];
    run.started = true; run.capacity = buses.capacity; buses.live.push(run);
  }
  const waiting = [];
  for (const j of rail.journeys) {
    if (!j.bus || j.ready > simTime) continue;
    if (j.phase === 'busWalk') j.phase = 'busWait';
    if (j.phase === 'busWait') waiting.push(j);
    if (j.phase === 'busExit') finishJourney(j);
  }
  waiting.sort((a,b) => a.ready - b.ready);
  for (const run of buses.live) {
    while (run.t[run.next] <= simTime) {
      const i = run.next, call = run.p.calls[i];
      for (const j of run.riders.slice()) {
        if (j.exit !== i) continue;
        run.riders.splice(run.riders.indexOf(j),1); run.load -= j.party;
        j.run = null;
        if (j.bus.first) beginConnection(j,false);
        else { j.phase = 'busExit'; j.phaseStart = simTime; j.ready = simTime + j.bus.lastWalk; }
      }
      if (run.dep[i] > simTime) break;
      run.next++;
      if (!call.board) continue;
      for (const j of waiting) {
        const leg = j.bus;
        if (j.phase !== 'busWait' || leg.from !== call.s || leg.pattern.line !== run.p.line) continue;
        const exit = busExit(run, i, leg.to);
        if (exit < 0 || run.t[exit] <= simTime) continue;
        if (run.load + j.party > run.capacity) { buses.stats.denied++; continue; }
        run.load += j.party; run.riders.push(j);
        Object.assign(leg, { pattern:run.p, index:i, end:exit, depart:simTime, arrive:run.t[exit] });
        Object.assign(j, { phase:'busRide', run, exit, phaseStart:simTime });
        if (leg.link && !leg.first) buses.stats.railFirst++;
        buses.stats.boarded++; buses.stats.wait += simTime - j.ready;
      }
    }
  }
  buses.live = buses.live.filter(r => r.end > simTime);
}

function busPoint(run) {
  const i = Math.min(run.t.length-1,Math.max(1,run.next)), calls = run.p.calls;
  const f = Math.min(1,Math.max(0,(simTime-run.dep[i-1])/Math.max(1,run.t[i]-run.dep[i-1])));
  return pointAlongPath(run.p.path, calls[i-1].dist + f*(calls[i].dist-calls[i-1].dist));
}

function drawBuses(zoom) {
  buses.hits.length = 0;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (layers.busRoutes) {
    const paths = new Set();
    for (const p of buses.patterns) {
      const key = p.route + '/' + p.calls[0].stop + '/' + p.calls.at(-1).stop;
      if (!p.line.enabled || paths.has(key)) continue;
      paths.add(key);
      traceRail(p.path,'#fb966e99',zoom > 2 ? 2.5 : 1.4,[5,4]);
    }
    for (const s of buses.stops.values()) {
      const active = !$('buses-panel').hidden && $('bus-stop').value === s.id;
      if (!active && (zoom < 2 || !s.calls.length)) continue;
      const [x,y] = worldToScreen(...s.xy);
      ctx.fillStyle = active ? '#fff' : buses.color; ctx.strokeStyle = '#2e1e17'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x,y,active ? 7 : 3,0,2*Math.PI); ctx.fill(); ctx.stroke();
      buses.hits.push({x,y,s});
    }
  }
  if (layers.busRuns) for (const run of buses.live) {
    const point = busPoint(run);
    if (!point) continue;
    const [x,y] = worldToScreen(...point);
    buses.hits.push({x,y,s:run.p.calls[run.next]?.s});
    ctx.save(); ctx.translate(x,y); ctx.rotate(point[2]);
    ctx.fillStyle = buses.color; ctx.strokeStyle = '#241612'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(-8,-4,16,8,2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#40241c'; ctx.fillRect(4,-3,2,6); ctx.restore();
    if (zoom > 1.8) {
      ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.strokeStyle = '#111827'; ctx.lineWidth = 4;
      ctx.strokeText(run.p.line.name,x,y-13); ctx.fillText(run.p.line.name,x,y-13);
    }
  }
  ctx.restore();
}

function inspectBus(x,y) {
  const hit = buses.hits.slice().reverse().find(p => p.s && Math.hypot(x-p.x,y-p.y) < 8);
  if (!hit) return false;
  $('bus-stop').value = hit.s.id; showMode('buses'); return true;
}

function updateBusUI() {
  $('bus-summary').textContent = buses.live.length + ' live';
  if ($('buses-panel').hidden) return;
  for (const line of buses.lines.values()) {
    line.count.textContent = line.enabled ? buses.live.filter(r => r.p.line === line).length + ' live' : 'Off';
  }
  const s = buses.stops.get($('bus-stop').value), start = lowerBound(s.calls,simTime + .01);
  const calls = s.calls.slice(start,start+4), board = $('bus-board');
  if (board.firstCall !== calls[0] || board.stop !== s) {
    board.firstCall = calls[0]; board.stop = s; board.replaceChildren();
    for (const {run,time} of calls) {
      const row = document.createElement('div'), clock = document.createElement('span');
      clock.textContent = railTime(time); row.append(clock, run.p.line.name + ' → ' + run.p.calls.at(-1).s.name);
      board.append(row);
    }
    if (!calls.length) board.textContent = 'No departures at this stop';
  }
  const mixed = [...rail.journeys].filter(j=>j.bus?.link);
  $('inspect-transfer').disabled = !mixed.length;
  $('inspect-transfer').textContent = mixed.length ? 'Inspect active transfer · '+mixed.length+' in progress' : 'No transfers in progress';
  const nearby = s.connections.filter(link=>link.meters<=buses.maxWalk).sort((a,b)=>a.meters-b.meters);
  $('bus-link').textContent = !buses.transfers || !rail.enabled ? 'Rail connections off' : nearby.length ?
    'Walk to rail · '+nearby.map(l=>l.station.name+' '+Math.round(l.meters)+' m').join(' · ') :
    'No station within the transfer limit';
  const stats = buses.stats;
  showStats('bus-stats', [
    ['Waiting at stops', [...rail.journeys].filter(j => j.phase === 'busWait').length],
    ['Parties boarded',stats.boarded],['Passengers aboard',buses.live.reduce((n,r) => n+r.load,0)],
    ['Completed with bus',stats.finished],['Bus capacity delays',stats.denied],
    ['Bus → rail boardings',stats.busFirst],['Rail → bus boardings',stats.railFirst],
    ['Transfers completed',stats.connected],['Missed connections',stats.missed],
    ['Mean stop wait',stats.boarded ? (stats.wait/stats.boarded/60).toFixed(1)+' min' : '—']
  ]);
}
