'use strict';

// Scheduled buses share the transit journey registry and service clock with
// light rail. They never consume an on-demand fleet vehicle or a rail seat.
const buses = {
  lines: new Map(), stops: new Map(), patterns: [], live: [], capacity: 40,
  hits: [], color: '#ff936c'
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
  $('locate-bus').onclick = () => locatePoint(buses.stops.get($('bus-stop').value).xy);
  $('bus-capacity').oninput = e => {
    buses.capacity = +e.target.value;
    $('bus-capacity-output').value = buses.capacity;
  };
}

function resetBuses() {
  buses.live = []; buses.second = -1; buses.day = clockDay();
  buses.stats = { boarded:0, denied:0, finished:0, wait:0 };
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

function planBus(request, deadline) {
  let best;
  for (const s of buses.stops.values()) {
    const walk = s.walk.dist[request.origin];
    if (!s.calls.length || walk > rail.walk) continue;
    const ready = simTime + Math.ceil(walk/1.3) + 15;
    const seen = new Set();
    for (let k = lowerBound(s.calls, ready); k < s.calls.length; k++) {
      const {run, index, time} = s.calls[k];
      if (time > deadline || time > ready + 3600 || time >= best?.score) break;
      if (seen.has(run.p)) continue;
      seen.add(run.p);
      for (let end = index + 1; end < run.p.calls.length; end++) {
        const call = run.p.calls[end], meters = call.s.walk.dist[request.destination];
        if (!call.exit || meters > rail.walk || run.t[end] <= time) continue;
        const lastWalk = Math.ceil(meters / 1.3), score = run.t[end] + lastWalk;
        if (score <= deadline && (!best || score < best.score)) {
          best = { from:s, to:call.s, ready, lastWalk, score, index, end, pattern:run.p, depart:time, arrive:run.t[end] };
        }
      }
    }
  }
  return best;
}

function startBusTrip(request, leg) {
  const j = newJourney(request, [leg], 'bus');
  Object.assign(j, { phase:'busWalk', phaseStart:simTime, ready:leg.ready });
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
    if (j.kind !== 'bus' || j.ready > simTime) continue;
    if (j.phase === 'busWalk') j.phase = 'busWait';
    if (j.phase === 'busWait') waiting.push(j);
    if (j.phase === 'busExit') { buses.stats.finished++; finishJourney(j); }
  }
  waiting.sort((a,b) => a.ready - b.ready);
  for (const run of buses.live) {
    while (run.t[run.next] <= simTime) {
      const i = run.next, call = run.p.calls[i];
      for (const j of run.riders.slice()) {
        if (j.exit !== i) continue;
        run.riders.splice(run.riders.indexOf(j),1); run.load -= j.party;
        j.run = null; j.phase = 'busExit'; j.phaseStart = simTime; j.ready = simTime + j.legs[0].lastWalk;
      }
      if (run.dep[i] > simTime) break;
      run.next++;
      if (!call.board) continue;
      for (const j of waiting) {
        const leg = j.legs[0];
        if (j.phase !== 'busWait' || leg.from !== call.s || leg.pattern.line !== run.p.line) continue;
        const exit = busExit(run, i, leg.to);
        if (exit < 0 || run.t[exit] <= simTime) continue;
        if (run.load + j.party > run.capacity) { buses.stats.denied++; continue; }
        run.load += j.party; run.riders.push(j);
        Object.assign(leg, { pattern:run.p, index:i, end:exit, depart:simTime, arrive:run.t[exit] });
        Object.assign(j, { phase:'busRide', run, exit, phaseStart:simTime });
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
  const stats = buses.stats;
  showStats('bus-stats', [
    ['Waiting at stops', [...rail.journeys].filter(j => j.phase === 'busWait').length],
    ['Parties boarded',stats.boarded],['Passengers aboard',buses.live.reduce((n,r) => n+r.load,0)],
    ['Completed trips',stats.finished],['Capacity delays',stats.denied],
    ['Mean stop wait',stats.boarded ? (stats.wait/stats.boarded/60).toFixed(1)+' min' : '—']
  ]);
}
