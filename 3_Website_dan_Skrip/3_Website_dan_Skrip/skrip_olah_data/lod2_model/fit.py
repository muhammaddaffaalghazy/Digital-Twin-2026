import trimesh, numpy as np, json, warnings, sys; warnings.filterwarnings('ignore')
from shapely.geometry import shape, Polygon, MultiPolygon, Point, box
from shapely.ops import unary_union, transform
from shapely import affinity
from pyproj import Transformer
from scipy.optimize import minimize
tf=Transformer.from_crs(4326,32750,always_xy=True).transform
g=json.load(open('/tmp/gabung/baru.geojson'))
B={f['properties']['id']:(f['properties'],transform(tf,shape(f['geometry']))) for f in g['features']}
def model_fp(fn):
    s=trimesh.load(f'/tmp/lod2z/{fn}.glb',force='scene'); tris=[]; Umax=0
    for node in s.graph.nodes_geometry:
        T,gk=s.graph[node]; m=s.geometry[gk].copy(); m.apply_transform(T); v=np.asarray(m.vertices)
        E,N,U=v[:,0],-v[:,2],v[:,1]
        if np.ptp(E)<3 and np.ptp(N)<3 and U.max()<2.5: continue
        Umax=max(Umax,U.max())
        F=m.faces[(U[m.faces].max(1)>2.0)]
        for t in np.stack([E,N],1)[F]:
            p=Polygon(t)
            if p.area>1e-3: tris.append(p.buffer(0.05))
    fp=unary_union(tris).buffer(0.5).buffer(-0.5)
    return fp, Umax
def target(ids): return unary_union([B[i][1] for i in ids])
def near(pt, r, filt=lambda p: True): return [i for i,(p,s) in B.items() if s.distance(pt)<=r and filt(p)]
def iou(a,b): u=a.union(b).area; return a.intersection(b).area/u if u else 0
def fit(fp, tg, skala_bebas=True):
    c0=fp.centroid; fp0=affinity.translate(fp,-c0.x,-c0.y); ct=tg.centroid
    fps=fp0.simplify(0.5); tgs=tg.simplify(0.5)
    def place(th,s,dx,dy): return affinity.translate(affinity.scale(affinity.rotate(fps,th,origin=(0,0)),s,s,origin=(0,0)),ct.x+dx,ct.y+dy)
    best=(-1,None)
    for th in range(0,360,4):
        for s in ([0.85,1.0,1.15] if skala_bebas else [1.0]):
            v=iou(place(th,s,0,0),tgs)
            if v>best[0]: best=(v,(th,s,0,0))
    def obj(x):
        th,s,dx,dy=x
        if not skala_bebas: s=1.0
        return -iou(place(th,s,dx,dy),tgs)
    r=minimize(obj,best[1],method='Nelder-Mead',options={'xatol':0.05,'fatol':1e-4,'maxiter':600,'initial_simplex':None})
    th,s,dx,dy=r.x
    if not skala_bebas: s=1.0
    return dict(theta=float(th),s=float(s),cx=float(ct.x+dx),cy=float(ct.y+dy),c0=(c0.x,c0.y),iou=float(-r.fun),iou_awal=best[0])
