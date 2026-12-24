// Stage 1: the bare 250 x 250 m plot, one sun, sky and haze. No scenery yet:
// scanned ground, rock and plants arrive with stage 2.
import * as THREE from 'three/webgpu';
import { Fn, positionWorld, cameraPosition, normalize, max, vec2, vec3, float, cubeTexture, fog, fwidth, abs, fract, smoothstep, mix, step, exp, mx_noise_float } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';

export const PLOT = 250;

// Late afternoon in autumn: 11 degrees up, ahead and to the right.
export const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(
  1, THREE.MathUtils.degToRad(90 - 11), THREE.MathUtils.degToRad(180 - 30));

export function buildEmptyValley(stage) {
  const { scene, renderer } = stage;

  // The sky is painted once into a cube map. Drawing it live would cost the
  // phone several milliseconds a frame for something that hardly changes.
  const skyScene = new THREE.Scene();
  const sky = new SkyMesh();
  sky.scale.setScalar(1000);
  sky.sunPosition.value.copy(SUN_DIR);
  sky.rayleigh.value = 2.3;
  sky.mieCoefficient.value = 0.0028;
  sky.mieDirectionalG.value = 0.8;
  sky.cloudCoverage.value = 0.42;
  sky.cloudDensity.value = 0.5;
  sky.showSunDisc.value = 0;
  skyScene.add(sky);
  const cubeRT = new THREE.CubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCam = new THREE.CubeCamera(1, 2000, cubeRT);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.updateFrame(0);
  cubeCam.update(renderer, skyScene);
  renderer.toneMapping = tone;

  scene.background = cubeRT.texture;
  scene.environment = cubeRT.texture;
  scene.environmentIntensity = 0.55;

  // Haze takes its colour from the sky behind it, so distance melts into the
  // horizon and glows toward the sun.
  const toPoint = positionWorld.sub(cameraPosition);
  const dir = normalize(toPoint);
  const hazeColour = cubeTexture(cubeRT.texture, vec3(dir.x, max(dir.y, 0.03), dir.z)).level(2).rgb;
  const haze = Fn(() => {
    const dist = toPoint.length();
    const height = exp(max(positionWorld.y, 0).mul(-0.03));
    return float(1).sub(exp(dist.mul(-0.0085).mul(height)));
  })();
  scene.fogNode = fog(hazeColour, haze);

  const sun = new THREE.DirectionalLight(0xffc07e, 9);
  sun.position.copy(SUN_DIR).multiplyScalar(140);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.near = 1; c.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  stage.setSun(sun);

  // Bare earth with a hair-thin 10 m survey grid, so distance and walking
  // speed can be judged while the plot is empty.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial());
  const p = positionWorld.xz;
  const inPlot = step(max(abs(p.x), abs(p.y)), PLOT / 2 + 0.05);
  const line = Fn(() => {
    const q = p.div(10);
    const w = fwidth(q);
    const g = abs(fract(q.sub(0.5)).sub(0.5));
    const a = smoothstep(vec2(0), w.mul(1.5), g.sub(0.0025)).oneMinus();
    return max(a.x, a.y).mul(smoothstep(0.05, 0.35, max(w.x, w.y)).oneMinus());
  })();
  const mottled = mx_noise_float(vec3(p.x, 0, p.y).mul(0.05)).mul(0.5).add(mx_noise_float(vec3(p.x, 3, p.y).mul(0.37)).mul(0.25)).add(0.5);
  const earth = mix(vec3(0.085, 0.056, 0.028), vec3(0.175, 0.118, 0.056), mottled);
  ground.material.colorNode = mix(earth, vec3(0.5, 0.38, 0.2), line.mul(inPlot).mul(0.4));
  ground.material.roughnessNode = float(0.92);
  ground.receiveShadow = true;
  scene.add(ground);

  return { sun, ground, sky: cubeRT.texture };
}

// The sun's shadow box follows the viewer, snapped to whole shadow texels so
// that edges do not crawl.
export function followSun(sun, at) {
  const texel = 90 / sun.shadow.mapSize.x;
  const x = Math.round(at.x / texel) * texel, z = Math.round(at.z / texel) * texel;
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).addScaledVector(SUN_DIR, 140);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}
