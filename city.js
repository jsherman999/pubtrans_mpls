'use strict';

// Positions use the same projected meters as the map, with +z up. Store
// facade coordinates in meters so window spacing survives perspective.
class StreetMesh {
  vertices = [];
  vertex(p, color, shade, u, v, style) {
    this.vertices.push(...p, ((color>>16)&255)*shade/255, ((color>>8)&255)*shade/255,
      (color&255)*shade/255, style < 0 ? p[0] : u, style < 0 ? p[1] : v, style);
  }
  quad(a,b,c,d,color,style=0,shade=1) {
    const width = Math.hypot(b[0]-a[0],b[1]-a[1]);
    for (const p of [a,b,c,a,c,d]) this.vertex(p,color,shade,p === a || p === d ? 0 : width,p[2],style);
  }
  wall(a,b,h1,h2,color,style=0,z=0) {
    const normal = Math.atan2(b[1]-a[1],b[0]-a[0]);
    const light = .83 + .17*Math.sin(normal-.4);
    this.quad([...a,z],[...b,z],[...b,h2],[...a,h1],color,style,light);
  }
  strip(a,b,width,z,color,offset=0) {
    const angle = Math.atan2(b[1]-a[1],b[0]-a[0]);
    const point = (p,w) => [p[0]-Math.sin(angle)*(offset+w),p[1]+Math.cos(angle)*(offset+w),z];
    this.quad(point(a,-width/2),point(b,-width/2),point(b,width/2),point(a,width/2),color,color === 0x515965 ? -1 : 0);
  }
  box(x,y,z,w,d,h,color,angle=0,style=0) {
    const pt = (a,b) => [x+a*w*Math.cos(angle)-b*d*Math.sin(angle),y+a*w*Math.sin(angle)+b*d*Math.cos(angle)];
    const ring = [pt(-.5,-.5),pt(.5,-.5),pt(.5,.5),pt(-.5,.5)];
    for (let i=0;i<4;i++) this.wall(ring[i],ring[(i+1)%4],z+h,z+h,color,style,z);
    const [a,b,c,e] = ring.map(p => [...p,z+h]);
    this.quad(a,b,c,e,color);
  }
  spire(x,y,z,r,h,color,sides=4) {
    const p = i => [x+r*Math.cos(2*Math.PI*i/sides),y+r*Math.sin(2*Math.PI*i/sides),z];
    for (let i=0;i<sides;i++) this.quad(p(i),p(i+1),[x,y,z+h],[x,y,z+h],color,0,.8+.2*Math.cos(i));
  }
}

const landmarks = {
  'Minneapolis City Hall':[33,0xbd7054], 'IDS Center':[29,0x5485a1],
  'Capella Tower':[30,0x637d95], 'Wells Fargo Center':[29,0xceae84],
  'Foshay Tower':[18,0xc9bba2], 'Guthrie Theater':[32,0x274570],
  'Target Center':[35,0x989da8], 'Northrop Memorial Auditorium':[23,0xb88066],
  'Mill City Museum':[34,0xc79877], 'Minneapolis Armory':[24,0xb88461],
  'US Bancorp Center':[125,0x8b9bab]
};

function addLandmark(mesh, name, x, y, h) {
  const angle = .54;
  switch (name) {
    case 'Minneapolis City Hall':
      mesh.box(x,y,h,90,78,5,0x4a9e8e,angle);
      mesh.box(x-24,y+20,h,19,19,35,0xb97759,angle,1);
      mesh.box(x-24,y+20,68,21,21,13,0xe4c79e,angle);
      mesh.spire(x-24,y+20,81,16,26,0x39877e);
      for (const dx of [-38,38]) for (const dy of [-35,35]) {
        mesh.spire(x+dx*.86-dy*.51,y+dx*.51+dy*.86,h,11,16,0x468f80,8);
      }
      return 82;
    case 'IDS Center':
      mesh.box(x,y,h,56,55,190,0x446d8a,angle,2);
      mesh.box(x,y,h,67,33,187,0x6195b8,angle,2);
      mesh.box(x,y,219,32,28,12,0x6e95a6,angle);
      mesh.box(x,y,231,1,1,36,0xc2c6c8); return 218;
    case 'Foshay Tower':
    case 'Wells Fargo Center': {
      const wells = name.startsWith('Wells');
      for (let i=0;i<6;i++) {
        const size = (wells ? 52 : 31)-i*3;
        mesh.box(x,y,h,size,size,wells ? 32 : 20,wells ? 0xe2c393 : 0xe5dbbf,angle,1);
        h += wells ? 32 : 20;
        mesh.box(x,y,h-.6,size+1,size+1,1,0xf9d396,angle);
      }
      mesh.spire(x,y,h,15,12,0xe0c6a4); return h;
    }
    case 'Capella Tower':
      mesh.box(x,y,h,45,48,177,0x7497b4,angle,2);
      mesh.box(x,y,207,46,49,5,0xf4f6ea,angle);
      mesh.box(x,y,212,21,23,9,0xc0d9e2,angle);
      mesh.box(x,y,221,51,51,2,0xf3f2ee,angle); return 211;
    case 'Guthrie Theater':
      mesh.box(x+27,y-35,17,24,106,12,0x27548b,angle);
      mesh.box(x+27,y-35,25,25,107,1,0x86cade,angle); break;
    case 'Northrop Memorial Auditorium':
      for (let k=-5;k<=5;k++) mesh.box(x+4*k,y+36,0,2,2,17,0xffebcb);
      mesh.box(x,y+36,17,46,10,3,0xf9dfb4); break;
    case 'Target Center':
      mesh.box(x,y,h,103,90,2,0xdb504e,-.8); break;
  }
  return h;
}

