'use strict';

const street = { active:false, vehicle:null, renderer:null, tour:null };

// A single perspective pass. Window patterns are evaluated per fragment,
// avoiding individual meshes for thousands of panes on downtown towers.
function streetRenderer(canvas) {
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true});
  if (!gl) throw Error('Street view needs WebGL 2. Enable graphics acceleration or use another browser.');
  const program = gl.createProgram();
  function shader(type,source) {
    const s = gl.createShader(type);
    gl.shaderSource(s,'#version 300 es\n' + source); gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s); gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER,`
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 rgb;
    layout(location=2) in vec3 surface;
    uniform vec4 camera;
    uniform vec3 scale;
    out vec3 color;
    out vec3 uv;
    out float depth;
    void main() {
      vec2 rel = position.xy - camera.xy;
      depth = dot(rel,camera.zw);
      float side = dot(rel,vec2(-camera.w,camera.z));
      gl_Position = vec4(side*scale.x,(position.z-2.15)*scale.y+scale.z*depth,1.0003*depth-.6,depth);
      uv = surface;
      color = rgb;
    }`);
  shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    in vec3 color;
    in vec3 uv;
    in float depth;
    out vec4 frag;
    void main() {
      vec3 c = color;
      if (uv.z > .5) {
        bool glass = uv.z > 1.5;
        vec2 pane = uv.xy / vec2(glass ? 2.8 : 3.5,3.7);
        vec2 d = abs(fract(pane)-.5);
        float shade = .5 + .5*sin(dot(floor(pane),vec2(21.45,63.8)));
        vec3 sky = mix(vec3(.14,.23,.32),vec3(.66,.84,.93),smoothstep(0.,90.,uv.y));
        vec3 reflection = mix(sky,c,.22)*(.78+.35*shade);
        if (glass) c = mix(c,reflection, .88);
        if (glass && (d.x>.472 || d.y>.454)) c *= .60;
        if (!glass && d.x<.29 && d.y<.31) c = shade>.985 ? vec3(1.,.86,.60) : reflection;
        if (uv.y<3.9) c = d.x>.43 || d.y>.41 ? color*.76 : vec3(.145,.215,.27)+shade*.105;
        c *= .76+.24*smoothstep(0.,22.,uv.y);
      }
      if (uv.z < -.5) {
        float grain = fract(sin(dot(floor(uv.xy*17.),vec2(12.7,71.3)))*4375.3);
        c *= .95 + .09*grain;
      }
      float fog = 1.-exp(-depth*.00155);
      frag = vec4(mix(c,vec3(.86,.91,.949),fog),1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  const cameraLoc = gl.getUniformLocation(program,'camera'), scaleLoc = gl.getUniformLocation(program,'scale');
  function buffer(mesh, reuse) {
    const buf = reuse || gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh.vertices),reuse ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    return {buf,count:mesh.vertices.length/9};
  }
  function draw({buf,count}) {
    gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    for (let i=0;i<3;i++) {
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12);
    }
    gl.drawArrays(gl.TRIANGLES,0,count);
  }
  const {tiles,pins,special} = cityIndex();
  const skyline = buffer(special), moving = gl.createBuffer();
  const signals = new Map();
  for (const node of signalNodes) {
    const [x,y] = data.nodes[node];
    signals.set(node,adjacency[node].map(i => {
      const neighbor = edgeLookup[i][0], [a,b] = data.nodes[neighbor], angle = Math.atan2(y-b,x-a);
      return { node:neighbor, angle, dx:Math.cos(angle), dy:Math.sin(angle) };
    }));
  }
  return { pins, tiles, signals, paint(view,traffic) {
    const {x,y,dx,dy,focal,w,h} = view;
    gl.viewport(0,0,canvas.width,canvas.height); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(cameraLoc,x,y,dx,dy); gl.uniform3f(scaleLoc,2*focal/w,2*focal/h,.12+street.tilt);
    for (const t of tiles.values()) {
      const dist = Math.hypot(t.x-x,t.y-y), ahead = (t.x-x)*dx+(t.y-y)*dy;
      if (dist > 1200 && t.gpu) { gl.deleteBuffer(t.gpu.buf); t.gpu = null; }
      if (dist > 875 || ahead < -200 || (dist>400 && ahead < dist*.38-160)) continue;
      t.gpu ??= buffer(buildTile(t));
      draw(t.gpu);
    }
    draw(skyline); draw(buffer(traffic,moving));
  }};
}

function makeTour() {
  // A separate virtual SDEV, constrained to the directed street graph.
  // Its playback never books seats, reserves intersections or changes KPIs.
  const stops = [10140,2757,6783,6651,6807,6955,9327,10140];
  const links = stops.slice(1).flatMap((to,i) => findRoute(stops[i],to,false).links);
  const [x,y] = data.nodes[stops[0]];
  return {x,y,node:stops[0],route:links.map(l => l[0]),links,distance:0,stops:[],type:0};
}

