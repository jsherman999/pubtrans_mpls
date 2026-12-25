// Integration checks for the live simulation and the frozen Minneapolis feed.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function main() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:850}});
    const errors = [];
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(process.argv[2] || 'http://localhost:8000/');
    await page.waitForSelector('#map-empty',{state:'hidden'});
    await page.click('#pause');
    await page.evaluate(() => {
      window.check = (ok,message) => { if (!ok) throw Error(message); };
      window.untilTime = t => { while (simTime<t) stepSimulation(.25); };
      window.placeAt = node => ({node,name:'Node '+node,kind:'shop'});
      window.trip = (a,b) => createRequest(placeAt(a),true,placeAt(b));
      demand = humanRate = rail.arrivals = rail.outbound = 0;
      fleetCounts = [0,0,0];
      resetSimulation();
    });
    await page.click('#buses-mode');
    await page.uncheck('#bus-transfers');
    assert.ok(await page.evaluate(()=>!trip(6502,6972).journey?.bus?.link));
    await page.check('#bus-transfers');
    await page.locator('#transfer-walk').fill('50');
    assert.ok(await page.evaluate(()=>!trip(6502,6972).journey?.bus?.link));
    await page.locator('#transfer-walk').fill('450');
    await page.click('#reset');
    await page.evaluate(()=>{
      // Route 3 to Green via West Bank, and Green to E via Stadium Village.
      const a = trip(6502,6972), b = trip(3872,8752);
      check(a.journey.bus.first && b.journey.bus.first===false,'both transfer directions');
      check(a.journey.bus.depart===60 && a.journey.legs[0].depart===960,'published calls');
      for (const r of [a,b]) {
        const j = r.journey;
        check(r.fare===r.party*pricing.transit,'charged twice for connection');
        check(journeyLines(j).length===5 && journeyLabel(j).includes('Bus'),'complete route');
        check(j.bus.change>=rail.transfer*60 + j.bus.link.meters/1.3,'walking and buffer');
        showTrip(r); drawTrip();
      }
      updateUI();
      $('inspect-transfer').click();
      check(selectedTrip?.request===a && !$('trip-panel').hidden,'inspect active transfer');
      check($('active-list').textContent.includes(money(a.fare)),'party quote on trip list');
      $('toggle-trips').click();
      untilTime(80);
      check(a.journey.phase==='busRide' && a.journey.run.load===a.party,'bus load');
      untilTime(121);
      check(a.journey.phase==='walkIn' && !a.journey.run,'bus to platform');
      untilTime(300);
      check(b.journey.phase==='train','reverse transfer starts with rail');
      untilTime(840);
      check(b.journey.phase==='busRide' && a.journey.phase==='waiting','second vehicle');
      drawJourney(b.journey);
      check(Number.isFinite(journeyProgress(b.journey)),'bus leg progress');
      untilTime(1800);
      check(buses.stats.connected===2 && buses.stats.busFirst===1 && buses.stats.railFirst===1,'transfer counts');
      check(rail.stats.finished===2 && rail.journeys.size===0 && requests.length===0,'unique completion');

      resetSimulation();
      const j = trip(6502,6972).journey;
      const bus = j.bus.from.calls.find(c=>c.time===j.bus.depart && c.run.p===j.bus.pattern).run;
      bus.capacity = 0;  // First bus has no remaining places.
      untilTime(61);
      check(j.phase==='busWait' && buses.stats.denied===1,'denied first boarding');
      untilTime(7200);
      check(buses.stats.missed===1 && buses.stats.connected===1 && rail.stats.finished===1,'missed train recovery');
    });

    await page.click('#riders-mode');
    await page.locator('#fare-ride').fill('0');
    await page.locator('#fare-transit').fill('10');
    await page.locator('#fare-sensitivity').fill('10');
    await page.evaluate(()=>{
      fleetCounts=[1,0,0]; resetSimulation();
      window.sameTrip = () => trip(stationAt(9).curb,stationAt(8).curb);
      window.oldQuote = sameTrip();
      check(!oldQuote.journey && oldQuote.fare===0,'expensive transit');
    });
    await page.locator('#fare-sensitivity').fill('0');
    await page.evaluate(()=>{
      resetSimulation();
      const r = sameTrip();
      check(r.journey && r.fare===10*r.party,'zero sensitivity ignores cost');
      check(oldQuote.fare===0,'changed a previous quote');
      const quote = quoteFare({party:2,journey:{a:{walk:false},b:{walk:false}}});
      check(quote===20+2*pricing.feeder,'feeders priced per leg');
    });

    await page.click('#energy-mode');
    await page.locator('#charge-start').fill('20');
    await page.locator('#charge-plugs').fill('1');
    await page.locator('#charge-power').fill('120');
    await page.evaluate(()=>{
      rail.enabled=false; preferences.transit=0; fleetCounts=[2,0,0]; resetSimulation();
      const [a,b]=vehicles;
      check(a.state==='charging' && b.state==='plugQueue' && requests.length===1,'finite plugs and queued demand');
      untilTime(60);
      check(Math.abs(a.kWh-14)<1e-7 && b.kWh===12,'power over time');
      untilTime(1171);
      check(a.trips.length===1 && b.state==='charging' && energy.stats.sessions===1,'FIFO plug reuse');
      check(a.kWh<51 && energy.stats.used>0,'odometer consumption');
      untilTime(2500);
      check(energy.stats.sessions===2 && rail.stats.finished===1,'return to service');
      check(Math.abs(a.kWh+b.kWh+energy.stats.used-energy.stats.added-24)<1e-6,'energy conservation');
    });
    await page.locator('#charge-start').fill('65');
    await page.evaluate(()=>{
      fleetCounts=[1,0,0]; resetSimulation();
      const v=vehicles[0], hub=transitHub().node;
      v.kWh=6.01;
      const r=trip(hub,6972);
      dispatchRequests();
      check(!v.trips.length && requests.includes(r) && v.state==='plugQueue','reserve blocks unsafe dispatch');
      check(energy.stats.diversions===1,'charge diversion recorded');
      resetSimulation();
      const car=vehicles[0]; car.kWh=12.01;
      trip(hub,6972); dispatchRequests();
      untilTime(1800);
      check(rail.stats.finished===1 && car.node===hub && car.state==='charging','completed rider before recharging');
      check(car.kWh>=6,'reserve protected');
    });

    await page.click('#events-mode');
    await page.evaluate(()=>{
      fleetCounts=[0,0,0]; resetSimulation();
      // Add an idle fleet after reset to isolate staging from morning trips.
      fleetCounts=[10,0,0]; vehicles=Array.from({length:10},()=>newVehicle(0));
      showMode('events');
    });
    await page.locator('#stage-percent').fill('40');
    await page.fill('#event-delay','25');
    await page.click('#start-event');
    await page.evaluate(()=>{
      untilTime(599);
      check(!vehicles.some(v=>v.eventGate!=null),'staged too early');
      untilTime(601);
      const cars=vehicles.filter(v=>v.eventGate!=null);
      check(cars.length===4 && new Set(cars.map(v=>v.eventGate)).size===4,'cap and four gates');
      // At the hub a following car may still be yielding to the leader.
      check(cars.every(v=>v.state==='toEvent' && v.route.at(-1)===v.eventGate && v.distance<20),
        'staging route starts at hub');
      untilTime(1499);
      check(cars.every(v=>v.state==='eventReady' && v.node===v.eventGate && v.distance>500),'held until wave');
      check(venueEvent.stagingKm>0 && energy.stats.used>0 && !requests.length,'staging costs');
      untilTime(venueEvent.firstDeparture+.25);
      check(venueEvent.readyAtStart===4 && venueEvent.servedFromGate===1,'reserved car dispatched');
      updateUI();
      check(venueEvent.gatePickups===1 && venueEvent.gateWait===0,'first pickup at gate');
      check($('gate-wait').textContent.includes('1 of 1 picked up'),'event wait metric');
    });
    await page.click('#stop-event');
    assert.ok(await page.evaluate(()=>vehicles.every(v=>v.eventGate==null) && vehicles.some(v=>v.trips.length)));
    await page.evaluate(()=>{
      scheduleEvent(venues[0],'in',180,5); stepEvent();
      check(!vehicles.some(v=>v.eventGate!=null),'arrival-only staging');
      scheduleEvent(venues[0],'out',10,5); stepEvent();
      check(!vehicles.some(v=>v.eventGate!=null),'small event staging');
      scheduleEvent(venues[0],'both',180,5); stepEvent();
      check(!vehicles.some(v=>v.eventGate!=null),'staging during inbound wave');
      resetSimulation();
      check(!venueEvent && !energy.stats.used && !buses.stats.connected,'reset state');
    });
    for (const width of [375,820,1024]) {
      await page.setViewportSize({width,height:850});
      for (const mode of ['energy','riders','events','buses']) {
        await page.click('#'+mode+'-mode');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),mode+' at '+width);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Transfer, fare, battery and event staging checks passed');
  } finally { await browser.close(); }
}
main().catch(e=>{ console.error(e); process.exitCode=1; });
