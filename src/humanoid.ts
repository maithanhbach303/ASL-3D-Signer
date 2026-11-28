import * as THREE from 'three';
import { clone as cloneSkeleton, retargetClip as retargetSkeletonClip } from 'three/examples/jsm/utils/SkeletonUtils.js';

type HumanoidSide = 'left' | 'right';
type HumanoidFinger = 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Pinky';
type HumanoidSegment = 1 | 2 | 3;
export type HumanoidBoneKey =
  | 'hips' | 'spine' | 'chest' | 'upperChest' | 'neck' | 'head'
  | 'leftShoulder' | 'leftUpperArm' | 'leftLowerArm' | 'leftHand'
  | 'rightShoulder' | 'rightUpperArm' | 'rightLowerArm' | 'rightHand'
  | 'leftUpperLeg' | 'leftLowerLeg' | 'leftFoot' | 'leftToes'
  | 'rightUpperLeg' | 'rightLowerLeg' | 'rightFoot' | 'rightToes'
  | `${HumanoidSide}${HumanoidFinger}${HumanoidSegment}`;

const HUMANOID_ALIASES: Record<string, HumanoidBoneKey> = {
  hips: 'hips',
  spine: 'spine',
  spine1: 'chest',
  chest: 'chest',
  spine2: 'upperChest',
  upperchest: 'upperChest',
  neck: 'neck',
  head: 'head',
  leftshoulder: 'leftShoulder',
  leftarm: 'leftUpperArm',
  leftupperarm: 'leftUpperArm',
  leftforearm: 'leftLowerArm',
  leftlowerarm: 'leftLowerArm',
  lefthand: 'leftHand',
  rightshoulder: 'rightShoulder',
  rightarm: 'rightUpperArm',
  rightupperarm: 'rightUpperArm',
  rightforearm: 'rightLowerArm',
  rightlowerarm: 'rightLowerArm',
  righthand: 'rightHand',
  leftupleg: 'leftUpperLeg',
  leftupperleg: 'leftUpperLeg',
  leftleg: 'leftLowerLeg',
  leftlowerleg: 'leftLowerLeg',
  leftfoot: 'leftFoot',
  lefttoebase: 'leftToes',
  lefttoes: 'leftToes',
  rightupleg: 'rightUpperLeg',
  rightupperleg: 'rightUpperLeg',
  rightleg: 'rightLowerLeg',
  rightlowerleg: 'rightLowerLeg',
  rightfoot: 'rightFoot',
  righttoebase: 'rightToes',
  righttoes: 'rightToes'
};

const REQUIRED_BONES: HumanoidBoneKey[] = [
  'hips', 'spine', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot'
];

for (const side of ['left', 'right'] as const) {
  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const) {
    for (const segment of [1, 2, 3] as const) {
      const key = `${side}${finger}${segment}` as HumanoidBoneKey;
      const mixamoName = `${side}hand${finger.toLowerCase()}${segment}`;
      HUMANOID_ALIASES[mixamoName] = key;
      HUMANOID_ALIASES[`${side}${finger.toLowerCase()}${segment}`] = key;
    }
  }
}

export type HumanoidAvatar = {
  root: THREE.Object3D;
  bones: Map<HumanoidBoneKey, THREE.Bone>;
  missingRequired: HumanoidBoneKey[];
  isValid: boolean;
};

export function normalBoneName(name: string) {
  return name.toLowerCase()
    .replace(/^mixamorig\d*:?/, '')
    .replace(/[^a-z0-9]/g, '');
}

function isMixamoBone(name: string) {
  return /^mixamorig\d*:?/i.test(name);
}

function humanoidKey(name: string) {
  if (!isMixamoBone(name)) return undefined;
  return HUMANOID_ALIASES[normalBoneName(name)];
}

export function createHumanoidAvatar(root: THREE.Object3D): HumanoidAvatar {
  const bones = new Map<HumanoidBoneKey, THREE.Bone>();

  root.traverse(object => {
    const bone = object as THREE.Bone;
    if (!bone.isBone) return;

    const key = humanoidKey(bone.name);
    if (key && !bones.has(key)) bones.set(key, bone);
  });

  const missingRequired = REQUIRED_BONES.filter(key => !bones.has(key));
  return { root, bones, missingRequired, isValid: missingRequired.length === 0 };
}

