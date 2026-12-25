'use strict';
const railHits = [];
const onTransit = r => r.journey && !['access', 'egress'].includes(r.journey.phase);
const minuteText = seconds => formatTime(seconds).slice(0, 5);
const railFrequency = line => rail[line] ? `${rail[line]} min` : 'Published';
const railTime = t => `${minuteText(t)}${Math.floor((t + START) / DAY) > clockDay() ? ' +1' : ''}`;

function railSlider(parent, key, label, min, max, step, unit, apply) {
  const row = document.createElement('label'); row.className = 'range-label';
  const out = document.createElement('output'), input = document.createElement('input');
  input.type = 'range'; input.min = min; input.max = max; input.step = step;
  row.htmlFor = input.id = `rail-${key}`; input.value = rail[key];
  row.append(label, out); $(parent).append(row, input);
  function display() {
    out.value = unit === 'frequency' ? rail[key] ? `${rail[key]} min · ${+(60 / rail[key]).toFixed(1)}/h` : 'Published' : rail[key] + unit;
  }
  display();
  input.oninput = () => { rail[key] = +input.value; display(); };
  input.onchange = () => { apply?.(); updateRailUI(); };
}

function bindRailUI() {
  Object.assign(layers, {tracks:true, stations:true, trains:true, parking:true});
  for (const s of rail.stations) $('rail-station').add(new Option(s.name, s.id));
  $('rail-station').value = JUNCTION;
  $('rail-station').onchange = () => { rail.inspectedTrain = null; updateRailUI(); };
  $('locate-station').onclick = () => {
    const s = stationAt(+$('rail-station').value);
    [camera.x,camera.y] = s.xy; camera.scale = camera.fit * 4; following = false;
    setActiveView(null); updateZoomLabel(); $('map-shell').scrollIntoView({block:'nearest'});
  };
  $('rail-enabled').onchange = e => { rail.enabled = e.target.checked; $('reset').click(); };
  const reschedule = () => { rebuildSchedule(); updateRailUI(); };
  for (const line of ['Blue','Green']) {
    const box = document.createElement('div'); box.className = `line-${line}`;
    box.id = `controls-${line}`; $('rail-intervals').append(box);
    const toggle = document.createElement('input'); toggle.type = 'checkbox'; toggle.id = `custom-${line}`;
    const label = document.createElement('label'); label.className = 'custom-line';
    label.append(toggle, `Custom ${line} Line`); box.append(label);
    railSlider(box.id, line, 'Interval', 3, 30, 1, 'frequency', reschedule);
    const slider = $(`rail-${line}`); slider.disabled = true; slider.value = 12;
    toggle.onchange = () => {
      slider.disabled = !toggle.checked; rail[line] = toggle.checked ? +slider.value : 0;
      box.querySelector('output').value = rail[line] ? `${rail[line]} min · ${+(60/rail[line]).toFixed(1)}/h` : 'Published';
      reschedule();
    };
  }
  $('published').onclick = () => {
    for (const line of ['Blue','Green']) {
      rail[line] = 0; $(`custom-${line}`).checked = false; $(`rail-${line}`).disabled = true;
      $(`controls-${line}`).querySelector('output').value = 'Published';
    }
    reschedule();
  };
  $('arrival-mode').onchange = e => { rail.perTrain = e.target.value === 'train'; reschedule(); };
  railSlider('rail-routing','arrivals','Parties / baseline train',0,30,1,'',reschedule);
  railSlider('rail-routing','outbound','Off-map share',0,100,1,'%');
  railSlider('rail-routing','capacity','Train places',4,500,1,'',reschedule);
  railSlider('transit-routing','walk','Walk limit per end',0,1200,50,' m');
  railSlider('transit-routing','tolerance','Extra transit time allowed',0,30,1,' min');
  railSlider('rail-routing','transfer','Transfer time',1,10,1,' min');
  railSlider('rail-parking','parkShare','Drivers considering rail',0,100,5,'%');
  railSlider('rail-parking','publicSpaces','Public spaces / lot',0,100,1,'');
  railSlider('rail-parking','fleetSpaces','Fleet spaces / lot',0,12,1,'');
  railSlider('rail-parking','staging','Look ahead',0,30,1,' min');
  $('arrival-form').onsubmit = e => {
    e.preventDefault();
    const s = stationAt(+$('rail-station').value);
    const call = s.calls.find(c => callKey(c) === $('arrival-run').value && c.time > simTime);
    if (!call) return notify('Select a future inbound train.');
    if (!overrideArrival(call, +$('arrival-count').value)) return notify('Not enough seats on that train. Reduce the batch.');
    updateRailUI(); notify(`${s.name} · ${$('arrival-count').value} pickups set for ${railTime(call.time)}`);
  };
  $('save-result').onclick = () => {
    updateRailUI();
    const record = document.createElement('details'), title = document.createElement('summary');
    title.textContent = `${minuteText(simTime)} · ${rail.enabled ? `Blue ${railFrequency('Blue')} / Green ${railFrequency('Green')}` : 'Rail off'}`;
    const config = document.createElement('p');
    config.textContent = `Seed ${rail.seed} · ${demand}/h · Fleet ${fleetCounts.join('/')} · ${preferences.sedan}% sedan / ${preferences.shuttle}% shuttle · ${preferences.detour}% detour · ${preferences.transit}% transit · Buses ${[...buses.lines.values()].filter(l=>l.enabled).map(l=>l.name).join(', ') || 'off'} · ${buses.capacity} seats · ${humanRate} drivers/h · ${rail.perTrain ? 'Fixed per train' : 'Fixed hourly'} · ${rail.arrivals} parties · ${rail.capacity} seats · ${rail.outbound}% outbound · ${rail.walk} m walk · ${rail.tolerance} min extra transit time · ${rail.transfer} min transfer · ${rail.publicSpaces}/${rail.fleetSpaces} spaces · ${rail.parkShare}% park & ride · ${rail.staging} min staging`;
    config.textContent += ` · ${buses.transfers ? buses.maxWalk+' m bus transfer walk' : 'Bus transfers off'} · ${pricing.sensitivity} min/$ · Direct ${money(pricing.ride)} · Feeder ${money(pricing.feeder)} · Transit ${money(pricing.transit)} · ${energy.enabled ? energy.initial+'% start, '+energy.plugs+' plugs at '+energy.power+' kW' : 'Charging off'} · ${staging.enabled ? staging.percent+'% event cap, '+staging.lead+' min lead' : 'Event staging off'}`;
    if (venueEvent) config.textContent += ` · ${venueEvent.venue.name} · ${venueEvent.issued}/${venueEvent.jobs.length} released · ${venueEvent.servedFromGate} dispatched from gates`;
    const results = $('rail-results').cloneNode(true); results.removeAttribute('id');
    record.append(title,config,results); $('saved-runs').prepend(record); notify('Comparison saved for this session.');
  };
}