function addStadium(mesh, field) {
  // Align the long axis with South 6th. The stadium has a peaked glass
  // west end, an asymmetric sloping roof and dark metal side cladding.
  const [x,y] = field ? [-2200,-270] : [-607,659];
  if (field) {
    for (let i=0;i<16;i++) {
      const a = Math.PI*i/8;
      mesh.box(x+105*Math.cos(a),y+93*Math.sin(a),0,22,46,24,0xbe9271,a,1);
      mesh.box(x+105*Math.cos(a),y+93*Math.sin(a),24,24,46,2,0x436c64,a);
      if (i%3===0) {
        mesh.box(x+105*Math.cos(a),y+93*Math.sin(a),25,1,1,27,0x434c55);
        mesh.box(x+105*Math.cos(a),y+93*Math.sin(a),52,2,18,4,0xeeeece,a);
      }
    }
    return [x,y,34,'Target Field'];
  }
  const at = (u,v,z) => [x+.86*u-.51*v,y+.51*u+.86*v,z];
  for (const side of [-1,1]) {
    const edge = side*89;
    mesh.quad(at(-125,edge,0),at(137,edge,0),at(137,edge,36),at(-125,edge,51),0x314357,2);
    mesh.quad(at(-138,edge,51),at(144,edge,36),at(144,10,49),at(-176,10,88),
      side === 1 ? 0xbadce7 : 0x485669);
    mesh.quad(at(-126,edge,0),at(-126,10,0),at(-126,10,84),at(-126,edge,51),0x639abc,2);
    mesh.quad(at(137,edge,0),at(137,10,0),at(137,10,49),at(137,edge,36),0x445567,2);
    mesh.quad(at(-140,edge,43),at(144,edge,29),at(144,edge,36),at(-140,edge,52),0x273241);
    mesh.quad(at(-140,edge,49),at(144,edge,34),at(144,edge,36),at(-140,edge,52),0xd6e2e8);
    for (let u=-120;u<136;u+=24) {
      const high = 49-(u+120)/18;
      mesh.quad(at(u,edge*1.01,0),at(u+3,edge*1.01,0),at(u-14,edge*1.01,high),at(u-17,edge*1.01,high),0x9aaebe);
    }
  }
  // Dark roof fascia and a contrasting band over the entrance glazing.
  for (const side of [-1,1]) {
    const edge = side*89;
    mesh.quad(at(-140,edge,45),at(-176,10,81),at(-126,10,84),at(-126,edge,51),0x556477);
    mesh.quad(at(-140,edge,51),at(-176,10,88),at(-176,10,81),at(-140,edge,45),0x202f43);
    mesh.quad(at(-140,edge,45),at(-176,10,81),at(-126,10,84),at(-126,edge,51),0x556477);
    mesh.quad(at(-140,edge,51),at(-176,10,88),at(-176,10,86),at(-140,edge,49),0xe9eef5);
  }
  for (let v=-77;v<85;v+=12) mesh.box(...at(-127,v,0),2,1,80-Math.abs(v-10)*.35,0xe3edf3,.54);
  mesh.box(...at(-130,0,12),10,174,3,0x2b364a,.54);
  mesh.box(...at(-135,0,14),.8,170,1,0x9973d4,.54);
  mesh.box(...at(-135,0,13),.8,170,.4,0xffce52,.54);
  mesh.box(...at(-160,10,0),3,3,84,0x394454,.54);
  return [x-97,y-55,72,'U.S. Bank Stadium'];
}

