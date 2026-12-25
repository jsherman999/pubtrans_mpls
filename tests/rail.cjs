// Exercise the built site's real GTFS clock, routing, transfers and parking.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function main() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.argv[2] || 'http://localhost:8000/');
    await page.waitForSelector('#map-empty', {state:'hidden', timeout:12000});
    await page.click('#pause'); await page.click('#rail-mode'); await page.click('#reset');
    await page.evaluate(() => {
      function check(ok, message) { if (!ok) throw Error(message); }
      check(rail.stations.length === 11, 'station inventory');
      for (const s of rail.stations) {
        check(Number.isFinite(s.lotWalk) && s.lotWalk < 600, `walking access at ${s.name}`);
        check(findRoute(s.entrance,s.curb) && findRoute(s.curb,s.entrance), `parking access at ${s.name}`);
      }
      for (const [id,stop,minute] of [['864329',4,18],['866509',8,18],['860213',6,32],['878054',9,43]]) {
        const r = rail.runs.find(r => r.day === 0 && r.id === id);
        check(r.t[r.p.calls.findIndex(c => c.station === stop)] === 60 * minute, `timetable ${id}`);
      }
      check(rail.live.some(r=>trainPoint(r)), '07:00 warm start');
      check(itinerary(5,8,0).map(leg=>leg.pattern.line).join() === 'Blue,Green', 'transfer');
      check(itinerary(4,51419,1080,'Blue')[0].arrive === 2220, 'airport on time');
      check(itinerary(4,51419,1081,'Blue')[0].arrive > 2220, 'missed airport train');
      check(!itinerary(1,1,0), 'circular route');
      const run = rail.live.find(r=>trainPoint(r));
      rail.testTrain = run;
    });
    await page.check('#custom-Blue');
    await page.locator('#rail-Blue').fill('6');
    await page.evaluate(() => {
      if (!rail.live.includes(rail.testTrain)) throw Error('train removed during schedule change');
      const gaps = line => rail.runs.filter(r=>r.p.line===line && !r.p.inbound && r.p.full && r.start>3600).slice(0,2).map(r=>r.start);
      for (const [line,sec] of [['Blue',360],['Green',720]]) {
        const [a,b] = gaps(line); if (b-a !== sec) throw Error(`wrong ${line} interval`);
      }
      window.arrivalLoad = () => rail.runs.filter(r=>r.p.inbound && r.p.line==='Blue' && Math.floor(r.t[r.p.first]/3600)===3)
        .reduce((n,r)=>n+[...r.manifest.values()].flat().length,0);
      if (arrivalLoad() !== 20) throw Error('fixed-hour demand');
    });
    await page.selectOption('#arrival-mode','train');
    assert.equal(await page.evaluate(()=>arrivalLoad()),40);
    await page.click('#published');
    await page.selectOption('#arrival-mode','hour');
    await page.click('#save-result');
    await page.selectOption('#rail-station','8');
    await page.click('#rail-panel details:first-of-type summary');
    await page.evaluate(()=>{fleetCounts=[0,0,0]; demand=0; humanRate=0; rail.arrivals=0; resetSimulation();});
    await page.fill('#arrival-count','8'); await page.click('#arrival-form button');
    await page.evaluate(() => {
      const run = rail.runs.find(r=>r.overrides.has(8));
      const at = run.t[run.p.calls.findIndex(c=>c.station===8)];
      while (simTime < at+59) stepSimulation(.25);
      if (requests.length || rail.journeys.size !== 8) throw Error('wrong release before curb walk');
      for (let i=0;i<4;i++) stepSimulation(.25);
      if (requests.length !== 8 || requests.some(r=>r.origin!==stationAt(8).curb)) throw Error('station batch');
      updateUI();
    });
    await page.click('#toggle-trips');
    await page.locator('#queued-list button').first().click();
    assert.equal(await page.locator('#queued-list button').count(),8);
    const summary = await page.evaluate(() => {
      function check(ok, message) { if (!ok) throw Error(message); }
      // A real train with just four seats: no splitting and FIFO on the next train.
      rail.capacity=4; resetSimulation();
      const trip = () => {
        const r={party:3,origin:stationAt(9).curb,destination:stationAt(8).curb,originName:'Stadium Village',destinationName:'East Bank'};
        const j=newJourney(r,itinerary(9,8,0),'local');
        Object.assign(j,{phase:'waiting',ready:0,b:{s:stationAt(8),walk:true,time:10}});
        return j;
      };
      const a=trip(), b=trip();
      while(simTime < a.legs[0].depart) stepSimulation(.25);
      check(a.phase==='train' && b.phase==='waiting' && rail.stats.denied===1,'capacity');
      while(simTime < 2400) stepSimulation(.25);
      check(rail.stats.finished===2 && !rail.journeys.size,'rail-only completion');
      fleetCounts=[20,6,4]; demand=120; humanRate=100;
      rail.arrivals=4; rail.capacity=120; rail.parkShare=100; resetSimulation();
      const initial=vehicles.reduce((n,v)=>n+v.trips.length,0)+requests.length+[...rail.journeys].filter(j=>j.phase==='walkIn'||j.phase==='busWalk').length;
      for (let i=0;i<28800;i++) {
        stepSimulation(.25);
        if (i%240===0) {
          updateUI();
          for(const run of rail.live) {
            const load=run.riders.reduce((n,j)=>n+j.party,0)+[...run.manifest.values()].flat().reduce((n,item)=>n+item.party,0);
            check(load===run.load && load<=rail.capacity,'train load drift');
          }
          for(const s of rail.stations) {
            const u=parkingUsage(s);
            check(u.cars<=rail.publicSpaces && u.fleet<=rail.fleetSpaces,'parking overflow');
          }
          check(vehicles.every(v=>v.type!==2 || v.trips.every(r=>!r.journey)),'bus used for rail transfer');
          for(const j of rail.journeys) {
            drawJourney(j);
            if(!onTransit(j.request)) check(requests.includes(j.request)||vehicles.some(v=>v.trips.includes(j.request)),'lost road leg');
          }
        }
      }
      const stats={...rail.stats};
      const ordinary = requests.concat(vehicles.flatMap(v=>v.trips)).filter(r=>!r.journey).length;
      const underway = [...rail.journeys].filter(j=>j.kind==='local'||j.kind==='outbound'||j.kind==='bus').length;
      check(stats.finished-stats.inbound+ordinary+underway===initial+Math.floor(7200*demand/3600-demandAccumulator+1e-5),'party count drift');
      check(stats.local.every(n=>n>0) && stats.inbound && stats.outbound && stats.retrieved && stats.staged,'missing trip type');
      check(stats.parked-stats.retrieved===humans.filter(h=>h.state==='parked').length,'car retrieval');
      fleetCounts=[0,0,0]; humanRate=0; demand=0; rail.arrivals=0; resetSimulation();
      const late=rail.runs.find(r=>r.start===17*3600+600);
      check(late,'24:10 departure missing');
      for (let i=0;i<61860;i++) {simTime++;stepRail();}
      check(rail.day===1 && rail.live.filter(r=>r.id===late.id && r.day===0).length===1,'midnight rollover');
      return stats;
    });
    console.log('Two simulated hours:',summary);
    await page.click('#toggle-trips'); await page.click('#rail-mode');
    await page.uncheck('#rail-enabled');
    assert.ok(await page.evaluate(()=>!rail.runs.length&&!rail.live.length&&!rail.journeys.size));
    assert.equal(await page.locator('#saved-runs details').count(),1);
    for (const width of [1024,390,375]) {
      await page.setViewportSize({width,height:850});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    assert.deepEqual(errors, []);
    console.log('Rail checks passed');
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
