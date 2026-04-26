import "./styles.css";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

type Axis = "x" | "y" | "z";

type Move = {
  label: string;
  axis: Axis;
  layer: number;
  dir: 1 | -1;
};

type Cubelet = {
  group: THREE.Group;
  coords: THREE.Vector3;
};

function required<T extends Element>(selector: string) {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing UI node: ${selector}`);
  return node;
}

const canvas = required<HTMLCanvasElement>("#game");
const statusEl = required<HTMLElement>("#status");
const moveCountEl = required<HTMLElement>("#moveCount");
const timerEl = required<HTMLElement>("#timer");
const moveGrid = required<HTMLElement>("#moveGrid");
const scrambleBtn = required<HTMLButtonElement>("#scrambleBtn");
const undoBtn = required<HTMLButtonElement>("#undoBtn");
const resetBtn = required<HTMLButtonElement>("#resetBtn");
const winMessage = required<HTMLElement>("#winMessage");

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x05070a, 9, 19);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(5.4, 4.6, 6.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 5;
controls.maxDistance = 12;
controls.rotateSpeed = 0.72;
controls.target.set(0, 0, 0);

const ambient = new THREE.HemisphereLight(0xbfd9ff, 0x1b120d, 2.1);
scene.add(ambient);

const key = new THREE.DirectionalLight(0xffffff, 3.3);
key.position.set(4, 7, 5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
scene.add(key);

const rim = new THREE.PointLight(0x46f0c8, 65, 18);
rim.position.set(-4.6, 1.8, -4.2);
scene.add(rim);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(5.8, 96),
  new THREE.MeshStandardMaterial({ color: 0x0b1115, roughness: 0.82, metalness: 0.08 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -2.22;
floor.receiveShadow = true;
scene.add(floor);

const cubeRoot = new THREE.Group();
scene.add(cubeRoot);

const cubelets: Cubelet[] = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const stickerTargets: THREE.Object3D[] = [];
const axisVectors: Record<Axis, THREE.Vector3> = {
  x: new THREE.Vector3(1, 0, 0),
  y: new THREE.Vector3(0, 1, 0),
  z: new THREE.Vector3(0, 0, 1),
};

const faceColors = new Map<string, number>([
  ["1,0,0", 0xe63d32],
  ["-1,0,0", 0xff8a1f],
  ["0,1,0", 0xf4f7fb],
  ["0,-1,0", 0xffda3d],
  ["0,0,1", 0x21a4ff],
  ["0,0,-1", 0x31c469],
]);

const moves: Move[] = [
  { label: "U", axis: "y", layer: 1, dir: -1 },
  { label: "U'", axis: "y", layer: 1, dir: 1 },
  { label: "D", axis: "y", layer: -1, dir: 1 },
  { label: "D'", axis: "y", layer: -1, dir: -1 },
  { label: "L", axis: "x", layer: -1, dir: -1 },
  { label: "L'", axis: "x", layer: -1, dir: 1 },
  { label: "R", axis: "x", layer: 1, dir: 1 },
  { label: "R'", axis: "x", layer: 1, dir: -1 },
  { label: "F", axis: "z", layer: 1, dir: -1 },
  { label: "F'", axis: "z", layer: 1, dir: 1 },
  { label: "B", axis: "z", layer: -1, dir: 1 },
  { label: "B'", axis: "z", layer: -1, dir: -1 },
];

let activeSticker: THREE.Object3D | null = null;
let selectedMove: Move | null = null;
let animating = false;
let moveCount = 0;
let history: Move[] = [];
let startTime = 0;
let timerHandle = 0;
let dragStart:
  | {
      x: number;
      y: number;
      sticker: THREE.Object3D;
      cubelet: THREE.Group;
      normal: THREE.Vector3;
      twisted: boolean;
    }
  | null = null;

function makeCubelet(x: number, y: number, z: number) {
  const group = new THREE.Group();
  group.position.set(x * 1.05, y * 1.05, z * 1.05);
  group.userData.coords = new THREE.Vector3(x, y, z);

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.98, 0.98, 0.98),
    new THREE.MeshStandardMaterial({ color: 0x101419, roughness: 0.56, metalness: 0.18 }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const bevel = new THREE.Mesh(
    new THREE.BoxGeometry(1.015, 1.015, 1.015),
    new THREE.MeshStandardMaterial({ color: 0x07090c, roughness: 0.65, metalness: 0.22, transparent: true, opacity: 0.18 }),
  );
  group.add(bevel);

  const normals = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
  ];

  for (const normal of normals) {
    if (normal.x && normal.x !== x) continue;
    if (normal.y && normal.y !== y) continue;
    if (normal.z && normal.z !== z) continue;

    const color = faceColors.get(`${normal.x},${normal.y},${normal.z}`) ?? 0xffffff;
    const sticker = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.72),
      new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.06, side: THREE.DoubleSide }),
    );
    sticker.userData.color = color;
    sticker.userData.cubelet = group;
    sticker.userData.normal = normal.clone();
    sticker.position.copy(normal).multiplyScalar(0.503);
    sticker.lookAt(normal);
    if (Math.abs(normal.y) === 1) sticker.rotateZ(Math.PI / 2);
    stickerTargets.push(sticker);
    group.add(sticker);
  }

  cubeRoot.add(group);
  cubelets.push({ group, coords: group.userData.coords });
}

function buildCube() {
  cubeRoot.clear();
  cubelets.length = 0;
  stickerTargets.length = 0;
  activeSticker = null;
  selectedMove = null;
  for (let x = -1; x <= 1; x += 1) {
    for (let y = -1; y <= 1; y += 1) {
      for (let z = -1; z <= 1; z += 1) {
        makeCubelet(x, y, z);
      }
    }
  }
}

function roundedCoords(v: THREE.Vector3) {
  return new THREE.Vector3(Math.round(v.x / 1.05), Math.round(v.y / 1.05), Math.round(v.z / 1.05));
}

function setButtonsDisabled(disabled: boolean) {
  document.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
    button.disabled = disabled;
  });
}

function beginTimer() {
  if (startTime) return;
  startTime = performance.now();
  timerHandle = window.setInterval(updateTimer, 250);
}

function updateTimer() {
  const elapsed = startTime ? Math.floor((performance.now() - startTime) / 1000) : 0;
  const minutes = Math.floor(elapsed / 60).toString().padStart(2, "0");
  const seconds = (elapsed % 60).toString().padStart(2, "0");
  timerEl.textContent = `${minutes}:${seconds}`;
}

function setStatus(text: string) {
  statusEl.textContent = text;
}

function syncHud() {
  moveCountEl.textContent = String(moveCount);
  undoBtn.disabled = animating || history.length === 0;
}

function inverseMove(move: Move): Move {
  return { ...move, label: move.label.endsWith("'") ? move.label.slice(0, -1) : `${move.label}'`, dir: (move.dir * -1) as 1 | -1 };
}

