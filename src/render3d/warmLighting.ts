import { DirectionalLight, HemisphereLight, SRGBColorSpace, Texture, type Scene } from 'three';

/** Тёплый свет и мягкий контур для моделей на деревянном столе. */
export function applyWarmTavernLighting(scene: Scene) {
  const ambient = new HemisphereLight(0xfff4e6, 0xaa8470, 1.6);
  const key = new DirectionalLight(0xffedcf, 2.65);
  const rim = new DirectionalLight(0xaccbff, 0.78);
  rim.position.set(-8, 7, -7);
  scene.add(ambient, rim);
  return key;
}

export function woodSurfaceTexture(image: HTMLImageElement) {
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
