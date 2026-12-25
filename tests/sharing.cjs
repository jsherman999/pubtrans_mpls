// Run against a locally served copy or a Pages URL, using Playwright and Chrome.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function main() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.argv[2] || 'http://localhost:8000/');
    await page.waitForSelector('#map-empty', { state: 'hidden' });
    await page.click('#pause');
    // Isolate road dispatch: inbound trains generate unrelated pickup batches.
    await page.click('#rail-mode');
    await page.uncheck('#rail-enabled');
    await page.click('#riders-mode');
    for (const key of ['Home', 'End']) {
      await page.locator('#sedan-share').press(key);
      const willing = await page.evaluate(() => createRequest().willing);
      assert.equal(willing, key === 'End');
    }
    await page.click('#toggle-trips');
    await page.evaluate(() => {
      function check(condition, description) { if (!condition) throw Error(description); }
      // Choose a real directed corridor. The second party boards and leaves
      // partway through the first ride, after the vehicle has started moving.
      const origin = transitHub().node;
      const destination = data.places.find(p => p.name === 'Coffman Memorial Union').node;
      const nodes = findRoute(origin, destination, false).nodes;
      const middle = nodes[Math.floor(nodes.length / 3)];
      const later = nodes[Math.floor(nodes.length * 2 / 3)];
      function setup(type, willing, secondWilling, size = 2, from = middle, to = later, firstPrefs = {}, secondPrefs = {}) {
        fleetCounts = [0, 0, 0]; fleetCounts[type] = 1;
        resetSimulation();
        const vehicle = vehicles[0];
        const first = { ...firstPrefs, origin, destination, party: 2, willing, created: 0, pickup: null };
        requests.push(first); dispatchRequests(); stepSimulation(0.25);
        const edge = vehicle.route[0];
        const second = { ...secondPrefs, origin: from, destination: to, party: size, willing: secondWilling, created: simTime, pickup: null };
        requests.push(second); dispatchRequests(); updateUI();
        check(vehicle.route[0] === edge, 'replanning changed the current edge');
        return vehicle;
      }
      check(setup(0, false, true).trips.length === 1, 'first party opted out');
      check(setup(0, true, false).trips.length === 1, 'second party opted out');
      check(setup(0, true, true, 3).trips.length === 1, 'sedan over capacity');
      check(setup(0, true, true).trips.length === 2, 'consenting sedan match');
      check(setup(1, false, false, 2, later, middle).trips.length === 1, 'reverse-direction match');
      // A nearby side street requires a real detour, not just an extra stop
      // on the original path. Use a short two-way spur on this corridor.
      const spur = nodes.slice(Math.floor(nodes.length / 4), Math.floor(nodes.length / 2))
        .flatMap(node => adjacency[node].map(i => edgeLookup[i]))
        .find(link => link[1] < 70 && !nodes.includes(link[0]) && !data.edges[link[4] % data.edges.length][4]);
      const optOut = {shuttleWilling:false};
      check(setup(1,true,true,2,middle,later,optOut).trips.length===1, 'first party refused shuttle pooling');
      check(setup(1,true,true,2,middle,later,{},optOut).trips.length===1, 'second party refused shuttle pooling');
      check(setup(1,true,true,2,spur[0],later,{detour:0}).trips.length===1, 'zero detour allowance');
      const rerouted = setup(1, false, false, 2, spur[0], later);
      check(rerouted.trips.length === 2 && rerouted.route.includes(spur[0]), 'missed a short detour');
      check(rerouted.route.at(-1) === destination, 'detour lost the original destination');
      check(setup(2, true, true).trips.length === 1, 'bus policy changed');
      const shuttle = setup(1, false, false, 4);
      check(shuttle.trips.length === 2 && !requests.length, 'shuttle did not take the queued party');
      check($('active-list').children.length === 2, 'missing active row');
      $('active-list').lastChild.click();
      check(tripPoints().at(-1) === data.nodes[later], 'wrong destination for second party');
      recoverRoadAgent(shuttle, false);
      let peak = 0;
      demand = 0;
      for (let i = 0; i < 12000 && completed < 2; i++) {
        stepSimulation(0.25);
        peak = Math.max(peak, shuttle.onboard);
      }
      updateUI();
      check(peak === 6 && sharedCompleted === 2 && completed === 2, 'shared completion accounting');
      check(!shuttle.onboard && !selectedTrip && !shuttle.stops.length, 'stale passengers or stops');
      setup(1, true, true);
      const slider = $('shuttle-fleet'); slider.value = 0; slider.dispatchEvent(new Event('change'));
      check(requests.length === 2 && requests.every(r => r.pickup === null), 'fleet reduction lost a party');
    });
    // Read the numbers actually drawn by the surge overlay, independently
    // of the queue and trip counters. Exercise dispatch and boarding separately.
    for (const type of [0, 1]) {
      await page.evaluate(type => {
        fleetCounts = [0, 0, 0]; fleetCounts[type] = 1;
        resetSimulation(); fitMap();
      }, type);
      await page.locator('#map').click({ button: 'right', position: { x: 180, y: 160 } });
      await page.fill('#surge-count', '2');
      await page.click('#surge-form [type=submit]');
      await page.evaluate(() => {
        function expectBadge(expected) {
          const labels = [], original = ctx.fillText;
          ctx.fillText = value => labels.push(Number(value));
          try { drawSurges(); } finally { ctx.fillText = original; }
          if (labels.join() !== expected) throw Error(`Expected badge '${expected}', got '${labels}'`);
        }
        const [first, second] = requests;
        first.party = 4; second.party = 1;
        // Keep the sedan exclusive; pool the two parties in the shuttle.
        first.destination = second.destination = data.places.find(p => p.name === 'Coffman Memorial Union').node;
        expectBadge('2');
        dispatchRequests();
        const v = vehicles[0];
        if (v.trips.length !== (v.type === 0 ? 1 : 2)) throw Error('Unexpected surge dispatch');
        expectBadge('2');
        while (first.pickup === null && v.route.length) arriveAtNext(v);
        if (first.pickup !== 0) throw Error('Missing pickup at simulation time zero');
        expectBadge(v.type === 0 ? '1' : '');
        resetSimulation(); expectBadge('');
      });
    }
    assert.deepEqual(errors, []);
    console.log('Ride-sharing browser checks passed');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
