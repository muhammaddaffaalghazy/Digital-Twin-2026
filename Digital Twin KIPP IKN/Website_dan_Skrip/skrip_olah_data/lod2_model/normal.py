# tambahkan normal datar (flat) ke glb agar Cesium & three.js memberi bayangan (shading)
import trimesh, os, sys, numpy as np
src, dst = 'out/lod2', 'out/lod2n'
for f in sorted(os.listdir(src)):
    sc = trimesh.load(os.path.join(src, f), force='scene')
    for k, g in list(sc.geometry.items()):
        g.unmerge_vertices()
        # material dua sisi: sebagian muka SketchUp terbalik, tanpa ini dinding tampak bolong di Cesium
        g.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(name='lod2', baseColorFactor=[240, 236, 230, 255], metallicFactor=0.0, roughnessFactor=0.9, doubleSided=True))                       # tiap sudut segitiga punya vertex sendiri -> normal = normal muka
        sc.geometry[k] = g
    sc.export(os.path.join(dst, f), include_normals=True)
tot = sum(os.path.getsize(os.path.join(dst, f)) for f in os.listdir(dst))
print(len(os.listdir(dst)), 'file', round(tot/1e6, 2), 'MB')