function advanceTour(dt) {
  const car = street.tour;
  let traveled = 0;
  while (car.route.length) {
    const [x,y] = data.nodes[car.route[0]], left = Math.hypot(x-car.x,y-car.y);
    if (signalIsRed(car,car.route[0],left)) break;
    const speed = Math.min(10,car.links[0][2]/3.6);
    const move = Math.min(left,dt*speed); traveled += move; dt -= move/speed;
    if (left > move) {
      car.x += (x-car.x)*move/left; car.y += (y-car.y)*move/left; break;
    }
    car.x = x; car.y = y; car.node = car.route.shift(); car.links.shift();
    if (!car.route.length) {
      const next = makeTour(); car.route = next.route; car.links = next.links;
    }
    if (dt <= 0) break;
  }
  car.distance += traveled;
}

function streetName(link) {
  return link && data.streetNames[data.edges[link[4]%data.edges.length][6]];
}

function selectRide() {
  const value = $('drive-picker').value;
  street.tour = value === 'tour' ? makeTour() : null;
  street.vehicle = street.tour ?? vehicles.find(v => v.id === +value);
  street.lastPaint = null; street.view = null; street.look = 0; street.tilt = 0;
  street.lastTime = simTime; street.distance = street.vehicle.distance;
  street.speed = 0; street.road = '';
  $('drive-center').textContent = 'Drag to look';
}

function openStreetView(tour = false) {
  const picker = $('drive-picker');
  picker.replaceChildren(new Option('Landmark loop · Stadium to downtown','tour'));
  for (const v of vehicles) picker.add(new Option(TYPE[v.type].name+' '+v.id+' · '+v.state, v.id));
  const current = vehicles.find(v => v.id === selectedVehicle) ?? vehicles.find(v => v.route.length);
  picker.value = tour ? 'tour' : current?.id ?? 'tour';
  $('drive-pause').textContent = running ? 'Pause' : 'Resume';
  $('drive').showModal();
  try {
    street.renderer ??= streetRenderer($('street'));
    $('drive-note').hidden = true;
    selectRide(); street.active = true;
  } catch (err) {
    $('drive-note').hidden = false; $('drive-note').textContent = err.message;
    console.error(err);
  }
}

function bindStreetView() {
  $('open-drive').onclick = $('ride-vehicle').onclick = () => openStreetView();
  $('drive-picker').onchange = selectRide;
  const glass = $('street-hud');
  let drag;
  glass.onpointerdown = e => {
    glass.setPointerCapture(e.pointerId);
    drag = {x:e.clientX,y:e.clientY,look:street.look,tilt:street.tilt};
  };
  glass.onpointermove = e => {
    if (!drag || !glass.hasPointerCapture(e.pointerId)) return;
    street.look = Math.max(-1.6, Math.min(1.6,drag.look+(drag.x-e.clientX)*2.5/glass.clientWidth));
    street.tilt = Math.max(-.5, Math.min(.28,drag.tilt+(drag.y-e.clientY)*2/glass.clientHeight));
    $('drive-center').textContent = 'Face forward';
  };
  glass.onlostpointercapture = () => { drag = null; };
  $('drive-center').onclick = () => {
    street.look = street.tilt = 0; $('drive-center').textContent = 'Drag to look';
  };
  $('drive-pause').onclick = () => {
    $('pause').click(); $('drive-pause').textContent = running ? 'Pause' : 'Resume';
  };
  $('drive-close').onclick = () => $('drive').close();
  $('drive').onclose = () => { street.active = false; street.tour = null; street.vehicle = null; };
  $('street').addEventListener('webglcontextlost', e => {
    e.preventDefault(); street.renderer = null; $('drive').close();
    notify('Graphics interrupted. Reopen street view to reconnect.');
  });
}

