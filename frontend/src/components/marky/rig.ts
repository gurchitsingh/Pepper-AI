/** Marky's animation rig: one flat drawing on a WebGL mesh, bent every frame so
 * he breathes, leans, waves and blinks. Framework-free; see Marky.tsx for the
 * React component. All lengths are in the art's 1024 x 1024 space. */
import { EXPRESSIONS, type ExpressionSpec, type Gesture, type MarkyExpression } from "./expressions";
import { POSE_EYES, poseImage, type PoseName } from "./poses";

const ART = 1024;
const FOOT_Y = 885;
const GRID = 48;

/** A soft bend: points within `radius` of (x, y) rotate around the pivot. */
type Joint = [x: number, y: number, radius: number, pivotX: number, pivotY: number];

const JOINTS: Record<PoseName, Joint[]> = {
  saved: [
    [235, 365, 100, 310, 445],
    [775, 455, 110, 660, 560],
  ],
  empty: [
    [195, 520, 95, 300, 570],
    [800, 535, 95, 665, 575],
  ],
  thinking: [[440, 535, 70, 330, 590]],
  idle: [[280, 660, 75, 318, 540]],
  error: [[470, 575, 95, 470, 700]],
};
const PAGE_CORNER: Joint = [660, 240, 75, 620, 285];

const GESTURE_SECONDS: Record<Gesture, number> = { wave: 2.4, hop: 0.45, nod: 0.9, cheer: 2.55, shake: 0.9 };

const VERTEX_SHADER =
  "attribute vec2 p,u;varying vec2 v;void main(){v=u;gl_Position=vec4(p.x/512.-1.,1.-p.y/512.,0,1);}";
const FRAGMENT_SHADER =
  "precision mediump float;varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v);}";

interface PoseArt {
  image: HTMLImageElement;
  irises: HTMLImageElement[];
}

