"""Crop BodyParts3D reference meshes and fit them to the browser knee."""
from pathlib import Path
import argparse
import numpy as np
import trimesh

PARTS = {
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
        mesh = mesh.slice_plane([0, 0, 270], [0, 0, 1])
        mesh = mesh.slice_plane([0, 0, 477], [0, 0, -1])
        x, y, z = mesh.vertices.T
        mesh.vertices = np.column_stack((x - 76, z - 374, -60 - y)) * .001
        mesh.fix_normals()
        scene.add_geometry(mesh, node_name=f'{layer}__{name}', geom_name=name)
    args.output.write_bytes(scene.export(file_type='glb'))

if __name__ == '__main__':
    main()
