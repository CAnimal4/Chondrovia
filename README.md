# Chondrovia

An interactive, illustrative left-knee anatomy studio built with React, Vite, and Three.js. Explore anatomy layers, preview cartilage wear and flexion, and ask Nova for anatomy explanations or scene changes.

## Run locally

```sh
npm ci
npm run dev
```

Quick anatomy answers and common scene commands work locally. Hosted Nova answers use the Cloudflare Worker API and share one daily allowance across the Cloudflare and GitHub Pages sites.

## Deploy both sites

Push changes to `main` to run the GitHub Actions deployment. The workflow builds and publishes the Cloudflare Worker site and the GitHub Pages site from the same commit. GitHub Pages calls the Cloudflare Worker for Nova, so both sites use the same AI service and shared quota.

The workflow uses the existing CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID secrets and CLOUDFLARE_DEPLOY_ENABLED variable. Pages uses /Chondrovia/ and the Worker uses /. To roll back this anatomy release, revert the release commit on main and push the revert through the same workflow. The previous verified revision was 5194258.

## Inspect a condition

Open Conditions or ask Nova “show a shin fracture”, “show a medial meniscus tear”, “show an ACL tear”, “add joint fluid”, “show bone spurs” or “set cartilage wear to grade 2”. PCL and lateral meniscus tears are also available. Compare with View healthy, leave inspection with ×, or use Undo or Clear all. Nova selects curated edits. Arbitrary pathology generation is unsupported.

## Verification

Run npm test for the offline commands, GLB checks and stubbed Worker. With the dev server running, use the following commands for the interaction suite.

```sh
npx playwright install chromium
npm run test:browser
npm run test:browser -- https://chondrovia.clark-alden.workers.dev/ https://canimal4.github.io/Chondrovia/
```

## Anatomy and credits

See [sources, adaptations and licenses](public/models/credits.txt). The left knee is MRI-derived. The fibula boundary, registered atlas fit, procedural tissues, conditions and motion are approximate. This viewer is intended for education only and has no clinical validation.

The GLBs are checked in. To regenerate them, supply the extracted specimen directory and the BodyParts3D OBJ files named in scripts/build-soft-tissue.py. Use a Python virtual environment.

```sh
python -m pip install numpy trimesh scipy fast_simplification manifold3d mapbox_earcut rtree shapely
python scripts/build-clinical.py "/path/to/Raw MRI Scan STLs" public/models
python scripts/build-soft-tissue.py /path/to/atlas public/models/knee-atlas-tissue.glb
```

## Point editing

Double-click or secondary-click a visible anatomical surface. In the Nova popup use the edit shortcut or type a request such as “fracture it here”, “make it a spiral fracture” and “separate the fragments by 3 mm”. Select a tendon, meniscus, ligament or muscle for a partial or complete tear, cartilage for a defect, a nerve for compression or a vessel for narrowing. For a deep structure, isolate it first.

Point commands run in the browser. A ray hit is mapped back to the reference triangle by barycentric interpolation. The viewer refines the selected triangle, splits or deforms a copy of the reference geometry and reapplies the pose. No patient data, coordinates or mesh are needed by the hosted model. Edits persist in the current session with one custom edit per structure. An overlapping preset replaces that structure’s edit. Use Conditions to change size or remove a single edit. View healthy temporarily hides all pathology. Undo restores previous state.

The split surfaces, spiral path, fragment spacing, defect depths and soft-tissue motion are visual approximations. Mesh cuts can have artifacts near boundaries, narrow branches and around complex cross-sections. The motion model does not solve contact forces or guarantee collision-free flexion. No clinical measurements should be taken from this viewer.

Run npm run test:points with the dev server running, or pass public URLs after --. The test intercepts hosted AI posts and fails on an unexpected call. It covers all eight tissue groups, flexion, follow-ups, comparison and removal.
