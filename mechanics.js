import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ACCENTS = {
  fuel: 0xffb34f,
  suspension: 0xd6fa52,
  engine: 0xff7657,
  electrical: 0x65dcff,
  oil: 0xffc65c,
  cooling: 0x62c9ff
};

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const ACCENT_COLORS = Object.fromEntries(Object.entries(ACCENTS).map(([id, color]) => [id, new THREE.Color(color)]));

function mergeStaticMeshes(group) {
  group.children.filter(child => child.isGroup).forEach(mergeStaticMeshes);
  const buckets = new Map();
  group.children.forEach(child => {
    if (!child.isMesh || child.isInstancedMesh || child.userData.dynamic) return;
    const list = buckets.get(child.material) || [];
    list.push(child);
    buckets.set(child.material, list);
  });
  buckets.forEach((meshes, material) => {
    if (meshes.length < 2) return;
    const geometries = meshes.map(mesh => {
      mesh.updateMatrix();
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      geometry.applyMatrix4(mesh.matrix);
      return geometry;
    });
    const geometry = mergeGeometries(geometries, false);
    geometries.forEach(item => item.dispose());
    if (!geometry) return;
    meshes.forEach(mesh => {
      group.remove(mesh);
      mesh.geometry.dispose();
    });
    const merged = new THREE.Mesh(geometry, material);
    merged.receiveShadow = true;
    group.add(merged);
  });
}

function addMesh(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function box(parent, size, position, material, rotation = [0, 0, 0]) {
  return addMesh(parent, new THREE.BoxGeometry(...size), material, position, rotation);
}

function cylinder(parent, radius, length, position, material, axis = 'y', segments = 20) {
  const rotation = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  return addMesh(parent, new THREE.CylinderGeometry(radius, radius, length, segments), material, position, rotation);
}

function rod(parent, start, end, radius, material) {
  const direction = end.clone().sub(start);
  const mesh = addMesh(parent, new THREE.CylinderGeometry(radius, radius, direction.length(), 12), material);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), direction.normalize());
  return mesh;
}

function tube(parent, points, radius, material, segments = 36) {
  const curve = new THREE.CatmullRomCurve3(points);
  const mesh = addMesh(parent, new THREE.TubeGeometry(curve, segments, radius, 8, false), material);
  return { mesh, curve };
}

function gearGeometry(teeth, radius, depth) {
  const shape = new THREE.Shape();
  const count = teeth * 4;
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const r = index % 4 === 0 || index % 4 === 3 ? radius * 0.83 : radius;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.3, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.006, bevelThickness: 0.006 });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

function spring(parent, position, material) {
  const points = [];
  for (let index = 0; index <= 72; index += 1) {
    const t = index / 72;
    const angle = t * Math.PI * 12;
    points.push(v(Math.cos(angle) * 0.085, t * 0.38 - 0.19, Math.sin(angle) * 0.085));
  }
  const result = tube(parent, points, 0.014, material, 72);
  result.mesh.position.set(...position);
  return result.mesh;
}

