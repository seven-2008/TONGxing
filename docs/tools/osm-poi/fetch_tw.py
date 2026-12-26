# -*- coding: utf-8 -*-
import urllib.request, urllib.parse, json, time, os
EP='https://overpass.openstreetmap.fr/api/interpreter'
HDR={'User-Agent':'tongxing-poi-builder/1.0'}
A='area["ISO3166-1"="TW"]->.a;'
def fetch(name, q, tries=5):
    out='raw_%s.json'%name
    if os.path.exists(out) and os.path.getsize(out)>1000 and name!='spots_tw': print('skip',name,flush=True); return
    for i in range(tries):
        try:
            t=time.time(); req=urllib.request.Request(EP,data=urllib.parse.urlencode({'data':q}).encode(),headers=HDR)
            raw=urllib.request.urlopen(req,timeout=300).read(); d=json.loads(raw)
            if 'elements' not in d: raise RuntimeError('bad')
            open(out,'wb').write(raw); print('OK',name,len(d['elements']),'%.1fs'%(time.time()-t),flush=True); return
        except Exception as e:
            print('retry',name,i,type(e).__name__,str(e)[:80],flush=True); time.sleep(25+15*i)
    print('FAILED',name,flush=True)
tasks=[
 ('tour_tw','[out:json][timeout:240];%snwr["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park|gallery|aquarium)$"](area.a);out center tags;'%A),
 ('hist_tw','[out:json][timeout:240];%snwr["historic"](area.a);out center tags;'%A),
 ('park_tw','[out:json][timeout:240];%snwr["leisure"~"^(park|garden|nature_reserve)$"](area.a);out center tags;'%A),
 ('worship_tw','[out:json][timeout:240];%snwr["amenity"="place_of_worship"](area.a);out center tags;'%A),
]
for n,q in tasks:
    fetch(n,q); time.sleep(10)
print('TW DONE',flush=True)
