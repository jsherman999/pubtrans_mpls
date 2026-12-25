'use strict';

// Illustrative usable pack sizes (kWh) and traction consumption (kWh/km).
const energy = {
  enabled:true, start:65, initial:65, plugs:4, power:90, reserve:.10, trigger:.20, target:.85,
  capacity:[60,95,260], perKm:[.20,.36,1.20]
};
const isCharging = v => ['toCharger','plugQueue','charging'].includes(v.state);
const batteryLevel = v => v.kWh / energy.capacity[v.type];
const batteryLabel = v => energy.enabled ? Math.round(100*batteryLevel(v))+'%' : 'Off';
const fleetStates = {
  idle:'Awaiting dispatch', returning:'Returning to hub', staging:'Heading to station',
  toCharger:'Heading to charger', plugQueue:'Waiting for plug', charging:'Charging',
  toEvent:'Heading to venue', eventReady:'Ready at venue', pickup:'To pickup', riding:'On board'
};

function initEnergy() {
  // Reverse the directed graph once. Measured node distances match the
  // odometer, including the last few meters of an already occupied edge.
  const reverse = data.nodes.map(() => []);
  for (let n=0; n<adjacency.length; n++) for (const index of adjacency[n]) {
    const to = edgeLookup[index][0];
    reverse[to].push([n,separation(data.nodes[n],data.nodes[to])]);
  }
  energy.home = stationDistances(reverse,transitHub().node);
}

function canFinish(v,route) {
  if (!energy.enabled) return true;
  let meters = 0, x = v.x, y = v.y;
  for (const node of route) {
    const [nx,ny] = data.nodes[node];
    meters += Math.hypot(nx-x,ny-y);
    x = nx; y = ny;
  }
  // Allow one meter for floating-point rounding in the return tree.
  meters += energy.home.dist[route.at(-1) ?? v.node]+1;
  return v.kWh >= energy.capacity[v.type]*energy.reserve + meters*energy.perKm[v.type]/1000;
}

function queueAtHub(v) {
  v.state = 'plugQueue';
  v.queueOrder = ++energy.order;
  v.queuedAt = simTime;
}

// Finish the current edge before changing course. Use the exact route
// reserved by canFinish, including when a repositioning trip is canceled.
function sendHome(v,charge) {
  v.lot = null; v.eventGate = null;
  const links = v.links.slice(0,1);
  let node = links[0]?.[0] ?? v.node;
  const hub = transitHub().node;
  while (node !== hub) {
    const to = energy.home.parent[node];
    const index = adjacency[node].find(i => edgeLookup[i][0] === to);
    links.push(edgeLookup[index]); node = to;
  }
  v.links = links; v.route = links.map(l => l[0]);
  if (links.length) v.state = charge ? 'toCharger' : 'returning';
  else if (charge) queueAtHub(v);
  else v.state = 'idle';
}

function resetEnergy() {
  energy.stats = {used:0,added:0,sessions:0,wait:0,starts:0,diversions:0};
  energy.order = 0;
  stepEnergy(0);
}

function stepEnergy(dt) {
  if (!energy.enabled) return;
  const line = [];
  for (const v of vehicles) {
    if ((v.state === 'idle' || v.state === 'eventReady') && batteryLevel(v) <= energy.trigger) sendHome(v,true);
    if (v.state === 'plugQueue' || v.state === 'charging') line.push(v);
  }
  // No persistent plug reservations. Fleet reductions free a plug on the
  // next step. Reducing the plug count preserves the original queue order.
  line.sort((a,b) => a.queueOrder-b.queueOrder);
  line.forEach((v,i) => {
    if (i >= energy.plugs) {
      if (v.state === 'charging') { v.state = 'plugQueue'; v.queuedAt = simTime; }
      return;
    }
    if (v.state === 'plugQueue') {
      energy.stats.wait += simTime-v.queuedAt; energy.stats.starts++;
      v.state = 'charging';
    }
    const target = energy.capacity[v.type]*energy.target;
    const added = Math.max(0,Math.min(target-v.kWh,dt*energy.power/3600));
    v.kWh += added; energy.stats.added += added;
    if (v.kWh >= target-1e-8) {
      v.state = 'idle'; energy.stats.sessions++;
      logActivity(TYPE[v.type].name+' '+v.id+' charged to '+batteryLabel(v));
    }
  });
}

function updateEnergyUI() {
  const stats = energy.stats;
  const plugged = vehicles.filter(v=>v.state==='charging').length;
  const waiting = vehicles.filter(v=>v.state==='plugQueue').length;
  const average = vehicles.reduce((n,v)=>n+batteryLevel(v),0)/Math.max(1,vehicles.length);
  $('energy-summary').textContent = energy.enabled ? plugged+' charging · '+waiting+' waiting' : 'Charging off';
  if ($('energy-panel').hidden) return;
  $('energy-live').hidden = !energy.enabled;
  if (!energy.enabled) return;
  $('battery-fill').style.width = 100*average+'%';
  $('battery-mean').textContent = vehicles.length ? Math.round(100*average)+'%' : '—';
  showStats('energy-stats',[
    ['Plugs in use',plugged+' / '+energy.plugs],
    ['To charger / in line',vehicles.filter(v=>v.state==='toCharger').length+' / '+waiting],
    ['Mean wait for plug',stats.starts ? (stats.wait/stats.starts/60).toFixed(1)+' min' : '—'],
    ['Sessions completed',stats.sessions],['Low-range diversions',stats.diversions],
    ['Used / added',(stats.used).toFixed(1)+' / '+stats.added.toFixed(1)+' kWh']
  ]);
  const list = $('energy-fleet');
  if (list.childElementCount !== vehicles.length) {
    list.replaceChildren();
    for (const v of vehicles) {
      const row = document.createElement('button');
      row.append(document.createElement('span'),document.createElement('span'),document.createElement('b'));
      row.firstChild.textContent = TYPE[v.type].name+' '+v.id;
      row.onclick = () => {
        selectedVehicle = v.id; $('vehicle-card').hidden = false;
        locatePoint([v.x,v.y]); updateUI();
      };
      list.append(row);
    }
  }
  vehicles.forEach((v,i) => {
    const row = list.children[i];
    row.children[1].textContent = fleetStates[v.state];
    row.lastChild.textContent = batteryLabel(v);
    row.dataset.low = batteryLevel(v)<=energy.trigger;
  });
}