const callKey = c => `${c.run.day}/${c.run.id}/${c.index}`;
function updateRailUI() {
  const inView = rail.live.filter(r => trainPoint(r));
  $('rail-status').textContent = rail.enabled ? `${inView.length} TRAINS` : 'RAIL OFF';
  $('rail-summary').textContent = !rail.enabled ? 'Rail off' : rail.Blue || rail.Green ? `B ${rail.Blue || 'GTFS'} / G ${rail.Green || 'GTFS'}` : 'Blue & Green lines';
  if ($('rail-panel').hidden) return;
  const s = stationAt(+$('rail-station').value), stats = rail.stats, usage = parkingUsage(s);
  $('rail-clock').textContent = formatTime(simTime);
  $('rail-schedule').textContent = rail.Blue || rail.Green ? 'CUSTOM' : 'WEEKDAY';
  const first = lowerBound(s.calls,simTime + 0.01);
  const calls = s.calls.slice(first, first+100);
  const trains = new Set(), arrivals = [], board = [];
  for (const c of calls) {
    if (trains.has(c.run)) continue;
    trains.add(c.run);
    const p = c.run.p, count = c.run.manifest.get(s.id)?.length || 0;
    if (p.inbound && arrivals.length < 6) arrivals.push(c);
    if (board.length < 4) {
      const head = p.calls.at(-1).name.replace(' Platform 2','');
      const platform = s.id === 0 ? (p.inbound ? ' P1→P2' : c.index === 0 ? ' P2→P1' : ' P1') : '';
      board.push(`<div class="board-row line-${p.line}"><b>${railTime(c.time)}</b><span>${p.line} · ${p.inbound && !s.id ? 'Arrives' : head}${platform}</span><em>${count ? '+'+count : p.direction}</em></div>`);
    }
  }
  const display = (id, value) => { if ($(id).innerHTML !== value) $(id).innerHTML = value; };
  display('rail-departures', board.join('') || 'Service off');
  const select = $('arrival-run'), value = select.value;
  const options = arrivals.map(c => `<option value="${callKey(c)}">${railTime(c.time)} · ${c.run.p.line} · ${c.run.manifest.get(s.id)?.length || 0} pickups</option>`).join('');
  if (select.innerHTML !== options) {
    select.innerHTML = options;
    if (arrivals.some(c => callKey(c) === value)) select.value = value;
  }
  $('arrival-form').querySelector('button').disabled = !arrivals.length;
  let wait = 0, curb = 0;
  for (const j of rail.journeys) {
    if (j.phase === 'waiting' && j.legs[j.step].from === s.id) wait++;
    if (j.phase === 'egress' && j.request.origin === s.curb && j.request.pickup === null) curb++;
  }
  display('station-info', `<b>${wait}</b> on platform · <b>${curb}</b> at curb<br>${s.lot}<br>Public ${usage.parked} parked / ${usage.cars-usage.parked} reserved / ${Math.max(0,rail.publicSpaces-usage.cars)} free<br>Fleet ${usage.staged} parked / ${usage.fleet-usage.staged} reserved / ${Math.max(0,rail.fleetSpaces-usage.fleet)} free`);
  const r = rail.inspectedTrain;
  $('train-info').hidden = !r || r.end <= simTime;
  if (!$('train-info').hidden) display('train-info', `<b>${r.p.line} ${r.p.direction} · ${r.id}</b> · ${r.load}/${r.capacity} aboard<br>Next: ${r.p.calls[r.next].name} ${railTime(r.t[r.next])}`);
  const avg = (sum,n) => n ? `${(sum/n/60).toFixed(1)} min` : '—';
  const metrics = [ ['Journeys / road legs',`${stats.finished} / ${stats.legs}`],['Avg journey', avg(stats.duration,stats.finished)],
    ['Local rail · 0 / 1 / 2 car legs',stats.local.join(' / ')],['Inbound / outbound',`${stats.inbound} / ${stats.outbound}`],
    ['Rail boardings / on trains',`${stats.boarded} / ${inView.reduce((n,t)=>n+t.load,0)}`],['Platform wait', avg(stats.wait,stats.boarded)],
    ['Feeder wait', avg(stats.feederWait,stats.feeders)],['Shared feeder legs',stats.pooled],['Missed / capacity delays',`${stats.missed} / ${stats.denied}`],
    ['Bus ↔ rail completed',buses.stats.connected],['Missed bus ↔ rail transfers',buses.stats.missed],
    ['Mean party quote',stats.quotes ? money(stats.quoted/stats.quotes) : '—'],
    ['SDEV kWh used / added',energy.enabled ? energy.stats.used.toFixed(1)+' / '+energy.stats.added.toFixed(1) : 'Off'],
    ['Mean direct venue pickup wait',meanGateWait(venueEvent)],
    ['Charging sessions',energy.stats.sessions],['Event staging km',venueEvent?.stagingKm.toFixed(1) ?? '—'],
    ['Bus boardings / delays',`${buses.stats.boarded} / ${buses.stats.denied}`],['Peak road queue',maxQueued],['Fleet / staging km',`${stats.km.toFixed(1)} / ${stats.staged.toFixed(1)}`],
    ['Parked / retrieved',`${stats.parked-stats.retrieved} / ${stats.retrieved}`],['Staged fleet',vehicles.filter(v=>v.lot && v.state==='idle').length],['Lot turnaways',stats.turnaways] ];
  display('rail-results',metrics.map(([name,n]) => `<div class="rail-result">${name}<b>${n}</b></div>`).join(''));
}

