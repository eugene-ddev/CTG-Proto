import { Color, DoubleSide, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three';
import { CONTOUR_STEPS, FIRE_CONTOUR_STEPS, FIRE_HAZE_COLORS, SINGLE_BURN_OPACITY, elementOutline, type ElementBand } from '../render/elementalContours';

const CLOUD_STYLE = {
  freeze: { tint: 0x55abdc, highlight: 0xe6faff, drift: 0.76, opacity: 1 },
  poison: { tint: 0x338b29, highlight: 0xb4f565, drift: 1.35, opacity: 1 },
  burn: { tint: FIRE_HAZE_COLORS.red, highlight: FIRE_HAZE_COLORS.hot, drift: 3.7, opacity: 1 },
} as const;

const CLOUD_SHADER = `
  uniform float time, seed, drift, opacity;
  uniform vec3 tint, highlight;
  #ifdef FIRE_CONTOUR
    uniform vec3 orange;
  #endif
  varying vec2 elementUv;

  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 w = f * f * (3.0 - 2.0 * f);
    vec4 n = fract(sin(vec4(dot(i, vec2(127.1, 311.7))) + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453);
    return mix(mix(n.x, n.y, w.x), mix(n.z, n.w, w.x), w.y);
  }

  void main() {
    float x = 2.0 * elementUv.x - 1.0;
    float y = elementUv.y;
    float edge = 1.0 - abs(x);
    vec2 p = vec2(x * 2.8 + seed + sin(y * 10.0 - time * drift) * 0.4, y * 7.0 - time * drift);
    float clouds = noise(p) * 0.70 + noise(p * 2.5) * 0.30;
    float density = smoothstep(0.15, 0.88, clouds);
    vec3 color = mix(tint, highlight, 0.18 + density * 0.72);
    float edgeFade = smoothstep(0.0, 0.50, edge) * smoothstep(0.0, 0.14, y) * (1.0 - smoothstep(0.87, 1.0, y));
    float alpha = edgeFade * (0.25 + 0.35 * density);
    #ifdef FIRE_CONTOUR
      float ribbons = noise(vec2(x * 5.3 + seed + clouds, y * 4.6 - time * drift * 1.25));
      float detail = noise(p * 4.1 + vec2(ribbons, 0.0));
      float heat = smoothstep(0.16, 0.86, density * 0.50 + ribbons * 0.37 + detail * 0.13);
      float warmth = heat * (0.74 + 0.26 * edge);
      color = mix(tint, orange, smoothstep(0.12, 0.58, warmth));
      color = mix(color, highlight, smoothstep(0.50, 0.92, warmth));
      float rim = smoothstep(0.0, 0.58, edge);
      float caps = smoothstep(0.0, 0.16, y) * (1.0 - smoothstep(0.84, 1.0, y));
      alpha = rim * caps * (0.30 + 0.58 * heat);
    #endif
    gl_FragColor = vec4(color, alpha * opacity);
    #include <colorspace_fragment>
  }
`;

export function elementContour(band: ElementBand, time: { value: number }, seed: number) {
  const { effect, compact } = band;
  const fire = effect === 'burn';
  const steps = fire ? FIRE_CONTOUR_STEPS : CONTOUR_STEPS;
  const rows = new Float32Array((steps + 1) * 4);
  const origin = new Vector2();
  const clipScale = new Vector2();
  const depthLine = new Vector3();
  const style = CLOUD_STYLE[effect];
  const material = new ShaderMaterial({
    side: DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
    defines: fire ? { FIRE_CONTOUR: 1 } : {},
    uniforms: {
      rows: { value: rows }, origin: { value: origin }, clipScale: { value: clipScale }, depthLine: { value: depthLine },
      time, seed: { value: seed }, tint: { value: new Color(style.tint) }, highlight: { value: new Color(style.highlight) },
      drift: { value: style.drift }, opacity: { value: compact ? SINGLE_BURN_OPACITY : style.opacity },
      ...(fire ? { orange: { value: new Color(FIRE_HAZE_COLORS.orange) } } : {}),
    },
    vertexShader: `
      uniform vec4 rows[${steps + 1}];
      uniform vec2 origin, clipScale;
      uniform vec3 depthLine;
      varying vec2 elementUv;
      void main() {
        elementUv = uv;
        vec4 row = rows[int(uv.y * ${steps}.0 + 0.5)];
        vec2 p = mix(row.xy, row.zw, uv.x);
        gl_Position = vec4(origin + p * clipScale, depthLine.x + dot(depthLine.yz, p), 1.0);
      }
    `,
    fragmentShader: CLOUD_SHADER,
  });
  const mesh = new Mesh(new PlaneGeometry(1, 1, 1, steps), material);
  mesh.position.set(...band.centre);
  mesh.frustumCulled = false;
  const view = new Matrix4();
  const clip = new Matrix4();
  const eye = new Vector3();
  const base = new Vector3();
  const tip = new Vector3();
  const points = band.vertices.map(() => new Vector3());

  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    view.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
    clip.multiplyMatrices(camera.projectionMatrix, view);
    eye.setFromMatrixPosition(view);
    const projection = camera.projectionMatrix.elements;
    const w = projection[11] * eye.z + projection[15];
    const scale = base.setFromMatrixColumn(view, 1).length();
    clipScale.set(projection[0] * scale / w, -projection[5] * scale / w);
    // Угол к камере меняет ширину силуэта, включая разворот и зеркальную руку.
    base.set(0, 0, 0).applyMatrix4(clip);
    tip.set(0, 1, 0).applyMatrix4(clip);
    origin.set(base.x, base.y);
    tip.set((tip.x - base.x) / clipScale.x, (tip.y - base.y) / clipScale.y, tip.z - base.z);
    const slope = tip.z / Math.max(0.20, tip.x * tip.x + tip.y * tip.y);
    depthLine.set(Infinity, slope * tip.x, slope * tip.y);
    const [cx, cy, cz] = band.centre;
    for (const [i, point] of points.entries()) {
      const [x, y, z] = band.vertices[i];
      point.set(x - cx, y - cy, z - cz).applyMatrix4(clip);
      point.x = (point.x - base.x) / clipScale.x;
      point.y = (point.y - base.y) / clipScale.y;
      depthLine.x = Math.min(depthLine.x, point.z - depthLine.y * point.x - depthLine.z * point.y);
    }
    // Плоскость сохраняет наклон модели и перекрывается объектами перед ней.
    const bias = eye.setZ(eye.z + scale * 0.04).applyMatrix4(camera.projectionMatrix).z - base.z;
    depthLine.x += bias;
    elementOutline(rows, points, tip, effect, time.value, seed, compact);
    material.uniformsNeedUpdate = true;
  };
  return mesh;
}

export type ElementContourMesh = ReturnType<typeof elementContour>;

export function disposeElementContour(mesh: ElementContourMesh) {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
}