function createEngine(materials) {
  const group = new THREE.Group();
  group.position.set(0, 0.5, 1.04);
  box(group, [0.72, 0.34, 1.12], [0, 0, 0], materials.darkMetal);
  box(group, [0.18, 0.17, 1.08], [-0.42, 0.24, 0], materials.aluminum, [0, 0, -0.12]);
  box(group, [0.18, 0.17, 1.08], [0.42, 0.24, 0], materials.aluminum, [0, 0, 0.12]);
  box(group, [0.24, 0.16, 0.82], [0, 0.43, 0], materials.darkMetal);
  box(group, [0.07, 0.02, 0.72], [0, 0.52, 0], materials.accent);

  const pistons = [];
  const rods = [];
  const cylinders = [];
  [-0.45, -0.15, 0.15, 0.45].forEach((z, row) => {
    [-1, 1].forEach((side, bank) => {
      const x = side * 0.22;
      const sleeve = addMesh(group, new THREE.CylinderGeometry(0.105, 0.105, 0.3, 24, 1, true), materials.sleeve, [x, 0.21, z]);
      cylinders.push(sleeve);
      addMesh(group, new THREE.TorusGeometry(0.105, 0.008, 6, 24), materials.sleeve, [x, 0.36, z], [Math.PI / 2, 0, 0]);
      const piston = cylinder(group, 0.088, 0.12, [x, 0.16, z], materials.piston, 'y', 24);
      const pistonRing = addMesh(group, new THREE.TorusGeometry(0.089, 0.008, 6, 24), materials.darkMetal, [x, 0.205, z], [Math.PI / 2, 0, 0]);
      const connectingRod = box(group, [0.035, 0.26, 0.045], [x, 0.01, z], materials.titanium);
      pistons.push({ mesh: piston, ring: pistonRing, baseY: 0.16, phase: row * Math.PI * 0.5 + bank * Math.PI });
      rods.push({ mesh: connectingRod, phase: row * Math.PI * 0.5 + bank * Math.PI });
    });
  });

  const crank = cylinder(group, 0.055, 1.16, [0, -0.16, 0], materials.titanium, 'z', 24);
  for (let index = 0; index < 5; index += 1) cylinder(group, 0.09, 0.055, [0, -0.16, -0.46 + index * 0.23], materials.aluminum, 'z', 20);

  const gears = [
    addMesh(group, gearGeometry(18, 0.17, 0.055), materials.titanium, [-0.19, 0.16, -0.61]),
    addMesh(group, gearGeometry(14, 0.13, 0.06), materials.aluminum, [0.16, 0.18, -0.62]),
    addMesh(group, gearGeometry(12, 0.1, 0.055), materials.accent, [0, -0.09, -0.63])
  ];
  gears[0].userData.speed = 1;
  gears[1].userData.speed = -1.3;
  gears[2].userData.speed = 1.65;

  for (let index = 0; index < 4; index += 1) {
    const z = -0.43 + index * 0.28;
    [-1, 1].forEach(side => {
      tube(group, [v(0, 0.44, z), v(side * 0.11, 0.48, z), v(side * 0.26, 0.36, z)], 0.026, materials.intake, 16);
      tube(group, [v(side * 0.38, 0.08, z), v(side * 0.51, 0.02, z + 0.08), v(side * 0.52, -0.12, 0.54)], 0.025, materials.exhaust, 20);
    });
  }

  pistons.forEach(item => { item.mesh.userData.dynamic = true; item.ring.userData.dynamic = true; });
  rods.forEach(item => { item.mesh.userData.dynamic = true; });
  gears.forEach(gear => { gear.userData.dynamic = true; });
  crank.userData.dynamic = true;

  return { group, update(time) {
    pistons.forEach(item => {
      const y = item.baseY + Math.sin(time * 5 + item.phase) * 0.04;
      item.mesh.position.y = y;
      item.ring.position.y = y + 0.045;
    });
    rods.forEach(item => { item.mesh.rotation.z = Math.sin(time * 5 + item.phase) * 0.18; });
    gears.forEach(gear => { gear.rotation.z = time * gear.userData.speed * 2.2; });
    crank.rotation.y = time * 3;
  }, sample: () => ({
    pistonY: pistons[0].mesh.position.y,
    pistonTop: pistons[0].mesh.position.y + pistons[0].mesh.geometry.parameters.height / 2,
    sleeveTop: cylinders[0].position.y + cylinders[0].geometry.parameters.height / 2,
    headTop: 0.325,
    gearRotation: gears[0].rotation.z
  }) };
}

