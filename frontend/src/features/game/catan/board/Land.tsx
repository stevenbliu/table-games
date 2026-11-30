// The island: beach, hex tiles and the instanced scenery that stands on them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { GameView } from '../types';
import type { Hit } from './Board3D';
import { GROUND, groundTexture, seeded, type Terrain } from './art';
import { onPick, TOP, UNIT_X, type Point } from './space';

function hexShape(radius: number) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 3;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

const TILE_GEOMETRY = new THREE.ExtrudeGeometry(hexShape(0.9), {
  depth: 0.24,
  bevelEnabled: true,
  bevelSize: 0.05,
  bevelThickness: 0.05,
  bevelSegments: 2,
});
TILE_GEOMETRY.rotateX(-Math.PI / 2);

const BEACH_GEOMETRY = new THREE.ExtrudeGeometry(hexShape(1.16), {
  depth: 0.1,
  bevelEnabled: true,
  bevelSize: 0.1,
  bevelThickness: 0.08,
  bevelSegments: 3,
});
BEACH_GEOMETRY.rotateX(-Math.PI / 2);

const tileCentre = (t: GameView['tiles'][number]): Point => [
  (2 * t.q + t.r) * UNIT_X,
  0,
  t.r * 1.5,
];

function Tile({
  position,
  terrain,
  selectable,
  active,
  flash,
  onClick,
}: {
  position: Point;
  terrain: Terrain;
  selectable: boolean;
  active: boolean;
  flash: 'paid' | 'blocked' | null;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  const top = useRef<THREE.MeshStandardMaterial>(null);
  const glow = selectable ? (hover ? 0.5 : 0.1) : 0;

  useFrame(({ clock }) => {
    if (!top.current) return;
    const pulse = flash
      ? 0.5 + 0.25 * Math.sin(clock.elapsedTime * 14)
      : active ? 0.22 + 0.16 * Math.sin(clock.elapsedTime * 4) : 0;
    top.current.emissiveIntensity = Math.max(glow, pulse);
  });

  return (
    <mesh
      geometry={TILE_GEOMETRY}
      position={[position[0], TOP - 0.29, position[2]]}
      receiveShadow
      castShadow
      onClick={selectable ? onPick(onClick) : undefined}
      onPointerOver={
        selectable
          ? (e: ThreeEvent<PointerEvent>) => {
              e.stopPropagation();
              setHover(true);
            }
          : undefined
      }
      onPointerOut={() => setHover(false)}
    >
      <meshStandardMaterial
        ref={top}
        attach="material-0"
        map={groundTexture(terrain)}
        color={flash === 'blocked' ? '#e0402f' : '#ffffff'}
        roughness={0.95}
        emissive={flash === 'blocked' ? '#c4150c' : selectable ? '#ffffff' : '#ffd873'}
      />
      <meshStandardMaterial attach="material-1" color={GROUND[terrain].side} roughness={1} />
    </mesh>
  );
}

// ---------------------------------------------------------------- scenery

type Kind = keyof typeof KINDS;
interface Item {
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

const flat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...extra });

/** Geometries have their base at y = 0 unless noted. */
const lifted = <T extends THREE.BufferGeometry>(g: T, y: number) => g.translate(0, y, 0) as T;

const KINDS = {
  trunk: [lifted(new THREE.CylinderGeometry(0.02, 0.03, 0.12, 6), 0.06), flat('#ffffff')],
  leaf: [lifted(new THREE.ConeGeometry(0.11, 0.2, 7), 0.1), flat('#ffffff')],
  rock: [new THREE.DodecahedronGeometry(0.08), flat('#ffffff')],
  peak: [lifted(new THREE.ConeGeometry(0.26, 0.6, 6), 0.3), flat('#ffffff')],
  snow: [lifted(new THREE.ConeGeometry(0.115, 0.25, 6), 0.125), flat('#ffffff', { roughness: 0.5 })],
  ball: [new THREE.IcosahedronGeometry(0.08, 1), flat('#ffffff')],
  box: [lifted(new THREE.BoxGeometry(1, 1, 1), 0.5), flat('#ffffff')],
  stalk: [lifted(new THREE.ConeGeometry(0.02, 0.15, 4), 0.075), flat('#ffffff')],
  bale: [new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12).rotateZ(Math.PI / 2), flat('#ffffff')],
  mound: [new THREE.SphereGeometry(0.2, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), flat('#ffffff')],
  post: [lifted(new THREE.CapsuleGeometry(0.03, 0.14, 3, 8), 0.1), flat('#ffffff')],
} satisfies Record<string, [THREE.BufferGeometry, THREE.Material]>;

const AXES: [number, number][] = [
  [1, 0],
  [0.5, Math.sqrt(3) / 2],
  [-0.5, Math.sqrt(3) / 2],
];
const TOKEN_CLEARING = 0.36;
const TOKEN_Z = 0.1;

