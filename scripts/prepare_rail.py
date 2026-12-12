"""Extract the reviewed Metro Transit weekday. Usage: python3 scripts/prepare_rail.py gtfs.zip"""
import csv
import hashlib
import io
import json
import math
import pathlib
import sys
import zipfile
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATE = '20261215'
roads = json.loads((ROOT / 'data/minneapolis.json').read_text())
lat0, lon0 = roads['origin']
feed = zipfile.ZipFile(sys.argv[1])


def rows(table):
    with feed.open(table + '.txt') as stream:
        yield from csv.DictReader(io.TextIOWrapper(stream, encoding='utf-8-sig'))


def project(lat, lon):
    return [round((float(lon) - lon0) * 111320 * math.cos(math.radians(lat0)), 1),
            round((lat0 - float(lat)) * 110574, 1)]


def seconds(time):
    h, m, s = map(int, time.split(':'))
    return h * 3600 + m * 60 + s


# Platform pairs in outbound / inbound order. Curb nodes are street-side
# approaches in this specific road snapshot, not claimed legal loading zones.
sites = [
    ('Target Field', 56335, 56333, 746, '5th Street Ramp B', None),
    ('Warehouse District', 56336, 56332, 6671, '4th Street Ramp C', None),
    ('Nicollet Mall', 51408, 51423, 1802, 'Midtown Parking Ramp', None),
    ('Government Plaza', 51409, 51424, 6680, 'Jerry Haaf Memorial Garage', None),
    ('U.S. Bank Stadium', 56338, 56330, 2759, 'Stadium Parking Ramp', None),
    ('Cedar-Riverside', 51411, 51426, 610, '15th Ave area · simulated', [-74, 1128]),
    ('Franklin Avenue', 51412, 51427, 1386, 'Franklin · simulated', [155, 1795]),
    ('West Bank', 56001, 56043, 3872, '19th Avenue Ramp', None),
    ('East Bank', 56002, 56042, 6972, 'Washington Avenue Parking Ramp', None),
    ('Stadium Village', 56003, 56041, 8311, 'University Avenue Parking Ramp', None),
    ('Prospect Park', 56004, 56040, 7164, 'Prospect Park area · simulated', [2750, 729]),
]
stops = {int(r['stop_id']): r for r in rows('stops')}
lookup = {56334: 0, 56339: 0}
stations = []
for index, (name, out, back, curb, lot, point) in enumerate(sites):
    lookup[out] = lookup[back] = index
    stop = stops[out]
    xy = project(stop['stop_lat'], stop['stop_lon'])
    if point is None:
        polygon = next(b['p'] for b in roads['buildings'] if b.get('n') == lot)
        point = [round(sum(polygon[i::2]) * 2 / len(polygon), 1) for i in (0, 1)]
    entrance = min(range(len(roads['nodes'])), key=lambda n: math.dist(roads['nodes'][n], point))
    assert math.dist(roads['nodes'][curb], xy) < 130 and math.dist(point, xy) < 550
    stations.append(dict(name=name, xy=xy, curb=curb, lot=lot, parking=point, entrance=entrance))

services = {r['service_id'] for r in rows('calendar') if r['tuesday'] == '1' and r['start_date'] <= DATE <= r['end_date']}
for r in rows('calendar_dates'):
    if r['date'] == DATE:
        (services.add if r['exception_type'] == '1' else services.discard)(r['service_id'])
trips = {r['trip_id']: r for r in rows('trips') if r['service_id'] in services and r['route_id'] in ('901', '902')}
times = defaultdict(list)
for r in rows('stop_times'):
    if r['trip_id'] in trips:
        times[r['trip_id']].append(r)
patterns = {}
for tid, trip in trips.items():
    calls = sorted(times[tid], key=lambda r: int(r['stop_sequence']))
    if not any(int(c['stop_id']) in lookup for c in calls):
        continue
    shape = trip['shape_id']
    pattern = patterns.setdefault(shape, dict(line='Green' if trip['route_id'] == '902' else 'Blue',
                                              direction=trip['direction'], path=[], runs=[], calls=[]))
    info = []
    for c in calls:
        key = int(c['stop_id'])
        info.append(dict(id=key, station=lookup.get(key), name=stops[key]['stop_name'].replace(' Station', ''),
                         dist=float(c['shape_dist_traveled']), board=c['pickup_type'] != '1', exit=c['drop_off_type'] != '1'))
        assert c['arrival_time'] == c['departure_time'], 'Feed now has dwell times: update importer'
    assert not pattern['calls'] or pattern['calls'] == info
    pattern['calls'] = info
    pattern['runs'].append([tid, [seconds(c['arrival_time']) for c in calls]])

for r in rows('shapes'):
    if r['shape_id'] in patterns:
        patterns[r['shape_id']]['path'].append([*project(r['shape_pt_lat'], r['shape_pt_lon']), float(r['shape_dist_traveled'])])
south, west, north, east = roads['bbox']
xmin, ymin = project(north, west)
xmax, ymax = project(south, east)
for p in patterns.values():
    path = sorted(p['path'], key=lambda point: point[2])
    inside = [i for i, (x, y, _) in enumerate(path) if xmin <= x <= xmax and ymin <= y <= ymax]
    # Keep one point past each boundary for interpolation at the clip edge.
    p['path'] = path[max(0, min(inside)-1):max(inside)+2]
    p['runs'].sort(key=lambda run: run[1][0])
assert len(patterns) == 8 and sum(len(p['runs']) for p in patterns.values()) == 352
snapshot = dict(date=DATE, version=next(rows('feed_info'))['feed_version'],
                sha256=hashlib.sha256(pathlib.Path(sys.argv[1]).read_bytes()).hexdigest(),
                bounds=[xmin, ymin, xmax, ymax], stations=stations, patterns=patterns)
(ROOT / 'data/rail.json').write_text(json.dumps(snapshot, separators=(',', ':')) + '\n')