function createSuspension(materials) {
  const group = new THREE.Group();
  const wheels = [
    [-0.842, 0.36, -1.155], [0.829, 0.36, -1.154],
    [-0.821, 0.36, 1.495], [0.824, 0.36, 1.496]
  ];
  wheels.forEach(([x, y, z]) => {
    const assembly = new THREE.Group();
    assembly.position.set(x, y, z);
    const side = Math.sign(x);
    group.add(assembly);
    rod(assembly, v(0, -0.08, -0.13), v(-side * 0.43, -0.17, -0.24), 0.026, materials.aluminum);
    rod(assembly, v(0, -0.08, 0.13), v(-side * 0.43, -0.17, 0.24), 0.026, materials.aluminum);
    rod(assembly, v(0, 0.09, -0.1), v(-side * 0.37, 0.12, -0.18), 0.02, materials.titanium);
    rod(assembly, v(0, 0.09, 0.1), v(-side * 0.37, 0.12, 0.18), 0.02, materials.titanium);
    cylinder(assembly, 0.21, 0.035, [0, 0, 0], materials.brake, 'x', 32);
    cylinder(assembly, 0.07, 0.055, [0, 0, 0], materials.darkMetal, 'x', 24);
    box(assembly, [0.07, 0.17, 0.1], [side * 0.025, 0.06, 0.17], materials.accent);
    cylinder(assembly, 0.04, 0.48, [-side * 0.3, 0.24, 0], materials.titanium, 'y', 16);
    spring(assembly, [-side * 0.3, 0.25, 0], materials.accent);
    for (let index = 0; index < 5; index += 1) {
      const angle = index / 5 * Math.PI * 2;
      cylinder(assembly, 0.012, 0.045, [side * 0.024, Math.sin(angle) * 0.055, Math.cos(angle) * 0.055], materials.titanium, 'x', 8);
    }
  });
  rod(group, v(-0.72, 0.25, -1.15), v(0.72, 0.25, -1.15), 0.022, materials.titanium);
  rod(group, v(-0.72, 0.25, 1.49), v(0.72, 0.25, 1.49), 0.022, materials.titanium);
  return { group, update() {}, sample: () => ({ suspensionParts: group.children.length }) };
}

function createElectrical(materials, animatedMaterials) {
  const group = new THREE.Group();
  box(group, [0.42, 0.24, 0.32], [-0.46, 0.47, -1.28], materials.darkMetal);
  box(group, [0.44, 0.035, 0.34], [-0.46, 0.61, -1.28], materials.aluminum);
  cylinder(group, 0.035, 0.06, [-0.59, 0.65, -1.35], materials.positive, 'y', 16);
  cylinder(group, 0.035, 0.06, [-0.33, 0.65, -1.35], materials.titanium, 'y', 16);
  box(group, [0.36, 0.12, 0.28], [0.45, 0.51, -0.82], materials.aluminum);
  for (let index = 0; index < 6; index += 1) box(group, [0.018, 0.045, 0.3], [0.32 + index * 0.052, 0.59, -0.82], materials.darkMetal);
  cylinder(group, 0.16, 0.24, [-0.43, 0.54, 0.82], materials.aluminum, 'x', 24);
  for (let index = 0; index < 7; index += 1) cylinder(group, 0.17, 0.012, [-0.54 + index * 0.035, 0.54, 0.82], materials.darkMetal, 'x', 24);

  const curves = [
    tube(group, [v(-0.59, 0.68, -1.35), v(-0.72, 0.8, -0.9), v(-0.62, 0.72, 0.2), v(-0.43, 0.68, 0.82)], 0.018, materials.positive, 48).curve,
    tube(group, [v(-0.33, 0.68, -1.35), v(0.08, 0.73, -1.1), v(0.4, 0.64, -0.82), v(0.36, 0.58, 0.25)], 0.016, materials.wire, 48).curve,
    tube(group, [v(0.45, 0.57, -0.82), v(0.62, 0.66, -0.4), v(0.42, 0.7, 0.52), v(0.28, 0.73, 1.14)], 0.022, materials.wire, 42).curve
  ];
  const pulses = [];
  for (let index = 0; index < 9; index += 1) {
    const pulse = addMesh(group, new THREE.SphereGeometry(0.025, 10, 8), animatedMaterials.electrical);
    pulses.push({ mesh: pulse, curve: curves[index % curves.length], offset: index / 9 });
  }
  pulses.forEach(item => { item.mesh.userData.dynamic = true; });
  return { group, update(time) {
    pulses.forEach(item => item.mesh.position.copy(item.curve.getPoint((time * 0.22 + item.offset) % 1)));
  }, sample: () => ({ pulse: pulses[0].mesh.position.toArray() }) };
}

