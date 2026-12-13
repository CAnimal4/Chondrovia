"""Build illustrative variants from S192803 raw smooth STLs. Units here are mm.
Run with the Raw MRI Scan STLs directory and output directory as arguments.
Requires trimesh, scipy, fast_simplification, manifold3d, mapbox_earcut rtree and shapely.
"""
import sys, runpy
from pathlib import Path
import trimesh as tr
import numpy as np
from scipy.spatial import cKDTree

source, out = map(Path, sys.argv[1:])
core, variants = tr.Scene(), tr.Scene()
parts = {}

def add(scene, layer, name, mesh):
    mesh = mesh.copy()
    mesh.apply_scale(.001)
    scene.add_geometry(mesh, node_name=layer+'__'+name, geom_name=name)
    print(name, len(mesh.faces), mesh.is_volume, flush=True)

def box(size, center):
    return tr.creation.box(size).apply_translation(center)

def crop(mesh, limit):
    if len(mesh.faces) > limit:
        mesh = mesh.simplify_quadric_decimation(face_count=limit)
    mesh.fix_normals()
    return mesh

for src, (layer, name) in runpy.run_path(str(Path(__file__).with_name('build-specimen.py')))['PARTS'].items():
    m = tr.load_mesh(source / f'S192803_L_knee_{src}_smooth.stl')
    m.apply_transform([[1,0,0,0],[0,0,1,42],[0,-1,0,47],[0,0,0,1]])
    if layer == 'bone' and name != 'patella':
        m = m.intersection(box([200,268,200],[0,0,0]))
    if name == 'tibia':
        # Oblique interface through the fused proximal tibiofibular surface.
        cutter = tr.creation.extrude_polygon(__import__('shapely').Polygon(
            [(29,-160),(29,-52),(28,-45),(35,-36),(43,-23),(80,-23),(80,-160)]),100)
        cutter.apply_translation([0,0,-50])
        x,y,z = cutter.vertices.T
        cutter.vertices[:,0] += np.where(x<60, .34*(z+18), 0)
        fib = crop(m.intersection(cutter), 32000)
        add(core,'bone','fibula',max(fib.split(only_watertight=False),key=lambda c:len(c.faces)))
        m = m.difference(cutter.apply_translation([-.25,0,0]))
    m = crop(m,dict(bone=85000,cartilage=48000,menisci=30000,ligaments=24000)[layer])
    if layer=='cartilage':
        # A per-vertex vector toward the closest bone surface for localized wear.
        bone=parts['femur' if name.startswith('femoral') else 'tibia']
        base=bone.vertices[cKDTree(bone.vertices).query(m.vertices)[1]]
        delta=base-m.vertices
        m.vertex_attributes['_WEAR']=np.asarray(delta*.001,dtype='float32')
    parts[name] = m
    add(core,layer,name,m)
(out/'knee-s192803.glb').write_bytes(core.export(file_type='glb'))

# Cut in warped coordinates, then restore the uneven faces of both fragments.
for name in ['tibia','acl','pcl']:
    m=parts[name].copy()
    bone=name=='tibia'
    height=-82 if bone else np.median(m.vertices[:,1])
    def offset(x,z):
        return (.38*x+1.6*np.sin(x*.6+z*.3)+.7*np.cos(z*1.1)) if bone else .65*np.sin(x*2+z)+.35*np.cos(z*3)
    x,y,z=m.vertices.T
    m.vertices[:,1]-=offset(x,z)
    halves=[]
    for sign in [1,-1]:
        h=m.slice_plane([0,height+sign*(.5 if bone else 1.6),0],[0,sign,0],cap=True)
        x,y,z=h.vertices.T
        # Subdivide the cut surface so it follows the irregular fracture.
        mask=np.ptp(h.triangles[:,:,1],axis=1)<1e-6
        for _ in range(2):
            faces=h.faces[mask]
            centers=h.triangles[mask].mean(axis=1)
            ids=np.arange(len(centers))+len(h.vertices)
            h=tr.Trimesh(np.vstack([h.vertices,centers]),np.vstack([h.faces[~mask]]+[np.column_stack([faces[:,i],faces[:,(i+1)%3],ids]) for i in range(3)]),process=False)
            mask=np.ptp(h.triangles[:,:,1],axis=1)<1e-6
        x,y,z=h.vertices.T
        h.vertices[:,1]+=offset(x,z)
        if sign<0: h.apply_translation([2.1 if bone else .9,-1.2,1])
        halves.append(h)
    add(variants,'bone' if bone else 'ligaments',name,tr.util.concatenate(halves))

for side,sign in [('medial',-1),('lateral',1)]:
    name=side+'_meniscus'
    m=parts[name]
    # Radial notch opens from the inner free edge and preserves the outer rim.
    rim=abs(m.vertices[np.abs(m.vertices[:,2])<2,0]).max()
    tool=tr.creation.extrude_polygon(__import__('shapely').Polygon([(0,-7),(sign*(rim-3),-1),(sign*(rim-1.5),0),(sign*(rim-3),1),(0,7)]),50)
    tool.apply_translation([0,0,-25])
    tool.apply_transform([[1,0,0,0],[0,0,1,0],[0,-1,0,0],[0,0,0,1]])
    cut=m.difference(tool)
    assert cut.volume < m.volume
    add(variants,'menisci',name,cut)

# Scalloped marginal growths aligned to the medial plateau contour.
m=parts['tibia']
spurs=[]
for z in np.linspace(-11,11,14):
    v=m.vertices[(abs(m.vertices[:,2]-z)<1.4)&(abs(m.vertices[:,1]+17)<3)]
    p=v[v[:,0].argmin()]
    s=tr.creation.icosphere(subdivisions=3)
    s.apply_scale([3.5+np.cos(z*.7),2.5+.7*np.sin(z),2.7])
    s.apply_translation(p+[0,1,0])
    spurs.append(s)
ridge=tr.boolean.union(spurs)
ridge=tr.smoothing.filter_taubin(ridge,iterations=25)
add(variants,'bone','spurs',ridge.difference(m))
# Distended suprapatellar recess, tapered toward the quadriceps.
s=tr.creation.icosphere(subdivisions=5)
x,y,z=s.vertices.T.copy()
s.vertices=np.column_stack([x*(30-6*y)-4,49+28*y,37-8*y+z*9+3*np.cos(x*3)])
s.fix_normals()
for key in ['femur','patella','femoral_cartilage']:
    s=s.difference(parts[key])
add(variants,'fluid','effusion',s)
(out/'knee-variants.glb').write_bytes(variants.export(file_type='glb'))
