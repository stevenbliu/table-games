import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';

export type Point = [number, number, number];

const ignoreRaycast = () => null;

/** Ignore clicks that were really camera drags. */
export const onPick = (handler: () => void) => (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation();
  if (e.delta <= 6) handler();
};

/** Text drawn to a canvas, so no font is fetched and emoji work. */
function useLabelTexture(draw: (ctx: CanvasRenderingContext2D) => void, key: string) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    draw(canvas.getContext('2d')!);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

export function NumberToken({ value, position }: { value: number; position: Point }) {
  const texture = useLabelTexture((ctx) => {
    const hot = value === 6 || value === 8;
    ctx.fillStyle = '#fff7e0';
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#4b3b25';
    ctx.stroke();
    ctx.fillStyle = hot ? '#c1121f' : '#222';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 56px system-ui, sans-serif';
    ctx.fillText(String(value), 64, 58);
    const pips = 6 - Math.abs(7 - value);
    for (let i = 0; i < pips; i++) {
      ctx.beginPath();
      ctx.arc(64 + (i - (pips - 1) / 2) * 13, 98, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }, String(value));
  return (
    <sprite position={position} scale={[0.72, 0.72, 1]} raycast={ignoreRaycast}>
      <spriteMaterial map={texture} />
    </sprite>
  );
}

export function TerrainIcon({ emoji, position }: { emoji: string; position: Point }) {
  const texture = useLabelTexture((ctx) => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '90px system-ui, sans-serif';
    ctx.fillStyle = '#222';
    ctx.fillText(emoji, 64, 70);
  }, emoji);
  return (
    <sprite position={position} scale={[0.42, 0.42, 1]} raycast={ignoreRaycast}>
      <spriteMaterial map={texture} />
    </sprite>
  );
}

export function PortLabel({ text, emoji, position }: { text: string; emoji: string; position: Point }) {
  const texture = useLabelTexture((ctx) => {
    ctx.fillStyle = '#3d2a17';
    ctx.beginPath();
    ctx.roundRect(8, 8, 112, 112, 22);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '50px system-ui, sans-serif';
    ctx.fillText(emoji, 64, 48);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(text, 64, 96);
  }, text + emoji);
  return (
    <sprite position={position} scale={[0.62, 0.62, 1]} raycast={ignoreRaycast}>
      <spriteMaterial map={texture} />
    </sprite>
  );
}

export function Tile({
  position,
  color,
  selectable,
  onClick,
}: {
  position: Point;
  color: string;
  selectable: boolean;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      position={position}
      onClick={selectable ? onPick(onClick) : undefined}
      onPointerOver={selectable ? () => setHover(true) : undefined}
      onPointerOut={() => setHover(false)}
    >
      <cylinderGeometry args={[0.97, 0.99, 0.3, 6]} />
      <meshStandardMaterial
        color={color}
        roughness={0.8}
        emissive={selectable ? '#ffffff' : '#000000'}
        emissiveIntensity={selectable ? (hover ? 0.4 : 0.15) : 0}
      />
    </mesh>
  );
}

export function Settlement({ position, color }: { position: Point; color: string }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.14, 0]}>
        <boxGeometry args={[0.3, 0.28, 0.3]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[0, 0.38, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[0.28, 0.2, 4]} />
        <meshStandardMaterial color={color} />
      </mesh>
    </group>
  );
}

export function City({ position, color }: { position: Point; color: string }) {
  return (
    <group position={position}>
      <mesh position={[0.1, 0.14, 0]}>
        <boxGeometry args={[0.46, 0.28, 0.34]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[-0.1, 0.3, 0]}>
        <boxGeometry args={[0.26, 0.6, 0.3]} />
        <meshStandardMaterial color={color} />
      </mesh>
      <mesh position={[-0.1, 0.72, 0]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[0.24, 0.24, 4]} />
        <meshStandardMaterial color="#f7f7f7" />
      </mesh>
    </group>
  );
}

function roadTransform(start: Point, end: Point) {
  const dx = end[0] - start[0];
  const dz = end[2] - start[2];
  return {
    position: [(start[0] + end[0]) / 2, start[1], (start[2] + end[2]) / 2] as Point,
    rotation: [0, -Math.atan2(dz, dx), 0] as Point,
  };
}

export function Road({ start, end, color }: { start: Point; end: Point; color: string }) {
  return (
    <mesh {...roadTransform(start, end)}>
      <boxGeometry args={[0.62, 0.12, 0.13]} />
      <meshStandardMaterial color={color} />
    </mesh>
  );
}

export function RoadSpot({ start, end, onClick }: { start: Point; end: Point; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      {...roadTransform(start, end)}
      onClick={onPick(onClick)}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => setHover(false)}
    >
      <boxGeometry args={[0.6, 0.16, 0.24]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={hover ? 0.95 : 0.5} />
    </mesh>
  );
}

export function VertexSpot({ position, onClick }: { position: Point; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      position={position}
      onClick={onPick(onClick)}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => setHover(false)}
    >
      <sphereGeometry args={[0.2, 16, 12]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={hover ? 0.95 : 0.55} />
    </mesh>
  );
}

/** Rings a settlement that can become a city. */
export function UpgradeSpot({ position, onClick }: { position: Point; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  return (
    <mesh
      position={[position[0], position[1] + 0.25, position[2]]}
      onClick={onPick(onClick)}
      onPointerOver={() => setHover(true)}
      onPointerOut={() => setHover(false)}
    >
      <sphereGeometry args={[0.42, 16, 12]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={hover ? 0.6 : 0.3} depthWrite={false} />
    </mesh>
  );
}

export function Robber({ position }: { position: Point }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.3, 0]} raycast={ignoreRaycast}>
        <cylinderGeometry args={[0.12, 0.24, 0.6, 16]} />
        <meshStandardMaterial color="#1b1b1f" />
      </mesh>
      <mesh position={[0, 0.7, 0]} raycast={ignoreRaycast}>
        <sphereGeometry args={[0.17, 16, 12]} />
        <meshStandardMaterial color="#1b1b1f" />
      </mesh>
    </group>
  );
}
