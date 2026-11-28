import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createHumanoidAvatar, retargetHumanoidClip, type HumanoidAvatar } from './humanoid.js';
// @ts-ignore -- CSS imports are handled by Vite, whose ambient types are not declared in this project.
import './style.css';

type LoadedAnimation = { name: string; clip: THREE.AnimationClip; source: string; avatar: HumanoidAvatar };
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
let characterAvatar: HumanoidAvatar | null = null;
let mixer: THREE.AnimationMixer | null = null;
let activeAction: THREE.AnimationAction | null = null;
let activeClip: THREE.AnimationClip | null = null;
let animations: LoadedAnimation[] = [];
let currentModelName = '';
let isPlaying = false;
let isScrubbing = false;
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
function clearPlayback() { if (activeAction) activeAction.stop(); activeAction = null; activeClip = null; isPlaying = false; $('playButton').textContent = '▶'; $('playState').textContent = 'READY'; $('timeSlider').setAttribute('disabled', ''); $('duration').textContent = '00:00'; $('timeSlider').setAttribute('value', '0'); }
async function loadCharacter(file: File) {
  setLoading(true, 'Loading character FBX…');
  try {
    const url = URL.createObjectURL(file); const object = await loader.loadAsync(url); URL.revokeObjectURL(url);
    if (character) { scene.remove(character); disposeObject(character); }
    clearPlayback(); animations = []; renderAnimationList();
    object.traverse(o => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; if (Array.isArray(mesh.material)) mesh.material.forEach(m => { m.side = THREE.DoubleSide; }); else if (mesh.material) mesh.material.side = THREE.DoubleSide; } });
    character = object; characterAvatar = createHumanoidAvatar(object); scene.add(object); fitCamera(object); mixer = new THREE.AnimationMixer(object); currentModelName = file.name;
    $('modelStatus').textContent = 'LOADED'; $('modelStatus').style.color = '#b9ef7e'; $('modelFileRow').classList.remove('hidden'); $('modelFileName').textContent = file.name;
    $('emptyStage').classList.add('hidden'); $('activeCharacter').textContent = file.name;
    $('skeletonStatus').textContent = characterAvatar.isValid ? `Mixamo humanoid · ${characterAvatar.bones.size} mapped` : `Humanoid incomplete · ${characterAvatar.missingRequired.length} required bones missing`;
    $('skeletonStatus').classList.toggle('status-muted', !characterAvatar.isValid);
    $('playButton').removeAttribute('disabled'); $('stopButton').removeAttribute('disabled');
    if (object.animations?.length) { object.animations.forEach(c => addAnimation(c, `${file.name} (embedded)`, object)); }
    showToast(characterAvatar.isValid ? 'Mixamo humanoid loaded successfully' : 'Character loaded, but its Mixamo humanoid skeleton is incomplete');
  } catch (err) { console.error(err); showToast('Could not load FBX. Check that it is a valid FBX file.'); }
  finally { setLoading(false); }
}
async function loadAnimationFile(file: File) {
  setLoading(true, `Loading ${file.name}…`);
  try { const url = URL.createObjectURL(file); const object = await loader.loadAsync(url); URL.revokeObjectURL(url); if (!object.animations.length) throw new Error('No animation tracks found'); object.animations.forEach(clip => addAnimation(clip, file.name, object)); showToast(`Loaded ${object.animations.length} animation clip(s)`); }
  catch (err) { console.error(err); showToast('Could not read animation FBX.'); }
  finally { setLoading(false); }
}
function addAnimation(clip: THREE.AnimationClip, source: string, sourceRig: THREE.Object3D) { const name = clip.name && clip.name !== 'Take 001' ? clip.name : source.replace(/\.fbx$/i, ''); animations.push({ name, clip, source, avatar: createHumanoidAvatar(sourceRig) }); renderAnimationList(); if (character && !activeClip) selectAnimation(animations.length - 1); }
function renderAnimationList() {
  const root = $('animationList'); root.innerHTML = '';
  if (!animations.length) { root.innerHTML = '<div class="empty-list">No animation loaded yet.</div>'; return; }
  animations.forEach((a, i) => { const row = document.createElement('div'); row.className = 'animation-chip'; const label = document.createElement('span'); label.textContent = a.name; const duration = document.createElement('small'); duration.textContent = formatTime(a.clip.duration); const use = document.createElement('button'); use.textContent = activeClip === a.clip ? '✓' : 'Use'; use.title = 'Use animation'; use.onclick = () => selectAnimation(i); row.append(label, duration, use); root.append(row); });
}
function selectAnimation(index: number) {
  if (!character || !mixer) { showToast('Upload a character first'); return; }
  const item = animations[index]; if (!item) return;
  if (!characterAvatar?.isValid) {
    showToast('Character is missing required Mixamo humanoid bones.');
    return;
  }
  if (!item.avatar.isValid) {
    showToast('Animation FBX is missing required Mixamo humanoid bones.');
    return;
  }
  clearPlayback();
  let clip: THREE.AnimationClip;
  try { clip = retargetHumanoidClip(item.clip, item.avatar, characterAvatar); }
  catch (err) { console.error(err); showToast('Could not retarget this animation to the character.'); return; }
  activeClip = item.clip;
  activeAction = mixer.clipAction(clip);
  activeAction.reset();
  activeAction.enabled = true;
  activeAction.setEffectiveTimeScale(1);
  activeAction.setEffectiveWeight(1);
  activeAction.setLoop(($('loopToggle') as HTMLInputElement).checked ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
  activeAction.clampWhenFinished = true;
  activeAction.play();
  mixer.update(0);
  isPlaying = true;
  $('playButton').textContent = 'Ⅱ';
  $('playButton').removeAttribute('disabled');
  $('stopButton').removeAttribute('disabled');
  $('playState').textContent = 'PLAYING';
  $('timeSlider').removeAttribute('disabled');
  ($('timeSlider') as HTMLInputElement).value = '0';
  $('duration').textContent = formatTime(clip.duration);
  $('activeAnimation').textContent = item.name;
  renderAnimationList();
  const mapped = Number((clip as THREE.AnimationClip & { userData?: { mappedBoneTracks?: number } }).userData?.mappedBoneTracks || 0);
  if (!mapped) {
    console.warn('No animation tracks mapped. Source track names:', item.clip.tracks.map(t => t.name));
    console.warn('Target humanoid bones:', [...characterAvatar.bones.keys()]);
    showToast('No humanoid animation tracks were mapped.');
  } else {
    console.info(`Retargeted ${mapped}/${item.clip.tracks.length} tracks from ${item.source}`);
    showToast(`Playing ${item.name} · ${mapped} bone tracks mapped`);
  }
}
function updateTimeline() { if (!activeAction || !activeClip || isScrubbing) return; const t = Math.min(activeAction.time, activeClip.duration); ($('timeSlider') as HTMLInputElement).value = String(Math.round(t / Math.max(activeClip.duration, .001) * 1000)); const elapsed = $('timeSlider').parentElement?.querySelector('span'); if (elapsed) elapsed.textContent = formatTime(t); }
$('modelFile').addEventListener('change', e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadCharacter(f); (e.target as HTMLInputElement).value = ''; });
$('animationFile').addEventListener('change', e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) loadAnimationFile(f); (e.target as HTMLInputElement).value = ''; });
$('removeModel').addEventListener('click', () => { if (character) { scene.remove(character); disposeObject(character); character = null; characterAvatar = null; mixer = null; } clearPlayback(); animations = []; renderAnimationList(); $('modelFileRow').classList.add('hidden'); $('modelStatus').textContent = 'EMPTY'; $('modelStatus').style.color = ''; $('emptyStage').classList.remove('hidden'); $('activeCharacter').textContent = 'No model loaded'; $('activeAnimation').textContent = 'None selected'; $('skeletonStatus').textContent = 'Waiting for model'; $('skeletonStatus').classList.add('status-muted'); $('playButton').setAttribute('disabled', ''); $('stopButton').setAttribute('disabled', ''); });
$('playButton').addEventListener('click', () => { if (!activeAction) { if (animations.length) selectAnimation(0); return; } isPlaying = !isPlaying; if (isPlaying) activeAction.paused = false; else activeAction.paused = true; $('playButton').textContent = isPlaying ? 'Ⅱ' : '▶'; $('playState').textContent = isPlaying ? 'PLAYING' : 'PAUSED'; });
$('stopButton').addEventListener('click', () => { if (!activeAction) return; activeAction.stop(); activeAction.reset(); activeAction.play(); activeAction.paused = true; isPlaying = false; $('playButton').textContent = '▶'; $('playState').textContent = 'STOPPED'; });
$('timeSlider').addEventListener('input', e => { if (!activeAction || !activeClip) return; isScrubbing = true; activeAction.time = Number((e.target as HTMLInputElement).value) / 1000 * activeClip.duration; mixer?.update(0); const elapsed = $('timeSlider').parentElement?.querySelector('span'); if (elapsed) elapsed.textContent = formatTime(activeAction.time); });
$('timeSlider').addEventListener('change', () => { isScrubbing = false; });
$('loopToggle').addEventListener('change', () => { if (activeAction) activeAction.setLoop(($('loopToggle') as HTMLInputElement).checked ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); });
$('resetCamera').addEventListener('click', () => { if (character) fitCamera(character); else { camera.position.set(3.4, 2.1, 5.2); controls.target.set(0, 1, 0); controls.update(); } });
$('gridToggle').addEventListener('click', () => { grid.visible = !grid.visible; $('gridToggle').classList.toggle('active', grid.visible); });
$('fullscreen').addEventListener('click', () => { const el = $('viewport'); if (!document.fullscreenElement) el.requestFullscreen?.(); else document.exitFullscreen?.(); });
for (const tab of document.querySelectorAll<HTMLButtonElement>('.tab')) tab.addEventListener('click', () => { document.querySelectorAll('.tab').forEach(t => t.classList.remove('active')); tab.classList.add('active'); const archive = tab.dataset.tab === 'archive'; $('archivePanel').classList.toggle('hidden', !archive); $('uploadPanel').classList.toggle('hidden', archive); });
// Drag-and-drop FBX support for the character stage.
$('viewport').addEventListener('dragover', e => { e.preventDefault(); $('viewport').style.borderColor = '#b9ef7e'; });
$('viewport').addEventListener('dragleave', () => { $('viewport').style.borderColor = ''; });
$('viewport').addEventListener('drop', e => { e.preventDefault(); $('viewport').style.borderColor = ''; const files = (e as DragEvent).dataTransfer?.files; if (!files?.length) return; const f = files[0]; if (f.name.toLowerCase().endsWith('.fbx')) loadCharacter(f); else showToast('Please drop an FBX file.'); });