export function retargetHumanoidClip(
  clip: THREE.AnimationClip,
  sourceAvatar: HumanoidAvatar,
  targetAvatar: HumanoidAvatar
): THREE.AnimationClip {
  if (!sourceAvatar.isValid || !targetAvatar.isValid) {
    throw new Error('Both FBX files must contain a complete Mixamo humanoid skeleton.');
  }

  const sourceCopy = sourceAvatar.root.clone(true);
  const sourceBones: THREE.Bone[] = [];
  sourceCopy.traverse(object => {
    if ((object as THREE.Bone).isBone) sourceBones.push(object as THREE.Bone);
  });

  const sourceNames = new Map<string, string>();
  const sourceHumanoidBones = new Map<HumanoidBoneKey, THREE.Bone>();
  for (const bone of sourceBones) {
    const name = normalBoneName(bone.name);
    if (!sourceNames.has(name)) sourceNames.set(name, bone.name);
    const key = humanoidKey(bone.name);
    if (key && !sourceHumanoidBones.has(key)) sourceHumanoidBones.set(key, bone);
  }

  const sourceTracks = clip.tracks.flatMap(original => {
    const match = original.name.match(/(?:\.bones\[([^\]]+)\]|(?:^|\.)([^.[\]]+))\.(position|quaternion|scale)$/i);
    if (!match) return [];

    const sourceBone = sourceNames.get(normalBoneName(match[1] || match[2]));
    if (!sourceBone) return [];

    const track = original.clone();
    track.name = `${sourceBone}.${match[3].toLowerCase()}`;
    return [track];
  });

  const targetCopy = cloneSkeleton(targetAvatar.root);
  let targetMesh: THREE.SkinnedMesh | null = null;
  targetCopy.traverse(object => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh && !targetMesh) targetMesh = object as THREE.SkinnedMesh;
  });
  if (!targetMesh) throw new Error('The character model has no skinned mesh to retarget.');

  sourceCopy.updateMatrixWorld(true);
  targetCopy.updateMatrixWorld(true);
  const targetAvatarCopy = createHumanoidAvatar(targetCopy);
  const localOffsets: Record<string, THREE.Matrix4> = {};
  for (const [key, targetBone] of targetAvatarCopy.bones) {
    const sourceBone = sourceHumanoidBones.get(key);
    if (!sourceBone) continue;

    const sourceRest = sourceBone.getWorldQuaternion(new THREE.Quaternion());
    const targetRest = targetBone.getWorldQuaternion(new THREE.Quaternion());
    const correction = sourceRest.invert().multiply(targetRest);
    localOffsets[targetBone.name] = new THREE.Matrix4().makeRotationFromQuaternion(correction);
  }

  const retargetOptions = {
    getBoneName: (bone: THREE.Bone) => {
      const key = humanoidKey(bone.name);
      return key ? sourceAvatar.bones.get(key)?.name || '' : '';
    },
    localOffsets
  };
  const retargeted = retargetSkeletonClip(
    targetMesh,
    new THREE.Skeleton(sourceBones),
    new THREE.AnimationClip(clip.name, clip.duration, sourceTracks),
    retargetOptions
  );

  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of retargeted.tracks) {
    if (!track.name.endsWith('.quaternion')) continue;
    const start = track.name.indexOf('[');
    const end = track.name.indexOf(']');
    if (start < 0 || end < 0) continue;

    const targetKey = humanoidKey(track.name.slice(start + 1, end));
    const targetBone = targetKey ? targetAvatar.bones.get(targetKey) : undefined;
    if (!targetBone) continue;

    track.name = `${targetBone.name}.quaternion`;
    tracks.push(track);
  }

  const result = new THREE.AnimationClip(clip.name || 'Sign animation', clip.duration, tracks);
  (result as THREE.AnimationClip & { userData?: Record<string, unknown> }).userData = {
    mappedBoneTracks: tracks.length,
    totalTracks: clip.tracks.length
  };
  return result;
}