async function rotateMove(move: Move, track = true) {
  if (animating) return;
  beginTimer();
  animating = true;
  setButtonsDisabled(true);
  winMessage.hidden = true;
  selectedMove = move;
  setStatus(`正在转动 ${move.label}`);

  const layer = cubelets.filter((cubelet) => cubelet.coords[move.axis] === move.layer);
  const pivot = new THREE.Group();
  cubeRoot.add(pivot);
  layer.forEach((cubelet) => pivot.attach(cubelet.group));

  const target = (Math.PI / 2) * move.dir;
  const duration = 230;
  const started = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = Math.min((performance.now() - started) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      pivot.rotation[move.axis] = target * eased;
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        pivot.rotation[move.axis] = target;
        resolve();
      }
    };
    tick();
  });

  pivot.updateMatrixWorld(true);
  layer.forEach((cubelet) => {
    cubeRoot.attach(cubelet.group);
    cubelet.group.position.set(
      Math.round(cubelet.group.position.x / 1.05) * 1.05,
      Math.round(cubelet.group.position.y / 1.05) * 1.05,
      Math.round(cubelet.group.position.z / 1.05) * 1.05,
    );
    cubelet.coords.copy(roundedCoords(cubelet.group.position));
    cubelet.group.rotation.setFromVector3(new THREE.Vector3(
      Math.round(cubelet.group.rotation.x / (Math.PI / 2)) * (Math.PI / 2),
      Math.round(cubelet.group.rotation.y / (Math.PI / 2)) * (Math.PI / 2),
      Math.round(cubelet.group.rotation.z / (Math.PI / 2)) * (Math.PI / 2),
    ));
  });
  cubeRoot.remove(pivot);

  if (track) {
    history.push(move);
    moveCount += 1;
  }

  animating = false;
  setButtonsDisabled(false);
  syncHud();
  if (isSolved()) {
    setStatus("六面复原完成");
    winMessage.hidden = false;
    window.clearInterval(timerHandle);
  } else {
    setStatus(track ? `完成 ${move.label}` : "撤销完成");
  }
}

