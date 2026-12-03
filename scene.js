import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createMechanicalSystems } from './mechanics.js';

const clamp01 = value => Math.min(1, Math.max(0, value));
const SERVICE_COLORS = { fuel: 0xffb34f, suspension: 0xd6fa52, engine: 0xff7657, electrical: 0x65dcff, oil: 0xffc65c, cooling: 0x62c9ff };

export function createAutoScene(canvas, callbacks = {}) {
  const state = {
    ready: false,
    scroll: 0,
    activeService: null,
    exploded: 0,
    lightMode: 'studio',
    contextLost: false,
    inView: true,
    frames: 0,
    modelMeshes: 0
  };

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (error) {
    callbacks.onError?.(error);
    return createUnavailableApi(state);
  }

  const mobileQuery = window.matchMedia('(max-width: 700px)');
  const compactQuery = window.matchMedia('(max-width: 1000px)');
  const coarseQuery = window.matchMedia('(pointer: coarse)');
  const fineQuery = window.matchMedia('(pointer: fine)');
  const canUseOrbit = () => fineQuery.matches && !coarseQuery.matches;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x080a09, 0.055);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120);
  const stage = new THREE.Group();
  stage.name = 'auto-stage';
  scene.add(stage);
  const mechanics = createMechanicalSystems();
  stage.add(mechanics.root);
  mechanics.root.visible = false;
  const explodedParts = [];
  let currentExplode = 0;
  let manualExplode = null;
  let cameraReturning = false;
  let userStageRotation = 0;
  let lastMeterValue = -1;
  const cameraBase = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const systemLightPosition = new THREE.Vector3();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileQuery.matches ? 1.25 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = !mobileQuery.matches;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const buildEnvironment = () => {
    const generator = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.045);
    room.dispose();
    generator.dispose();
    return target;
  };
  let environment = buildEnvironment();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.68;

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.rotateSpeed = 0.55;
  controls.minPolarAngle = Math.PI * 0.24;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.enabled = canUseOrbit();

  const ambient = new THREE.HemisphereLight(0xdde9df, 0x11150f, 0.65);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xf5f8ee, 2.2);
  keyLight.position.set(-3.5, 6.5, 4.5);
  keyLight.castShadow = !mobileQuery.matches;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.left = -5;
  keyLight.shadow.camera.right = 5;
  keyLight.shadow.camera.top = 5;
  keyLight.shadow.camera.bottom = -5;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 18;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xd6fa52, 2.8);
  rimLight.position.set(4, 3.5, -4);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0x9eb6c4, 0.8);
  fillLight.position.set(1, 1.8, 5);
  scene.add(fillLight);

  const systemLight = new THREE.PointLight(0xd6fa52, 0, 4.5, 2);
  scene.add(systemLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshBasicMaterial({ color: 0x080a09 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.04;
  scene.add(floor);

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.38 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = -0.035;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  const grid = new THREE.GridHelper(24, 48, 0x71804f, 0x354031);
  grid.position.y = -0.028;
  grid.material.transparent = true;
  grid.material.opacity = 0.12;
  grid.material.depthWrite = false;
  scene.add(grid);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3.8, 3.81, 96),
    new THREE.MeshBasicMaterial({ color: 0xd6fa52, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.02;
  scene.add(ring);

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x242a26,
    metalness: 0.88,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.45
  });
  const detailMaterial = new THREE.MeshStandardMaterial({ color: 0x767e78, metalness: 1, roughness: 0.3, envMapIntensity: 1.15 });
  const chassisMaterial = new THREE.MeshStandardMaterial({ color: 0x333b35, metalness: 0.72, roughness: 0.42 });
  const interiorMaterial = new THREE.MeshStandardMaterial({ color: 0x121713, metalness: 0.08, roughness: 0.82 });
  const carbonMaterial = new THREE.MeshPhysicalMaterial({ color: 0x121514, metalness: 0.62, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x26332d,
    metalness: 0.12,
    roughness: 0.08,
    transmission: 0.72,
    transparent: true,
    opacity: 0.78,
    thickness: 0.08,
    ior: 1.45,
    envMapIntensity: 1.3
  });

  const draco = new DRACOLoader();
  draco.setDecoderPath('./assets/vendor/three/draco/gltf/');
  draco.setWorkerLimit(2);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);

  let carModel = null;
  let shadowTexture = null;
  let animationRunning = false;
  const pointer = new THREE.Vector2();
  let touchDrag = null;
  const timer = new THREE.Timer();
  timer.connect(document);

  const applyResponsiveFraming = () => {
    const mobile = mobileQuery.matches;
    const width = canvas.parentElement.clientWidth || window.innerWidth;
    const height = canvas.parentElement.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = !mobile;
    keyLight.castShadow = !mobile;
    camera.aspect = width / Math.max(height, 1);
    camera.fov = mobile ? 40 : 35;
    camera.updateProjectionMatrix();
    controls.enabled = canUseOrbit();
    canvas.style.touchAction = canUseOrbit() ? 'none' : 'pan-y pinch-zoom';
    if (mobile) {
      const tallZoom = Math.max(1, 0.46 / Math.max(camera.aspect, 0.3));
      camera.position.set(8.0 * tallZoom, 3.4 * tallZoom, -9.3 * tallZoom);
      controls.target.set(0, 0.45, 0);
      stage.position.x = 0;
    } else if (compactQuery.matches) {
      camera.position.set(7.0, 2.8, -8.2);
      controls.target.set(0.1, 0.5, 0);
      stage.position.x = -0.2;
    } else {
      camera.position.set(5.6, 2.35, -6.4);
      controls.target.set(0.2, 0.5, 0);
      stage.position.x = -1.7;
    }
    cameraBase.copy(camera.position);
    cameraTarget.copy(controls.target);
    cameraReturning = false;
    controls.update();
  };

  const updateLoop = () => {
    const shouldRun = state.inView && !document.hidden && !state.contextLost;
    if (shouldRun === animationRunning) return;
    animationRunning = shouldRun;
    renderer.setAnimationLoop(shouldRun ? animate : null);
    if (shouldRun) timer.update();
  };

  const onPointerMove = event => {
    const bounds = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
    pointer.y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
  };
  const onPointerLeave = () => { pointer.set(0, 0); touchDrag = null; };
  const onRotationStart = event => {
    if (canUseOrbit()) return;
    touchDrag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, active: false };
  };
  const onRotationMove = event => {
    if (!touchDrag || event.pointerId !== touchDrag.id) return;
    const totalX = event.clientX - touchDrag.startX;
    const totalY = event.clientY - touchDrag.startY;
    if (!touchDrag.active && Math.abs(totalX) > 10 && Math.abs(totalX) > Math.abs(totalY) * 1.2) touchDrag.active = true;
    if (touchDrag.active) {
      userStageRotation += (event.clientX - touchDrag.lastX) * 0.006;
      touchDrag.lastX = event.clientX;
    }
  };
  const onRotationEnd = event => {
    if (touchDrag?.id === event.pointerId) touchDrag = null;
  };
  const onKeyDown = event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') userStageRotation -= 0.12;
    if (event.key === 'ArrowRight') userStageRotation += 0.12;
    if (event.key === 'ArrowUp') camera.position.y = Math.min(4.5, camera.position.y + 0.15);
    if (event.key === 'ArrowDown') camera.position.y = Math.max(1, camera.position.y - 0.15);
  };
  const onVisibility = () => updateLoop();
  const onWheel = () => {
    if (manualExplode !== null) manualExplode = null;
  };
  const onContextLost = event => {
    event.preventDefault();
    state.contextLost = true;
    updateLoop();
    callbacks.onError?.(new Error('WebGL context lost'));
  };
  const onContextRestored = () => {
    state.contextLost = false;
    environment.dispose();
    environment = buildEnvironment();
    scene.environment = environment.texture;
    updateLoop();
    callbacks.onReady?.(api);
  };

  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onRotationStart, { passive: true });
  canvas.addEventListener('pointermove', onRotationMove, { passive: true });
  canvas.addEventListener('pointerup', onRotationEnd, { passive: true });
  canvas.addEventListener('pointercancel', onRotationEnd, { passive: true });
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('wheel', onWheel, { passive: true });

  const resizeObserver = new ResizeObserver(applyResponsiveFraming);
  resizeObserver.observe(canvas.parentElement);
  const visibilityObserver = new IntersectionObserver(entries => {
    state.inView = entries[0]?.isIntersecting ?? true;
    updateLoop();
  }, { rootMargin: '100px' });
  visibilityObserver.observe(canvas.parentElement);

  const explodeForScroll = progress => {
    if (progress < 0.06) return 0;
    if (progress < 0.2) return THREE.MathUtils.smoothstep(progress, 0.06, 0.2) * 0.82;
    if (progress < 0.9) return 0.82 + THREE.MathUtils.smoothstep(progress, 0.2, 0.9) * 0.18;
    return 1 - THREE.MathUtils.smoothstep(progress, 0.9, 1);
  };

  const applyExplode = value => {
    bodyMaterial.opacity = 1;
    bodyMaterial.depthWrite = true;
    if (bodyMaterial.transparent) {
      bodyMaterial.transparent = false;
      bodyMaterial.needsUpdate = true;
    }
    glassMaterial.opacity = 0.78 - value * 0.18;
    explodedParts.forEach(part => {
      part.node.position.copy(part.position).addScaledVector(part.offset, value);
      part.node.userData.explode = value;
    });
  };

  function animate() {
    timer.update();
    const delta = Math.min(Math.max(timer.getDelta(), 0), 0.1);
    const elapsed = timer.getElapsed();
    const reducedTarget = state.scroll < 0.08 ? 0 : state.scroll < 0.9 ? 1 : 0;
    const targetExplode = reducedMotion.matches ? (manualExplode ?? reducedTarget) : (manualExplode ?? explodeForScroll(state.scroll));
    currentExplode = reducedMotion.matches ? targetExplode : THREE.MathUtils.damp(currentExplode, targetExplode, 5.5, delta);
    if (Math.abs(currentExplode - targetExplode) < 0.0004) currentExplode = targetExplode;
    if (Math.abs(currentExplode - state.exploded) > 0.00001) {
      state.exploded = currentExplode;
      applyExplode(currentExplode);
    }

    const mobile = mobileQuery.matches;
    const heroStageX = mobile ? 0 : compactQuery.matches ? -0.2 : -1.7;
    const stageTravel = mobile || reducedMotion.matches ? 0 : compactQuery.matches ? 2.35 : 3.1;
    const cameraMotion = reducedMotion.matches ? 0 : 1;
    stage.position.x = heroStageX + currentExplode * stageTravel;
    stage.rotation.y = userStageRotation + currentExplode * 0.28 * cameraMotion;
    desiredCamera.copy(cameraBase);
    desiredCamera.x += currentExplode * (mobile ? 1.1 : 1.05) * cameraMotion;
    desiredCamera.y += currentExplode * (mobile ? 1.8 : 2.25) * cameraMotion;
    desiredCamera.z -= currentExplode * 1.25 * cameraMotion;
    desiredTarget.copy(cameraTarget);
    desiredTarget.y += currentExplode * (mobile ? -0.9 : 0.48) * cameraMotion;
    desiredTarget.z += currentExplode * 0.55 * cameraMotion;

    if (targetExplode > 0.045) cameraReturning = true;
    if (cameraReturning) {
      controls.enabled = false;
      const cameraBlend = reducedMotion.matches ? 1 : Math.min(1, delta * 4.2);
      camera.position.lerp(desiredCamera, cameraBlend);
      controls.target.lerp(desiredTarget, cameraBlend);
      camera.lookAt(controls.target);
      if (targetExplode === 0 && currentExplode <= 0.001 && camera.position.distanceTo(desiredCamera) < 0.015 && controls.target.distanceTo(desiredTarget) < 0.01) {
        camera.position.copy(desiredCamera);
        controls.target.copy(desiredTarget);
        camera.lookAt(controls.target);
        cameraReturning = false;
      }
    } else {
      controls.enabled = canUseOrbit();
      controls.update();
    }

    if (!reducedMotion.matches) {
      rimLight.position.x += ((4 + pointer.x * 2.2) - rimLight.position.x) * Math.min(1, delta * 3);
      rimLight.position.y += ((3.5 - pointer.y * 0.8) - rimLight.position.y) * Math.min(1, delta * 3);
      ring.rotation.z = elapsed * 0.025;
    }
    rimLight.intensity = (state.lightMode === 'inspection' ? 4.2 : 2.8) + currentExplode * 0.8;
    keyLight.position.z = 4.5 - currentExplode * 3;
    mechanics.update(elapsed, delta, state.activeService, currentExplode, reducedMotion.matches);

    const activeSystem = mechanics.systems.get(state.activeService);
    if (activeSystem && currentExplode > 0.08) {
      activeSystem.getWorldPosition(systemLightPosition);
      systemLightPosition.y += 0.65;
      systemLight.position.copy(systemLightPosition);
    }
    const targetSystemLight = activeSystem && currentExplode > 0.08 ? 12 : 0;
    systemLight.intensity = reducedMotion.matches ? targetSystemLight : THREE.MathUtils.damp(systemLight.intensity, targetSystemLight, 6, delta);

    const meterValue = Math.round(currentExplode * 100);
    if (meterValue !== lastMeterValue) {
      lastMeterValue = meterValue;
      callbacks.onExplode?.(meterValue);
    }
    renderer.render(scene, camera);
    state.frames += 1;
  }

  const loadModel = async () => {
    try {
      callbacks.onProgress?.(4);
      const texturePromise = new THREE.TextureLoader().loadAsync('./assets/models/ferrari_ao.png');
      const gltf = await loader.loadAsync('./assets/models/ferrari.glb', event => {
        const progress = event.total ? (event.loaded / event.total) * 82 : Math.min(78, event.loaded / 21000);
        callbacks.onProgress?.(Math.min(86, 6 + progress));
      });
      carModel = gltf.scene.children[0] || gltf.scene;
      carModel.name = 'ferrari';
      const bounds = new THREE.Box3().setFromObject(carModel);
      carModel.position.y -= bounds.min.y;
      stage.add(carModel);

      const registerPart = (name, offset) => {
        const node = carModel.getObjectByName(name);
        if (!node) return;
        explodedParts.push({ node, position: node.position.clone(), offset: new THREE.Vector3(...offset) });
        node.userData.explode = 0;
      };
      registerPart('body', [0, 1.55, 2.2]);
      registerPart('glass', [0, 1.95, 2.1]);
      registerPart('trim', [0, 1.15, 2.0]);
      registerPart('carbon_fibre_trim', [0, 1.1, 2.0]);
      registerPart('yellow_trim', [0, 1.45, 2.1]);
      ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].forEach(name => {
        const wheel = carModel.getObjectByName(name);
        if (!wheel) return;
        registerPart(name, [Math.sign(wheel.position.x) * 0.9, 0.12, 0]);
      });
      state.explodedParts = explodedParts.length;
      state.systemCount = mechanics.systems.size;
      applyExplode(0);

      carModel.traverse(node => {
        if (!node.isMesh) return;
        if (['plastic_gray', 'metal', 'interior_light'].includes(node.name)) node.material = chassisMaterial;
        if (['leather', 'carpet', 'interior_dark'].includes(node.name)) node.material = interiorMaterial;
        if (['carbon_fibre_trim', 'carbon fibre', 'steering_carbon'].includes(node.name)) node.material = carbonMaterial;
        node.castShadow = node.name === 'body' && !mobileQuery.matches;
        node.receiveShadow = true;
        state.modelMeshes += 1;
      });
      const body = carModel.getObjectByName('body');
      if (body) body.material = bodyMaterial;
      ['rim_fl', 'rim_fr', 'rim_rr', 'rim_rl', 'trim'].forEach(name => {
        const part = carModel.getObjectByName(name);
        if (part) part.material = detailMaterial;
      });
      const glass = carModel.getObjectByName('glass');
      if (glass) glass.material = glassMaterial;

      shadowTexture = await texturePromise;
      shadowTexture.colorSpace = THREE.SRGBColorSpace;
      const aoShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.62, 5.2),
        new THREE.MeshBasicMaterial({ map: shadowTexture, blending: THREE.MultiplyBlending, toneMapped: false, transparent: true, premultipliedAlpha: true, depthWrite: false })
      );
      aoShadow.name = 'contact-ao';
      aoShadow.rotation.x = -Math.PI / 2;
      aoShadow.position.y = 0.012;
      aoShadow.renderOrder = 2;
      carModel.add(aoShadow);

      callbacks.onProgress?.(94);
      applyResponsiveFraming();
      renderer.render(scene, camera);
      state.ready = true;
      callbacks.onProgress?.(100);
      callbacks.onReady?.(api);
      updateLoop();
    } catch (error) {
      console.error('3D scene could not be initialized:', error);
      callbacks.onError?.(error);
      renderer.setAnimationLoop(null);
    }
  };

  const dispose = () => {
    renderer.setAnimationLoop(null);
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    timer.dispose();
    controls.dispose();
    draco.dispose();
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('pointerdown', onRotationStart);
    canvas.removeEventListener('pointermove', onRotationMove);
    canvas.removeEventListener('pointerup', onRotationEnd);
    canvas.removeEventListener('pointercancel', onRotationEnd);
    canvas.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('wheel', onWheel);
    scene.traverse(node => {
      if (!node.isMesh) return;
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.forEach(material => material?.dispose());
    });
    shadowTexture?.dispose();
    environment.dispose();
    renderer.dispose();
  };

  const api = {
    setScroll(progress) { state.scroll = clamp01(progress); manualExplode = null; },
    setService(id) {
      state.activeService = mechanics.systems.has(id) ? id : null;
      mechanics.setActive(state.activeService);
      if (state.activeService) systemLight.color.set(SERVICE_COLORS[state.activeService]);
    },
    setExploded(value) { manualExplode = clamp01(value); },
    setLightMode(mode) {
      state.lightMode = mode === 'inspection' ? 'inspection' : 'studio';
      renderer.toneMappingExposure = state.lightMode === 'inspection' ? 1.42 : 0.9;
      rimLight.intensity = state.lightMode === 'inspection' ? 4.2 : 2.8;
      ambient.intensity = state.lightMode === 'inspection' ? 1.8 : 0.65;
    },
    inspectPoint(clientX, clientY) {
      const bounds = canvas.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((clientX - bounds.left) / bounds.width) * 2 - 1,
        -((clientY - bounds.top) / bounds.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObject(stage, true).slice(0, 8).map(hit => ({
        name: hit.object.name || hit.object.type,
        parent: hit.object.parent?.name || hit.object.parent?.type,
        color: hit.object.material?.color?.getHexString(),
        opacity: hit.object.material?.opacity,
        point: hit.point.toArray(),
        system: hit.object.parent?.userData.systemId || null
      }));
    },
    getState() {
      return {
        ...state,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        camera: camera.position.toArray(),
        target: controls.target.toArray(),
        stageRotation: stage.rotation.y,
        running: animationRunning,
        partProgress: explodedParts[0]?.node.userData.explode || 0,
        assembledError: explodedParts.reduce((max, part) => Math.max(max, part.node.position.distanceTo(part.position)), 0),
        mechanicalMotion: mechanics.getMotion()
      };
    },
    dispose
  };

  applyResponsiveFraming();
  loadModel();
  return api;
}

function createUnavailableApi(state) {
  return {
    setScroll(progress) { state.scroll = clamp01(progress); },
    setService(id) { state.activeService = id; },
    setExploded(value) { state.exploded = clamp01(value); },
    setLightMode(mode) { state.lightMode = mode; },
    getState() { return { ...state, running: false }; },
    dispose() {}
  };
}
