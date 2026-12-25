// Run against a locally served checkout or a GitHub Pages URL.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:850}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.goto(process.argv[2] || 'http://127.0.0.1:8000/');
    await page.waitForSelector('#map-empty',{state:'hidden'});
    await page.click('#pause');
    await page.click('#riders-mode');
    for (const selector of ['#sedan-share','#shuttle-share','#detour','#transit-share']) {
      await page.locator(selector).fill('0');
    }
    const first = await page.evaluate(() => {
      window.earlier = createRequest();
      return [earlier.willing,earlier.shuttleWilling,earlier.detour,earlier.acceptsTransit,requests.includes(earlier)];
    });
    assert.deepEqual(first,[false,false,0,false,true]);
    for (const selector of ['#sedan-share','#shuttle-share','#transit-share']) {
      await page.locator(selector).fill('100');
    }
    await page.locator('#detour').fill('35');
    assert.deepEqual(await page.evaluate(() => {
      const later = createRequest();
      return [later.willing,later.shuttleWilling,later.detour,later.acceptsTransit,earlier.shuttleWilling,earlier.detour];
    }),[true,true,.35,true,false,0]);
    await page.click('#reset');
    await page.click('#open-drive');
    await page.waitForFunction(() => street.active && street.view && $('drive-road').textContent);
    const id = await page.evaluate(() => street.vehicle.id);
    assert.ok(id);
    await page.selectOption('#drive-rate','4');
    await page.click('#drive-pause');
    await page.waitForFunction(() => simTime >= 1 && street.vehicle.distance > 0);
    await page.click('#drive-pause');
    assert.ok(await page.evaluate(() => vehicles.includes(street.vehicle)));
    await page.selectOption('#drive-picker','tour');
    await page.waitForFunction(() => street.tour && street.view);
    assert.deepEqual(await page.evaluate(() => [
      $('drive-road').textContent, street.renderer.pins.some(p => p[3] === 'U.S. Bank Stadium'),
      $('street').getContext('webgl2').getError(), vehicles.includes(street.tour)
    ]),['South 4th Street',true,0,false]);
    const area = await page.locator('#street-hud').boundingBox();
    await page.mouse.move(area.x+150,area.y+180); await page.mouse.down();
    await page.mouse.move(area.x+250,area.y+210); await page.mouse.up();
    assert.ok(await page.evaluate(() => street.look !== 0));
    await page.click('#drive-center');
    await page.setViewportSize({width:375,height:820});
    assert.ok(await page.evaluate(() => $('drive').scrollWidth <= $('drive').clientWidth && !street.look));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !street.active);
    for (const mode of ['riders','events','buses','rail','fleet']) {
      await page.click('#'+mode+'-mode');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth), mode);
    }
    await page.setViewportSize({width:1366,height:850});
    await page.click('#buses-mode');
    assert.equal(await page.locator('[data-line]').count(),4);
    await page.uncheck('[data-line="924"]');
    assert.ok(await page.evaluate(() => !buses.runs.some(r => r.p.route==='924')));
    await page.check('[data-line="924"]');
    await page.locator('#bus-capacity').fill('4');
    await page.evaluate(() => {
      function check(condition, msg) { if (!condition) throw Error(msg); }
      fleetCounts = [0,0,0]; demand = humanRate = 0; rail.enabled = false;
      resetSimulation();
      check(buses.live.every(run => busPoint(run)), 'missing live bus geometry');
      const run = buses.runs.find(r => r.start>60 && r.start<1800 && r.p.route==='925' && r.p.calls.length>=10);
      const from = run.p.calls[0].s, to = run.p.calls[8].s;
      const origin = {node:from.curb,name:from.name}, destination = {node:to.curb,name:to.name};
      const a = createRequest(origin,true,destination), b = createRequest(origin,true,destination);
      for (const r of [a,b]) {
        check(r.journey?.kind === 'bus','walk-up bus trip without rail');
        r.party = r.journey.party = 3;
      }
      const j = a.journey;
      check(journeyLines(j).length===3 && journeyLabel(j).includes('Bus'), 'missing bus itinerary');
      showTrip(a); drawTrip();
      while (simTime<j.legs[0].depart) stepSimulation(.25);
      check(j.phase==='busRide' && b.journey.phase==='busWait' && buses.stats.denied===1,'capacity / FIFO');
      check(j.run.load===3 && j.run.capacity===4,'bus load');
      drawTrip();
      while (simTime<5400) stepSimulation(.25);
      check(buses.stats.finished===2 && rail.stats.finished===2 && !rail.journeys.size,'bus completion');
      check(!completed && !requests.length && !rail.stats.boarded,'double counting');
      for (let i=0;i<17*3600;i++) { simTime++; stepBuses(); }
      check(buses.day===1 && buses.live.every(r=>r.start<=simTime && r.end>simTime),'midnight');
      check(new Set(buses.live).size===buses.live.length,'bus duplicated at midnight');
      preferences.transit=0; resetSimulation();
    });
    await page.click('#events-mode');
    await page.fill('#event-count','100');
    await page.fill('#event-delay','1');
    await page.click('#start-event');
    await page.evaluate(() => {
      function check(condition, msg) { if (!condition) throw Error(msg); }
      const event = venueEvent;
      check(event.venue.name==='U.S. Bank Stadium','game venue');
      while (simTime<60) stepSimulation(.25);
      check(!requests.length,'early release');
      while (simTime<60+15*60) stepSimulation(.25);
      check(requests.length>33 && requests.length<70,'expected departure peak');
      while (simTime<60+45*60) stepSimulation(.25);
      check(requests.length===100 && event.issued===100,'wave total');
      check(new Set(requests.map(r=>r.origin)).size===4,'loading areas');
      check(requests.every(r=>r.originKind==='surge' && r.event===event && !r.journey),'event attribution');
      resetSimulation();
      check(!venueEvent && !requests.length,'event reset');
      const both = scheduleEvent(venues[0],'both',100,1);
      check(JSON.stringify(both.jobs.slice(100).map(j=>j.time))!==JSON.stringify(event.jobs.map(j=>j.time)), 'two wave timing');
      check(both.jobs[99].time<both.jobs[100].time-venues[0].duration*60,'event duration');
      while (simTime<60+90*60) stepSimulation(.25);
      check(requests.length===100 && requests.every(r=>venues[0].nodes.includes(r.destination)),'arrivals');
      resetSimulation();
      const replay = scheduleEvent(venues[0],'out',100,1);
      check(JSON.stringify(replay.jobs)===JSON.stringify(event.jobs),'seeded release times');
      updateUI();
    });
    await page.click('#stop-event');
    assert.ok(await page.evaluate(() => { simTime+=4000; stepEvent(); return !requests.length; }));
    await page.click('#reset');
    assert.deepEqual(errors,[]);
    console.log('Preferences, street view, responsive controls, buses and event checks passed');
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode=1; });