function worldNormalOf(sticker: THREE.Object3D) {
  const normal = sticker.userData.normal.clone() as THREE.Vector3;
  return normal.applyQuaternion(sticker.getWorldQuaternion(new THREE.Quaternion())).round();
}

function axisNameFromVector(vector: THREE.Vector3): Axis {
  const absolute = {
    x: Math.abs(vector.x),
    y: Math.abs(vector.y),
    z: Math.abs(vector.z),
  };
  if (absolute.x >= absolute.y && absolute.x >= absolute.z) return "x";
  if (absolute.y >= absolute.x && absolute.y >= absolute.z) return "y";
  return "z";
}

function pickStickerAt(clientX: number, clientY: number) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const [hit] = raycaster.intersectObjects(stickerTargets, false);
  return hit?.object ?? null;
}

function selectSticker(sticker: THREE.Object3D) {
  activeSticker = sticker;
  const normal = worldNormalOf(activeSticker);
  const axis = axisNameFromVector(normal);
  const cubelet = activeSticker.userData.cubelet as THREE.Group;
  const coords = cubelet.userData.coords as THREE.Vector3;
  selectedMove = {
    label: axis.toUpperCase(),
    axis,
    layer: coords[axis],
    dir: normal[axis] > 0 ? 1 : -1,
  };
  setStatus(`已选择 ${axis.toUpperCase()} 层，可按 Space 或拖动色块转动`);
}

function isSolved() {
  const sides = new Map<string, Set<number>>();
  for (const sticker of stickerTargets) {
    const normal = worldNormalOf(sticker);
    const key = `${normal.x},${normal.y},${normal.z}`;
    if (!sides.has(key)) sides.set(key, new Set());
    sides.get(key)?.add(sticker.userData.color);
  }
  return Array.from(sides.values()).every((colors) => colors.size === 1);
}

function pointerDown(event: PointerEvent) {
  if (animating) return;
  const sticker = pickStickerAt(event.clientX, event.clientY);
  if (!sticker) return;
  event.preventDefault();
  event.stopPropagation();
  canvas.setPointerCapture(event.pointerId);
  controls.enabled = false;
  dragStart = {
    x: event.clientX,
    y: event.clientY,
    sticker,
    cubelet: sticker.userData.cubelet as THREE.Group,
    normal: worldNormalOf(sticker),
    twisted: false,
  };
  selectSticker(sticker);
}

