// Textures painted on canvases at run time, so nothing is downloaded.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Resource } from '../types';

export type Terrain = Resource | 'desert';

/** Small seeded generator: the same board always looks the same. */
export function seeded(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GROUND: Record<Terrain, { base: string; dark: string; light: string; side: string }> = {
  wood: { base: '#3f7a3a', dark: '#2c5c2c', light: '#57964a', side: '#4a3a24' },
  brick: { base: '#b9603a', dark: '#8f4527', light: '#d07f52', side: '#6f3620' },
  wool: { base: '#86c44c', dark: '#6dab39', light: '#a5dc68', side: '#5a4a26' },
  grain: { base: '#e2b53c', dark: '#c4922a', light: '#f3d068', side: '#7a5a22' },
  ore: { base: '#8b929c', dark: '#6b727d', light: '#a9b0ba', side: '#4d525b' },
  desert: { base: '#e3cf98', dark: '#cdb377', light: '#f2e3b8', side: '#a08650' },
};

function paintGround(terrain: Terrain): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const { base, dark, light } = GROUND[terrain];
  const rnd = seeded(terrain.length * 31 + terrain.charCodeAt(0));
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Soft patches.
  for (let i = 0; i < 60; i++) {
    const r = 12 + rnd() * 38;
    const x = rnd() * size;
    const y = rnd() * size;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rnd() < 0.5 ? dark : light);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalAlpha = 1;

  if (terrain === 'grain') {
    ctx.strokeStyle = dark;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 5;
    for (let x = -size; x < size * 2; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + size * 0.35, size);
      ctx.stroke();
    }
  } else if (terrain === 'brick' || terrain === 'desert') {
    ctx.strokeStyle = terrain === 'brick' ? dark : light;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 3;
    for (let y = 8; y < size; y += 20) {
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) ctx.lineTo(x, y + Math.sin(x / 26 + y) * 5);
      ctx.stroke();
    }
  } else if (terrain !== 'ore') {
    // Grass blades.
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 700; i++) {
      ctx.strokeStyle = rnd() < 0.5 ? dark : light;
      const x = rnd() * size;
      const y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5);
      ctx.stroke();
    }
  } else {
    // Cracked rock.
    ctx.strokeStyle = dark;
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < 40; i++) {
      let x = rnd() * size;
      let y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) ctx.lineTo((x += (rnd() - 0.5) * 40), (y += (rnd() - 0.5) * 40));
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  return canvas;
}

const groundCache = new Map<Terrain, THREE.Texture>();

/** Shared by every tile of a terrain and kept for the life of the page. */
export function groundTexture(terrain: Terrain): THREE.Texture {
  let texture = groundCache.get(terrain);
  if (!texture) {
    texture = new THREE.CanvasTexture(paintGround(terrain));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(0.5, 0.5);
    texture.offset.set(0.5, 0.5);
    texture.anisotropy = 4;
    groundCache.set(terrain, texture);
  }
  return texture;
}

export function useCanvasTexture(
  size: number,
  key: string,
  draw: (ctx: CanvasRenderingContext2D, size: number, refresh: () => void) => void
) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    draw(canvas.getContext('2d')!, size, () => (t.needsUpdate = true));
    return t;
    // `key` stands for everything `draw` uses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, key]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}
