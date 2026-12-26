# -*- coding: utf-8 -*-
"""从 Overpass（openstreetmap.fr 镜像）抓取全国餐饮与景点 POI 原始数据，落盘 raw_*.json"""
import urllib.request, urllib.parse, json, time, os, sys

EP = 'https://overpass.openstreetmap.fr/api/interpreter'
HDR = {'User-Agent': 'tongxing-poi-builder/1.0 (one-off offline dataset build)'}

def fetch(name, q, tries=5):
    out = 'raw_%s.json' % name
    if os.path.exists(out) and os.path.getsize(out) > 1000:
        print('skip', name, os.path.getsize(out), flush=True); return
    for i in range(tries):
        try:
            t = time.time()
            req = urllib.request.Request(EP, data=urllib.parse.urlencode({'data': q}).encode(), headers=HDR)
            raw = urllib.request.urlopen(req, timeout=420).read()
            d = json.loads(raw)
            if 'elements' not in d: raise RuntimeError('no elements: ' + raw[:200].decode('utf-8','replace'))
            with open(out, 'wb') as f: f.write(raw)
            print('OK', name, len(d['elements']), '%.1fs' % (time.time()-t), flush=True)
            return
        except Exception as e:
            print('retry', name, i, type(e).__name__, str(e)[:120], flush=True)
            time.sleep(20 + 15*i)
    print('FAILED', name, flush=True)

FOOD = 'nwr["amenity"~"^(restaurant|fast_food|food_court|cafe)$"](area.a);'
TOUR = 'nwr["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park|gallery|picnic_site|aquarium)$"](area.a);'
HIST = 'nwr["historic"](area.a);'
PARK = 'nwr["leisure"~"^(park|garden|nature_reserve)$"](area.a);'
WORSHIP = 'nwr["amenity"="place_of_worship"](area.a);'
tasks = []
for code, nm in [('CN','cn'),('HK','hk'),('MO','mo'),('TW','tw')]:
    area = 'area["ISO3166-1"="%s"][admin_level=2]->.a;' % code
    tasks.append(('food_' + nm, '[out:json][timeout:300];%s%s out center tags;' % (area, FOOD)))
    if nm == 'cn':
        tasks.append(('tour_cn', '[out:json][timeout:300];%s%s out center tags;' % (area, TOUR)))
        tasks.append(('hist_cn', '[out:json][timeout:300];%s%s out center tags;' % (area, HIST)))
        tasks.append(('park_cn', '[out:json][timeout:300];%s%s out center tags;' % (area, PARK)))
        tasks.append(('worship_cn', '[out:json][timeout:300];%s%s out center tags;' % (area, WORSHIP)))
    else:
        tasks.append(('spots_' + nm, '[out:json][timeout:300];%s%s %s %s out center tags;' % (area, TOUR, HIST, PARK)))

for name, q in tasks:
    fetch(name, q)
    time.sleep(8)
print('ALL DONE', flush=True)
