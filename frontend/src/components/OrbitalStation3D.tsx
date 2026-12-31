import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export interface OrbitalStation3DProps {
  isDark: boolean;
  coreTemp: number;
  oxygenKpa: number;
  hullIntegrity: number;
  rotationRpm?: number;
  trust: number;
  panic: number;
  activeChannel: string;
  isTransmitting: boolean;
  orbitalAlignment: number;
  onSelectModule?: (moduleId: string) => void;
}

type ViewMode = 'CUTAWAY' | 'THERMAL' | 'RADAR';

function createSolarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0c1f3a';
  ctx.fillRect(0, 0, 256, 256);

  // Photovoltaic cell grid
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 256; i += 32) {
    ctx.globalAlpha = i % 64 === 0 ? 0.85 : 0.35;
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }
  // Gold busbars
  ctx.globalAlpha = 0.7;
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

function createHullTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8da6c4';
  ctx.fillRect(0, 0, 512, 256);

  // Metallic armor plating seams
  ctx.strokeStyle = '#334a66';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Illuminated habitat cabin windows band
  ctx.fillStyle = '#67e8f9';
  for (let x = 14; x < 512; x += 32) {
    ctx.fillRect(x, 118, 12, 10);
    ctx.fillRect(x, 134, 12, 6);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  return tex;
}

