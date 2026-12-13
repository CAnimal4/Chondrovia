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
        mesh.merge_vertices()
        mesh.fix_normals()
        scene.add_geometry(mesh, node_name=f'{layer}__{name}', geom_name=name)
    args.output.write_bytes(scene.export(file_type='glb'))

if __name__ == '__main__':
    main()