// Group static features by location. Only nearby tiles become GPU buffers.
function cityIndex() {
  const tiles = new Map(), pins = [], size = 250;
  function tile(x,y) {
    const i = Math.floor(x/size), j = Math.floor(y/size), key = i+','+j;
    if (!tiles.has(key)) tiles.set(key,{ x:(i+.5)*size, y:(j+.5)*size, roads:[], buildings:[] });
    return tiles.get(key);
  }
  const special = new StreetMesh();
  pins.push(addStadium(special,false),addStadium(special,true));
  const palette = [0x9dabb9,0xbb927b,0xe5cfb0,0x7891a5,0xb6b6ae,0xb26554,0xd3b09a,0xe1d8ca];
  data.buildings.forEach(({p,n,k},i) => {
    if (k === 'parking' || k === 'building' && !n) return;
    const xs = p.filter((_,i) => !(i%2)), ys = p.filter((_,i) => i%2);
    const x = (Math.min(...xs)+Math.max(...xs))/2, y = (Math.min(...ys)+Math.max(...ys))/2;
    const width = Math.max(...xs)-Math.min(...xs), depth = Math.max(...ys)-Math.min(...ys);
    if (Math.max(width,depth)>210 || Math.min(width,depth)<4) return;
    const random = seeded(i*8137);
    const downtown = x<-1000 && x>-2200 && y>-250 && y<810;
    const top = k === 'home' && !n ? 9 : downtown ? 64 : 25;
    const [height,color] = landmarks[n] || [6+Math.floor(random()*top/3)*3,palette[Math.floor(random()*palette.length)]];
    // Leave a little clearance along street edges at sidewalk level.
    const footprint = p.map((v,i) => v*.96 + (i%2 ? y : x)*.04);
    const feature = { p:footprint,height,color,style:height>45 ? 2 : 1 };
    tile(x,y).buildings.push(feature);
    if (landmarks[n]) pins.push([x,y,addLandmark(special,n,x,y,height),n]);
    else if (n && !/garage|ramp|parking/i.test(n)) pins.push([x,y,height,n,true]);
  });
  data.edges.forEach(([from,to,length,kind],i) => {
    const a = data.nodes[from], b = data.nodes[to];
    tile((a[0]+b[0])/2,(a[1]+b[1])/2).roads.push({a,b,from,to,length,kind,i});
  });
  return {tiles,pins,special};
}

function buildTile(tile) {
  const mesh = new StreetMesh();
  for (const {p,height,color,style} of tile.buildings) {
    for (let i=0;i<p.length;i+=2) {
      const j = (i+2)%p.length;
      mesh.wall([p[i],p[i+1]],[p[j],p[j+1]],height,height,color,style);
      const x = p[j]-p[i], y = p[j+1]-p[i+1], span = Math.hypot(x,y);
      if (span>14 && height>14) {
        mesh.box(p[i]+x/2,p[i+1]+y/2,3.6,span,1.7,.3,0x415162,Math.atan2(y,x));
      }
    }
  }
  for (const {a,b,length,kind,i,from,to} of tile.roads) {
    if (length < .1) continue;
    const w = [9.5,8.6,7.4,5.6][kind], angle = Math.atan2(b[1]-a[1],b[0]-a[0]);
    const point = (t,r) => [a[0]+t*Math.cos(angle)-r*Math.sin(angle),a[1]+t*Math.sin(angle)+r*Math.cos(angle)];
    mesh.strip(point(-2,0),point(length+2,0),2*w+5,.01,0xc7c2b8);
    mesh.strip(point(-1,0),point(length+1,0),2*w,.04,0x515965);
    for (const side of [-1,1]) {
      mesh.strip(a,b,.17,.065,0xf3ebd6,side*(w-.65));
      if (kind < 3) mesh.strip(a,b,.11,.07,0xffcc65,.17*side);
      for (let m=10; m<length-6 && kind<3; m+=10) {
        mesh.strip(point(m,side*5),point(m+3,side*5),.2,.08,0xf3f2ee);
      }
      if (length>25 && signalNodes.has(side === 1 ? from : to)) {
        const t = side===1 ? 9 : length-9;
        for (let r=-w+1;r<w;r+=1.4) mesh.strip(point(t,r),point(t+3*side,r),.67,.09,0xe3e1d9);
        mesh.strip(point(t+side*4,-w*side),point(t+side*4,0),.38,.09,0xffffff);
      }
      if (length<22 || kind===0) continue;
      const [x,y] = point(length*.46,side*(w+1.3));
      if ((i+side)%3===0) {
        mesh.box(x,y,0,.18,.18,8,0x475261);
        mesh.box(x,y,7.9,.32,3,.18,0x343b45,angle);
        mesh.box(x,y,7.8,.32,3,.09,0xf5efcf,angle);
      } else {
        mesh.box(x,y,0,.38,.38,4,0x79634b);
        const h = 3+i%3;
        mesh.spire(x,y,h+1,2.4,3.6,0x5d936d,7);
        mesh.spire(x,y,h+1,2.4,-1.65,0x417957,7);
      }
    }
  }
  return mesh;
}
