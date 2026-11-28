# SignMotion Studio

A browser-based Three.js prototype for loading a Mixamo-rigged FBX character and playing Mixamo-compatible sign-language FBX clips from the [Studio Galt Sign Language Mocap Archive](https://github.com/StudioGalt/Sign-Language-Mocap-Archive).

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

## How to use

1. Upload a **rigged Mixamo character FBX** in the Character model section.
2. Search the Archive tab for a sign and click the download arrow. The app loads the sign's FBX from the folder listed in the Studio Galt catalog.
3. Alternatively, use Upload FBX to load a local Mixamo animation FBX.
4. Select an animation in the loaded-animation list, then play, pause, scrub, loop, or change speed.
5. Drag to orbit, scroll to zoom, and right-drag to pan.

## Important compatibility notes

- Use a character with a Mixamo skeleton (`mixamorig` bone names) and select the archive's **Mixamo** export. The archive has several rig variants; the app looks for an FBX with “Mixamo” in its filename, then falls back to a no-mesh FBX or the first FBX in the sign folder.
- The app builds a Mixamo humanoid profile automatically, including torso, arm, leg, and finger bones, and checks that required humanoid bones exist in both FBXs. It calibrates a rest-orientation offset per matched bone, then retargets rotations through both hierarchies while preserving target bone positions. Root motion, limb-length correction, IK, and facial animation are not transferred. This is not a full Unity Mecanim replacement; extreme proportion differences can still produce incorrect motion.
- The archive may contain nested directories or GitHub API rate limits may prevent direct import. If so, download the relevant Mixamo FBX from the archive and use Upload FBX.
- The catalog source is the Studio Galt Hugging Face dataset, which indexes the archive. The archive and dataset identify the motion collection as CC0 1.0. Review the source page for details and updates.
- Facial animation / blendshapes are not transferred by this prototype.

## Stack

- Vite + TypeScript
- Three.js `FBXLoader`, `AnimationMixer`, `OrbitControls`
- No backend: uploaded files are processed in the browser and are not sent to a server.

## Sources

- https://github.com/StudioGalt/Sign-Language-Mocap-Archive
- https://huggingface.co/datasets/StudioGaltMocap/sign-language-mocap-archive
