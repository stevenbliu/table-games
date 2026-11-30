import { useRef, useState, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { iconUrl } from '../icons';
import type { Resource } from '../types';
import { useCanvasTexture } from './art';
import { onPick, reducedMotion, type Point } from './space';

const noRaycast = () => null;
const hover = (set: (on: boolean) => void) => ({
  onPointerOver: () => {
    set(true);
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    set(false);
    document.body.style.cursor = '';
  },
});

/** Falls into place with a small bounce when it first appears. */
function DropIn({ children, height = 1.4 }: { children: ReactNode; height?: number }) {
  const ref = useRef<THREE.Group>(null);
  const time = useRef(reducedMotion() ? 1 : 0);
  useFrame((_, delta) => {
    if (!ref.current || time.current > 1.01) return;
    time.current = Math.min(1.02, time.current + Math.min(delta, 0.05) * 1.8);
    const t = Math.min(1, time.current);
    const y = t < 0.6 ? 1 - (t / 0.6) ** 2 : 0.12 * Math.sin(((t - 0.6) / 0.4) * Math.PI) * (1 - t);
    ref.current.position.y = y * height;
  });
  return (
    <group ref={ref} position={[0, reducedMotion() ? 0 : height, 0]}>
      {children}
    </group>
  );
}

const darker = (color: string, k: number) => `#${new THREE.Color(color).multiplyScalar(k).getHexString()}`;

/** A disc lying on the tile that always turns its number to the camera. */
export function NumberToken({
  value,
  position,
  state = 'idle',
}: {
  value: number;
  position: Point;
  /** Hops when its tile pays, shakes when the robber stops it paying. */
  state?: 'idle' | 'hit' | 'blocked';
}) {
  const since = useRef({ state, time: 0 });
  const face = useRef<THREE.MeshStandardMaterial>(null);
  const ref = useRef<THREE.Group>(null);
  const texture = useCanvasTexture(256, String(value), (ctx, s) => {
    const hot = value === 6 || value === 8;
    const g = ctx.createRadialGradient(s * 0.4, s * 0.35, 10, s / 2, s / 2, s * 0.6);
    g.addColorStop(0, '#fffaf0');
    g.addColorStop(1, '#ecdcb6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = hot ? '#b3261e' : '#8b6b3a';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hot ? '#b3261e' : '#2b2118';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${hot ? 122 : 108}px Georgia, "Times New Roman", serif`;
    ctx.fillText(String(value), s / 2, s * 0.45);
    const pips = 6 - Math.abs(7 - value);
    for (let i = 0; i < pips; i++) {
      ctx.beginPath();
      ctx.arc(s / 2 + (i - (pips - 1) / 2) * 24, s * 0.75, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  useFrame(({ camera }, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y = Math.atan2(camera.position.x, camera.position.z);
    if (since.current.state !== state) since.current = { state, time: 0 };
    since.current.time += Math.min(delta, 0.05);
    const t = since.current.time;
    const hop = state === 'hit' && t < 0.9 ? Math.abs(Math.sin((t / 0.45) * Math.PI)) * (0.55 - t * 0.5) : 0;
    const shake = state === 'blocked' && t < 0.6 ? Math.sin(t * 50) * 0.07 * (1 - t / 0.6) : 0;
    ref.current.position.set(position[0] + shake, position[1] + hop, position[2]);
    if (face.current) face.current.emissiveIntensity = state === 'idle' ? 0 : 0.35;
  });
  return (
    <group ref={ref} position={position}>
      <mesh castShadow raycast={noRaycast}>
        <cylinderGeometry args={[0.3, 0.32, 0.06, 32]} />
        <meshStandardMaterial color="#d9c28f" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
        <circleGeometry args={[0.29, 32]} />
        <meshStandardMaterial
          ref={face}
          map={texture}
          color={state === 'blocked' ? '#f0604e' : '#ffffff'}
          roughness={0.7}
          emissive={state === 'blocked' ? '#c4150c' : '#ffcf5c'}
          emissiveIntensity={0}
        />
      </mesh>
    </group>
  );
}

const TRIANGLE = (() => {
  const s = new THREE.Shape();
  s.moveTo(-0.21, 0);
  s.lineTo(0.21, 0);
  s.lineTo(0, 0.18);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: false });
  g.translate(0, 0, -0.18);
  return g;
})();

export function Settlement({ position, color }: { position: Point; color: string }) {
  const roof = darker(color, 0.62);
  return (
    <group position={position} rotation={[0, 0.5, 0]} scale={1.25}>
      <DropIn>
        <mesh position={[0, 0.11, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.32, 0.22, 0.3]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
        <mesh geometry={TRIANGLE} position={[0, 0.22, 0]} castShadow dispose={null}>
          <meshStandardMaterial color={roof} roughness={0.7} />
        </mesh>
        <mesh position={[0.09, 0.36, -0.06]} castShadow>
          <boxGeometry args={[0.06, 0.16, 0.06]} />
          <meshStandardMaterial color="#8c7a6b" />
        </mesh>
        <mesh position={[0, 0.07, 0.152]}>
          <boxGeometry args={[0.08, 0.14, 0.01]} />
          <meshStandardMaterial color="#4a2f1b" />
        </mesh>
        {[-0.105, 0.105].map((x) => (
          <mesh key={x} position={[x, 0.13, 0.152]}>
            <boxGeometry args={[0.06, 0.06, 0.01]} />
            <meshStandardMaterial color="#ffe9a8" emissive="#ffcf5c" emissiveIntensity={0.7} />
          </mesh>
        ))}
      </DropIn>
    </group>
  );
}

function Tower({ x, z, h, color }: { x: number; z: number; h: number; color: string }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.095, 0.11, h, 10]} />
        <meshStandardMaterial color="#d8d2c6" roughness={0.8} />
      </mesh>
      <mesh position={[0, h + 0.11, 0]} castShadow>
        <coneGeometry args={[0.135, 0.22, 10]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      <mesh position={[0, h * 0.7, 0.1]}>
        <boxGeometry args={[0.03, 0.07, 0.02]} />
        <meshStandardMaterial color="#ffe9a8" emissive="#ffcf5c" emissiveIntensity={0.7} />
      </mesh>
    </group>
  );
}

export function City({ position, color }: { position: Point; color: string }) {
  const flag = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (flag.current) flag.current.rotation.y = Math.sin(clock.elapsedTime * 2.5) * 0.35;
  });
  return (
    <group position={position} rotation={[0, 0.35, 0]} scale={1.15}>
      <DropIn>
        <mesh position={[0, 0.13, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.5, 0.26, 0.34]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
        {[-0.2, -0.07, 0.07, 0.2].map((x) => (
          <mesh key={x} position={[x, 0.29, 0.14]} castShadow>
            <boxGeometry args={[0.07, 0.07, 0.06]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 0.08, 0.172]}>
          <boxGeometry args={[0.11, 0.16, 0.01]} />
          <meshStandardMaterial color="#4a2f1b" />
        </mesh>
        <Tower x={-0.24} z={0.04} h={0.4} color={darker(color, 0.7)} />
        <Tower x={0.24} z={0.04} h={0.4} color={darker(color, 0.7)} />
        <Tower x={0} z={-0.1} h={0.62} color={color} />
        <mesh position={[0, 0.98, -0.1]}>
          <cylinderGeometry args={[0.008, 0.008, 0.3, 6]} />
          <meshStandardMaterial color="#5a4632" />
        </mesh>
        <mesh ref={flag} position={[0, 1.06, -0.1]}>
          <boxGeometry args={[0.22, 0.11, 0.008]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} />
        </mesh>
      </DropIn>
    </group>
  );
}

function between(start: Point, end: Point) {
  const dx = end[0] - start[0];
  const dz = end[2] - start[2];
  return {
    position: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2] as Point,
    rotation: [0, -Math.atan2(dz, dx), 0] as Point,
    length: Math.hypot(dx, dz),
  };
}

export function Road({ start, end, color }: { start: Point; end: Point; color: string }) {
  const { position, rotation } = between(start, end);
  const edge = darker(color, 0.6);
  return (
    <group position={position} rotation={rotation}>
      <DropIn height={0.8}>
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.6, 0.08, 0.17]} />
          <meshStandardMaterial color={edge} roughness={0.8} />
        </mesh>
        {[-0.225, -0.075, 0.075, 0.225].map((x) => (
          <mesh key={x} position={[x, 0.095, 0]} castShadow>
            <boxGeometry args={[0.125, 0.035, 0.15]} />
            <meshStandardMaterial color={color} roughness={0.55} />
          </mesh>
        ))}
      </DropIn>
    </group>
  );
}

/** A jetty from the coast, two planks wide. */
function Pier({ start, end }: { start: Point; end: Point }) {
  const { position, rotation, length } = between(start, end);
  return (
    <group position={position} rotation={rotation}>
      <mesh castShadow raycast={noRaycast}>
        <boxGeometry args={[length, 0.04, 0.12]} />
        <meshStandardMaterial color="#8b6239" roughness={1} />
      </mesh>
      {[-0.4, 0.4].map((k) => (
        <mesh key={k} position={[k * length, -0.06, 0]} raycast={noRaycast}>
          <cylinderGeometry args={[0.025, 0.025, 0.22, 6]} />
          <meshStandardMaterial color="#5c3f22" />
        </mesh>
      ))}
    </group>
  );
}

/** A moored trading ship whose sail shows what the port trades. */
export function Port({
  a,
  b,
  type,
}: {
  a: Point;
  b: Point;
  type: Resource | 'any';
}) {
  const ship = useRef<THREE.Group>(null);
  const mid = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2];
  const len = Math.hypot(mid[0], mid[1]);
  const out = 1 + 0.72 / len;
  const dock: Point = [mid[0] * out, -0.08, mid[1] * out];
  const phase = mid[0] * 3 + mid[1];

  const texture = useCanvasTexture(256, type, (ctx, s, refresh) => {
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = type === 'any' ? '#b3432b' : '#c98a2b';
    ctx.fillRect(0, 0, s, 20);
    ctx.fillRect(0, s - 20, s, 20);
    ctx.fillStyle = '#2b2118';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 92px Georgia, "Times New Roman", serif';
    if (type === 'any') {
      ctx.fillText('3:1', s / 2, s / 2);
    } else {
      ctx.font = 'bold 72px Georgia, "Times New Roman", serif';
      ctx.fillText('2:1', s / 2, s * 0.76);
      const image = new Image();
      image.onload = () => {
        ctx.drawImage(image, s * 0.24, s * 0.1, s * 0.52, s * 0.52);
        refresh();
      };
      image.src = iconUrl(type);
    }
  });

  useFrame(({ clock, camera }) => {
    if (!ship.current) return;
    const t = reducedMotion() ? 0 : clock.elapsedTime;
    ship.current.position.y = -0.14 + Math.sin(t * 1.3 + phase) * 0.025;
    ship.current.rotation.z = Math.sin(t * 1.1 + phase) * 0.05;
    ship.current.rotation.y = Math.atan2(camera.position.x, camera.position.z);
  });

  const toward = (p: Point, k: number): Point => [
    p[0] + (dock[0] - p[0]) * k,
    -0.06,
    p[2] + (dock[2] - p[2]) * k,
  ];
  return (
    <group>
      <Pier start={toward(a, 0.1)} end={toward(a, 0.72)} />
      <Pier start={toward(b, 0.1)} end={toward(b, 0.72)} />
      <group ref={ship} position={dock}>
        <mesh position={[0, 0.02, 0]} scale={[1, 0.5, 0.45]} rotation={[0, 0, 0]} castShadow raycast={noRaycast}>
          <sphereGeometry args={[0.3, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <meshStandardMaterial color="#7a4a26" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 0.02, 0]} scale={[1, 1, 0.45]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast}>
          <circleGeometry args={[0.29, 20]} />
          <meshStandardMaterial color="#a5713f" />
        </mesh>
        <mesh position={[0, 0.36, -0.02]} castShadow raycast={noRaycast}>
          <cylinderGeometry args={[0.015, 0.02, 0.72, 6]} />
          <meshStandardMaterial color="#5c3f22" />
        </mesh>
        <mesh position={[0, 0.42, 0.015]} rotation={[-0.25, 0, 0]} castShadow raycast={noRaycast}>
          <planeGeometry args={[0.52, 0.5]} />
          <meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.9} emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.25} />
        </mesh>
      </group>
    </group>
  );
}