/** Inside the tile, off the roads and clear of the number token. */
function clear(x: number, z: number, margin: number) {
  const inside = AXES.every(([ax, az]) => Math.abs(x * ax + z * az) < 0.78 - margin);
  return inside && Math.hypot(x, z) < 0.86 - margin && Math.hypot(x, z - TOKEN_Z) > TOKEN_CLEARING + margin;
}

function buildScenery(tiles: GameView['tiles']): Map<Kind, Item[]> {
  const out = new Map<Kind, Item[]>();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();

  for (const t of tiles) {
    const [cx, , cz] = tileCentre(t);
    const rnd = seeded(t.id * 7919 + t.terrain.charCodeAt(0) + (t.token ?? 0));
    const range = (a: number, b: number) => a + (b - a) * rnd();

    const add = (
      kind: Kind,
      [x, y, z]: Point,
      scale: number | Point,
      color: string,
      [rx, ry, rz]: Point = [0, 0, 0]
    ) => {
      const s: Point = typeof scale === 'number' ? [scale, scale, scale] : scale;
      const item = {
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(cx + x, TOP + y, cz + z),
          q.setFromEuler(euler.set(rx, ry, rz)).clone(),
          new THREE.Vector3(...s)
        ),
        color: new THREE.Color(color),
      };
      const list = out.get(kind);
      if (list) list.push(item);
      else out.set(kind, [item]);
    };

    /** Random spots at least `gap` apart. */
    const spots = (count: number, gap: number, margin: number, minZ = -1) => {
      const found: [number, number][] = [];
      for (let tries = 0; tries < count * 40 && found.length < count; tries++) {
        const x = range(-0.8, 0.8);
        const z = range(Math.max(-0.85, minZ), 0.85);
        if (clear(x, z, margin) && found.every(([a, b]) => Math.hypot(a - x, b - z) > gap)) {
          found.push([x, z]);
        }
      }
      return found;
    };
    const pick = (...colors: string[]) => colors[Math.floor(rnd() * colors.length)];

    if (t.terrain === 'wood') {
      for (const [x, z] of spots(22, 0.13, 0.06)) {
        const s = range(0.85, 1.45);
        const c = pick('#1f5b34', '#2a6b3a', '#357a3c', '#24643f');
        const turn = range(0, 3);
        add('trunk', [x, 0, z], s, '#6b4526');
        add('leaf', [x, 0.08 * s, z], s, c, [0, turn, 0]);
        add('leaf', [x, 0.18 * s, z], s * 0.78, c, [0, turn + 0.5, 0]);
        add('leaf', [x, 0.27 * s, z], s * 0.54, c, [0, turn + 1, 0]);
      }
    } else if (t.terrain === 'ore') {
      const back: [number, number, number][] = [
        [-0.34, -0.36, 1.1],
        [0.02, -0.48, 1.45],
        [0.38, -0.34, 1.0],
        [-0.56, -0.02, 0.75],
        [0.57, 0.02, 0.7],
      ];
      for (const [x, z, s] of back) {
        const turn = range(0, 3);
        const size = s * range(0.92, 1.08);
        add('peak', [x, -0.02, z], size, pick('#727a86', '#7f8793', '#666e7a'), [0, turn, 0]);
        add('snow', [x, 0.365 * size, z], size, '#f4f8ff', [0, turn, 0]);
      }
      for (const [x, z] of spots(9, 0.15, 0.04)) {
        add('rock', [x, 0.02, z], range(0.5, 1), pick('#8b929c', '#747b86', '#9da5b0'), [rnd() * 3, rnd() * 3, 0]);
      }
    } else if (t.terrain === 'wool') {
      for (const [x, z] of spots(6, 0.27, 0.1)) {
        const a = range(0, Math.PI * 2);
        const s = range(0.9, 1.15);
        const dx = Math.cos(a) * 0.085 * s;
        const dz = -Math.sin(a) * 0.085 * s;
        add('ball', [x, 0.1 * s, z], [1.15 * s, 0.95 * s, 0.9 * s], '#fbf7ee', [0, a, 0]);
        add('ball', [x + dx, 0.13 * s, z + dz], 0.46 * s, '#3b332e');
        for (const [lx, lz] of [[0.04, 0.03], [0.04, -0.03], [-0.04, 0.03], [-0.04, -0.03]]) {
          const px = lx * Math.cos(a) + lz * Math.sin(a);
          const pz = -lx * Math.sin(a) + lz * Math.cos(a);
          add('box', [x + px * s, 0, z + pz * s], [0.018, 0.06, 0.018], '#3b332e');
        }
      }
      for (const [x, z] of spots(14, 0.1, 0.04)) {
        add('ball', [x, 0.01, z], [0.35, 0.22, 0.35], pick('#6dab39', '#f6e26b', '#ffffff', '#e99bb8'));
      }
      // A run of fence along the back.
      for (let i = 0; i < 5; i++) add('box', [-0.36 + i * 0.18, 0, -0.62], [0.025, 0.13, 0.025], '#8a6238');
      add('box', [0, 0.05, -0.62], [0.74, 0.018, 0.015], '#9c7344');
      add('box', [0, 0.09, -0.62], [0.74, 0.018, 0.015], '#9c7344');
    } else if (t.terrain === 'grain') {
      for (let gx = -0.8; gx <= 0.8; gx += 0.075) {
        for (let gz = -0.8; gz <= 0.8; gz += 0.085) {
          const x = gx + range(-0.015, 0.015) + gz * 0.15;
          const z = gz + range(-0.015, 0.015);
          // Paths through the crop.
          if (!clear(x, z, 0.03) || Math.abs(x - z * 0.4 - 0.38) < 0.05) continue;
          add(
            'stalk',
            [x, 0, z],
            [1.1, range(0.8, 1.35), 1.1],
            pick('#f2c94c', '#e8b93a', '#f7d774', '#dca92f'),
            [range(-0.14, 0.14), rnd() * 3, range(-0.14, 0.14)]
          );
        }
      }
      for (const [x, z] of spots(3, 0.4, 0.12)) {
        add('bale', [x, 0.08, z], 1.15, '#d9a441', [0, rnd() * 3, 0]);
      }
    } else if (t.terrain === 'brick') {
      for (const [x, z] of [[-0.4, -0.36], [0.06, -0.52], [0.46, -0.22]] as [number, number][]) {
        add('mound', [x, -0.02, z], [range(1, 1.3), range(0.9, 1.4), range(1, 1.2)], pick('#a94f2c', '#b65a33', '#9c4726'), [0, rnd() * 3, 0]);
      }
      // Stacks of fired bricks.
      for (const [x, z] of spots(5, 0.28, 0.12, -0.2)) {
        const turn = rnd() * 3;
        const along = [Math.cos(turn), -Math.sin(turn)];
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3 - row; col++) {
            const d = (col - (2 - row) / 2) * 0.075;
            add('box', [x + along[0] * d, row * 0.042, z + along[1] * d], [0.068, 0.038, 0.09], pick('#d0633b', '#c2552f', '#dd7550'), [0, turn, 0]);
          }
        }
      }
      for (const [x, z] of spots(6, 0.14, 0.04)) {
        add('rock', [x, 0.01, z], range(0.35, 0.65), pick('#c9764d', '#9c4726'), [rnd() * 3, rnd() * 3, 0]);
      }
    } else {
      for (const [x, z] of spots(5, 0.28, 0.12)) {
        add('mound', [x, -0.04, z], [range(0.7, 1.2), 0.45, range(0.5, 0.8)], pick('#ecd9a5', '#dcc48a'), [0, rnd() * 3, 0]);
      }
      for (const [x, z] of spots(3, 0.4, 0.14)) {
        const s = range(1, 1.35);
        add('post', [x, 0, z], s, '#4f8a4a');
        add('post', [x + 0.06 * s, 0.06 * s, z], s * 0.5, '#5b9953', [0, 0, -0.7]);
        add('post', [x - 0.06 * s, 0.03 * s, z], s * 0.5, '#5b9953', [0, 0, 0.7]);
      }
      for (const [x, z] of spots(5, 0.15, 0.05)) {
        add('rock', [x, 0.01, z], range(0.35, 0.7), '#bfa56b', [rnd() * 3, rnd() * 3, 0]);
      }
    }
  }
  return out;
}