function createFuel(materials) {
  const group = new THREE.Group();
  box(group, [0.92, 0.2, 0.62], [0, 0.3, 0.55], materials.tank);
  box(group, [0.06, 0.23, 0.66], [-0.27, 0.3, 0.55], materials.aluminum);
  box(group, [0.06, 0.23, 0.66], [0.27, 0.3, 0.55], materials.aluminum);
  cylinder(group, 0.12, 0.13, [0.25, 0.45, 0.55], materials.darkMetal, 'y', 24);
  cylinder(group, 0.075, 0.25, [-0.48, 0.46, 0.18], materials.filter, 'z', 20);
  const lines = [
    tube(group, [v(0.25, 0.46, 0.55), v(0.52, 0.5, 0.2), v(0.48, 0.58, 0.65), v(0.29, 0.73, 1.12)], 0.018, materials.fuelLine, 44).curve,
    tube(group, [v(-0.48, 0.46, 0.18), v(-0.52, 0.54, 0.48), v(-0.45, 0.62, 0.9), v(-0.29, 0.73, 1.12)], 0.016, materials.fuelLine, 40).curve
  ];
  cylinder(group, 0.025, 0.92, [-0.29, 0.73, 1.12], materials.titanium, 'z', 12);
  cylinder(group, 0.025, 0.92, [0.29, 0.73, 1.12], materials.titanium, 'z', 12);
  for (let index = 0; index < 4; index += 1) {
    [-1, 1].forEach(side => cylinder(group, 0.022, 0.12, [side * 0.29, 0.68, 0.78 + index * 0.22], materials.injector, 'y', 12));
  }
  const markers = lines.map((curve, index) => ({ mesh: addMesh(group, new THREE.SphereGeometry(0.025, 10, 8), materials.fuelFlow), curve, offset: index * 0.5 }));
  markers.forEach(item => { item.mesh.userData.dynamic = true; });
  return { group, update(time) {
    markers.forEach(item => item.mesh.position.copy(item.curve.getPoint((time * 0.12 + item.offset) % 1)));
  }, sample: () => ({ fuelMarkers: markers.length }) };
}

function createOil(materials, animatedMaterials) {
  const group = new THREE.Group();
  box(group, [0.58, 0.18, 0.78], [0, 0.24, 1.06], materials.darkMetal);
  for (let index = 0; index < 5; index += 1) box(group, [0.6, 0.018, 0.025], [0, 0.14, 0.76 + index * 0.15], materials.aluminum);
  cylinder(group, 0.105, 0.31, [0.45, 0.43, 1.27], materials.oilFilter, 'y', 24);
  cylinder(group, 0.11, 0.035, [0.45, 0.59, 1.27], materials.titanium, 'y', 24);
  cylinder(group, 0.11, 0.035, [0.45, 0.27, 1.27], materials.darkMetal, 'y', 24);
  const curves = [
    tube(group, [v(0.2, 0.33, 0.85), v(0.42, 0.52, 0.75), v(0.34, 0.74, 1.05), v(0.18, 0.79, 1.3)], 0.018, materials.oilLine, 32).curve,
    tube(group, [v(-0.18, 0.32, 1.18), v(-0.38, 0.48, 1.25), v(-0.32, 0.72, 0.92), v(-0.18, 0.76, 0.8)], 0.018, materials.oilLine, 32).curve
  ];
  rod(group, v(-0.38, 0.35, 0.82), v(-0.44, 0.83, 0.82), 0.009, materials.titanium);
  addMesh(group, new THREE.TorusGeometry(0.05, 0.012, 8, 20), materials.accent, [-0.44, 0.86, 0.82], [Math.PI / 2, 0, 0]);
  const drops = [];
  for (let index = 0; index < 6; index += 1) {
    drops.push({ mesh: addMesh(group, new THREE.SphereGeometry(0.023, 10, 8), animatedMaterials.oil), curve: curves[index % 2], offset: index / 6 });
  }
  drops.forEach(item => { item.mesh.userData.dynamic = true; });
  return { group, update(time) {
    drops.forEach(item => item.mesh.position.copy(item.curve.getPoint((time * 0.16 + item.offset) % 1)));
  }, sample: () => ({ oilDrop: drops[0].mesh.position.toArray() }) };
}

