import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  GradientThemeId,
  PRODUCT_GRADIENTS,
} from '../data/features';

interface BubbleGunCanvasProps {
  gradientTheme?: GradientThemeId;
  burstSignal?: number;
  resetSignal?: number;
  onInteracted?: () => void;
}

interface FloatingBubble {
  active: boolean;
  age: number;
  lifetime: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  baseScale: number;
  wobblePhase: number;
  wobbleSpeed: number;
}

const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function applyGradientShader(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  cacheKey: string,
  topColorUniform: { value: THREE.Color },
  bottomColorUniform: { value: THREE.Color },
  shadeMultiplier = 1.0,
  bottomAlphaFactor = 1.0,
) {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTopColor = topColorUniform;
    shader.uniforms.uBottomColor = bottomColorUniform;
    shader.uniforms.uShadeMultiplier = { value: shadeMultiplier };
    shader.uniforms.uBottomAlphaFactor = { value: bottomAlphaFactor };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vGunWorldPos;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vec4 gunLocalPos = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           gunLocalPos = instanceMatrix * gunLocalPos;
         #endif
         vGunWorldPos = ( modelMatrix * gunLocalPos ).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uTopColor;
         uniform vec3 uBottomColor;
         uniform float uShadeMultiplier;
         uniform float uBottomAlphaFactor;
         varying vec3 vGunWorldPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float gradT = clamp((0.66 - vGunWorldPos.y) / 1.56, 0.0, 1.0);
         gradT = smoothstep(0.05, 0.95, gradT);
         vec3 gradCol = mix(uTopColor, uBottomColor, gradT) * uShadeMultiplier;
         diffuseColor.rgb *= gradCol;
         if (uBottomAlphaFactor < 0.999) {
           float bottomFadeT = smoothstep(-0.42, -0.92, vGunWorldPos.y);
           diffuseColor.a *= mix(1.0, uBottomAlphaFactor, bottomFadeT);
         }`,
      );
  };
}

function createHandleLogoTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 84px "Host Grotesk", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255, 250, 248, 0.92)';
    ctx.fillText('bubbly', canvas.width / 2, canvas.height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRearPortsLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 40px "Host Grotesk", system-ui, sans-serif';
    // Subtle embossed-shadow + crisp highlight pair for realistic molded lettering
    ctx.fillStyle = 'rgba(30, 6, 10, 0.48)';
    ctx.fillText('USB-C', canvas.width / 2, 194);
    ctx.fillText('CHARGE', canvas.width / 2, 446);
    ctx.fillStyle = 'rgba(255, 232, 236, 0.3)';
    ctx.fillText('USB-C', canvas.width / 2, 196);
    ctx.fillText('CHARGE', canvas.width / 2, 448);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(256, 256, 24, 256, 256, 240);
    grad.addColorStop(0, 'rgba(22, 21, 19, 0.11)');
    grad.addColorStop(0.45, 'rgba(22, 21, 19, 0.035)');
    grad.addColorStop(1, 'rgba(22, 21, 19, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const BubbleGunCanvas: React.FC<BubbleGunCanvasProps> = ({
  gradientTheme = 'red-pink',
  burstSignal = 0,
  resetSignal = 0,
  onInteracted,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const onInteractedRef = useRef(onInteracted);
  const triggerBurstFnRef = useRef<(() => void) | null>(null);
  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const updateGradientFnRef = useRef<((id: GradientThemeId) => void) | null>(null);
  const initialGradientRef = useRef<GradientThemeId>(gradientTheme);

  useEffect(() => {
    onInteractedRef.current = onInteracted;
  }, [onInteracted]);

  useEffect(() => {
    updateGradientFnRef.current?.(gradientTheme);
  }, [gradientTheme]);

  useEffect(() => {
    if (burstSignal > 0) {
      triggerBurstFnRef.current?.();
    }
  }, [burstSignal]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetCameraFnRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const disposables: Array<{ dispose: () => void }> = [];

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);

    const rect = container.getBoundingClientRect();
    const initW = Math.max(rect.width, 320);
    const initH = Math.max(rect.height, 300);
    renderer.setSize(initW, initH);

    const canvasEl = renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';
    canvasEl.style.touchAction = 'none';
    container.appendChild(canvasEl);

    const scene = new THREE.Scene();

    const initAspect = initW / initH;
    const initFov =
      initAspect < 1.65 ? Math.min(42, 32 + (1.65 - initAspect) * 14) : 32;
    const camera = new THREE.PerspectiveCamera(initFov, initAspect, 0.1, 100);
    const defaultCamPos = new THREE.Vector3(0.18, 0.16, 4.95);
    const defaultTarget = new THREE.Vector3(-0.04, -0.08, 0);
    camera.position.copy(defaultCamPos);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.85;
    pmremGenerator.dispose();
    disposables.push(envTex);

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xfff7f2, 0xd8cfc4, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.65);
    keyLight.position.set(3.2, 4.8, 4.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.radius = 4;
      const d = 2.4;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xeef4ff, 1.15);
    rimLight.position.set(-4.2, 2.4, -3.5);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xfff9f0, 2.0, 3.4, 1.8);
      softbox.position.set(-1.4, 3.0, 3.4);
      softbox.lookAt(0, 0, 0);
      scene.add(softbox);
    }

    const controls = new OrbitControls(camera, canvasEl);
    controls.target.copy(defaultTarget);
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.maxPolarAngle = Math.PI * 0.86;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.rotateSpeed = 0.85;

    const activeGradient =
      PRODUCT_GRADIENTS.find((g) => g.id === initialGradientRef.current) ||
      PRODUCT_GRADIENTS[0];

    const topColorUniform = { value: new THREE.Color(activeGradient.topColor) };
    const bottomColorUniform = { value: new THREE.Color(activeGradient.bottomColor) };

    // Continuous Gradient Matte PBR Materials across Body, Handle & Trim
    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.74,
      clearcoat: 0.0,
      clearcoatRoughness: 0.9,
      specularIntensity: 0.2,
      envMapIntensity: 0.42,
    });
    applyGradientShader(
      bodyMaterial,
      'bubbly-grad-body',
      topColorUniform,
      bottomColorUniform,
      1.0,
    );
    disposables.push(bodyMaterial);

    const trimBodyMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.06,
      roughness: 0.6,
      clearcoat: 0.0,
      clearcoatRoughness: 0.85,
      specularIntensity: 0.28,
      envMapIntensity: 0.52,
    });
    applyGradientShader(
      trimBodyMaterial,
      'bubbly-grad-trim',
      topColorUniform,
      bottomColorUniform,
      1.0,
    );
    disposables.push(trimBodyMaterial);

    const seamMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.85,
      envMapIntensity: 0.35,
    });
    applyGradientShader(
      seamMaterial,
      'bubbly-grad-seam',
      topColorUniform,
      bottomColorUniform,
      0.74,
    );
    disposables.push(seamMaterial);

    // Brushed Champagne-Rose Metallic Shader (Rear Strap Latch Hook & Mounting Collar)
    const champagneMetalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xebd0ba,
      metalness: 0.94,
      roughness: 0.16,
      anisotropy: 0.82,
      anisotropyRotation: Math.PI / 4,
      clearcoat: 0.58,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.45,
    });
    disposables.push(champagneMetalMaterial);

    // Gun Muzzle Bezel & Aperture Face: #FD3B40 Metallic (red-pink) or Polished Chrome (orange-yellow)
    const isInitialOrangeYellow = initialGradientRef.current === 'orange-yellow';
    const chromeMuzzleMaterial = new THREE.MeshPhysicalMaterial({
      color: isInitialOrangeYellow ? 0xf2f5fa : 0xfd3b40,
      metalness: isInitialOrangeYellow ? 0.98 : 0.84,
      roughness: isInitialOrangeYellow ? 0.08 : 0.16,
      anisotropy: 0.65,
      clearcoat: isInitialOrangeYellow ? 0.92 : 0.65,
      clearcoatRoughness: isInitialOrangeYellow ? 0.04 : 0.1,
      envMapIntensity: isInitialOrangeYellow ? 1.6 : 1.4,
    });
    disposables.push(chromeMuzzleMaterial);

    // Anodized Red (red-pink) or Brushed Gold (orange-yellow) Metallic Shader (Bottle Mouth / Screw Cap & Collar)
    const bottleCapMetalMaterial = new THREE.MeshPhysicalMaterial({
      color: isInitialOrangeYellow ? 0xe4b544 : 0xd91024,
      metalness: isInitialOrangeYellow ? 0.94 : 0.9,
      roughness: isInitialOrangeYellow ? 0.14 : 0.16,
      anisotropy: 0.72,
      anisotropyRotation: Math.PI / 2,
      clearcoat: 0.82,
      clearcoatRoughness: 0.08,
      envMapIntensity: isInitialOrangeYellow ? 1.55 : 1.5,
    });
    disposables.push(bottleCapMetalMaterial);

    // Brushed Stainless / Chrome Metallic Shader (USB-C Port Bezels, Contact Pins, Nozzle Pin)
    const portMetalMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd8dce4,
      metalness: 0.96,
      roughness: 0.14,
      anisotropy: 0.75,
      clearcoat: 0.5,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.4,
    });
    disposables.push(portMetalMaterial);

    const portSocketMaterial = new THREE.MeshStandardMaterial({
      color: 0x100e10,
      metalness: 0.35,
      roughness: 0.45,
    });
    disposables.push(portSocketMaterial);

    const chargeLedMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 2.1,
      roughness: 0.1,
      metalness: 0.0,
      clearcoat: 1.0,
    });
    disposables.push(chargeLedMaterial);

    // Illuminated pearlescent white LED halo ring inside the front bezel
    const ledRingMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      emissive: 0xfffaf6,
      emissiveIntensity: 0.65,
      roughness: 0.15,
      metalness: 0.0,
      clearcoat: 0.85,
    });
    disposables.push(ledRingMaterial);

    // Translucent crystal-fluted acrylic bottle with slightly transparent lower base
    const bottleGlassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.02,
      roughness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.78,
      transparent: true,
      opacity: isSoftwareGl ? 0.5 : 0.92,
      ior: 1.52,
      thickness: 0.5,
      attenuationColor: new THREE.Color(activeGradient.bottomColor),
      attenuationDistance: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      specularIntensity: 1.0,
      envMapIntensity: 1.25,
      depthWrite: false,
    });
    applyGradientShader(
      bottleGlassMaterial,
      'bubbly-grad-bottle',
      topColorUniform,
      bottomColorUniform,
      1.04,
      0.28,
    );
    disposables.push(bottleGlassMaterial);

    const liquidMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0.08,
      transparent: true,
      opacity: 0.52,
      clearcoat: 0.8,
      iridescence: 0.35,
      iridescenceIOR: 1.33,
      depthWrite: false,
    });
    applyGradientShader(
      liquidMaterial,
      'bubbly-grad-liquid',
      topColorUniform,
      bottomColorUniform,
      1.02,
      0.22,
    );
    disposables.push(liquidMaterial);

    const dipTubeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xfff7fa,
      metalness: 0,
      roughness: 0.12,
      transparent: true,
      opacity: 0.55,
      clearcoat: 0.85,
      depthWrite: false,
    });
    disposables.push(dipTubeMaterial);

    // =========================================================================
    // 1-TO-1 PROCEDURAL MODEL OF BUBBLY BUBBLE GUN
    // =========================================================================
    const gunRoot = new THREE.Group();
    gunRoot.position.set(0.04, 0.02, 0);
    gunRoot.rotation.set(0.04, -0.18, 0.11);
    scene.add(gunRoot);

    // 1. Tubular Upper Barrel with Stepped Front Collar & Circular Rear Port Plate
    const barrelProfile = [
      new THREE.Vector2(0.0, -0.88),
      new THREE.Vector2(0.24, -0.88),
      new THREE.Vector2(0.26, -0.97),
      new THREE.Vector2(0.31, -0.99),
      new THREE.Vector2(0.36, -0.96),
      new THREE.Vector2(0.375, -0.91),
      new THREE.Vector2(0.375, -0.78),
      new THREE.Vector2(0.348, -0.76),
      new THREE.Vector2(0.362, -0.74),
      new THREE.Vector2(0.37, -0.25),
      new THREE.Vector2(0.372, 0.35),
      new THREE.Vector2(0.36, 0.62),
      new THREE.Vector2(0.342, 0.64),
      new THREE.Vector2(0.355, 0.66),
      new THREE.Vector2(0.335, 0.77),
      new THREE.Vector2(0.285, 0.86),
      new THREE.Vector2(0.255, 0.905),
      new THREE.Vector2(0.242, 0.892),
      new THREE.Vector2(0.232, 0.908),
      new THREE.Vector2(0.14, 0.926),
      new THREE.Vector2(0.0, 0.932),
    ];
    const barrelGeo = new THREE.LatheGeometry(barrelProfile, 64);
    barrelGeo.rotateZ(-Math.PI / 2);
    barrelGeo.computeVertexNormals();
    disposables.push(barrelGeo);

    const barrelMesh = new THREE.Mesh(barrelGeo, bodyMaterial);
    barrelMesh.position.set(0, 0.34, 0);
    barrelMesh.castShadow = !isSoftwareGl;
    barrelMesh.receiveShadow = !isSoftwareGl;
    gunRoot.add(barrelMesh);

    // 2. Top Front Sight Fin + Subtle Top Spine Ridge
    const sightShape = new THREE.Shape();
    sightShape.moveTo(-0.92, 0.69);
    sightShape.lineTo(-0.86, 0.755);
    sightShape.bezierCurveTo(-0.77, 0.765, -0.68, 0.74, -0.64, 0.70);
    sightShape.lineTo(-0.92, 0.69);
    const sightGeo = new THREE.ExtrudeGeometry(sightShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 6,
    });
    sightGeo.translate(0, 0, -0.04);
    disposables.push(sightGeo);
    const sightMesh = new THREE.Mesh(sightGeo, bodyMaterial);
    gunRoot.add(sightMesh);

    const topSpineGeo = new THREE.CapsuleGeometry(0.022, 1.02, 6, 16);
    topSpineGeo.rotateZ(Math.PI / 2);
    disposables.push(topSpineGeo);
    const topSpineMesh = new THREE.Mesh(topSpineGeo, bodyMaterial);
    topSpineMesh.position.set(-0.08, 0.71, 0);
    gunRoot.add(topSpineMesh);

    // 3. Metallic Chrome Muzzle Collar + Illuminated White LED Halo + Chrome 36-Aperture Nozzle
    const muzzleCollarPoints = [
      new THREE.Vector2(0.258, -0.875),
      new THREE.Vector2(0.262, -0.975),
      new THREE.Vector2(0.305, -1.008),
      new THREE.Vector2(0.355, -0.985),
      new THREE.Vector2(0.382, -0.935),
      new THREE.Vector2(0.382, -0.872),
      new THREE.Vector2(0.365, -0.872),
    ];
    const muzzleCollarGeo = new THREE.LatheGeometry(muzzleCollarPoints, 64);
    muzzleCollarGeo.rotateZ(-Math.PI / 2);
    muzzleCollarGeo.computeVertexNormals();
    disposables.push(muzzleCollarGeo);
    const muzzleCollarMesh = new THREE.Mesh(muzzleCollarGeo, chromeMuzzleMaterial);
    muzzleCollarMesh.position.set(0, 0.34, 0);
    muzzleCollarMesh.castShadow = !isSoftwareGl;
    gunRoot.add(muzzleCollarMesh);

    const nozzleGroup = new THREE.Group();
    nozzleGroup.position.set(-0.955, 0.34, 0);
    nozzleGroup.rotation.z = Math.PI / 2;
    gunRoot.add(nozzleGroup);

    const ledTorusGeo = new THREE.TorusGeometry(0.252, 0.028, 24, 56);
    ledTorusGeo.rotateX(Math.PI / 2);
    disposables.push(ledTorusGeo);
    const ledRingMesh = new THREE.Mesh(ledTorusGeo, ledRingMaterial);
    ledRingMesh.position.y = 0.022;
    nozzleGroup.add(ledRingMesh);

    const nozzleDiscGeo = new THREE.CylinderGeometry(0.232, 0.232, 0.025, 48);
    disposables.push(nozzleDiscGeo);
    const nozzleDiscMesh = new THREE.Mesh(nozzleDiscGeo, chromeMuzzleMaterial);
    nozzleDiscMesh.position.y = -0.042;
    nozzleGroup.add(nozzleDiscMesh);

    const centerPinGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.03, 18);
    disposables.push(centerPinGeo);
    const centerPinMesh = new THREE.Mesh(centerPinGeo, chromeMuzzleMaterial);
    centerPinMesh.position.y = -0.038;
    nozzleGroup.add(centerPinMesh);

    const microNozzleGeo = new THREE.TorusGeometry(0.021, 0.0065, 10, 20);
    microNozzleGeo.rotateX(Math.PI / 2);
    disposables.push(microNozzleGeo);

    const ringCoords: Array<[number, number]> = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ringCoords.push([Math.cos(a) * 0.062, Math.sin(a) * 0.062]);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.15;
      ringCoords.push([Math.cos(a) * 0.125, Math.sin(a) * 0.125]);
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      ringCoords.push([Math.cos(a) * 0.188, Math.sin(a) * 0.188]);
    }

    const nozzleInstanced = new THREE.InstancedMesh(
      microNozzleGeo,
      chromeMuzzleMaterial,
      ringCoords.length,
    );
    ringCoords.forEach(([nx, nz], idx) => {
      _pos.set(nx, -0.028, nz);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      nozzleInstanced.setMatrixAt(idx, _mat4);
    });
    nozzleInstanced.instanceMatrix.needsUpdate = true;
    nozzleInstanced.computeBoundingSphere();
    nozzleGroup.add(nozzleInstanced);

    // 4. Side Circular Medallions, Recessed Seam Rings & Horizontal Raised Channels
    const medDiscGeo = new THREE.CylinderGeometry(0.132, 0.132, 0.06, 40);
    medDiscGeo.rotateX(Math.PI / 2);
    const medGrooveGeo = new THREE.TorusGeometry(0.145, 0.011, 12, 40);
    const medOuterRingGeo = new THREE.TorusGeometry(0.156, 0.009, 12, 40);
    const hChannelGeo = new THREE.CapsuleGeometry(0.023, 0.62, 8, 16);
    hChannelGeo.rotateZ(Math.PI / 2);
    const sideSeamGeo = new THREE.CylinderGeometry(0.005, 0.005, 1.38, 8);
    sideSeamGeo.rotateZ(Math.PI / 2);
    disposables.push(
      medDiscGeo,
      medGrooveGeo,
      medOuterRingGeo,
      hChannelGeo,
      sideSeamGeo,
    );

    [-1, 1].forEach((side) => {
      const zSurf = side * 0.358;
      const medDisc = new THREE.Mesh(medDiscGeo, trimBodyMaterial);
      medDisc.position.set(0.42, 0.36, side * 0.336);
      gunRoot.add(medDisc);

      const medGroove = new THREE.Mesh(medGrooveGeo, seamMaterial);
      medGroove.position.set(0.42, 0.36, zSurf + side * 0.003);
      gunRoot.add(medGroove);

      const medOuterRing = new THREE.Mesh(medOuterRingGeo, bodyMaterial);
      medOuterRing.position.set(0.42, 0.36, zSurf + side * 0.006);
      gunRoot.add(medOuterRing);

      const hChannel = new THREE.Mesh(hChannelGeo, trimBodyMaterial);
      hChannel.position.set(-0.04, 0.36, zSurf + side * 0.008);
      gunRoot.add(hChannel);

      const sideSeam = new THREE.Mesh(sideSeamGeo, seamMaterial);
      sideSeam.position.set(-0.05, 0.27, side * 0.368);
      gunRoot.add(sideSeam);
    });

    // 5. Ergonomic Angled Pistol Grip Handle
    const handleShape = new THREE.Shape();
    handleShape.moveTo(0.18, 0.22);
    handleShape.lineTo(0.68, 0.24);
    handleShape.bezierCurveTo(0.56, 0.08, 0.56, -0.14, 0.68, -0.45);
    handleShape.bezierCurveTo(0.75, -0.62, 0.84, -0.76, 0.9, -0.84);
    handleShape.bezierCurveTo(0.92, -0.89, 0.87, -0.94, 0.78, -0.97);
    handleShape.lineTo(0.46, -1.03);
    handleShape.bezierCurveTo(0.36, -1.04, 0.31, -0.98, 0.34, -0.91);
    handleShape.bezierCurveTo(0.36, -0.78, 0.24, -0.46, 0.16, -0.12);
    handleShape.bezierCurveTo(0.14, 0.02, 0.15, 0.12, 0.18, 0.22);

    const handleGeo = new THREE.ExtrudeGeometry(handleShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.18,
      bevelSize: 0.14,
      bevelSegments: 14,
      curveSegments: 32,
    });
    handleGeo.translate(0, 0, -0.09);
    handleGeo.computeVertexNormals();
    disposables.push(handleGeo);

    const handleMesh = new THREE.Mesh(handleGeo, bodyMaterial);
    handleMesh.castShadow = !isSoftwareGl;
    handleMesh.receiveShadow = !isSoftwareGl;
    gunRoot.add(handleMesh);

    const baseCapShape = new THREE.Shape();
    baseCapShape.moveTo(0.33, -0.94);
    baseCapShape.lineTo(0.91, -0.84);
    baseCapShape.bezierCurveTo(0.94, -0.92, 0.87, -0.98, 0.78, -1.01);
    baseCapShape.lineTo(0.45, -1.07);
    baseCapShape.bezierCurveTo(0.35, -1.07, 0.3, -1.01, 0.33, -0.94);

    const baseCapGeo = new THREE.ExtrudeGeometry(baseCapShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.18,
      bevelSize: 0.04,
      bevelSegments: 10,
    });
    baseCapGeo.translate(0, 0, -0.1);
    disposables.push(baseCapGeo);
    const baseCapMesh = new THREE.Mesh(baseCapGeo, trimBodyMaterial);
    gunRoot.add(baseCapMesh);

    const baseSeamGeo = new THREE.CapsuleGeometry(0.008, 0.56, 4, 10);
    baseSeamGeo.rotateZ(Math.PI / 2 + 0.17);
    disposables.push(baseSeamGeo);
    [-1, 1].forEach((side) => {
      const seam = new THREE.Mesh(baseSeamGeo, seamMaterial);
      seam.position.set(0.62, -0.92, side * 0.265);
      gunRoot.add(seam);
    });

    // 6. Flat-Bottomed Rounded-D Trigger Guard + Contoured Trigger
    const guardCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.06, 0),
      new THREE.Vector3(-0.34, -0.22, 0),
      new THREE.Vector3(-0.27, -0.28, 0),
      new THREE.Vector3(0.0, -0.28, 0),
      new THREE.Vector3(0.24, -0.26, 0),
      new THREE.Vector3(0.32, -0.18, 0),
    ]);
    const guardGeo = new THREE.TubeGeometry(guardCurve, 40, 0.048, 16, false);
    disposables.push(guardGeo);
    const guardMesh = new THREE.Mesh(guardGeo, bodyMaterial);
    guardMesh.castShadow = !isSoftwareGl;
    gunRoot.add(guardMesh);

    const triggerPivot = new THREE.Group();
    triggerPivot.position.set(0.07, 0.05, 0);
    gunRoot.add(triggerPivot);

    const triggerShape = new THREE.Shape();
    triggerShape.moveTo(-0.04, 0);
    triggerShape.bezierCurveTo(-0.11, -0.08, -0.11, -0.18, -0.04, -0.24);
    triggerShape.lineTo(0.06, -0.22);
    triggerShape.bezierCurveTo(0.02, -0.13, 0.03, -0.06, 0.07, 0);
    triggerShape.closePath();

    const triggerGeo = new THREE.ExtrudeGeometry(triggerShape, {
      depth: 0.1,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 8,
    });
    triggerGeo.translate(0, 0, -0.05);
    disposables.push(triggerGeo);
    const triggerMesh = new THREE.Mesh(triggerGeo, trimBodyMaterial);
    triggerPivot.add(triggerMesh);

    // 7. "bubbly" Logo Decal ONLY on Lower Handle
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const logoTex = createHandleLogoTexture();
    logoTex.anisotropy = maxAniso;
    disposables.push(logoTex);

    const logoMaterial = new THREE.MeshBasicMaterial({
      map: logoTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposables.push(logoMaterial);

    const logoPlaneGeo = new THREE.PlaneGeometry(0.32, 0.12);
    disposables.push(logoPlaneGeo);

    [-1, 1].forEach((side) => {
      const logoMesh = new THREE.Mesh(logoPlaneGeo, logoMaterial);
      logoMesh.position.set(0.61, -0.81, side * 0.278);
      if (side < 0) {
        logoMesh.rotation.y = Math.PI;
        logoMesh.rotation.z = -0.18;
      } else {
        logoMesh.rotation.z = 0.18;
      }
      gunRoot.add(logoMesh);
    });

    // 8. Bottle Upper Mount Boss + Red Metallic Ribbed Bottle Mouth / Cap + Fluted Crystal Bottle
    const bottleGroup = new THREE.Group();
    bottleGroup.position.set(-0.62, 0.02, 0);
    gunRoot.add(bottleGroup);

    const mountBossGeo = new THREE.CylinderGeometry(0.225, 0.23, 0.14, 40);
    disposables.push(mountBossGeo);
    const mountBossMesh = new THREE.Mesh(mountBossGeo, bodyMaterial);
    mountBossMesh.position.y = 0.03;
    bottleGroup.add(mountBossMesh);

    const capBodyGeo = new THREE.CylinderGeometry(0.252, 0.256, 0.145, 48);
    disposables.push(capBodyGeo);
    const capBodyMesh = new THREE.Mesh(capBodyGeo, bottleCapMetalMaterial);
    capBodyMesh.position.y = -0.11;
    capBodyMesh.castShadow = !isSoftwareGl;
    bottleGroup.add(capBodyMesh);

    const capRimGeo = new THREE.CylinderGeometry(0.264, 0.264, 0.026, 48);
    disposables.push(capRimGeo);
    const capRimMesh = new THREE.Mesh(capRimGeo, bottleCapMetalMaterial);
    capRimMesh.position.y = -0.175;
    bottleGroup.add(capRimMesh);

    const neckCollarGeo = new THREE.TorusGeometry(0.244, 0.013, 16, 48);
    neckCollarGeo.rotateX(Math.PI / 2);
    disposables.push(neckCollarGeo);
    const neckCollarMesh = new THREE.Mesh(neckCollarGeo, bottleCapMetalMaterial);
    neckCollarMesh.position.y = -0.192;
    bottleGroup.add(neckCollarMesh);

    const capRibGeo = new THREE.BoxGeometry(0.012, 0.115, 0.014);
    disposables.push(capRibGeo);
    const CAP_RIBS = 40;
    const capRibsInstanced = new THREE.InstancedMesh(
      capRibGeo,
      bottleCapMetalMaterial,
      CAP_RIBS,
    );
    for (let i = 0; i < CAP_RIBS; i++) {
      const a = (i / CAP_RIBS) * Math.PI * 2;
      _pos.set(Math.cos(a) * 0.255, -0.105, Math.sin(a) * 0.255);
      _quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      capRibsInstanced.setMatrixAt(i, _mat4);
    }
    capRibsInstanced.instanceMatrix.needsUpdate = true;
    capRibsInstanced.computeBoundingSphere();
    bottleGroup.add(capRibsInstanced);

    const bottlePoints = [
      new THREE.Vector2(0.0, -0.92),
      new THREE.Vector2(0.22, -0.92),
      new THREE.Vector2(0.275, -0.89),
      new THREE.Vector2(0.295, -0.82),
      new THREE.Vector2(0.295, -0.27),
      new THREE.Vector2(0.275, -0.21),
      new THREE.Vector2(0.235, -0.175),
    ];
    const bottleGeo = new THREE.LatheGeometry(bottlePoints, 56);
    disposables.push(bottleGeo);
    const bottleMesh = new THREE.Mesh(bottleGeo, bottleGlassMaterial);
    bottleMesh.renderOrder = 2;
    bottleGroup.add(bottleMesh);

    const fluteGeo = new THREE.CapsuleGeometry(0.014, 0.52, 6, 12);
    disposables.push(fluteGeo);
    const FLUTE_COUNT = 20;
    const fluteInstanced = new THREE.InstancedMesh(
      fluteGeo,
      bottleGlassMaterial,
      FLUTE_COUNT,
    );
    for (let i = 0; i < FLUTE_COUNT; i++) {
      const a = (i / FLUTE_COUNT) * Math.PI * 2;
      _pos.set(Math.cos(a) * 0.296, -0.55, Math.sin(a) * 0.296);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      fluteInstanced.setMatrixAt(i, _mat4);
    }
    fluteInstanced.instanceMatrix.needsUpdate = true;
    fluteInstanced.computeBoundingSphere();
    fluteInstanced.renderOrder = 3;
    bottleGroup.add(fluteInstanced);

    const liquidGeo = new THREE.CylinderGeometry(0.258, 0.258, 0.58, 36);
    disposables.push(liquidGeo);
    const liquidMesh = new THREE.Mesh(liquidGeo, liquidMaterial);
    liquidMesh.position.y = -0.56;
    liquidMesh.renderOrder = 1;
    bottleGroup.add(liquidMesh);

    const dipTubeGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.72, 16);
    disposables.push(dipTubeGeo);
    const dipTubeMesh = new THREE.Mesh(dipTubeGeo, dipTubeMaterial);
    dipTubeMesh.position.y = -0.52;
    dipTubeMesh.renderOrder = 1;
    bottleGroup.add(dipTubeMesh);

    // 8b. Rear Metallic Strap Latch Hook + Dual USB-C Ports (USB-C / CHARGE) + LED Dot
    const rearGroup = new THREE.Group();
    gunRoot.add(rearGroup);

    // Top-rear metallic strap latch D-ring & mounting pocket
    const hookPocketGeo = new THREE.CylinderGeometry(0.046, 0.052, 0.022, 24);
    disposables.push(hookPocketGeo);
    const hookPocketMesh = new THREE.Mesh(hookPocketGeo, champagneMetalMaterial);
    hookPocketMesh.position.set(0.79, 0.635, 0);
    hookPocketMesh.rotation.z = -0.48;
    rearGroup.add(hookPocketMesh);

    const hookLoopGeo = new THREE.TorusGeometry(0.088, 0.022, 24, 48, Math.PI * 1.18);
    hookLoopGeo.computeTangents();
    disposables.push(hookLoopGeo);
    const hookLoopMesh = new THREE.Mesh(hookLoopGeo, champagneMetalMaterial);
    hookLoopMesh.position.set(0.795, 0.625, 0);
    hookLoopMesh.rotation.z = -0.56;
    hookLoopMesh.castShadow = !isSoftwareGl;
    rearGroup.add(hookLoopMesh);

    // Two stacked pill-shaped USB-C ports centered on the rear face
    const createUsbCPortUnit = (portY: number) => {
      const portUnit = new THREE.Group();
      portUnit.position.set(0.922, portY, 0);
      portUnit.rotation.y = Math.PI / 2;

      // Pill outer rim shape
      const w = 0.042;
      const r = 0.017;
      const outerShape = new THREE.Shape();
      outerShape.moveTo(-w, r);
      outerShape.lineTo(w, r);
      outerShape.absarc(w, 0, r, Math.PI / 2, -Math.PI / 2, true);
      outerShape.lineTo(-w, -r);
      outerShape.absarc(-w, 0, r, -Math.PI / 2, Math.PI / 2, true);

      const hw = 0.036;
      const hr = 0.011;
      const innerHole = new THREE.Path();
      innerHole.moveTo(-hw, hr);
      innerHole.lineTo(hw, hr);
      innerHole.absarc(hw, 0, hr, Math.PI / 2, -Math.PI / 2, true);
      innerHole.lineTo(-hw, -hr);
      innerHole.absarc(-hw, 0, hr, -Math.PI / 2, Math.PI / 2, true);
      outerShape.holes.push(innerHole);

      const bezelGeo = new THREE.ExtrudeGeometry(outerShape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.0025,
        bevelSegments: 4,
      });
      disposables.push(bezelGeo);
      const bezelMesh = new THREE.Mesh(bezelGeo, portMetalMaterial);
      portUnit.add(bezelMesh);

      // Dark recessed socket interior
      const socketShape = new THREE.Shape();
      socketShape.moveTo(-hw, hr);
      socketShape.lineTo(hw, hr);
      socketShape.absarc(hw, 0, hr, Math.PI / 2, -Math.PI / 2, true);
      socketShape.lineTo(-hw, -hr);
      socketShape.absarc(-hw, 0, hr, -Math.PI / 2, Math.PI / 2, true);
      const socketGeo = new THREE.ExtrudeGeometry(socketShape, {
        depth: 0.006,
        bevelEnabled: false,
      });
      disposables.push(socketGeo);
      const socketMesh = new THREE.Mesh(socketGeo, portSocketMaterial);
      socketMesh.position.z = 0.001;
      portUnit.add(socketMesh);

      // Internal metallic contact tongue blade
      const tongueGeo = new THREE.BoxGeometry(0.056, 0.0045, 0.008);
      disposables.push(tongueGeo);
      const tongueMesh = new THREE.Mesh(tongueGeo, portMetalMaterial);
      tongueMesh.position.set(0, 0, 0.009);
      portUnit.add(tongueMesh);

      rearGroup.add(portUnit);
    };

    createUsbCPortUnit(0.415); // Top: USB-C
    createUsbCPortUnit(0.285); // Bottom: CHARGE

    // Embossed USB-C and CHARGE labels directly beneath each port
    const rearLabelTex = createRearPortsLabelTexture();
    rearLabelTex.anisotropy = maxAniso;
    disposables.push(rearLabelTex);
    const rearLabelMat = new THREE.MeshBasicMaterial({
      map: rearLabelTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    disposables.push(rearLabelMat);
    const rearLabelGeo = new THREE.PlaneGeometry(0.24, 0.26);
    disposables.push(rearLabelGeo);
    const rearLabelMesh = new THREE.Mesh(rearLabelGeo, rearLabelMat);
    rearLabelMesh.position.set(0.931, 0.335, 0);
    rearLabelMesh.rotation.y = Math.PI / 2;
    rearGroup.add(rearLabelMesh);

    // Tiny glowing white LED dot beside the lower CHARGE port
    const ledDotGeo = new THREE.SphereGeometry(0.011, 16, 16);
    disposables.push(ledDotGeo);
    const ledDotMesh = new THREE.Mesh(ledDotGeo, chargeLedMaterial);
    ledDotMesh.position.set(0.928, 0.285, -0.095);
    rearGroup.add(ledDotMesh);

    // 9. Reduced Soft Contact Shadow
    const shadowTex = createContactShadowTexture();
    disposables.push(shadowTex);
    const shadowPlaneGeo = new THREE.PlaneGeometry(2.3, 1.15);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.32,
    });
    disposables.push(shadowPlaneGeo, shadowPlaneMat);
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.set(0.04, -1.24, 0);
    scene.add(shadowPlane);

    // 10. Iridescent Floating Soap Bubbles Pool
    const MAX_BUBBLES = 24;
    const bubbleGeo = new THREE.SphereGeometry(0.11, 24, 24);
    const bubbleMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 0.45,
      iridescence: 1.0,
      iridescenceIOR: 1.33,
      iridescenceThicknessRange: [150, 520],
      clearcoat: 1.0,
      depthWrite: false,
    });
    disposables.push(bubbleGeo, bubbleMat);
    const bubbleInstanced = new THREE.InstancedMesh(
      bubbleGeo,
      bubbleMat,
      MAX_BUBBLES,
    );
    bubbleInstanced.frustumCulled = false;
    bubbleInstanced.renderOrder = 4;
    scene.add(bubbleInstanced);

    const bubbles: FloatingBubble[] = Array.from({ length: MAX_BUBBLES }, () => ({
      active: false,
      age: 0,
      lifetime: 2.5,
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      baseScale: 0.5,
      wobblePhase: 0,
      wobbleSpeed: 2,
    }));

    const syncBubbleInstances = () => {
      for (let i = 0; i < MAX_BUBBLES; i++) {
        const b = bubbles[i];
        if (!b.active) {
          _pos.set(0, -100, 0);
          _scale.set(0.0001, 0.0001, 0.0001);
        } else {
          const progress = b.age / b.lifetime;
          const fadeOut = progress > 0.78 ? 1 - (progress - 0.78) / 0.22 : 1;
          const growIn = Math.min(1, b.age / 0.22);
          const s = Math.max(0.001, b.baseScale * growIn * fadeOut);
          _pos.copy(b.pos);
          _pos.y += Math.sin(b.age * b.wobbleSpeed + b.wobblePhase) * 0.04;
          _scale.set(
            s * (1 + Math.sin(b.age * 3.5 + b.wobblePhase) * 0.06),
            s * (1 - Math.sin(b.age * 3.5 + b.wobblePhase) * 0.05),
            s,
          );
        }
        _quat.identity();
        _mat4.compose(_pos, _quat, _scale);
        bubbleInstanced.setMatrixAt(i, _mat4);
      }
      bubbleInstanced.instanceMatrix.needsUpdate = true;
    };

    const spawnBubble = (initialOffsetAge = 0) => {
      const slot = bubbles.find((b) => !b.active);
      if (!slot) return;
      slot.active = true;
      slot.age = initialOffsetAge;
      slot.lifetime = 2.4 + Math.random() * 1.4;
      const nozzleWorld = new THREE.Vector3(-1.05, 0.34, 0).applyMatrix4(
        gunRoot.matrixWorld,
      );
      slot.pos.copy(nozzleWorld);
      slot.pos.x -= initialOffsetAge * 0.45;
      slot.pos.y += (Math.random() - 0.5) * 0.16 + initialOffsetAge * 0.16;
      slot.pos.z += (Math.random() - 0.5) * 0.2;
      slot.vel.set(
        -(0.55 + Math.random() * 0.55),
        0.15 + Math.random() * 0.26,
        (Math.random() - 0.5) * 0.26,
      );
      slot.baseScale = 0.42 + Math.random() * 0.62;
      slot.wobblePhase = Math.random() * Math.PI * 2;
      slot.wobbleSpeed = 2.0 + Math.random() * 2.0;
    };

    gunRoot.updateMatrixWorld(true);
    for (let i = 0; i < 4; i++) {
      spawnBubble(0.32 + i * 0.26);
    }
    syncBubbleInstances();

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let loopRunning = false;
    let triggerPull = 0;
    let triggerPullTarget = 0;
    let cameraResetting = false;
    let lastTime = performance.now();
    let burstQueued = 0;
    let burstTimer = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const stepScene = (dt: number): boolean => {
      let needsAnotherFrame = false;

      if (burstQueued > 0) {
        burstTimer -= dt;
        if (burstTimer <= 0) {
          spawnBubble(0);
          burstQueued -= 1;
          burstTimer = 0.065;
        }
        triggerPullTarget = 1;
        needsAnotherFrame = true;
      } else {
        triggerPullTarget = 0;
      }

      triggerPull = THREE.MathUtils.damp(triggerPull, triggerPullTarget, 12, dt);
      triggerPivot.rotation.z = -triggerPull * 0.26;
      ledRingMaterial.emissiveIntensity = 0.65 + triggerPull * 0.85;
      if (Math.abs(triggerPull - triggerPullTarget) > 0.005) {
        needsAnotherFrame = true;
      }

      let anyBubbleActive = false;
      for (let i = 0; i < MAX_BUBBLES; i++) {
        const b = bubbles[i];
        if (!b.active) continue;
        b.age += dt;
        if (b.age >= b.lifetime) {
          b.active = false;
          continue;
        }
        anyBubbleActive = true;
        b.pos.addScaledVector(b.vel, dt);
        b.vel.x *= Math.exp(-0.55 * dt);
        b.vel.y += 0.08 * dt;
      }
      if (anyBubbleActive) {
        syncBubbleInstances();
        needsAnotherFrame = true;
      }

      if (cameraResetting) {
        const alpha = 1 - Math.exp(-7 * dt);
        camera.position.lerp(defaultCamPos, alpha);
        controls.target.lerp(defaultTarget, alpha);
        if (
          camera.position.distanceTo(defaultCamPos) < 0.01 &&
          controls.target.distanceTo(defaultTarget) < 0.01
        ) {
          camera.position.copy(defaultCamPos);
          controls.target.copy(defaultTarget);
          cameraResetting = false;
        } else {
          needsAnotherFrame = true;
        }
      }

      if (controls.update()) {
        needsAnotherFrame = true;
      }

      return needsAnotherFrame;
    };

    const requestRender = () => {
      if (loopRunning) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        const more = stepScene(dt);
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (more || renderDirty) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    };

    triggerBurstFnRef.current = () => {
      burstQueued += 10;
      burstTimer = 0;
      requestRender();
    };

    resetCameraFnRef.current = () => {
      cameraResetting = true;
      requestRender();
    };

    updateGradientFnRef.current = (id: GradientThemeId) => {
      const nextGrad =
        PRODUCT_GRADIENTS.find((g) => g.id === id) || PRODUCT_GRADIENTS[0];
      topColorUniform.value.set(nextGrad.topColor);
      bottomColorUniform.value.set(nextGrad.bottomColor);
      bottleGlassMaterial.attenuationColor.set(nextGrad.bottomColor);
      if (id === 'orange-yellow') {
        chromeMuzzleMaterial.color.setHex(0xf2f5fa);
        chromeMuzzleMaterial.metalness = 0.98;
        chromeMuzzleMaterial.roughness = 0.08;
        chromeMuzzleMaterial.clearcoat = 0.92;
        chromeMuzzleMaterial.clearcoatRoughness = 0.04;
        chromeMuzzleMaterial.envMapIntensity = 1.6;

        bottleCapMetalMaterial.color.setHex(0xe4b544);
        bottleCapMetalMaterial.metalness = 0.94;
        bottleCapMetalMaterial.roughness = 0.14;
        bottleCapMetalMaterial.envMapIntensity = 1.55;
      } else {
        chromeMuzzleMaterial.color.setHex(0xfd3b40);
        chromeMuzzleMaterial.metalness = 0.84;
        chromeMuzzleMaterial.roughness = 0.16;
        chromeMuzzleMaterial.clearcoat = 0.65;
        chromeMuzzleMaterial.clearcoatRoughness = 0.1;
        chromeMuzzleMaterial.envMapIntensity = 1.4;

        bottleCapMetalMaterial.color.setHex(0xd91024);
        bottleCapMetalMaterial.metalness = 0.9;
        bottleCapMetalMaterial.roughness = 0.16;
        bottleCapMetalMaterial.envMapIntensity = 1.5;
      }
      requestRender();
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    requestRender();

    const handleControlsStart = () => {
      cameraResetting = false;
      onInteractedRef.current?.();
    };
    const handleControlsChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);

    // Raycaster for tapping directly on the 3D model to blow bubbles
    const raycaster = new THREE.Raycaster();
    let pointerDownInfo: { x: number; y: number; time: number } | null = null;
    let lastHoverCheck = 0;

    const hitTestGun = (clientX: number, clientY: number): boolean => {
      const bounds = canvasEl.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return false;
      _pointerNdc.x = ((clientX - bounds.left) / bounds.width) * 2 - 1;
      _pointerNdc.y = -((clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(_pointerNdc, camera);
      return raycaster.intersectObject(gunRoot, true).length > 0;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownInfo = {
        x: e.clientX,
        y: e.clientY,
        time: performance.now(),
      };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      if (e.buttons !== 0) return;
      canvasEl.style.cursor = hitTestGun(e.clientX, e.clientY)
        ? 'pointer'
        : 'grab';
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDownInfo) return;
      const dx = e.clientX - pointerDownInfo.x;
      const dy = e.clientY - pointerDownInfo.y;
      const elapsed = performance.now() - pointerDownInfo.time;
      pointerDownInfo = null;

      if (Math.hypot(dx, dy) < 9 && elapsed < 450) {
        if (hitTestGun(e.clientX, e.clientY)) {
          triggerBurstFnRef.current?.();
          onInteractedRef.current?.();
        }
      }
    };

    canvasEl.addEventListener('pointerdown', handlePointerDown);
    canvasEl.addEventListener('pointermove', handlePointerMove);
    canvasEl.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          const aspect = width / height;
          camera.aspect = aspect;
          camera.fov =
            aspect < 1.65 ? Math.min(42, 32 + (1.65 - aspect) * 14) : 32;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height);
          requestRender();
        }
      }
    });
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      requestRender();
    };
    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);

    return () => {
      loopRunning = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      controls.dispose();
      canvasEl.removeEventListener('pointerdown', handlePointerDown);
      canvasEl.removeEventListener('pointermove', handlePointerMove);
      canvasEl.removeEventListener('pointerup', handlePointerUp);
      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8">
        <img
          src="/assets/aistudio/bubbly-logo-should-only-be-on-the-handle-and-not-t_80dfccee.webp"
          alt="Bubbly handheld bubble dispenser"
          referrerPolicy="no-referrer"
          className="max-h-[420px] object-contain drop-shadow-xl"
        />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="w-full h-full cursor-grab active:cursor-grabbing select-none"
      aria-label="Interactive 3D Bubbly bubble gun model. Tap model to blow bubbles or drag to rotate."
    />
  );
};