function streetCamera(car,dt) {
  const canvas = $('street'), hud = $('street-hud');
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio,1.5);
  if (!w || !h) return;
  for (const c of [canvas,hud]) {
    const width = Math.round(w*ratio), height = Math.round(h*ratio);
    if (c.width !== width || c.height !== height) { c.width = width; c.height = height; }
  }
  // Look a few meters through a turn. Smooth position between the simulator's
  // quarter-second samples, keeping yaw continuous across the ±π boundary.
  let target = [car.x,car.y];
  for (const n of car.route) {
    target = data.nodes[n];
    if (Math.hypot(target[0]-car.x,target[1]-car.y) > 10) break;
  }
  const prev = street.view;
  let angle = car.route.length ? Math.atan2(target[1]-car.y,target[0]-car.x) : prev?.angle ?? .54;
  const smooth = prev && running ? 1-Math.exp(-dt*(6+2*Number($('drive-rate').value))) : 1;
  if (prev) angle = prev.angle + Math.atan2(Math.sin(angle-prev.angle),Math.cos(angle-prev.angle))*smooth;
  const dx = Math.cos(angle+street.look), dy = Math.sin(angle+street.look);
  let x = car.x-2.8*Math.sin(angle), y = car.y+2.8*Math.cos(angle);
  if (prev) { x = prev.x+(x-prev.x)*smooth; y = prev.y+(y-prev.y)*smooth; }
  return street.view = {x,y,dx,dy,angle,w,h,ratio,focal:Math.max(w*.52,h*.54)};
}

function trafficMesh(view,car) {
  const mesh = new StreetMesh();
  function model(x,y,angle,color,large) {
    const h = large ? 2.8 : 1.45, length = large ? 9 : 4.4;
    mesh.box(x,y,.12,length,large ? 2.55 : 1.94,h*.57,color,angle);
    mesh.box(x,y,h*.57,length*.8,1.87,h*.43,0x254155,angle);
    mesh.box(x,y,h,length*.72,1.86,.1,color,angle);
    for (const side of [-1,1]) {
      const at = d => [x-d*Math.cos(angle)-side*.68*Math.sin(angle),y-d*Math.sin(angle)+side*.68*Math.cos(angle)];
      mesh.box(...at(length/2),.56,.16,.5,.21,0xff4639,angle);
      mesh.box(...at(-length/2),.56,.16,.5,.21,0xfff2c6,angle);
      mesh.box(...at(side*length*.32),.05,.7,2.05,.55,0x212937,angle);
    }
  }
  for (const v of [...vehicles,...humans]) {
    if (v === car || !v.route.length) continue;
    const [x,y] = lanePosition(v), dist = Math.hypot(x-view.x,y-view.y);
    if (dist>300 || dist<5) continue;
    const next = data.nodes[v.route[0]];
    model(x,y,Math.atan2(next[1]-v.y,next[0]-v.x),v.human ? 0xf78452 : parseInt(TYPE[v.type].color.slice(1),16),v.type>0);
  }
  for (const run of buses.live) {
    const pt = busPoint(run);
    if (pt && Math.hypot(pt[0]-view.x,pt[1]-view.y)<300) model(...pt,0xff9862,true);
  }
  for (const node of signalNodes) {
    const [x,y] = data.nodes[node];
    if (Math.hypot(x-view.x,y-view.y)>160) continue;
    // Orient each mast along the approach closest to the camera heading.
    const approach = street.renderer.signals.get(node).reduce((best,v) =>
      Math.cos(v.angle-view.angle)>Math.cos(best.angle-view.angle) ? v : best);
    const {dx,dy,angle} = approach;
    const red = signalIsRed({node:approach.node},node,0);
    mesh.box(x-6*dy,y+6*dx,0,.18,.18,6.8,0x404d59);
    mesh.box(x-4*dy,y+4*dx,6.6,4,.18,.18,0x404d59,angle+Math.PI/2);
    const px = x-2*dy, py = y+2*dx;
    mesh.box(px,py,5,.48,.74,1.6,0x242d36,angle);
    mesh.box(px,py,red ? 6.1 : 5.2,.52,.46,.4,red ? 0xff3535 : 0x41ff91,angle);
  }
  return mesh;
}