function createCooling(materials) {
  const group = new THREE.Group();
  box(group, [1.28, 0.52, 0.12], [0, 0.5, -1.73], materials.darkMetal);
  const finGeometry = new THREE.BoxGeometry(0.025, 0.45, 0.14);
  const fins = new THREE.InstancedMesh(finGeometry, materials.radiator, 25);
  const matrix = new THREE.Matrix4();
  for (let index = 0; index < 25; index += 1) {
    matrix.makeTranslation(-0.6 + index * 0.05, 0.5, -1.73);
    fins.setMatrixAt(index, matrix);
  }
  fins.instanceMatrix.needsUpdate = true;
  group.add(fins);
  const fans = [];
  [-0.32, 0.32].forEach(x => {
    const fan = new THREE.Group();
    fan.position.set(x, 0.5, -1.82);
    group.add(fan);
    addMesh(fan, new THREE.TorusGeometry(0.22, 0.018, 8, 32), materials.titanium);
    cylinder(fan, 0.055, 0.07, [0, 0, 0], materials.aluminum, 'z', 20);
    for (let index = 0; index < 7; index += 1) {
      const angle = index / 7 * Math.PI * 2;
      const blade = box(fan, [0.075, 0.18, 0.022], [Math.sin(angle) * 0.11, Math.cos(angle) * 0.11, 0], materials.fan);
      blade.rotation.z = -angle + 0.45;
    }
    fans.push(fan);
  });
  tube(group, [v(-0.48, 0.61, -1.68), v(-0.65, 0.72, -1.2), v(-0.54, 0.62, -0.15), v(-0.3, 0.67, 0.82)], 0.042, materials.hose, 54);
  tube(group, [v(0.48, 0.4, -1.68), v(0.68, 0.38, -1.12), v(0.55, 0.42, 0.18), v(0.3, 0.52, 0.84)], 0.037, materials.hose, 54);
  cylinder(group, 0.13, 0.28, [0.57, 0.64, -1.2], materials.reservoir, 'y', 24);
  cylinder(group, 0.09, 0.045, [0.57, 0.8, -1.2], materials.accent, 'y', 20);
  cylinder(group, 0.14, 0.2, [0, 0.48, 0.74], materials.aluminum, 'z', 24);
  return { group, update(time) {
    fans.forEach((fan, index) => { fan.rotation.z = time * (index ? -4.4 : 4.4); });
  }, sample: () => ({ fanRotation: fans[0].rotation.z }) };
}

