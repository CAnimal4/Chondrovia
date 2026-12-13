"""Crop BodyParts3D reference meshes and fit them to the browser knee."""
from pathlib import Path
import argparse
import numpy as np
import trimesh

PARTS = {
    'FJ1421M': ('muscles','gracilis'),
    'FJ1423M': ('tendons','iliotibial_tract'),
    'FJ1434M': ('muscles','sartorius'),
    'FJ1435M': ('muscles','semimembranosus'),
    'FJ1437M': ('muscles','soleus'),
    'FJ1441M': ('muscles','vastus_intermedius'),
    'FJ1442M': ('muscles','vastus_lateralis'),
    'FJ1394M': ('muscles', 'lateral_gastrocnemius'),
    'FJ1397M': ('muscles', 'medial_gastrocnemius'),
    'FJ1430M': ('muscles', 'popliteus'),
    'FJ1433M': ('muscles', 'rectus_femoris'),
    'FJ1436M': ('muscles', 'semitendinosus'),
    'FJ1443M': ('muscles', 'vastus_medialis'),
    'FJ1395M': ('muscles', 'biceps_femoris'),
    'FJ2086': ('vessels', 'popliteal_artery'),
    'FJ2117': ('vessels', 'popliteal_vein'),
}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    scene = trimesh.Scene()
    for source, (layer, name) in PARTS.items():
        mesh = trimesh.load_mesh(args.source / (source + '.obj'))
        if layer == 'muscles':
            mesh=mesh.subdivide()
            trimesh.smoothing.filter_taubin(mesh, iterations=6)
        mesh = mesh.slice_plane([0, 0, 246], [0, 0, 1])
        mesh = mesh.slice_plane([0, 0, 514], [0, 0, -1])
        x, y, z = mesh.vertices.T
        # Fit the atlas plateau and posterior condyles to the specimen.
        anterior = -y-83
        anterior += np.maximum(0, anterior)*.27
        if layer == 'vessels':
            anterior = (anterior+19)*.48 - 39 + np.maximum(0,abs(z-376)-25)*.15
            if layer=='vessels' and name.endswith('vein'):
                anterior -= 4
        mesh.vertices = np.column_stack(((x-74)*1.09, z-380, anterior)) * .001
        # The source includes extensor tissue below the kneecap. Use the
        # independent patellar tendon there and converge the heads above it.
        v = np.array(mesh.vertices)*1000
        if name.startswith('vastus') or name=='rectus_femoris':
            y0 = v[:,1].min()
            blend = np.clip((91-v[:,1])/(91-y0),0,1)
            v[:,1] += blend*(32-y0)
            aim = {'vastus_medialis':-18, 'vastus_lateralis':16,
                   'vastus_intermedius':0, 'rectus_femoris':-3}[name]
            v[:,0] = v[:,0]*(1-.72*blend) + aim*blend - 12*(1-blend)
            depth = {'vastus_medialis':52, 'vastus_lateralis':50,
                     'vastus_intermedius':45, 'rectus_femoris':57}[name]
            v[:,2] = v[:,2]*(1-.82*blend) + depth*.82*blend
        elif name=='iliotibial_tract':
            v[:,0] -= 19*np.clip((v[:,1]-18)/116,0,1)
            v[:,1] += 27*np.clip((-v[:,1]-10)/55,0,1)
        elif name=='semimembranosus':
            w=np.clip((-v[:,1]-8)/52,0,1)
            v[:,2]-=36*w
            v[:,0]-=12*w
            v[:,1]+=24*w
        elif name=='semitendinosus':
            w=np.clip((-v[:,1]-15)/65,0,1)
            v[:,2]+=19*w
        mesh.vertices=v*.001
        mesh.merge_vertices()
        mesh.fix_normals()
        scene.add_geometry(mesh, node_name=f'{layer}__{name}', geom_name=name)
    args.output.write_bytes(scene.export(file_type='glb'))

if __name__ == '__main__':
    main()