function pointerMove(event: PointerEvent) {
  if (!dragStart || animating || dragStart.twisted) return;
  event.preventDefault();
  event.stopPropagation();

  const dx = event.clientX - dragStart.x;
  const dy = event.clientY - dragStart.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 22) return;

  const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const cameraUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const dragWorld = cameraRight.multiplyScalar(dx).add(cameraUp.multiplyScalar(-dy));
  dragWorld.sub(dragStart.normal.clone().multiplyScalar(dragWorld.dot(dragStart.normal)));
  if (dragWorld.lengthSq() < 0.001) return;
  dragWorld.normalize();

  let tangentAxis: Axis = "x";
  let tangentScore = -Infinity;
  for (const axis of ["x", "y", "z"] as Axis[]) {
    if (Math.abs(dragStart.normal[axis]) === 1) continue;
    const score = Math.abs(dragWorld.dot(axisVectors[axis]));
    if (score > tangentScore) {
      tangentScore = score;
      tangentAxis = axis;
    }
  }

  const tangentSign = dragWorld.dot(axisVectors[tangentAxis]) >= 0 ? 1 : -1;
  const tangent = axisVectors[tangentAxis].clone().multiplyScalar(tangentSign);
  const rotationVector = tangent.cross(dragStart.normal).round();
  const axis = axisNameFromVector(rotationVector);
  const dir = (rotationVector[axis] >= 0 ? 1 : -1) as 1 | -1;
  const coords = dragStart.cubelet.userData.coords as THREE.Vector3;

  dragStart.twisted = true;
  void rotateMove({
    label: "鼠标转层",
    axis,
    layer: coords[axis],
    dir,
  }).finally(() => {
    controls.enabled = true;
    dragStart = null;
  });
}

function pointerUp(event: PointerEvent) {
  if (!dragStart) return;
  event.preventDefault();
  event.stopPropagation();
  if (!dragStart.twisted) {
    selectSticker(dragStart.sticker);
    setStatus("已选择色块，按住并拖动可扭动这一行或这一列");
  }
  controls.enabled = true;
  dragStart = null;
  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function makeMoveButtons() {
  for (const move of moves) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = move.label;
    button.title = `${move.label} 转层`;
    button.addEventListener("click", () => rotateMove(move));
    moveGrid.append(button);
  }
}

async function scramble() {
  if (animating) return;
  history = [];
  moveCount = 0;
  startTime = performance.now();
  winMessage.hidden = true;
  for (let i = 0; i < 22; i += 1) {
    const move = moves[Math.floor(Math.random() * moves.length)];
    await rotateMove(move, true);
  }
  history = [];
  moveCount = 0;
  setStatus("已打乱，开始复原");
  syncHud();
}

async function undo() {
  const move = history.pop();
  if (!move) return;
  await rotateMove(inverseMove(move), false);
  moveCount = Math.max(0, moveCount - 1);
  syncHud();
}

function reset() {
  window.clearInterval(timerHandle);
  startTime = 0;
  moveCount = 0;
  history = [];
  timerEl.textContent = "00:00";
  winMessage.hidden = true;
  buildCube();
  setStatus("选择一个面块开始转动");
  syncHud();
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

window.addEventListener("resize", resize);
canvas.addEventListener("pointerdown", pointerDown, { capture: true });
canvas.addEventListener("pointermove", pointerMove, { capture: true });
canvas.addEventListener("pointerup", pointerUp, { capture: true });
canvas.addEventListener("pointercancel", pointerUp, { capture: true });
scrambleBtn.addEventListener("click", scramble);
undoBtn.addEventListener("click", undo);
resetBtn.addEventListener("click", reset);

window.addEventListener("keydown", (event) => {
  const keyName = event.key.toUpperCase();
  if (event.code === "Space" && selectedMove) {
    event.preventDefault();
    void rotateMove(selectedMove);
    return;
  }
  const move = moves.find((item) => item.label[0] === keyName && item.label.length === (event.shiftKey ? 2 : 1));
  if (move) {
    event.preventDefault();
    void rotateMove(move);
  }
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

makeMoveButtons();
buildCube();
resize();
syncHud();
animate();