export const OrbitalStation3D: React.FC<OrbitalStation3DProps> = ({
  isDark,
  coreTemp,
  oxygenKpa,
  hullIntegrity,
  rotationRpm = 1.4,
  trust,
  panic,
  activeChannel,
  isTransmitting,
  orbitalAlignment,
  onSelectModule,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('CUTAWAY');
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [hoveredModule, setHoveredModule] = useState<string | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraPresetRef = useRef<((preset: 'ISO' | 'TOP' | 'SIDE') => void) | null>(null);

  const stateRef = useRef({
    isDark,
    viewMode,
    autoOrbit,
    coreTemp,
    panic,
    rotationRpm,
    isTransmitting,
  });

  useEffect(() => {
    stateRef.current = {
      isDark,
      viewMode,
      autoOrbit,
      coreTemp,
      panic,
      rotationRpm,
      isTransmitting,
    };
  }, [isDark, viewMode, autoOrbit, coreTemp, panic, rotationRpm, isTransmitting]);

  const isCritical = panic >= 65 || coreTemp >= 5200 || hullIntegrity < 85;
  const coreStatusLabel = isCritical ? 'ELEVATED' : 'STABLE';
  const pressureLabel = oxygenKpa >= 98 && oxygenKpa <= 104 ? 'PRESSURE NORMAL' : 'PRESSURE DRIFT';

  const handleModuleClick = (id: string) => {
    setHoveredModule(id);
    onSelectModule?.(id);
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 250);
    camera.position.set(0, 8.4, 16.5);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Post-processing Bloom for realistic plasma core, thrusters, and nav beacons
    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.55, 0.45, 0.72);
    composer.addPass(bloomPass);

    // Full 360-degree OrbitControls (rotate everywhere, zoom, pan)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.minDistance = 5.5;
    controls.maxDistance = 22;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;

    cameraPresetRef.current = (preset: 'ISO' | 'TOP' | 'SIDE') => {
      if (preset === 'TOP') {
        camera.position.set(0, 17.8, 0.8);
      } else if (preset === 'SIDE') {
        camera.position.set(17.4, 1.8, 0.2);
      } else {
        camera.position.set(0, 8.4, 16.5);
      }
      controls.target.set(0, 0, 0);
      controls.update();
    };

    // Cinematic 3-Point Space Lighting
    const ambientLight = new THREE.AmbientLight(0x93c5fd, 1.15);
    scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xf0f9ff, 2.5);
    sunLight.position.set(10, 14, 10);
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.8);
    rimLight.position.set(-10, -4, -8);
    scene.add(rimLight);

    const coreLight = new THREE.PointLight(0xf43f5e, 5.2, 14);
    coreLight.position.set(0, 0.2, 0);
    scene.add(coreLight);

    // Deep-Space Starfield (600 stars)
    const starCount = 600;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 80;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 50;
      starPos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.09,
      transparent: true,
      opacity: 0.72,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Equatorial Radar Reticle + Laser Sweep Beam
    const radarGroup = new THREE.Group();
    radarGroup.position.y = -0.95;
    scene.add(radarGroup);

    const reticleMats: THREE.LineBasicMaterial[] = [];
    [3.8, 5.1, 6.2].forEach((r, idx) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 128; i++) {
        const a = (i / 128) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      const mat = new THREE.LineBasicMaterial({
        color: idx === 1 ? 0x38bdf8 : 0x0ea5e9,
        transparent: true,
        opacity: idx === 1 ? 0.36 : 0.2,
      });
      reticleMats.push(mat);
      radarGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
    });

    const sweepMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sweepMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 6.15, 36, 1, 0, Math.PI / 5),
      sweepMat
    );
    sweepMesh.rotation.x = -Math.PI / 2;
    radarGroup.add(sweepMesh);

    // Procedural PBR Textures
    const hullTex = createHullTexture();
    const solarTex = createSolarTexture();

    const hullMat = new THREE.MeshStandardMaterial({
      map: hullTex,
      color: 0xc8daf0,
      metalness: 0.78,
      roughness: 0.26,
    });
    const hullDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1e3552,
      metalness: 0.85,
      roughness: 0.24,
    });
    const solarMat = new THREE.MeshStandardMaterial({
      map: solarTex,
      emissiveMap: solarTex,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.55,
      metalness: 0.65,
      roughness: 0.2,
    });

    // Main Station Root Assembly
    const stationGroup = new THREE.Group();
    scene.add(stationGroup);

    const clickableMeshes: THREE.Object3D[] = [];
    const tagModule = (obj: THREE.Object3D, id: string) => {
      obj.userData.moduleId = id;
      clickableMeshes.push(obj);
    };

    // 1. Central Fusion Reactor + Transparent Containment + 3-Axis Magnetic Rings
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.8,
      roughness: 0.1,
    });
    const coreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.58, 32, 32), coreMat);
    tagModule(coreMesh, 'REACTOR_CORE');
    stationGroup.add(coreMesh);

    const coreGlass = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.84, 2),
      new THREE.MeshPhysicalMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.22,
        roughness: 0.08,
        metalness: 0.1,
        wireframe: false,
      })
    );
    stationGroup.add(coreGlass);

    const magRingMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
      metalness: 0.9,
      roughness: 0.15,
    });
    const magRing1 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.045, 16, 72), magRingMat);
    const magRing2 = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.045, 16, 72), magRingMat);
    const magRing3 = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.03, 12, 72), magRingMat);
    magRing2.rotation.x = Math.PI / 2;
    magRing3.rotation.y = Math.PI / 3;
    stationGroup.add(magRing1, magRing2, magRing3);

    // Central Hub Cylinder + Lower Reactor Vent + Upper Rotating Radar Dish
    const hubBase = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.42, 0.72, 32), hullDarkMat);
    hubBase.position.y = -0.42;
    tagModule(hubBase, 'REACTOR_CORE');
    stationGroup.add(hubBase);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 1.65, 16), hullMat);
    mast.position.y = 1.3;
    stationGroup.add(mast);

    const dishGroup = new THREE.Group();
    dishGroup.position.y = 1.98;
    const dishBowl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.12, 0.28, 32, 1, true),
      hullMat
    );
    const dishFeed = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9 })
    );
    dishFeed.position.y = 0.22;
    dishGroup.add(dishBowl, dishFeed);
    stationGroup.add(dishGroup);

    // 2. Main Habitat Torus + 24 Truss Ribs + 8 Pressurized Modules
    const habitatRing = new THREE.Group();
    stationGroup.add(habitatRing);

    const mainTorus = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.34, 28, 96), hullMat);
    mainTorus.rotation.x = Math.PI / 2;
    tagModule(mainTorus, 'HABITAT_RING');
    habitatRing.add(mainTorus);

    // Inner glowing power conduit ring
    const conduitRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.92, 0.045, 12, 96),
      magRingMat
    );
    conduitRing.rotation.x = Math.PI / 2;
    habitatRing.add(conduitRing);

    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.032, 8, 20), hullDarkMat);
      rib.position.set(Math.cos(a) * 3.35, 0, Math.sin(a) * 3.35);
      rib.rotation.y = -a;
      habitatRing.add(rib);
    }

    // 3. Four Radial Spokes + Thruster Pods + Dual Solar Wings + Plasma Particle Plumes
    const plumeMeshes: THREE.Mesh[] = [];
    const solarWings: THREE.Mesh[] = [];
    const exhaustSystems: { points: THREE.Points; velocities: Float32Array }[] = [];

    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2 + Math.PI / 4;
      const armGroup = new THREE.Group();
      armGroup.rotation.y = angle;
      stationGroup.add(armGroup);

      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 4.4, 16), hullMat);
      spoke.rotation.z = Math.PI / 2;
      spoke.position.x = 2.45;
      armGroup.add(spoke);

      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.4, 1.4, 24), hullDarkMat);
      pod.rotation.z = Math.PI / 2;
      pod.position.x = 4.65;
      tagModule(pod, i === 0 ? 'HABITAT_03' : `THRUSTER_0${i + 1}`);
      armGroup.add(pod);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.3, 20), hullMat);
      collar.rotation.z = Math.PI / 2;
      collar.position.x = 5.42;
      armGroup.add(collar);

      const isCrimson = i === 1 || i === 3;
      const plume = new THREE.Mesh(
        new THREE.ConeGeometry(0.26, 1.45, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: isCrimson ? 0xf43f5e : 0x38bdf8,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      plume.rotation.z = -Math.PI / 2;
      plume.position.x = 6.22;
      plumeMeshes.push(plume);
      armGroup.add(plume);

      // Live Plasma Exhaust Spark Particles (40 per thruster)
      const pCount = 40;
      const pPos = new Float32Array(pCount * 3);
      const pVel = new Float32Array(pCount);
      for (let p = 0; p < pCount; p++) {
        pPos[p * 3] = 5.6 + Math.random() * 2.1;
        pPos[p * 3 + 1] = (Math.random() - 0.5) * 0.28;
        pPos[p * 3 + 2] = (Math.random() - 0.5) * 0.28;
        pVel[p] = 0.04 + Math.random() * 0.05;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      const pPoints = new THREE.Points(
        pGeo,
        new THREE.PointsMaterial({
          color: isCrimson ? 0xfda4af : 0x67e8f9,
          size: 0.08,
          transparent: true,
          opacity: 0.85,
        })
      );
      exhaustSystems.push({ points: pPoints, velocities: pVel });
      armGroup.add(pPoints);

      // Dual Solar Wings
      const wingGeo = new THREE.BoxGeometry(1.05, 0.035, 2.05);
      const wingL = new THREE.Mesh(wingGeo, solarMat);
      wingL.position.set(4.18, 0.1, 1.32);
      wingL.rotation.x = 0.22;
      const wingR = new THREE.Mesh(wingGeo, solarMat);
      wingR.position.set(4.18, 0.1, -1.32);
      wingR.rotation.x = -0.22;
      tagModule(wingL, 'SOLAR_ARRAY');
      tagModule(wingR, 'SOLAR_ARRAY');
      solarWings.push(wingL, wingR);
      armGroup.add(wingL, wingR);
    }

    // 4. Three Orbiting Relay Satellites
    const satellites: { group: THREE.Group; radius: number; speed: number; tilt: number; phase: number }[] = [];
    for (let s = 0; s < 3; s++) {
      const satGroup = new THREE.Group();
      const satCore = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.16, 0),
        new THREE.MeshStandardMaterial({
          color: s === 2 ? 0xf43f5e : 0x67e8f9,
          emissive: s === 2 ? 0xf43f5e : 0x38bdf8,
          emissiveIntensity: 2.0,
        })
      );
      const satWing = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.15), solarMat);
      satGroup.add(satCore, satWing);
      scene.add(satGroup);
      satellites.push({
        group: satGroup,
        radius: 5.0 + s * 0.65,
        speed: 0.48 + s * 0.2,
        tilt: (s - 1) * 0.42,
        phase: s * 2.1,
      });
    }

    // Raycaster for clicking any 3D module
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 6) return; // Was a drag, not a click
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.moduleId) {
        handleModuleClick(String(hits[0].object.userData.moduleId));
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize Observer
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, entry.contentRect.width);
        const h = Math.max(220, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
      }
    });
    ro.observe(container);

    // 60fps Animation Loop
    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const {
        isDark: dark,
        viewMode: mode,
        autoOrbit: orbit,
        coreTemp: temp,
        panic: pnc,
        rotationRpm: rpm,
        isTransmitting: tx,
      } = stateRef.current;

      if (orbit) {
        const rotSpeed = Math.max(0.14, (rpm / 1.4) * 0.22);
        stationGroup.rotation.y += rotSpeed * 0.016;
      }
      stationGroup.position.y = Math.sin(t * 1.1) * 0.14;

      // Sub-assemblies live motion
      magRing1.rotation.x = t * 1.5;
      magRing1.rotation.y = t * 0.9;
      magRing2.rotation.z = -t * 1.7;
      magRing3.rotation.x = -t * 1.1;
      coreGlass.rotation.y = -t * 0.6;
      dishGroup.rotation.y = t * 0.85;

      const pulse = 1 + Math.sin(t * (tx ? 8.2 : 3.8)) * (tx ? 0.14 : 0.07);
      coreMesh.scale.setScalar(pulse);
      coreMat.emissiveIntensity = (pnc >= 60 || temp >= 5200 ? 3.8 : 2.6) + Math.sin(t * 5) * 0.5;
      coreLight.intensity = 4.2 + Math.sin(t * 5) * 1.1;

      plumeMeshes.forEach((plume, idx) => {
        plume.scale.set(1, 0.85 + Math.sin(t * 20 + idx * 1.5) * 0.24, 1);
      });

      // Animate exhaust plasma spark particles
      exhaustSystems.forEach(({ points, velocities }) => {
        const pos = points.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < velocities.length; i++) {
          let x = pos.getX(i) + velocities[i];
          if (x > 7.9) x = 5.55;
          pos.setX(i, x);
        }
        pos.needsUpdate = true;
      });

      solarWings.forEach((w, idx) => {
        w.rotation.x = (idx % 2 === 0 ? 0.22 : -0.22) + Math.sin(t * 0.7 + idx) * 0.05;
      });

      sweepMesh.rotation.z = -t * (mode === 'RADAR' ? 1.6 : 0.55);
      stars.rotation.y = t * 0.015;

      satellites.forEach((sat) => {
        const a = t * sat.speed + sat.phase;
        sat.group.position.set(
          Math.cos(a) * sat.radius,
          Math.sin(a * 1.25) * sat.tilt * 2.1 + 0.55,
          Math.sin(a) * sat.radius
        );
        sat.group.rotation.y = -a;
      });

      // Dynamic Mode + Light/Dark Styling
      if (mode === 'RADAR') {
        hullMat.wireframe = true;
        hullDarkMat.wireframe = true;
        solarMat.wireframe = true;
        hullMat.color.setHex(dark ? 0x38bdf8 : 0x1d4ed8);
        hullDarkMat.color.setHex(dark ? 0x0ea5e9 : 0x1e40af);
        sweepMat.opacity = dark ? 0.28 : 0.22;
      } else if (mode === 'THERMAL') {
        hullMat.wireframe = false;
        hullDarkMat.wireframe = false;
        solarMat.wireframe = false;
        hullMat.color.setHex(0xfb923c);
        hullDarkMat.color.setHex(0xbe123c);
        solarMat.emissive.setHex(0xf43f5e);
        sweepMat.opacity = 0.14;
      } else {
        hullMat.wireframe = false;
        hullDarkMat.wireframe = false;
        solarMat.wireframe = false;
        hullMat.color.setHex(dark ? 0xc8daf0 : 0x94a3b8);
        hullDarkMat.color.setHex(dark ? 0x1e3552 : 0x1e293b);
        solarMat.emissive.setHex(dark ? 0x0ea5e9 : 0x1d4ed8);
        solarMat.emissiveIntensity = dark ? 0.55 : 0.25;
        sweepMat.opacity = dark ? 0.13 : 0.14;
      }

      // Studio lighting & crisp non-washed colors in Light mode
      ambientLight.intensity = dark ? 1.15 : 1.85;
      sunLight.intensity = dark ? 2.5 : 2.1;
      rimLight.color.setHex(dark ? 0x38bdf8 : 0x2563eb);
      rimLight.intensity = dark ? 1.8 : 1.1;
      magRingMat.color.setHex(dark ? 0x67e8f9 : 0x1d4ed8);
      magRingMat.emissive.setHex(dark ? 0x38bdf8 : 0x2563eb);
      magRingMat.emissiveIntensity = dark ? 1.8 : 0.45;
      coreGlass.visible = dark;
      starMat.color.setHex(dark ? 0xbae6fd : 0x3b82f6);
      starMat.opacity = dark ? 0.72 : 0.22;
      reticleMats.forEach((m) => {
        m.color.setHex(dark ? 0x38bdf8 : 0x1d4ed8);
        m.opacity = dark ? 0.34 : 0.42;
      });
      sweepMat.color.setHex(dark ? 0x38bdf8 : 0x1d4ed8);

      controls.update();
      if (dark) {
        bloomPass.strength = mode === 'THERMAL' ? 0.72 : mode === 'RADAR' ? 0.65 : 0.52;
        composer.render();
      } else {
        // Direct crisp PBR render in Light mode (no hazy bloom washout on white canvas)
        renderer.render(scene, camera);
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      composer.dispose();
      hullTex.dispose();
      solarTex.dispose();
      renderer.dispose();
    };
  }, []);

  const calloutClass = `pointer-events-auto cursor-pointer rounded-md border px-2 py-1 backdrop-blur-md transition-all ${
    isDark
      ? 'border-cyan-500/35 bg-[#081427]/80 text-slate-200 hover:border-cyan-400'
      : 'border-blue-700/30 bg-white/90 text-slate-900 shadow-sm hover:border-blue-700'
  }`;

  return (
    <div
      className={`relative flex h-full min-h-[360px] flex-col justify-between overflow-hidden rounded-xl border ${
        isDark
          ? 'border-cyan-500/25 bg-[#0B172B] shadow-[0_0_32px_rgba(6,18,38,0.65)]'
          : 'border-slate-200 bg-white shadow-sm'
      }`}
    >
      {/* Top HUD Header */}
      <div
        className={`relative z-10 flex flex-wrap items-center justify-between gap-1.5 border-b px-3 py-1.5 ${
          isDark ? 'border-cyan-500/20 bg-[#081222]/85' : 'border-slate-200 bg-slate-50/90'
        }`}
      >
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isTransmitting
                ? 'animate-ping bg-rose-500'
                : isDark
                  ? 'bg-cyan-400 shadow-[0_0_8px_#38BDF8]'
                  : 'bg-blue-600'
            }`}
          />
          <span className="font-mono text-[11px] font-bold tracking-[0.13em] uppercase">
            ORBITAL TELEMETRY &amp; REACTOR CORE
          </span>
        </div>

        {/* Mode + 360° Camera Controls */}
        <div className="flex flex-wrap items-center gap-1">
          {(['CUTAWAY', 'THERMAL', 'RADAR'] as ViewMode[]).map((mode) => {
            const active = viewMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded border px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-wider transition-all ${
                  active
                    ? isDark
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-blue-700 bg-blue-700 text-white'
                    : isDark
                      ? 'border-slate-700/80 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                      : 'border-slate-300 bg-white text-slate-600 hover:text-blue-700'
                }`}
              >
                {mode}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAutoOrbit((o) => !o)}
            className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
              autoOrbit
                ? isDark
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-600 bg-emerald-50 text-emerald-800'
                : isDark
                  ? 'border-slate-700 bg-slate-900/60 text-slate-400'
                  : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            {autoOrbit ? 'ORBIT ON' : 'ORBIT OFF'}
          </button>
          {(['ISO', 'TOP', 'SIDE'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => cameraPresetRef.current?.(preset)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                isDark
                  ? 'border-slate-700 bg-slate-900/60 text-slate-300 hover:border-cyan-400'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-blue-600'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {/* True 360° Interactive Three.js WebGL + Bloom Viewport */}
      <div className="relative flex-1 min-h-[300px] w-full overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isDark
              ? 'radial-gradient(circle at 50% 50%, rgba(14, 165, 233, 0.14) 0%, rgba(11, 23, 43, 0) 68%)'
              : 'radial-gradient(circle at 50% 50%, rgba(29, 78, 216, 0.08) 0%, rgba(255, 255, 255, 0) 68%)',
          }}
        />
        <div ref={mountRef} className="h-full min-h-[300px] w-full cursor-grab active:cursor-grabbing" />

        {/* Compact Non-Overlapping Corner HUD Callouts */}
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => handleModuleClick('REACTOR_CORE')}
              className={calloutClass}
            >
              <div className="font-mono text-[8.5px] text-slate-400">CORE TEMP:</div>
              <div
                className={`font-mono text-[10.5px] font-bold ${
                  isCritical ? (isDark ? 'text-rose-400' : 'text-rose-700') : ''
                }`}
              >
                {coreTemp.toLocaleString()}K [{coreStatusLabel}]
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleModuleClick('HABITAT_03')}
              className={`${calloutClass} text-right`}
            >
              <div className="font-mono text-[8.5px] text-slate-400">HABITAT MODULE 03:</div>
              <div className="font-mono text-[10.5px] font-bold">{pressureLabel}</div>
            </button>
          </div>

          <div className="flex items-end justify-between gap-2">
            <button
              type="button"
              onClick={() => handleModuleClick('ROTATION_GYRO')}
              className={calloutClass}
            >
              <div className="font-mono text-[8.5px] text-slate-400">ROTATION:</div>
              <div className="font-mono text-[10.5px] font-bold">{rotationRpm.toFixed(1)} RPM</div>
            </button>

            <button
              type="button"
              onClick={() => handleModuleClick('SECTOR_CHRONOS9')}
              className={`${calloutClass} text-right`}
            >
              <div className="font-mono text-[8.5px] text-slate-400">SECTOR:</div>
              <div className="font-mono text-[10.5px] font-bold">CHRONOS-9</div>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Compact Live Telemetry Footer Strip */}
      <div
        className={`relative z-10 flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-1.5 font-mono text-[10px] ${
          isDark
            ? 'border-cyan-500/20 bg-[#081222]/90 text-slate-400'
            : 'border-slate-200 bg-slate-50/90 text-slate-600'
        }`}
      >
        <div className="flex items-center gap-3">
          <span>
            ALIGNMENT:{' '}
            <strong className={isDark ? 'text-cyan-300' : 'text-blue-700'}>
              {orbitalAlignment.toFixed(1)}%
            </strong>
          </span>
          <span>
            LINK:{' '}
            <strong className={isDark ? 'text-slate-200' : 'text-slate-900'}>
              {activeChannel}
            </strong>
          </span>
          {hoveredModule && (
            <span className={isDark ? 'text-cyan-400' : 'text-blue-700'}>
              FOCUS: {hoveredModule}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <span>
            TRUST:{' '}
            <strong className={isDark ? 'text-cyan-300' : 'text-blue-700'}>{trust}%</strong>
          </span>
          <span>
            PANIC:{' '}
            <strong className={isDark ? 'text-rose-400' : 'text-rose-700'}>{panic}%</strong>
          </span>
        </div>
      </div>
    </div>
  );
};

export default OrbitalStation3D;