// Archive catalog: CSV is hosted by the official Studio Galt dataset on Hugging Face.
type SignRecord = { name: string; group: string; section: string; status: string; folder: string; has_mixamo_fbx: string; date: string };
let catalog: SignRecord[] = [];
function parseCSV(text: string): string[][] { const rows: string[][] = []; let row: string[] = [], field = '', quoted = false; for (let i=0;i<text.length;i++) { const c=text[i]; if (quoted) { if (c==='"' && text[i+1]==='"') { field+='"'; i++; } else if (c==='"') quoted=false; else field+=c; } else if (c==='"') quoted=true; else if (c===',') { row.push(field); field=''; } else if (c==='\n') { row.push(field); rows.push(row); row=[]; field=''; } else if (c!=='\r') field+=c; } if (field || row.length) { row.push(field); rows.push(row); } return rows; }
async function loadCatalog() { const urls = [
  'https://huggingface.co/datasets/StudioGaltMocap/sign-language-mocap-archive/resolve/main/catalog/catalog.csv',
  'https://raw.githubusercontent.com/StudioGalt/Sign-Language-Mocap-Archive/main/catalog/catalog.csv'
];
  for (const url of urls) { try { const res = await fetch(url); if (!res.ok) continue; const rows = parseCSV(await res.text()); const headers = rows.shift() || []; catalog = rows.map(r => Object.fromEntries(headers.map((h,i)=>[h,r[i] || ''])) as unknown as SignRecord).filter(r => r.name && r.has_mixamo_fbx.toLowerCase() === 'true' && r.status.toLowerCase() === 'current'); $('catalogCount').textContent = `${catalog.length.toLocaleString()} current Mixamo clips`; renderCatalog(); return; } catch (e) { console.warn('Catalog source unavailable', e); } }
  $('catalogCount').textContent = 'Catalog unavailable'; $('archiveResults').innerHTML = '<div class="empty-list">Could not reach the catalog. You can still upload an archive FBX using the Upload FBX tab.</div>';
}
function renderCatalog() { const q = ($('signSearch') as HTMLInputElement).value.trim().toLowerCase(); const matches = catalog.filter(r => `${r.name} ${r.group} ${r.section}`.toLowerCase().includes(q)).slice(0, 60); const root = $('archiveResults'); root.innerHTML = ''; if (!matches.length) { root.innerHTML = '<div class="empty-list">No matching signs found.</div>'; return; } matches.forEach(r => { const b = document.createElement('button'); b.className = 'archive-item'; const n = document.createElement('span'); n.className='sign-name'; n.textContent = r.name + (r.group && r.group !== r.name ? ` · ${r.group}` : ''); const meta = document.createElement('span'); meta.className='sign-meta'; meta.textContent = r.section || r.date; const add = document.createElement('span'); add.className='add-mark'; add.textContent='↓'; b.append(n,meta,add); b.title = `Find Mixamo FBX for ${r.name}`; b.onclick = () => importArchiveSign(r,b); root.append(b); }); }
async function importArchiveSign(sign: SignRecord, button: HTMLButtonElement) {
  button.disabled = true; const old = button.querySelector('.add-mark')?.textContent; if (button.querySelector('.add-mark')) button.querySelector('.add-mark')!.textContent = '…';
  try {
    const folder = sign.folder.replace(/^\/+|\/+$/g, '');
    type GitEntry = { name:string; path:string; type:string; download_url:string|null };
    const queue: Array<{ path:string; depth:number }> = [{ path: folder, depth: 0 }];
    const candidates: GitEntry[] = [];
    // Motion folders can contain nested FBX export folders; inspect a few levels only.
    while (queue.length && queue[0].depth <= 3 && candidates.length < 40) {
      const current = queue.shift()!;
      const api = `https://api.github.com/repos/StudioGalt/Sign-Language-Mocap-Archive/contents/${current.path.split('/').map(encodeURIComponent).join('/')}`;
      const response = await fetch(api, { headers: { Accept: 'application/vnd.github+json' } });
      if (!response.ok) throw new Error(`GitHub folder lookup failed (${response.status}). Try downloading the Mixamo FBX and use Upload FBX.`);
      const entries = await response.json() as GitEntry[];
      for (const entry of entries) {
        if (entry.type === 'file' && entry.name.toLowerCase().endsWith('.fbx')) candidates.push(entry);
        else if (entry.type === 'dir' && current.depth < 3) queue.push({ path: entry.path, depth: current.depth + 1 });
      }
    }
    const mixamo = candidates.find(e => /mixamo/i.test(e.name) || /mixamo/i.test(e.path)) || candidates.find(e => /no.?mesh/i.test(e.name) || /no.?mesh/i.test(e.path)) || candidates[0];
    if (!mixamo?.download_url) throw new Error('No FBX file found in this sign folder. Download its Mixamo FBX manually and use Upload FBX.');
    const fileResponse = await fetch(mixamo.download_url); if (!fileResponse.ok) throw new Error('Could not download FBX from GitHub.');
    const blob = await fileResponse.blob(); const file = new File([blob], mixamo.name, { type: 'application/octet-stream' });
    await loadAnimationFile(file);
  } catch (err) { console.error(err); showToast(err instanceof Error ? err.message : 'Could not import archive clip.'); }
  finally { button.disabled = false; if (button.querySelector('.add-mark')) button.querySelector('.add-mark')!.textContent = old || '↓'; }
}
$('signSearch').addEventListener('input', renderCatalog);
void loadCatalog();