const artCache = new Map<PoseName, Promise<PoseArt>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Could not load ${src}`));
    image.src = src;
  });
}

function loadPose(pose: PoseName): Promise<PoseArt> {
  let art = artCache.get(pose);
  if (!art) {
    art = Promise.all([
      loadImage(poseImage(pose)),
      Promise.all(POSE_EYES[pose].map((eye) => loadImage(eye.iris))),
    ]).then(([image, irises]) => ({ image, irises }));
    // Forget failures, so the next expression change tries again.
    art.catch(() => artCache.delete(pose));
    artCache.set(pose, art);
  }
  return art;
}

function bend(point: [number, number], [cx, cy, radius, px, py]: Joint, angle: number) {
  if (!angle) return;
  const [x, y] = point;
  const q = ((x - cx) ** 2 + (y - cy) ** 2) / (radius * radius);
  if (q > 3) return;
  const a = angle * Math.exp(-q * q);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  point[0] = px + (x - px) * cos - (y - py) * sin;
  point[1] = py + (x - px) * sin + (y - py) * cos;
}

export interface MarkyRig {
  show(expression: MarkyExpression): void;
  /** [x, y] from -1 to 1, or null to use the expression's own gaze. */
  look(target: [number, number] | null): void;
  /** Tells the rig how large the canvas is drawn, in CSS pixels. */
  resize(cssPixels: number): void;
  dispose(): void;
}

/** Returns null when WebGL is unavailable; the caller shows a still instead. */
export function createMarkyRig(host: HTMLElement, onContextLost: () => void): MarkyRig | null {
  // The canvas is created here, not by React: a disposed WebGL context can't be
  // reused, so every mount (StrictMode mounts twice) needs a fresh element.
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "display:block;width:100%;height:100%";
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true });
  const face = document.createElement("canvas");
  const ctx = face.getContext("2d");
  if (!gl || !ctx) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const uvs: number[] = [];
  const triangles: number[] = [];
  const positions = new Float32Array((GRID + 1) * (GRID + 1) * 2);
  for (let row = 0; row <= GRID; row++) {
    for (let col = 0; col <= GRID; col++) {
      uvs.push(col / GRID, row / GRID);
      if (row === GRID || col === GRID) continue;
      const a = row * (GRID + 1) + col;
      triangles.push(a, a + 1, a + GRID + 1, a + 1, a + GRID + 2, a + GRID + 1);
    }
  }
  const attribute = (name: string, data: Float32Array, usage: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
  };
  attribute("u", new Float32Array(uvs), gl.STATIC_DRAW);
  attribute("p", positions, gl.DYNAMIC_DRAW); // stays bound: draw() updates it
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let disposed = false;
  let raf = 0;
  let last = 0;
  let now = 0;

  let spec: ExpressionSpec = EXPRESSIONS.Happy;
  let request = 0;
  let current: { pose: PoseName; art: PoseArt } | null = null;
  let next: { pose: PoseName; art: PoseArt } | null = null;
  let swapAt = 0;

  let gesture: Gesture | null = null;
  let gestureAt = 0;
  let target: [number, number] | null = null;
  let glance: [number, number] = [0, 0];
  let glanceAt = 1;
  let blinkAt = 2;
  let gazeX = 0;
  let gazeY = 0;
  let lean = 0;
  let leanSpeed = 0;
  let squash = 0;
  let squashSpeed = 0;
  let painted = "";

  function paintFace(closed: number) {
    if (!current || !ctx || !gl) return;
    // Uploading the texture is the expensive step, so skip it while the face is still.
    const key = `${current.pose}|${gazeX.toFixed(2)}|${gazeY.toFixed(2)}|${closed.toFixed(2)}|${face.width}`;
    if (key === painted) return;
    painted = key;

    const scale = face.width / ART;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingQuality = "high";
    ctx.clearRect(0, 0, ART, ART);
    ctx.drawImage(current.art.image, 0, 0, ART, ART);
    POSE_EYES[current.pose].forEach((eye, i) => {
      const xs = eye.outline.map((p) => p[0]);
      const ys = eye.outline.map((p) => p[1]);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const middle = (left + right) / 2;

      ctx.save();
      ctx.beginPath();
      eye.outline.forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(current!.art.irises[i], eye.x - eye.r + gazeX * 8, eye.y - eye.r + gazeY * 8);
      if (closed > 0.03) {
        const lid = top + (bottom - top) * closed * 0.72;
        const dip = 20 * Math.min(1, closed * 1.4);
        ctx.fillStyle = eye.skin;
        ctx.beginPath();
        ctx.moveTo(left - 4, top - 4);
        ctx.lineTo(right + 4, top - 4);
        if (closed > 0.97) {
          ctx.lineTo(right + 4, bottom + 4);
          ctx.lineTo(left - 4, bottom + 4);
        } else {
          ctx.lineTo(right + 4, lid);
          ctx.quadraticCurveTo(middle, lid + dip, left - 4, lid);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#4a2313";
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(left + 5, lid);
        ctx.quadraticCurveTo(middle, lid + dip, right - 5, lid);
        ctx.stroke();
      }
      ctx.restore();
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face);
  }

  function draw(t: number, dt: number, still: boolean) {
    if (!current || !gl) return;
    const age = t - gestureAt;
    const doing = !still && gesture && age < GESTURE_SECONDS[gesture] ? gesture : null;
    const tilt = spec.tilt ?? 0;
    const gaze = target ?? spec.gaze ?? null;

    let closed = spec.eyesShut ? 1 : 0;
    if (still) {
      [gazeX, gazeY] = gaze ?? [0, 0];
      lean = (gaze ? gaze[0] * 24 : 0) + tilt;
      squash = 0;
    } else {
      squashSpeed += (((next ? 0.09 : 0) - squash) * 260 - squashSpeed * 14) * dt;
      squash += squashSpeed * dt;
      if (t > glanceAt) {
        glance = [(Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 0.8];
        glanceAt = t + 1 + Math.random() * 2.4;
      }
      const [wantX, wantY] = gaze ?? glance;
      gazeX += (wantX - gazeX) * Math.min(1, dt * 14);
      gazeY += (wantY - gazeY) * Math.min(1, dt * 14);
      const wantLean = (gaze ? gaze[0] * 24 : 0) + tilt + Math.sin(t * 0.9) * 7;
      leanSpeed += ((wantLean - lean) * 45 - leanSpeed * 7) * dt;
      lean += leanSpeed * dt;
      if (t > blinkAt + 0.18) blinkAt = t + (Math.random() < 0.2 ? 0.1 : 1.5 + Math.random() * 3);
      if (!closed && t > blinkAt) closed = Math.max(0, 1 - Math.abs((t - blinkAt) / 0.09 - 1));
    }
    paintFace(closed);

    const wave = (speed: number) => (still ? 0 : Math.sin(t * speed));
    const breath = wave(2.4);
    let jump = 0;
    let land = 0;
    let nod = 0;
    let shake = 0;
    if (doing === "hop") {
      const arc = Math.sin((age / 0.45) * Math.PI);
      jump = arc * 55;
      land = -arc * 0.04;
    } else if (doing === "cheer") {
      const u = (age % 0.85) / 0.85;
      if (u < 0.22) land = Math.sin((u / 0.22) * Math.PI) * 0.1;
      else {
        const arc = Math.sin(((u - 0.22) / 0.78) * Math.PI);
        jump = arc * 105;
        land = -arc * 0.04;
      }
    } else if (doing === "nod") {
      nod = Math.abs(Math.sin(age * 7)) * 30;
    } else if (doing === "shake") {
      shake = Math.sin(age * 22) * 34 * (1 - age / 0.9);
    }

    const { pose } = current;
    const wag = doing === "wave" || doing === "cheer" ? Math.sin(age * 12) * 0.3 : 0;
    const angles: Record<PoseName, number[]> = {
      saved: [wag, wag * 0.18],
      empty: [wave(2.6) * 0.07, -wave(2.6) * 0.07],
      thinking: [Math.max(0, wave(5)) * 0.07],
      error: [wave(3.2) * 0.045],
      idle: [breath * 0.05],
    };
    const cycle = t % 5.5;
    const flick = !still && cycle < 0.45 ? Math.sin((cycle / 0.45) * Math.PI * 3) * 0.2 : 0;
    const corner = flick + (doing === "cheer" ? Math.sin(age * 14) * 0.12 : 0);
    const squeeze = squash + land - breath * 0.009;

    const point: [number, number] = [0, 0];
    let k = 0;
    for (let row = 0; row <= GRID; row++) {
      for (let col = 0; col <= GRID; col++) {
        point[0] = (col / GRID) * ART;
        point[1] = (row / GRID) * ART;
        JOINTS[pose].forEach((joint, i) => bend(point, joint, angles[pose][i]));
        bend(point, PAGE_CORNER, corner);
        const height = Math.max(0, Math.min(1, (FOOT_Y - point[1]) / 720));
        const upper = Math.min(1, height / 0.28); // feet stay planted
        positions[k++] =
          512 + (point[0] - 512) * (1 + squeeze * 0.7 * upper) + (lean + shake) * height * height * 1.6;
        positions[k++] =
          FOOT_Y - (FOOT_Y - point[1]) * (1 - squeeze) + (breath * 4 + nod) * upper - jump;
      }
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
  }

  function tick(ms: number) {
    raf = 0;
    if (disposed) return;
    now = ms / 1000;
    const dt = Math.max(0, Math.min(now - last, 0.033));
    last = now;
    const still = reducedMotion.matches;
    if (next && (still || !current || now >= swapAt)) {
      current = next;
      next = null;
      if (!still) squashSpeed += 1.5;
    }
    draw(now, dt, still);
    // With reduced motion he holds a pose; wake() draws again when it changes.
    if (!still) wake();
  }

  function wake() {
    if (!raf && !disposed) raf = requestAnimationFrame(tick);
  }

  function handleContextLost(event: Event) {
    event.preventDefault();
    if (!disposed) onContextLost();
  }

  canvas.addEventListener("webglcontextlost", handleContextLost);
  reducedMotion.addEventListener("change", wake);
  host.appendChild(canvas);

  return {
    show(expression) {
      spec = EXPRESSIONS[expression];
      const { pose } = spec;
      const id = ++request;
      loadPose(pose).then(
        (art) => {
          if (disposed || id !== request) return;
          now = performance.now() / 1000;
          gesture = spec.gesture ?? null;
          gestureAt = now;
          if (current?.pose === pose) next = null;
          else {
            next = { pose, art };
            swapAt = now + 0.11; // squash down first, then swap the drawing
          }
          wake();
          // Fetch the other drawings now, so later changes don't wait on the network.
          for (const name of Object.keys(POSE_EYES) as PoseName[]) loadPose(name).catch(() => {});
        },
        () => {}, // art missing: keep whatever he was showing
      );
    },
    look(value) {
      target = value;
      wake();
    },
    resize(cssPixels) {
      const pixels = Math.min(ART, Math.round(cssPixels * Math.min(window.devicePixelRatio || 1, 3)));
      if (pixels <= canvas.width && painted) return; // shrinking: the browser scales it down
      canvas.width = canvas.height = face.width = face.height = pixels;
      painted = "";
      wake();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      reducedMotion.removeEventListener("change", wake);
      canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