function trainPoint(run) {
  const i = Math.max(1, run.next), p = run.p;
  if (i >= run.t.length) return null;
  const t = Math.max(0, simTime - run.t[i-1] - 8) / Math.max(1,run.t[i]-run.t[i-1]-8);
  const d = p.calls[i-1].dist + (p.calls[i].dist-p.calls[i-1].dist) * t;
  return pointAlongPath(p.path,d);
}

function pointAlongPath(path,d) {
  const k = path.findIndex(pt => pt[2] >= d);
  if (k < 0 || d < path[0][2]) return null;
  const a = path[Math.max(0,k-1)], b = path[k], f = (d-a[2])/(b[2]-a[2] || 1);
  const x = a[0]+(b[0]-a[0])*f, y = a[1]+(b[1]-a[1])*f;
  const [l,u,r,v] = rail.bounds;
  if (x < l || x > r || y < u || y > v) return null;
  return [x,y,Math.atan2(b[1]-a[1],b[0]-a[0])];
}

function traceRail(points, color, width, dash = []) {
  ctx.beginPath(); ctx.setLineDash(dash);
  for (const point of points) ctx.lineTo(...worldToScreen(...point));
  ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(); ctx.setLineDash([]);
}

function drawRail(zoom) {
  railHits.length = 0;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const patterns = rail.patterns.filter(p => p.full && !p.inbound);
  if (layers.tracks) {
    const [l,t,r,b] = rail.bounds;
    ctx.save(); ctx.beginPath(); ctx.rect(...worldToScreen(l,t),(r-l)*camera.scale,(b-t)*camera.scale); ctx.clip();
    for (const p of patterns) traceRail(p.path, '#06101a', 7);
    for (const p of patterns) {
      ctx.save(); ctx.translate(0,p.line === 'Blue' ? 1.5 : -1.5);
      traceRail(p.path,rail.colors[p.line],2.6); ctx.restore();
    }
    ctx.restore();
  }
  ctx.font = 'bold 10px monospace'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  for (const s of rail.stations) {
    const [x,y] = worldToScreen(...s.xy);
    const active = !$('rail-panel').hidden && s.id === +$('rail-station').value;
    if (layers.parking && (zoom > 1.6 || active)) {
      const [u,v] = worldToScreen(...s.parking);
      const usage = parkingUsage(s);
      ctx.fillStyle = '#24344d'; ctx.strokeStyle = '#a2b7d7'; ctx.lineWidth = 1;
      ctx.fillRect(u-7,v-7,14,14); ctx.strokeRect(u-7,v-7,14,14);
      ctx.fillStyle = usage.cars >= rail.publicSpaces ? '#fbbf24' : '#fff'; ctx.fillText('P',u,v);
      railHits.push({x:u,y:v,s});
    }
    if (!layers.stations) continue;
    ctx.beginPath(); ctx.arc(x,y,active ? 8 : 5,0,Math.PI*2);
    ctx.fillStyle = active ? '#fbbf24' : '#fff'; ctx.fill(); ctx.strokeStyle = '#092039'; ctx.lineWidth = 2; ctx.stroke();
    railHits.push({x,y,s});
    if (active || (layers.labels && zoom > 2.1)) {
      ctx.strokeStyle = '#060b16'; ctx.lineWidth = 4;
      ctx.strokeText(s.name,x,y-17); ctx.fillText(s.name,x,y-17);
    }
  }
  if (layers.trains) for (const run of rail.live) {
    const point = trainPoint(run); if (!point) continue;
    const [x,y] = worldToScreen(...point);
    railHits.push({x,y,run});
    ctx.save(); ctx.translate(x,y); ctx.rotate(point[2]);
    ctx.fillStyle = rail.colors[run.p.line]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(-10,-4,20,8,3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#06101a'; ctx.fillRect(5,-2,3,4); ctx.fillRect(-2,-4,1,8); ctx.restore();
  }
  ctx.restore();
}

function inspectRail(x,y) {
  const hit = railHits.slice().reverse().find(p => Math.hypot(x-p.x,y-p.y) < 10);
  if (!hit) return false;
  rail.inspectedTrain = hit.run;
  const next = hit.run?.p.calls.slice(hit.run.next).find(c => c.station !== null);
  $('rail-station').value = hit.s?.id ?? next?.station ?? hit.run.p.calls[hit.run.next-1]?.station ?? 0;
  showMode('rail'); return true;
}

function journeyPhase(j) {
  if (j.phase.startsWith('bus')) {
    const state = {busRide:'On bus',busWait:'At stop',busWalk:'To stop',busExit:'Walking'};
    return state[j.phase] + ' · ' + j.bus.pattern.line.name;
  }
  if (j.phase === 'train') return `${j.run.p.line} · ${j.trainId}`;
  if (j.phase === 'waiting') {
    const ride = nextRide(j.legs[j.step], simTime);
    return ride ? `Wait · ${ride.run.p.line} ${railTime(ride.time)}` : 'At platform';
  }
  return {walkIn:'To platform', walkOut:'Walk to destination', toCurb:'To pickup curb', visit:'Parked · errand', retrieve:'Retrieving car'}[j.phase];
}

function journeyLabel(j) {
  if (j.kind === 'bus') {
    const leg = j.legs[0];
    return `Walk → ${leg.from.name} → Bus ${leg.pattern.line.name} → ${leg.to.name} → Walk`;
  }
  const parts = [];
  if (j.driver) parts.push('Park & ride');
  const change = j.bus?.link && `Walk ${Math.round(j.bus.link.meters)} m`;
  if (j.bus?.first) parts.push('Walk',j.bus.from.name,'Bus '+j.bus.pattern.line.name,j.bus.to.name,change);
  else if (j.a) parts.push(j.a.walk ? 'Walk' : 'Ride');
  for (const leg of j.legs) {
    if (leg.from !== null) parts.push(stationAt(leg.from).name);
    parts.push(leg.pattern.line);
  }
  const end = stationAt(j.legs.at(-1).to);
  if (end) parts.push(end.name);
  if (j.bus && !j.bus.first) parts.push(change,j.bus.from.name,'Bus '+j.bus.pattern.line.name,j.bus.to.name,'Walk');
  else if (j.kind === 'inbound' || j.kind === 'local') parts.push(j.b?.walk ? 'Walk' : 'Ride');
  if (j.kind === 'inbound') parts.push(`#${j.trainId}`);
  return parts.join(' → ');
}

function journeyProgress(j) {
  if (j.phase === 'waiting' || j.phase === 'busWait') return 0;
  const leg = j.phase === 'busRide' ? j.bus : j.legs[j.step];
  const start = j.run ? leg.depart : j.phaseStart;
  const end = j.run ? leg.arrive : j.ready;
  return Math.min(100,Math.max(0,Math.floor(100*(simTime-(start ?? simTime))/Math.max(1,end-(start ?? simTime)))));
}

function journeyLines(j) {
  const lines = [];
  function foot(node,s,start) {
    const points = start ? [start] : [];
    for (let n = node; n >= 0; n = s.walk.parent[n]) points.push(data.nodes[n]);
    points.push(s.xy); lines.push({points, color:'#fff', dash:[2,5]});
  }
  if (j.bus) {
    const {from,to,pattern,index,end,link,first} = j.bus;
    if (!link || first) foot(j.origin,from);
    if (!link || !first) foot(j.destination,to);
    if (link) foot(link.stop.curb,link.station,link.stop.xy);
    lines.push({color:buses.color,points:pattern.path.filter(pt => pt[2] >= pattern.calls[index].dist && pt[2] <= pattern.calls[end].dist)});
    if (!link) return lines;
  }
  if (j.a && !j.bus?.first) foot(j.a.walk ? j.origin : j.a.s.curb,j.a.s);
  if (j.driver) foot(j.driver.lot.entrance,j.driver.lot);
  if (j.accessPath) lines.push({points:j.accessPath,color:'#22d3ee'});
  for (const leg of j.legs) {
    const p = leg.pattern;
    const from = p.calls.find(c => c.station === leg.from)?.dist ?? 0;
    const to = p.calls.find(c => (c.station ?? c.id) === leg.to).dist;
    const points = p.path.filter(pt => pt[2] >= from && pt[2] <= to);
    if (leg.from !== null) points.unshift(stationAt(leg.from).xy);
    if (stationAt(leg.to)) points.push(stationAt(leg.to).xy);
    lines.push({points,color:rail.colors[p.line]});
  }
  if (j.bus && !j.bus.first) return lines;
  if (j.b?.walk && j.destination !== null) foot(j.destination,j.b.s);
  else if (j.kind === 'inbound' || j.kind === 'local') {
    const s = stationAt(j.legs.at(-1).to);
    foot(s.curb,s);
    if (j.phase !== 'egress') {
      j.lastMile ??= findRoute(s.curb, j.destination).nodes.map(n => data.nodes[n]);
      lines.push({points:j.lastMile,color:'#22d3ee',dash:[7,6]});
    }
  }
  return lines;
}

function drawJourney(j) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const {points,color,dash} of journeyLines(j)) {
    traceRail(points,'#041424',9); traceRail(points,color,5,dash);
  }
  if (j.kind === 'outbound' || j.kind === 'inbound') {
    const out = j.kind === 'outbound', p = out ? j.legs.at(-1).pattern : j.legs[0].pattern;
    const [x,y] = worldToScreen(...(out ? p.path.at(-1) : p.path[0]));
    const title = `${out ? '→ ' + j.to : 'From ' + j.from}`;
    ctx.font = 'bold 12px monospace'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const px = Math.min(camera.width-10, Math.max(ctx.measureText(title).width+10,x-6));
    const py = Math.min(camera.height-32, Math.max(32,y-12));
    ctx.strokeStyle = '#050810'; ctx.lineWidth = 5; ctx.strokeText(title,px,py);
    ctx.fillStyle = '#fff'; ctx.fillText(title,px,py);
  }
  const point = j.run && (j.phase === 'busRide' ? busPoint(j.run) : trainPoint(j.run));
  if (point) {
    ctx.beginPath(); ctx.arc(...worldToScreen(...point),12,0,2*Math.PI); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();
}
