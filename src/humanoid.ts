import * as THREE from 'three';

export type BoneRest = {
  name: string;
  quaternion: THREE.Quaternion;
  position: THREE.Vector3;
  parentWorldQuaternion: THREE.Quaternion;
};

export type HumanoidRig = {
  bones: Map<string, BoneRest>;
  height: number;
};

export function humanoidRole(name: string): string | null {
  let compact = (name.split(/[|:/]/).pop() || name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  compact = compact.replace(/^(mixamorig\d*|armature\d*|skeleton\d*|jbip\d*|bip\d*|def|org|mch|bone\d*|ccbase|jnt)/, '');
  compact = compact.replace(/^0+/, '');

  let side = '';
  if (compact.startsWith('left')) {
    side = 'left';
    compact = compact.slice(4);
  } else if (compact.startsWith('right')) {
    side = 'right';
    compact = compact.slice(5);
  } else if (compact.startsWith('l')) {
    side = 'left';
    compact = compact.slice(1);
  } else if (compact.startsWith('r')) {
    side = 'right';
    compact = compact.slice(1);
  }

  const bone = compact;
  if (/^(hips?|pelvis)$/.test(bone)) return 'hips';
  if (/^spine(?:0|01)?$/.test(bone)) return 'spine';
  if (/^spine1$/.test(bone) || /^spine02$/.test(bone) || /^chest$/.test(bone)) return 'chest';
  if (/^spine2$/.test(bone) || /^spine03$/.test(bone) || /^upperchest$/.test(bone)) return 'upperChest';
  if (/^neck\d*$/.test(bone)) return 'neck';
  if (/^head$/.test(bone)) return 'head';
  if (/^(shoulder|clavicle)$/.test(bone)) return side ? `${side}Shoulder` : null;
  if (/^(upperarm|arm)$/.test(bone)) return side ? `${side}UpperArm` : null;
  if (/^(lowerarm|forearm)$/.test(bone)) return side ? `${side}LowerArm` : null;
  if (/^hand$/.test(bone)) return side ? `${side}Hand` : null;
  if (/^(upleg|upperleg|thigh)$/.test(bone)) return side ? `${side}UpperLeg` : null;
  if (/^(lowerleg|leg|calf|shin)$/.test(bone)) return side ? `${side}LowerLeg` : null;
  if (/^foot$/.test(bone)) return side ? `${side}Foot` : null;
  if (/^(toe|toebase|toes)$/.test(bone)) return side ? `${side}Toes` : null;

  const finger = bone.match(/^(?:hand)?(thumb|index|middle|ring|pinky|little)(?:finger)?0?([123])$/);
  if (finger && side) {
    const fingerName = finger[1] === 'little'
      ? 'Pinky'
      : finger[1][0].toUpperCase() + finger[1].slice(1);
    return `${side}${fingerName}${finger[2]}`;
  }

  return null;
}

export function buildHumanoidRig(root: THREE.Object3D): HumanoidRig {
  root.updateMatrixWorld(true);
  const bones = new Map<string, BoneRest>();

  root.traverse(object => {
    const bone = object as THREE.Bone;
    if (!bone.isBone) return;

    const role = humanoidRole(bone.name);
    if (!role || bones.has(role)) return;

    const parentWorldQuaternion = bone.parent?.getWorldQuaternion(new THREE.Quaternion())
      ?? new THREE.Quaternion();
    bones.set(role, {
      name: bone.name,
      quaternion: bone.quaternion.clone(),
      position: bone.position.clone(),
      parentWorldQuaternion,
    });
  });

  const bounds = new THREE.Box3().setFromObject(root);
  return { bones, height: Math.max(bounds.getSize(new THREE.Vector3()).y, 0.001) };
}

export function retargetClip(
  source: THREE.AnimationClip,
  sourceRig: HumanoidRig,
  targetRig: HumanoidRig,
): THREE.AnimationClip {
  const scale = targetRig.height / sourceRig.height;
  const tracks: THREE.KeyframeTrack[] = [];

  for (const original of source.tracks) {
    const propertyMatch = original.name.match(/^(.*)\.(position|quaternion|scale)$/i);
    if (!propertyMatch) continue;

    const boneTrackName = propertyMatch[1].match(/^\.?bones\[([^\]]+)\]$/i)?.[1]
      ?? propertyMatch[1];
    const sourceRole = humanoidRole(boneTrackName);
    if (!sourceRole) continue;

    const sourceBone = sourceRig.bones.get(sourceRole);
    const targetBone = targetRig.bones.get(sourceRole);
    const property = propertyMatch[2].toLowerCase();
    if (!sourceBone || !targetBone || property === 'scale'
      || (property === 'position' && sourceRole !== 'hips')) continue;

    const sourceToTarget = targetBone.parentWorldQuaternion.clone()
      .invert()
      .multiply(sourceBone.parentWorldQuaternion);

    if (property === 'quaternion') {
      const values = new Float32Array(original.values.length);
      const inverseSourceRest = sourceBone.quaternion.clone().invert();
      const inverseBasis = sourceToTarget.clone().invert();

      for (let i = 0; i < original.values.length; i += 4) {
        const animated = new THREE.Quaternion(
          original.values[i],
          original.values[i + 1],
          original.values[i + 2],
          original.values[i + 3],
        );
        const delta = inverseSourceRest.clone().multiply(animated);
        const converted = sourceToTarget.clone().multiply(delta).multiply(inverseBasis);
        const result = targetBone.quaternion.clone().multiply(converted).normalize();
        values.set([result.x, result.y, result.z, result.w], i);
      }

      tracks.push(new THREE.QuaternionKeyframeTrack(
        `${targetBone.name}.quaternion`,
        original.times,
        values,
        original.getInterpolation(),
      ));
    } else {
      const values = new Float32Array(original.values.length);

      for (let i = 0; i < original.values.length; i += 3) {
        const displacement = new THREE.Vector3(
          original.values[i] - sourceBone.position.x,
          original.values[i + 1] - sourceBone.position.y,
          original.values[i + 2] - sourceBone.position.z,
        ).applyQuaternion(sourceToTarget).multiplyScalar(scale);
        const result = targetBone.position.clone().add(displacement);
        values.set([result.x, result.y, result.z], i);
      }

      tracks.push(new THREE.VectorKeyframeTrack(
        `${targetBone.name}.position`,
        original.times,
        values,
        original.getInterpolation(),
      ));
    }
  }

  return new THREE.AnimationClip(
    source.name || 'Sign animation',
    source.duration,
    tracks,
  );
}
