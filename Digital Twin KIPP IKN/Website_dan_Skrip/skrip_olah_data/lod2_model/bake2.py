exec(open('fit.py').read())
import pickle, rasterio, os, re
fps=pickle.load(open('fps.pkl','rb')); F=pickle.load(open('hasil3.pkl','rb')); H2=pickle.load(open('hasil2.pkl','rb'))
F['Kantor IKN']=H2['Kantor IKN']   # sayap 11 m model cocok dgn tapak B026 (11,9 m) -> rotasi 136°
T=Transformer.from_crs(4326,32750,always_xy=True); TI=Transformer.from_crs(32750,4326,always_xy=True)
gx,gy=T.transform(116.7190849,-0.9809272); c0=fps['gereja_ikn'][0].centroid
F['gereja_ikn']=dict(theta=0.0,s=1.0,cx=gx,cy=gy,c0=(c0.x,c0.y),ids=[],iou=None)
dtm=rasterio.open('/tmp/gab/cesium_lokal/web/data/dtm_2m.tif'); Z=dtm.read(1)
from rasterio import features as rf
META={'Kantor IKN':('Kantor Otorita Nusantara','Pemerintahan'),'Komplek ASN 5':('Hunian ASN 1 · Tower A–E','Hunian'),'TPST IKN':('TPST IKN','Utilitas'),
      'gedung_BI':('Bank Indonesia','Komersial'),'gereja_ikn':('Gereja Santo Fransiskus Xaverius','Ibadah'),'rumah sakit kemenkes':('RS Kemenkes Nusantara','Kesehatan'),
      'rumah_menteri':('Rumah Jabatan Menteri','Hunian'),'masjid_ikn':('Masjid Negara','Ibadah')}
import shutil; shutil.rmtree('out',ignore_errors=True); os.makedirs('out/lod2',exist_ok=True); daftar=[]
from shapely.geometry import Point as Pt
for i,(fn,r) in enumerate(F.items()):
    fp,U=fps[fn]; c0=r['c0']; th=np.radians(r['theta'])
    put=lambda g: affinity.translate(affinity.rotate(affinity.translate(g,-c0[0],-c0[1]),r['theta'],origin=(0,0)),r['cx'],r['cy'])
    bagian=sorted(list(fp.geoms) if hasattr(fp,'geoms') else [fp], key=lambda q:-q.area)
    bagian=[b for b in bagian if b.area>=15]
    s_=trimesh.load(f'/tmp/lod2z/{fn}.glb',force='scene')
    R=np.eye(4); R[:3,:3]=[[np.cos(th),0,np.sin(th)],[0,1,0],[-np.sin(th),0,np.cos(th)]]
    meshes=[]
    for node in s_.graph.nodes_geometry:
        Tn,gk=s_.graph[node]; m=s_.geometry[gk].copy(); m.apply_transform(Tn); v=np.asarray(m.vertices)
        if np.ptp(v[:,0])<3 and np.ptp(v[:,2])<3 and v[:,1].max()<2.5: continue
        meshes.append((node,m))
    # tiap face -> bagian tapak terdekat (berdasarkan titik tengah face, koordinat model E,N)
    from shapely import STRtree
    tree=STRtree(bagian)
    tugas=[]
    for node,m in meshes:
        v=np.asarray(m.vertices); cen=v[m.faces].mean(1); E,N=cen[:,0],-cen[:,2]
        idx=np.array([tree.nearest(Pt(e,n)) for e,n in zip(E,N)])
        tugas.append((node,m,idx))
    base_nama=re.sub(r'[^a-z0-9]+','_',fn.lower()).strip('_')
    for k,bg in enumerate(bagian):
        bc=bg.centroid; bg_w=put(bg); cw=bg_w.centroid
        Tc=np.eye(4); Tc[0,3]=-bc.x; Tc[2,3]=bc.y
        sc=trimesh.Scene(); n=0
        for node,m,idx in tugas:
            f=np.where(idx==k)[0]
            if not len(f): continue
            sub=m.submesh([f],append=True); sub.apply_transform(R@Tc); sc.add_geometry(sub,node_name=f'{node}_{k}'); n+=len(f)
        if not n: continue
        mask=rf.geometry_mask([bg_w],out_shape=Z.shape,transform=dtm.transform,invert=True)
        zz=Z[mask]; zz=zz[zz>-100]; row,col=dtm.index(cw.x,cw.y); zc=float(Z[row,col])
        dasar=float(np.percentile(zz,10)) if len(zz) else zc
        ganti=[bid for bid,(p,s2) in B.items() if s2.intersects(bg_w) and s2.intersection(bg_w).area>=0.3*s2.area]
        nf=f'{base_nama}_{k+1:02d}.glb' if len(bagian)>1 else f'{base_nama}.glb'
        sc.export(f'out/lod2/{nf}')
        lon,lat=TI.transform(cw.x,cw.y)
        daftar.append(dict(id=f'M{i+1:02d}-{k+1:02d}',model=f'M{i+1:02d}',nama=META[fn][0],jenis=META[fn][1],file=f'hasil_3d/lod2_model/{nf}',sumber=f'model SketchUp "{fn}.glb"',
            lon=round(lon,7),lat=round(lat,7),dasar=round(dasar,2),dtm_pusat=round(zc,2),tinggi=round(float(sc.bounds[1][1]),1),rotasi=round(r['theta'],1),
            iou=None if r['iou'] is None else round(r['iou'],2),ganti=ganti))
    print(fn,len(bagian),'bagian; ganti',sum(len(d['ganti']) for d in daftar if d['model']==f'M{i+1:02d}'))
json.dump(daftar,open('out/models_lod2.json','w'),ensure_ascii=False,indent=1)
print(len(daftar),'file glb', sum(os.path.getsize('out/lod2/'+f) for f in os.listdir('out/lod2')))
