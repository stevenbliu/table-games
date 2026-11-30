import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { BuildMode, GameView } from '../types';
import Land from './Land';
import Ocean from './Ocean';
import {
  City,
  NumberToken,
  Port,
  Road,
  RoadSpot,
  Robber,
  Settlement,
  UpgradeSpot,
  VertexSpot,
} from './pieces';
import { reducedMotion, TOP, UNIT_X, type Point } from './space';

interface BoardProps {
  game: GameView;
  mode?: BuildMode;
  /** A slowly turning scene with no controls, for the home and login pages. */
  showcase?: boolean;
  onSettlement?: (vertex: number) => void;
  onCity?: (vertex: number) => void;
  onRoad?: (edge: number) => void;
  onRobber?: (tile: number) => void;
}

const nothing = () => {};
const VIEW = new THREE.Vector3(0, 13.2, 10.4).normalize();

/** Keep the whole island in view at any panel size. */
function FitCamera({ showcase }: { showcase: boolean }) {
  const { camera, size } = useThree();
  const fitted = useRef(false);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const aspect = size.width / size.height;
    const distance = Math.max(4.55 / half, 5.4 / (half * aspect)) * (showcase ? 1.04 : 1);
    // On a later resize keep the angle the player has turned to.
    cam.position.copy(fitted.current ? cam.position : VIEW).setLength(distance);
    fitted.current = true;
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
  }, [camera, size, showcase]);
  return null;
}

function Turntable({ children, on }: { children: React.ReactNode; on: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (on && ref.current && !reducedMotion()) ref.current.rotation.y += Math.min(delta, 0.05) * 0.07;
  });
  return <group ref={ref}>{children}</group>;
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#dff1ff', '#7a6a4a', 1.15]} />
      <directionalLight
        position={[-6, 10, 4]}
        intensity={2.5}
        color="#fff0d2"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.02}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
        shadow-camera-near={1}
        shadow-camera-far={25}
      />
      <directionalLight position={[7, 5, -6]} intensity={0.5} color="#9cc7ff" />
    </>
  );
}

export default function Board3D({
  game,
  mode = null,
  showcase = false,
  onSettlement = nothing,
  onCity = nothing,
  onRoad = nothing,
  onRobber = nothing,
}: BoardProps) {
  const vertex = (id: number, y = TOP): Point => {
    const v = game.vertices[id];
    return [v.x * UNIT_X, y, v.y * 0.5];
  };
  const tile = (id: number, y = 0): Point => {
    const t = game.tiles[id];
    return [(2 * t.q + t.r) * UNIT_X, y, t.r * 1.5];
  };
  const color = (seat: number) => game.players[seat].color;
  const legal = game.me?.legal;
  const mine = game.me ? color(game.me.seat) : '#ffffff';
  const robber = tile(game.robber);

  useEffect(() => {
    // A spot can vanish while hovered; don't leave the pointer cursor behind.
    document.body.style.cursor = '';
  }, [mode, game.phase]);

  return (
    <Canvas
      shadows
      camera={{ position: [0, 13.2, 10.4], fov: 32, near: 0.5, far: 80 }}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true }}
    >
      <FitCamera showcase={showcase} />
      <Lights />
      {!showcase && (
        <OrbitControls
          makeDefault
          enablePan={false}
          minPolarAngle={0.15}
          maxPolarAngle={Math.PI / 2.7}
          minDistance={8}
          maxDistance={32}
          enableDamping
          dampingFactor={0.12}
        />
      )}

      <Turntable on={showcase}>
        <Ocean still={reducedMotion()} />
        <Land game={game} onRobber={onRobber} />

        {game.tiles.map((t) => {
          if (!t.token) return null;
          const [x, , z] = tile(t.id);
          return <NumberToken key={t.id} value={t.token} position={[x, TOP + 0.04, z + 0.1]} />;
        })}

        {game.ports.map((port) => {
          const [a, b] = game.edges[port.edge];
          return <Port key={port.edge} a={vertex(a, 0)} b={vertex(b, 0)} type={port.type} />;
        })}

        <Robber position={[robber[0], TOP, robber[2] - 0.36]} />

        {game.roads.map(({ edge, owner }) => {
          const [a, b] = game.edges[edge];
          return <Road key={edge} start={vertex(a, 0.16)} end={vertex(b, 0.16)} color={color(owner)} />;
        })}

        {game.buildings.map(({ vertex: v, owner, kind }) =>
          kind === 'city' ? (
            <City key={`city-${v}`} position={vertex(v, 0.14)} color={color(owner)} />
          ) : (
            <Settlement key={v} position={vertex(v, 0.14)} color={color(owner)} />
          )
        )}

        {mode === 'settlement' &&
          legal?.settlements.map((v) => (
            <VertexSpot key={v} position={vertex(v)} color={mine} onClick={() => onSettlement(v)} />
          ))}
        {mode === 'city' &&
          legal?.cities.map((v) => (
            <UpgradeSpot key={v} position={vertex(v)} onClick={() => onCity(v)} />
          ))}
        {mode === 'road' &&
          legal?.roads.map((e) => {
            const [a, b] = game.edges[e];
            return (
              <RoadSpot
                key={e}
                start={vertex(a, 0.16)}
                end={vertex(b, 0.16)}
                color={mine}
                onClick={() => onRoad(e)}
              />
            );
          })}
      </Turntable>
    </Canvas>
  );
}