function Instances({ kind, items }: { kind: Kind; items: Item[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const [geometry, material] = KINDS[kind];
  useLayoutEffect(() => {
    const mesh = ref.current!;
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      mesh.setColorAt(i, item.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh
      key={items.length}
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow
      receiveShadow
      raycast={() => null}
      dispose={null} // geometry and material are shared
    />
  );
}

export default function Land({
  game,
  rolled,
  hit,
  onRobber,
}: {
  game: GameView;
  rolled: number;
  hit: Hit | null;
  onRobber: (tile: number) => void;
}) {
  // Tiles never change during a game, but a new array arrives with every update.
  const layout = game.tiles.map((t) => `${t.terrain}${t.token}`).join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scenery = useMemo(() => buildScenery(game.tiles), [layout]);
  const beach = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#ecd8a2', roughness: 1 }),
    []
  );
  useEffect(() => () => beach.dispose(), [beach]);

  const legal = game.me?.legal.robber;

  return (
    <group>
      {game.tiles.map((t) => {
        const centre = tileCentre(t);
        return (
          <group key={t.id}>
            <mesh
              geometry={BEACH_GEOMETRY}
              material={beach}
              position={[centre[0], -0.28, centre[2]]}
              receiveShadow
              raycast={() => null}
              dispose={null}
            />
            <Tile
              position={centre}
              terrain={t.terrain}
              selectable={!!legal && String(t.id) in legal}
              active={t.token === rolled && t.id !== game.robber}
              flash={
                hit?.blocked === t.id
                  ? 'blocked'
                  : hit && hit.total === t.token && t.id !== game.robber
                    ? 'paid'
                    : null
              }
              onClick={() => onRobber(t.id)}
            />
          </group>
        );
      })}
      {[...scenery].map(([kind, items]) => (
        <Instances key={kind} kind={kind} items={items} />
      ))}
    </group>
  );
}
