// Shared WebGL stage for every bolt-pattern GL animation module: one
// persistent renderer, scene and camera appended once to #webgl-container,
// driven by one rAF loop. Each effect module still owns its own visual
// classes and textures — only this renderer plumbing is common.

import { takeEffectStep } from "./effectQuality.js";

let stage = null;

// A lost context that the browser never restores would leave every later
// effect invisible, so an idle lost stage is thrown away and rebuilt. A busy
// one is kept: its effects still resolve (Three skips rendering while lost),
// and swapping it would orphan their promises.
function discardStage() {
  window.removeEventListener("resize", stage.onResize);
  try {
    stage.renderer.dispose();
  } catch {
    // A lost context can refuse cleanup calls; the canvas goes either way.
  }
  stage.renderer.domElement.remove();
  stage = null;
}

export function ensureStage() {
  if (stage?.lost && stage.effects.length === 0) discardStage();
  if (stage) return stage;
  const container = document.getElementById("webgl-container");
  if (!container || typeof THREE === "undefined") return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false });
  } catch {
    return null;
  }
  if (!renderer || !renderer.getContext()) return null;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    1000,
  );
  camera.position.z = 15;
  camera.updateMatrixWorld();

  renderer.setPixelRatio(1);
  renderer.setClearAlpha(0);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.style.position = "absolute";
  renderer.domElement.style.top = "0";
  renderer.domElement.style.left = "0";
  renderer.domElement.style.display = "none";
  container.appendChild(renderer.domElement);

  const own = { renderer, scene, camera, effects: [], raf: 0, last: 0, lost: false };
  stage = own;

  renderer.domElement.addEventListener("webglcontextlost", () => {
    own.lost = true;
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    own.lost = false;
  });

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener("resize", onResize);
  stage.onResize = onResize;

  return stage;
}

export function startLoop() {
  if (stage.raf) return;
  stage.renderer.domElement.style.display = "";
  stage.last = performance.now();
  const frame = (now) => {
    const dt = takeEffectStep(now, stage.last);
    stage.last = now;

    for (let i = stage.effects.length - 1; i >= 0; i--) {
      const en = stage.effects[i];
      if (!en.effect.update(dt)) {
        en.effect.dispose(stage.scene);
        stage.effects.splice(i, 1);
        en.resolve();
      }
    }
    stage.renderer.render(stage.scene, stage.camera);

    if (stage.effects.length === 0) {
      stage.raf = 0;
      stage.renderer.domElement.style.display = "none";
      return;
    }
    stage.raf = requestAnimationFrame(frame);
  };
  stage.raf = requestAnimationFrame(frame);
}

export function screenToWorld(x, y, camera) {
  const ndcX = (x / window.innerWidth) * 2 - 1;
  const ndcY = -(y / window.innerHeight) * 2 + 1;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const out = new THREE.Vector3();
  ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), out);
  return out;
}
