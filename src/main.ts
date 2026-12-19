import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildHumanoidRig, retargetClip, type HumanoidRig } from './humanoid';
// @ts-ignore CSS is loaded by the bundler, not TypeScript.
import './style.css';

type LoadedAnimation = { name: string; clip: THREE.AnimationClip; source: string; rig: HumanoidRig };
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const host = $('canvasHost');
const scene = new THREE.Scene();
scene.background = null;
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000);
camera.position.set(3.4, 2.1, 5.2);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0); controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xdce8ff, 0x3a3c38, 2.1));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.7); keyLight.position.set(3, 7, 5); keyLight.castShadow = true; scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0xb9ef7e, 1.1); fillLight.position.set(-4, 3, -3); scene.add(fillLight);
const grid = new THREE.GridHelper(10, 20, 0x536147, 0x303a49); (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = .38; scene.add(grid);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: .18 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -.015; floor.receiveShadow = true; scene.add(floor);
const loader = new FBXLoader();
let character: THREE.Group | null = null;
let characterRig: HumanoidRig | null = null;
let mixer: THREE.AnimationMixer | null = null;
let activeAction: THREE.AnimationAction | null = null;
let activeClip: THREE.AnimationClip | null = null;
let animations: LoadedAnimation[] = [];
let currentModelName = '';
let isPlaying = false;
let isScrubbing = false;
let activeAnimationIndex = -1;
let queueAdvancePending = false;
let selectedAnimationIndices = new Set<number>();
let lastTick = performance.now();

function resize() { const w = host.clientWidth || 1, h = host.clientHeight || 1; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); }
new ResizeObserver(resize).observe(host); resize();
function frame() { requestAnimationFrame(frame); const now = performance.now(); const dt = Math.min((now - lastTick) / 1000, .05); lastTick = now; if (mixer && isPlaying) mixer.update(dt * Number(($('speedSelect') as HTMLSelectElement).value)); controls.update(); renderer.render(scene, camera); updateTimeline(); }
frame();
function showToast(message: string) { const t = $('toast'); t.textContent = message; t.classList.add('show'); window.setTimeout(() => t.classList.remove('show'), 2800); }
function setLoading(on: boolean, text = 'Loading…') { $('loadingOverlay').classList.toggle('hidden', !on); $('loadingText').textContent = text; }
function formatTime(seconds: number) { const s = Math.max(0, Math.floor(seconds)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function fitCamera(object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object); const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
  object.position.x -= center.x; object.position.z -= center.z; object.position.y -= box.min.y;
  const maxDim = Math.max(size.x, size.y, size.z, 1); const distance = maxDim * 2.8;
  camera.position.set(distance * .65, maxDim * .55, distance); controls.target.set(0, maxDim * .48, 0); camera.near = maxDim / 100; camera.far = maxDim * 100; camera.updateProjectionMatrix(); controls.update();
}
function disposeObject(obj: THREE.Object3D) { obj.traverse(o => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); if (m.material) { const mats = Array.isArray(m.material) ? m.material : [m.material]; mats.forEach(mat => mat.dispose()); } }); }
function clearPlayback() { if (activeAction) activeAction.stop(); activeAction = null; activeClip = null; isPlaying = false; queueAdvancePending = false; activeAnimationIndex = -1; $('playButton').textContent = '▶'; $('playState').textContent = 'READY'; $('timeSlider').setAttribute('disabled', ''); $('duration').textContent = '00:00'; $('timeSlider').setAttribute('value', '0'); $('stopButton').setAttribute('disabled', ''); }
async function loadCharacter(file: File) {
  setLoading(true, 'Loading character FBX…');
  try {
    const url = URL.createObjectURL(file); const object = await loader.loadAsync(url); URL.revokeObjectURL(url);
    if (character) { scene.remove(character); disposeObject(character); }
    clearPlayback(); animations = []; selectedAnimationIndices.clear(); renderAnimationList();
    object.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; if (Array.isArray(mesh.material)) mesh.material.forEach(m => { m.side = THREE.DoubleSide; }); else if (mesh.material) mesh.material.side = THREE.DoubleSide; } });
    character = object; scene.add(object); fitCamera(object); characterRig = buildHumanoidRig(object); mixer = new THREE.AnimationMixer(object); mixer.addEventListener('finished', onAnimationFinished); currentModelName = file.name;
    $('modelStatus').textContent = 'LOADED'; $('modelStatus').style.color = '#b9ef7e'; $('modelFileRow').classList.remove('hidden'); $('modelFileName').textContent = file.name;
    $('emptyStage').classList.add('hidden'); $('activeCharacter').textContent = file.name; const rig = buildHumanoidRig(object); $('skeletonStatus').textContent = `${countBones(object)} bones · ${rig.bones.size} humanoid joints`; $('skeletonStatus').classList.remove('status-muted');
    $('playButton').removeAttribute('disabled');
    if (object.animations?.length) { object.animations.forEach(c => addAnimation(c, `${file.name} (embedded)`, object)); }
    showToast('Character loaded successfully');
  } catch (err) { console.error(err); showToast('Could not load FBX. Check that it is a valid FBX file.'); }
  finally { setLoading(false); }
}
function countBones(root: THREE.Object3D) { let n = 0; root.traverse(o => { if ((o as THREE.Bone).isBone) n++; }); return n; }
async function loadAnimationFile(file: File) {
  setLoading(true, `Loading ${file.name}…`);
  try { const url = URL.createObjectURL(file); const object = await loader.loadAsync(url); URL.revokeObjectURL(url); if (!object.animations.length) throw new Error('No animation tracks found'); object.animations.forEach(clip => addAnimation(clip, file.name, object)); showToast(`Loaded ${object.animations.length} animation clip(s)`); }
  catch (err) { console.error(err); showToast('Could not read animation FBX.'); }
  finally { setLoading(false); }
}
function addAnimation(clip: THREE.AnimationClip, source: string, rigRoot: THREE.Object3D) { const name = clip.name && clip.name !== 'Take 001' ? clip.name : source.replace(/\.fbx$/i, ''); const index = animations.length; animations.push({ name, clip, source, rig: buildHumanoidRig(rigRoot) }); selectedAnimationIndices.add(index); renderAnimationList(); }
function renderAnimationList() {
  const root = $('animationList'); root.innerHTML = '';
  if (!animations.length) { root.innerHTML = '<div class="empty-list">No animation loaded yet.</div>'; return; }
  animations.forEach((a, i) => {
    const row = document.createElement('div');
    row.className = 'animation-chip';
    const choose = document.createElement('input');
    choose.type = 'checkbox';
    choose.checked = selectedAnimationIndices.has(i);
    choose.title = 'Include this animation in the playback queue';
    choose.onchange = () => {
      if (choose.checked) selectedAnimationIndices.add(i);
      else selectedAnimationIndices.delete(i);
    };
    const label = document.createElement('span');
    label.textContent = `${i + 1}. ${a.name}`;
    const duration = document.createElement('small');
    duration.textContent = formatTime(a.clip.duration);
    const use = document.createElement('button');
    use.textContent = 'Start here';
    use.title = 'Start playback from this animation, then continue through the checked clips';
    use.onclick = () => {
      selectedAnimationIndices.add(i);
      selectAnimation(i);
    };
    row.append(choose, label, duration, use);
    root.append(row);
  });
}
function selectAnimation(index: number) {
  if (!character || !mixer) { showToast('Upload a character first'); return; }
  const item = animations[index]; if (!item || !characterRig) return;
  const clip = retargetClip(item.clip, item.rig, characterRig);
  if (!clip.tracks.length) { showToast('No matching humanoid joints found. Check that both FBX files contain a compatible humanoid rig.'); return; }
  clearPlayback();
  activeAnimationIndex = index;
  activeClip = clip;
  activeAction = mixer.clipAction(clip); activeAction.reset(); activeAction.setLoop(THREE.LoopOnce, 1); activeAction.clampWhenFinished = true; activeAction.play(); isPlaying = true;
  $('playButton').textContent = 'Ⅱ'; $('playState').textContent = 'PLAYING'; $('timeSlider').removeAttribute('disabled'); ($('timeSlider') as HTMLInputElement).value = '0'; $('duration').textContent = formatTime(clip.duration); $('activeAnimation').textContent = item.name; renderAnimationList();
  $('stopButton').removeAttribute('disabled');
  showToast(`Playing ${item.name} · ${clip.tracks.length} humanoid tracks retargeted`);
}
function onAnimationFinished(event: THREE.Event & { action: THREE.AnimationAction }) {
  if (event.action !== activeAction || !isPlaying || queueAdvancePending) return;
  queueAdvancePending = true;
  const queue = Array.from(selectedAnimationIndices).filter(index => index < animations.length).sort((a, b) => a - b);
  if (!queue.length) {
    activeAction.paused = true;
    isPlaying = false;
    queueAdvancePending = false;
    $('playButton').textContent = '▶';
    $('playState').textContent = 'NO CLIPS SELECTED';
    return;
  }
  const nextIndex = queue.find(index => index > activeAnimationIndex);
  if (nextIndex !== undefined) {
    selectAnimation(nextIndex);
  } else if (($('loopToggle') as HTMLInputElement).checked) {
    selectAnimation(queue[0]);
  } else {
    activeAction.paused = true;
    isPlaying = false;
    queueAdvancePending = false;
    $('playButton').textContent = '▶';
    $('playState').textContent = 'FINISHED';
  }
}
function updateTimeline() { if (!activeAction || !activeClip || isScrubbing) return; const t = Math.min(activeAction.time, activeClip.duration); ($('timeSlider') as HTMLInputElement).value = String(Math.round(t / Math.max(activeClip.duration, .001) * 1000)); const elapsed = $('timeSlider').parentElement?.querySelector('span'); if (elapsed) elapsed.textContent = formatTime(t); }
$('modelFile').addEventListener('change', e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadCharacter(f); (e.target as HTMLInputElement).value = ''; });
$('animationFile').addEventListener('change', async e => { const files = Array.from((e.target as HTMLInputElement).files || []); for (const file of files) await loadAnimationFile(file); (e.target as HTMLInputElement).value = ''; });
$('removeModel').addEventListener('click', () => { if (character) { scene.remove(character); disposeObject(character); character = null; characterRig = null; mixer = null; } clearPlayback(); animations = []; selectedAnimationIndices.clear(); renderAnimationList(); $('modelFileRow').classList.add('hidden'); $('modelStatus').textContent = 'EMPTY'; $('modelStatus').style.color = ''; $('emptyStage').classList.remove('hidden'); $('activeCharacter').textContent = 'No model loaded'; $('activeAnimation').textContent = 'None selected'; $('skeletonStatus').textContent = 'Waiting for model'; $('skeletonStatus').classList.add('status-muted'); $('playButton').setAttribute('disabled', ''); });
$('playButton').addEventListener('click', () => {
  if (!character || !mixer) { showToast('Upload a character first'); return; }
  const queue = Array.from(selectedAnimationIndices).filter(index => index < animations.length).sort((a, b) => a - b);
  if (!queue.length) { showToast('Select at least one animation'); return; }
  if (isPlaying && activeAction) {
    isPlaying = false;
    activeAction.paused = true;
    $('playButton').textContent = '▶';
    $('playState').textContent = 'PAUSED';
  } else if (!activeAction || !activeClip || activeAction.time >= activeClip.duration - .01 || !queue.includes(activeAnimationIndex)) {
    selectAnimation(queue[0]);
  } else {
    isPlaying = true;
    activeAction.paused = false;
    $('playButton').textContent = 'Ⅱ';
    $('playState').textContent = 'PLAYING';
  }
});
$('stopButton').addEventListener('click', () => { if (!activeAction) return; activeAction.stop(); activeAction.reset(); activeAction.play(); activeAction.paused = true; isPlaying = false; $('playButton').textContent = '▶'; $('playState').textContent = 'STOPPED'; });
$('timeSlider').addEventListener('input', e => { if (!activeAction || !activeClip) return; isScrubbing = true; activeAction.time = Number((e.target as HTMLInputElement).value) / 1000 * activeClip.duration; mixer?.update(0); const elapsed = $('timeSlider').parentElement?.querySelector('span'); if (elapsed) elapsed.textContent = formatTime(activeAction.time); });
$('timeSlider').addEventListener('change', () => { isScrubbing = false; });
$('selectAllAnimations').addEventListener('click', () => { selectedAnimationIndices = new Set(animations.map((_, index) => index)); renderAnimationList(); });
$('clearAnimationSelection').addEventListener('click', () => { selectedAnimationIndices.clear(); renderAnimationList(); });
$('resetCamera').addEventListener('click', () => { if (character) fitCamera(character); else { camera.position.set(3.4, 2.1, 5.2); controls.target.set(0, 1, 0); controls.update(); } });
$('gridToggle').addEventListener('click', () => { grid.visible = !grid.visible; $('gridToggle').classList.toggle('active', grid.visible); });
$('fullscreen').addEventListener('click', () => { const el = $('viewport'); if (!document.fullscreenElement) el.requestFullscreen?.(); else document.exitFullscreen?.(); });
// Drag-and-drop FBX support for the character stage.
$('viewport').addEventListener('dragover', e => { e.preventDefault(); $('viewport').style.borderColor = '#b9ef7e'; });
$('viewport').addEventListener('dragleave', () => { $('viewport').style.borderColor = ''; });
$('viewport').addEventListener('drop', e => { e.preventDefault(); $('viewport').style.borderColor = ''; const files = (e as DragEvent).dataTransfer?.files; if (!files?.length) return; const f = files[0]; if (f.name.toLowerCase().endsWith('.fbx')) loadCharacter(f); else showToast('Please drop an FBX file.'); });