function drawStreetLabels3D(view) {
  const {x,y,dx,dy,ratio,focal,w,h} = view;
  const hud = $('street-hud').getContext('2d');
  hud.setTransform(ratio,0,0,ratio,0,0); hud.clearRect(0,0,w,h);
  const candidates = [];
  for (const [px,py,z,name,local] of street.renderer.pins) {
    const ahead = (px-x)*dx+(py-y)*dy, side = (py-y)*dx-(px-x)*dy;
    const dist = Math.hypot(px-x,py-y);
    if (ahead < 10 || dist > (local ? 135 : 515)) continue;
    const bearing = w/2 + side*focal/ahead;
    if (bearing<0 || bearing>w) continue;
    const u = Math.min(w-13,Math.max(13,bearing));
    candidates.push({u, dist, name, local, v:h*(.56-street.tilt*.5)-Math.min(84,z)*focal/ahead});
  }
  candidates.sort((a,b) => Number(a.local)-Number(b.local) || a.dist-b.dist);
  const drawn = [];
  hud.textBaseline = 'middle'; hud.font = '600 12px system-ui';
  for (const {u,v,dist,name,local} of candidates) {
    const label = name + '  ·  ' + Math.round(dist) + ' m';
    const width = hud.measureText(label).width+22;
    if (width > w*.8) continue;
    const left = Math.min(w-8-width,Math.max(8,u-width/2)), top = Math.max(76,Math.min(h*.36,v-54));
    if (drawn.some(box => Math.abs(top-box.top)<44 && left < box.right+12 && left+width+12 > box.left)) continue;
    hud.fillStyle = '#061629e6'; hud.beginPath(); hud.roundRect(left,top,width,27,6); hud.fill();
    hud.fillStyle = local ? '#fff' : '#ffe599'; hud.fillText(label,left+11,top+14);
    hud.fillRect(u,top+27,1,18); hud.beginPath(); hud.arc(u,top+45,3,0,Math.PI*2); hud.fill();
    drawn.push({left,right:left+width,top});
    if (drawn.length >= (w<600 ? 2 : 4)) break;
  }
  // Low dashboard lip at the base of the windscreen.
  hud.fillStyle = '#101d2d'; hud.beginPath(); hud.moveTo(0,h*.95);
  hud.quadraticCurveTo(w*.5,h*.885,w,h*.95); hud.lineTo(w,h); hud.lineTo(0,h); hud.fill();
  hud.strokeStyle = '#30445a'; hud.lineWidth = 3; hud.stroke();
}

function drawDriveMap(view,car) {
  const map = $('drive-map'), c = map.getContext('2d'), size = map.clientWidth;
  if (map.width!==size*2) map.width = map.height = size*2;
  c.setTransform(2,0,0,2,0,0); c.fillStyle = '#0a1422'; c.fillRect(0,0,size,size);
  c.translate(size/2,size*.7); c.rotate(-view.angle-Math.PI/2);
  const scale = size/610;
  c.scale(scale,scale); c.translate(-view.x,-view.y);
  c.strokeStyle = '#475a73'; c.lineWidth = 7; c.beginPath();
  for (const t of street.renderer.tiles.values()) {
    if (Math.hypot(t.x-view.x,t.y-view.y)>780) continue;
    for (const {a,b} of t.roads) { c.moveTo(...a); c.lineTo(...b); }
  }
  c.stroke(); c.beginPath(); c.moveTo(car.x,car.y);
  for (const n of car.route) c.lineTo(...data.nodes[n]);
  c.strokeStyle = '#22d3ee'; c.lineWidth = 15; c.stroke();
  c.beginPath(); c.arc(car.x,car.y,22,0,2*Math.PI); c.fillStyle = '#fff'; c.fill();
}

function renderStreet(dt) {
  const elapsed = simTime-street.lastTime, car = street.vehicle;
  if (street.tour && elapsed) advanceTour(elapsed);
  if (elapsed) {
    street.speed = (car.distance-street.distance)*3.6/elapsed;
    street.distance = car.distance; street.lastTime = simTime;
  }
  const glass = $('street');
  const key = [simTime,street.look,street.tilt,glass.clientWidth,glass.clientHeight,devicePixelRatio].join('/');
  if (!running && key === street.lastPaint) return;
  street.lastPaint = key;
  const view = streetCamera(car,dt);
  if (!view) return;
  street.renderer.paint(view,trafficMesh(view,car));
  drawStreetLabels3D(view); drawDriveMap(view,car);
  const road = streetName(car.links[0]);
  if (road && road !== 'Unnamed street') street.road = road;
  const directions = ['E','SE','S','SW','W','NW','N','NE'];
  $('drive-compass').textContent = directions[(Math.round(view.angle*4/Math.PI)%8+8)%8];
  $('drive-road').textContent = street.road || 'Local street';
  $('drive-speed').textContent = Math.round(street.speed);
  const stop = car.stops[0], action = stop ? (stop.pickup ? 'Pickup · '+stop.request.originName : 'Drop-off · '+stop.request.destinationName) :
    ({idle:'Awaiting dispatch',returning:'Returning to hub',staging:'Heading to station'})[car.state];
  $('drive-next').textContent = street.tour ? 'Stadium & downtown · Landmark loop' : action;
  $('drive-state').textContent = street.tour ? 'Preview drive · outside fleet totals' :
    `${TYPE[car.type].name} ${car.id} · ${car.onboard}/${TYPE[car.type].cap} aboard · ${(car.distance/1000).toFixed(1)} km`;
  $('drive-time').textContent = formatTime(simTime);
  if (street.menuSecond !== Math.floor(simTime)) {
    street.menuSecond = Math.floor(simTime);
    for (const opt of $('drive-picker').options) {
      const v = vehicles.find(v => v.id === +opt.value);
      if (v) {
        const label = TYPE[v.type].name+' '+v.id+' · '+v.state;
        if (opt.text !== label) opt.text = label;
      }
    }
  }
}
