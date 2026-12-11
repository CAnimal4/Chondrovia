"""Convert the nine KneeMesh Open Knee(s) masks into a registered web GLB."""
import argparse
from pathlib import Path

import nibabel as nib
import numpy as np
from scipy.ndimage import binary_fill_holes, gaussian_filter, label
from skimage.measure import marching_cubes
import trimesh

LAYERS = {
    'femur': 'bone', 'tibia': 'bone', 'patella': 'bone',
    'femoral_cartilage': 'cartilage', 'patellar_cartilage': 'cartilage',
    'medial_tibial_cartilage': 'cartilage', 'lateral_tibial_cartilage': 'cartilage',
    'medial_meniscus': 'menisci', 'lateral_meniscus': 'menisci',
}

def make_mesh(path, layer):
    image = nib.load(path)
    mask = np.asanyarray(image.dataobj) > 0
    labels, count = label(mask)
    if not count:
        raise ValueError(f'Empty mask: {path}')
    counts = np.bincount(labels.ravel())
    mask = labels == (1 + counts[1:].argmax())
    if layer == 'bone':
        mask = binary_fill_holes(mask)
    field = gaussian_filter(np.pad(mask, 2).astype(np.float32), .8 if layer == 'bone' else .52)
    vertices, faces, _, _ = marching_cubes(field, level=.45, allow_degenerate=False)
    mm = nib.affines.apply_affine(image.affine, vertices - 2)
    xyz = np.column_stack((-mm[:, 0], mm[:, 2] + 17, mm[:, 1] - 8)) * .001
    mesh = trimesh.Trimesh(vertices=xyz, faces=faces)
    mesh.fix_normals()
    budget = 14000 if layer == 'bone' else 7000
    if len(mesh.faces) > budget:
        mesh = mesh.simplify_quadric_decimation(face_count=budget)
    return mesh

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    scene = trimesh.Scene()
    for name, layer in LAYERS.items():
        mesh = make_mesh(args.input / f'{name}.nii', layer)
        scene.add_geometry(mesh, node_name=f'{layer}__{name}', geom_name=name)
        print(f'{name}: {len(mesh.faces)} triangles')
    args.output.write_bytes(scene.export(file_type='glb'))

if __name__ == '__main__':
    main()