/** Glides to its new tile in an arc. */
export function Robber({ position }: { position: Point }) {
  const ref = useRef<THREE.Group>(null);
  const from = useRef(new THREE.Vector3(...position));
  const target = useRef(new THREE.Vector3(...position));
  const time = useRef(1);
  useFrame((_, delta) => {
    if (!ref.current) return;
    if (target.current.x !== position[0] || target.current.z !== position[2]) {
      from.current.copy(ref.current.position);
      target.current.set(...position);
      time.current = reducedMotion() ? 1 : 0;
    }
    time.current = Math.min(1, time.current + Math.min(delta, 0.05) * 1.4);
    const t = time.current;
    const k = t * t * (3 - 2 * t);
    ref.current.position.lerpVectors(from.current, target.current, k);
    ref.current.position.y += Math.sin(k * Math.PI) * 1.1;
  });
  return (
    <group ref={ref} position={position}>
      <mesh position={[0, 0.22, 0]} castShadow raycast={noRaycast}>
        <coneGeometry args={[0.2, 0.5, 12]} />
        <meshStandardMaterial color="#25222b" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.46, 0]} castShadow raycast={noRaycast}>
        <sphereGeometry args={[0.13, 16, 12]} />
        <meshStandardMaterial color="#1b1920" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.58, -0.03]} rotation={[-0.25, 0, 0]} castShadow raycast={noRaycast}>
        <coneGeometry args={[0.12, 0.2, 12]} />
        <meshStandardMaterial color="#25222b" roughness={0.85} />
      </mesh>
      {[-0.045, 0.045].map((x) => (
        <mesh key={x} position={[x, 0.47, 0.12]} raycast={noRaycast}>
          <sphereGeometry args={[0.02, 8, 8]} />
          <meshStandardMaterial color="#ff5a3c" emissive="#ff3b1f" emissiveIntensity={2} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------- build hints

function usePulse(base: number, amount: number) {
  const ref = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.opacity = base + amount * Math.sin(clock.elapsedTime * 4);
  });
  return ref;
}

export function RoadSpot({
  start,
  end,
  color,
  onClick,
}: {
  start: Point;
  end: Point;
  color: string;
  onClick: () => void;
}) {
  const [over, setOver] = useState(false);
  const { position, rotation } = between(start, end);
  const material = usePulse(0.8, 0.2);
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.07, 0]} raycast={noRaycast} scale={over ? 1.12 : 1}>
        <boxGeometry args={[0.58, 0.1, 0.17]} />
        <meshBasicMaterial ref={material} color={over ? color : '#ffffff'} transparent depthTest={false} toneMapped={false} />
      </mesh>
      {/* Larger than it looks, so it is easy to hit. */}
      <mesh position={[0, 0.08, 0]} onClick={onPick(onClick)} {...hover(setOver)}>
        <boxGeometry args={[0.6, 0.24, 0.34]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function VertexSpot({
  position,
  color,
  onClick,
}: {
  position: Point;
  color: string;
  onClick: () => void;
}) {
  const [over, setOver] = useState(false);
  const material = usePulse(0.8, 0.2);
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} scale={over ? 1.3 : 1}>
        <ringGeometry args={[0.12, 0.23, 28]} />
        <meshBasicMaterial ref={material} color={over ? color : '#ffd873'} transparent depthTest={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.1, 0]} onClick={onPick(onClick)} {...hover(setOver)}>
        <sphereGeometry args={[0.24, 12, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Rings a settlement that can become a city. */
export function UpgradeSpot({ position, onClick }: { position: Point; onClick: () => void }) {
  const [over, setOver] = useState(false);
  const material = usePulse(0.7, 0.25);
  return (
    <group position={position}>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noRaycast} scale={over ? 1.15 : 1}>
        <ringGeometry args={[0.32, 0.42, 36]} />
        <meshBasicMaterial ref={material} color="#ffd873" transparent depthTest={false} />
      </mesh>
      <mesh position={[0, 0.2, 0]} onClick={onPick(onClick)} {...hover(setOver)}>
        <sphereGeometry args={[0.4, 12, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
