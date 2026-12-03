# SignMotion Studio

A browser-based Three.js prototype for loading a humanoid FBX character and playing sign-language FBX clips from the [Studio Galt Sign Language Mocap Archive](https://github.com/StudioGalt/Sign-Language-Mocap-Archive).

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (normally http://localhost:5173).

## How to use

1. Upload a **humanoid-rigged character FBX** in the Character model section.
2. Search the Archive tab for a sign and click the download arrow. The app loads the sign's FBX from the folder listed in the Studio Galt catalog.
3. Alternatively, use Upload FBX to load a local Mixamo animation FBX.
4. Select an animation in the loaded-animation list, then play, pause, scrub, loop, or change speed. Animation joints are mapped by humanoid roles rather than requiring identical bone names.
5. Drag to orbit, scroll to zoom, and right-drag to pan.

## Important compatibility notes

- Use a humanoid character and a humanoid animation rig. The retargeter recognizes common Mixamo, Blender, and game-rig joint naming patterns, maps matching body and finger roles, applies rest-pose orientation offsets, and scales hip translation by character height. Unrecognized or missing joints are skipped.
- This is a practical humanoid retargeter, not a universal FBX retargeting system. It does not perform IK, correct limb proportions, or transfer facial animation. Unusual skeleton layouts or bind poses may still require manual cleanup.
- The archive has several rig variants; the app looks for an FBX with “Mixamo” in its filename, then falls back to a no-mesh FBX or the first FBX in the sign folder.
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
