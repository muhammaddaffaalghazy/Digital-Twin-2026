exec(open('fit.py').read())
import pickle, shapely
fps=pickle.load(open('fps.pkl','rb')); H=pickle.load(open('hasil2.pkl','rb'))
def fit_terbatas(fp, tg, ths):
    c0=fp.centroid; fps_=affinity.translate(fp,-c0.x,-c0.y).simplify(0.5); tgs=tg.simplify(0.5); ct=tg.centroid
    pl=lambda th,dx,dy: affinity.translate(affinity.rotate(fps_,th,origin=(0,0)),ct.x+dx,ct.y+dy)
    best=None
    for t0 in ths:
        r=minimize(lambda x: -iou(pl(x[0],x[1],x[2]),tgs),[t0,0,0],method='Nelder-Mead',options={'xatol':0.05,'fatol':1e-4,'maxiter':400})
        th=r.x[0]
        if min(abs((th-a+180)%360-180) for a in (0,180))>12: continue
        if not best or -r.fun>best['iou']: best=dict(theta=float(th),s=1.0,cx=float(ct.x+r.x[1]),cy=float(ct.y+r.x[2]),c0=(c0.x,c0.y),iou=float(-r.fun))
    return best
F={}
for fn,r in H.items():
    fp,U=fps[fn]; tg=target(r['ids'])
    if fn=='masjid_ikn':
        mic=lambda g: shapely.maximum_inscribed_circle(g if not hasattr(g,'geoms') else max(g.geoms,key=lambda q:q.area))
        cm=shapely.get_point(mic(fp),0); ct=shapely.get_point(mic(B['B228'][1]),0)
        c0=fp.centroid
        # model ber-θ 0: pusat kubah besar model diimpitkan ke pusat kubah besar LOD1
        F[fn]=dict(theta=0.0,s=1.0,cx=ct.x+(c0.x-cm.x),cy=ct.y+(c0.y-cm.y),c0=(c0.x,c0.y),ids=r['ids'])
        m=affinity.translate(fp,F[fn]['cx']-c0.x,F[fn]['cy']-c0.y); F[fn]['iou']=iou(m,tg)
    else:
        b=fit_terbatas(fp,tg,[0,-6,6,180,174,186]); b['ids']=r['ids']; F[fn]=b
    print(fn,'th %.1f IoU %.2f'%(F[fn]['theta'],F[fn]['iou']))
pickle.dump(F,open('hasil3.pkl','wb'))
