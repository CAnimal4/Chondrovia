"""Package S192803's registered MRI surface meshes for the Chondrovia viewer."""
import argparse
from pathlib import Path

import numpy as np
import trimesh

PARTS = {
    'Femur': ('bone', 'femur'),
    'Tibia': ('bone', 'tibia'),
    'Patella': ('bone', 'patella'),
    'Femur_Cartilage': ('cartilage', 'femoral_cartilage'),
    'Tibia_cartilage_med': ('cartilage', 'medial_tibial_cartilage'),
    'Tibial_cartilage_lat': ('cartilage', 'lateral_tibial_cartilage'),
    'Medial_Meniscus': ('menisci', 'medial_meniscus'),
    'Lateral_Meniscus': ('menisci', 'lateral_meniscus'),
    **{name: ('ligaments', name.lower()) for name in ('ACL', 'PCL', 'MCL', 'LCL')},
}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stl_directory', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    scene = trimesh.Scene()
    for source, (layer, name) in PARTS.items():
        mesh = trimesh.load_mesh(args.stl_directory / f'S192803_L_knee_{source}_smooth.stl')
        if name in {'femur', 'tibia'}:
            mesh = mesh.slice_plane([0, 0, -148], [0, 0, 1])
            mesh = mesh.slice_plane([0, 0, 65], [0, 0, -1])
        budget = {"bone": 68000, "cartilage": 32000, "menisci": 22000, "ligaments": 18000}[layer]
        if len(mesh.faces) > budget:
            mesh = mesh.simplify_quadric_decimation(face_count=budget)
        x, y, z = mesh.vertices.T
        mesh.vertices = np.column_stack((x, z + 42, 47 - y)) * .001
        mesh.fix_normals()
        scene.add_geometry(mesh, node_name=f'{layer}__{name}', geom_name=name)
        print(f'{name}: {len(mesh.faces):,} triangles', flush=True)
    args.output.write_bytes(scene.export(file_type='glb'))

if __name__ == '__main__':
    main()
