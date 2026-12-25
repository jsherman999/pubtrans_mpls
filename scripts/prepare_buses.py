"""Build a local scheduled bus layer from a GTFS ZIP using the standard library."""
import argparse
import csv
import datetime
import hashlib
import io
import json
import math
import pathlib
import zipfile
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parents[1]


def seconds(value):
    hours, minutes, secs = map(int, value.split(':'))
    return hours * 3600 + minutes * 60 + secs


def extract(feed, date, selected, roads):
    def rows(table):
        if table + '.txt' in feed.namelist():
            with feed.open(table + '.txt') as stream:
                yield from csv.DictReader(io.TextIOWrapper(stream, encoding='utf-8-sig'))

    lat0, lon0 = roads['origin']
    south, west, north, east = roads['bbox']

    def project(lat, lon):
        return [round((float(lon) - lon0) * 111320 * math.cos(math.radians(lat0)), 1),
                round((lat0 - float(lat)) * 110574, 1)]

    weekday = datetime.datetime.strptime(date, '%Y%m%d').strftime('%A').lower()
    services = {r['service_id'] for r in rows('calendar')
                if r[weekday] == '1' and r['start_date'] <= date <= r['end_date']}
    for row in rows('calendar_dates'):
        if row['date'] == date:
            (services.add if row['exception_type'] == '1' else services.discard)(row['service_id'])
    lines = {r['route_id']: r.get('route_short_name') or r.get('route_long_name') or r['route_id']
             for r in rows('routes') if r['route_id'] in selected and r['route_type'] == '3'}
    trips = {r['trip_id']: r for r in rows('trips')
             if r['service_id'] in services and r['route_id'] in lines}
    stops = {r['stop_id']: dict(name=r['stop_name'], xy=project(r['stop_lat'], r['stop_lon']))
             for r in rows('stops') if south <= float(r['stop_lat']) <= north
             and west <= float(r['stop_lon']) <= east}
    times = defaultdict(list)
    for c in rows('stop_times'):
        if c['trip_id'] in trips:
            times[c['trip_id']].append(c)

    # Keep contiguous stretches only. A trip leaving and re-entering the
    # coverage area must not create a shortcut across an unmodeled district.
    patterns = {}
    for tid, trip in trips.items():
        local = []
        for c in sorted(times[tid], key=lambda r: int(r['stop_sequence'])) + [None]:
            if c and c['stop_id'] in stops:
                local.append(c)
                continue
            # Trim garage/deadhead calls where no passengers can board or exit.
            while local and local[0].get('pickup_type') == local[0].get('drop_off_type') == '1':
                local.pop(0)
            while local and local[-1].get('pickup_type') == local[-1].get('drop_off_type') == '1':
                local.pop()
            if len(local) >= 2:
                shape = trip.get('shape_id')
                calls = tuple((s['stop_id'], s.get('pickup_type') != '1', s.get('drop_off_type') != '1',
                               float(s['shape_dist_traveled']) if s.get('shape_dist_traveled') else None)
                              for s in local)
                line = trip['route_id']
                pattern = patterns.setdefault((line, shape, calls), dict(route=line, runs=[]))
                if any(not s['arrival_time'] or not s['departure_time'] for s in local):
                    raise ValueError(f'{tid} needs explicit arrival/departure times at each stop')
                arr = [seconds(s['arrival_time']) for s in local]
                dep = [seconds(s['departure_time']) for s in local]
                sequence = [v for pair in zip(arr, dep) for v in pair]
                if sorted(sequence) != sequence:
                    raise ValueError(f'Invalid stop times for {tid}')
                if arr[-1] > dep[0]:
                    pattern['runs'].append([tid, arr, dep if dep != arr else None])
            local = []
    shapes = {key[1]: [] for key in patterns}
    for pt in rows('shapes'):
        if pt['shape_id'] in shapes and pt.get('shape_dist_traveled'):
            shapes[pt['shape_id']].append([*project(pt['shape_pt_lat'], pt['shape_pt_lon']),
                                           float(pt['shape_dist_traveled'])])
    used = set()
    result = []
    for (_, shape, calls), pattern in patterns.items():
        if not pattern['runs']:
            continue
        used.update(s[0] for s in calls)
        distances = [s[3] for s in calls]
        path = []
        if None not in distances and distances == sorted(distances) and distances[-1] > distances[0]:
            path = sorted((pt for pt in shapes[shape] if distances[0] < pt[2] < distances[-1]),
                          key=lambda p: p[2])
        if not path:  # Some feeds omit shapes or cumulative distances.
            distances = list(range(len(calls)))
        path.extend([*stops[c[0]]['xy'], d] for c, d in zip(calls, distances))
        pattern['path'] = sorted(path, key=lambda p: p[2])
        pattern['calls'] = [dict(stop=c[0], board=c[1], exit=c[2], dist=d) for c, d in zip(calls, distances)]
        pattern['runs'].sort(key=lambda r: r[1][0])
        result.append(pattern)
    missing = set(selected) - {p['route'] for p in result}
    if missing:
        raise ValueError(f'No local scheduled bus service for route IDs {sorted(missing)} on {date}')
    return dict(date=date, lines=lines, stops={k: stops[k] for k in sorted(used)}, patterns=result)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('feed', type=pathlib.Path)
    parser.add_argument('--date', default='20261215', help='service day YYYYMMDD')
    parser.add_argument('--routes', nargs='+', default=['3', '22', '924', '925'], help='GTFS route_id values')
    parser.add_argument('--output', type=pathlib.Path, default=ROOT / 'data/buses.json')
    args = parser.parse_args()
    roads = json.loads((ROOT / 'data/minneapolis.json').read_text())
    with zipfile.ZipFile(args.feed) as feed:
        snapshot = extract(feed, args.date, args.routes, roads)
    snapshot['sha256'] = hashlib.sha256(args.feed.read_bytes()).hexdigest()
    args.output.write_text(json.dumps(snapshot, separators=(',', ':')) + '\n')
    print(len(snapshot['stops']), 'stops,', sum(len(p['runs']) for p in snapshot['patterns']), 'local runs')


if __name__ == '__main__':
    main()
