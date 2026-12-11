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

To enable automatic Cloudflare deployment, add repository secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then set the Actions variable `CLOUDFLARE_DEPLOY_ENABLED` to `true`. Create the token using Cloudflare's **Edit Cloudflare Workers** template, scoped to the account hosting Chondrovia. Add it in the GitHub repository's **Settings → Secrets and variables → Actions**. Never commit the token. The Pages deployment works independently while the Cloudflare workflow is disabled.

The GitHub Pages build uses the `/Chondrovia/` project path; the Cloudflare build uses the root path. Both are generated from the same application code and assets on each successful deployment run.

## Anatomy and credits

Bone, cartilage, meniscus, and ligament meshes use the left-knee S192803 MRI specimen dataset (CC0). Muscle and vessel reference geometry is adapted from BodyParts3D. Nerves and tendons are separately modeled overlays; wear and bending are illustrative. See [`public/models/credits.txt`](public/models/credits.txt) for sources and full attribution.