export function createMechanicalSystems() {
  const root = new THREE.Group();
  root.name = 'mechanical-systems';
  const materials = {
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x252b28, metalness: 0.85, roughness: 0.36 }),
    aluminum: new THREE.MeshStandardMaterial({ color: 0x9ca59e, metalness: 0.94, roughness: 0.28 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0x69746d, metalness: 1, roughness: 0.23 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd6fa52, metalness: 0.45, roughness: 0.3 }),
    sleeve: new THREE.MeshStandardMaterial({ color: 0x343b37, metalness: 0.9, roughness: 0.32, side: THREE.DoubleSide }),
    piston: new THREE.MeshStandardMaterial({ color: 0xc3c9c2, metalness: 1, roughness: 0.2 }),
    intake: new THREE.MeshStandardMaterial({ color: 0x4f5a52, metalness: 0.8, roughness: 0.32 }),
    exhaust: new THREE.MeshStandardMaterial({ color: 0x8a684d, metalness: 0.9, roughness: 0.36 }),
    brake: new THREE.MeshStandardMaterial({ color: 0x858d87, metalness: 1, roughness: 0.42 }),
    positive: new THREE.MeshStandardMaterial({ color: 0xd7543f, metalness: 0.25, roughness: 0.42 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x202623, metalness: 0.15, roughness: 0.65 }),
    tank: new THREE.MeshStandardMaterial({ color: 0x3e4841, metalness: 0.75, roughness: 0.48 }),
    filter: new THREE.MeshStandardMaterial({ color: 0xb0b8b1, metalness: 0.8, roughness: 0.32 }),
    fuelLine: new THREE.MeshStandardMaterial({ color: 0xa7864c, metalness: 0.9, roughness: 0.3 }),
    fuelFlow: new THREE.MeshStandardMaterial({ color: 0xffb34f, emissive: 0xffb34f, emissiveIntensity: 1.2 }),
    injector: new THREE.MeshStandardMaterial({ color: 0x55645a, metalness: 0.65, roughness: 0.35 }),
    oilFilter: new THREE.MeshStandardMaterial({ color: 0x687d91, metalness: 0.65, roughness: 0.3 }),
    oilLine: new THREE.MeshStandardMaterial({ color: 0x6d5832, metalness: 0.6, roughness: 0.32, transparent: true, opacity: 0.72 }),
    radiator: new THREE.MeshStandardMaterial({ color: 0x77827a, metalness: 0.95, roughness: 0.4 }),
    fan: new THREE.MeshStandardMaterial({ color: 0x303832, metalness: 0.25, roughness: 0.55 }),
    hose: new THREE.MeshStandardMaterial({ color: 0x202724, metalness: 0.05, roughness: 0.72 }),
    reservoir: new THREE.MeshPhysicalMaterial({ color: 0xb8c8ba, roughness: 0.25, transmission: 0.45, transparent: true, opacity: 0.7, thickness: 0.06 })
  };
  const animatedMaterials = {
    electrical: new THREE.MeshStandardMaterial({ color: 0x65dcff, emissive: 0x65dcff, emissiveIntensity: 2 }),
    oil: new THREE.MeshStandardMaterial({ color: 0xffc65c, emissive: 0xffa52e, emissiveIntensity: 1.4 })
  };

  const builders = {
    engine: () => createEngine(materials),
    suspension: () => createSuspension(materials),
    electrical: () => createElectrical(materials, animatedMaterials),
    fuel: () => createFuel(materials),
    oil: () => createOil(materials, animatedMaterials),
    cooling: () => createCooling(materials)
  };
  const systems = new Map();
  const updaters = new Map();
  const samples = new Map();
  Object.entries(builders).forEach(([id, build]) => {
    const result = build();
    mergeStaticMeshes(result.group);
    result.group.name = `system-${id}`;
    root.add(result.group);
    systems.set(id, result.group);
    updaters.set(id, result.update);
    samples.set(id, result.sample);
  });

  systems.forEach((group, id) => {
    const clones = new Map();
    group.traverse(node => {
      if (!node.isMesh) return;
      const source = node.material;
      if (!clones.has(source)) clones.set(source, source.clone());
      node.material = clones.get(source);
    });
    const systemMaterials = [...clones.values()];
    systemMaterials.forEach(material => {
      material.userData.baseColor = material.color.clone();
      material.userData.baseEmissive = material.emissive?.clone() || new THREE.Color(0);
      material.userData.baseEmissiveIntensity = material.emissiveIntensity || 0;
      material.userData.baseOpacity = material.opacity;
    });
    group.userData.systemId = id;
    group.userData.materials = systemMaterials;
  });

  let activeId = null;
  let lastReveal = -1;
  const setActive = id => { activeId = systems.has(id) ? id : null; };

  const update = (time, delta, activeService, explode, reducedMotion = false) => {
    const reveal = THREE.MathUtils.smoothstep(explode, 0.04, 0.52);
    root.visible = reveal > 0.005;
    const selected = systems.has(activeService) ? activeService : activeId;
    systems.forEach((group, id) => {
      group.visible = reveal > 0.005;
      const scale = 0.88 + reveal * 0.12;
      group.scale.setScalar(scale);
      const highlighted = selected === id;
      const dimmed = selected && !highlighted;
      group.userData.materials.forEach(material => {
        const base = material.userData.baseColor;
        material.color.copy(base);
        if (dimmed) material.color.multiplyScalar(0.42);
        if (highlighted) material.color.lerp(ACCENT_COLORS[id], 0.32);
        if (material.emissive) {
          material.emissive.copy(material.userData.baseEmissive);
          material.emissiveIntensity = material.userData.baseEmissiveIntensity;
          if (highlighted) {
            material.emissive.copy(ACCENT_COLORS[id]);
            material.emissiveIntensity = reducedMotion ? 0.65 : 0.65 + Math.sin(time * 3) * 0.12;
          }
        }
        const opacity = material.userData.baseOpacity * reveal * (dimmed ? 0.5 : 1);
        material.opacity = opacity;
        const transparent = opacity < 0.995;
        if (material.transparent !== transparent) {
          material.transparent = transparent;
          material.needsUpdate = true;
        }
        material.depthWrite = opacity > 0.55;
      });
      if (reveal > 0.01) updaters.get(id)?.(reducedMotion ? 0 : time, delta, reveal);
    });
    lastReveal = reveal;
  };

  const getMotion = () => ({
    reveal: lastReveal,
    engine: samples.get('engine')(),
    suspension: samples.get('suspension')(),
    electrical: samples.get('electrical')(),
    fuel: samples.get('fuel')(),
    oil: samples.get('oil')(),
    cooling: samples.get('cooling')()
  });

  return { root, systems, update, setActive, getMotion };
}
