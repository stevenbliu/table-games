import { useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrthographicCamera } from 'three';
import { typeColorMap, typeEmojiMap } from '../assets/temp_assets';
import type { BuildMode, GameView } from '../types';
import {
  City,
  NumberToken,
  Point,
  PortLabel,
  Road,
  RoadSpot,
  Robber,
  Settlement,
  TerrainIcon,
  Tile,
  UpgradeSpot,
  VertexSpot,
} from './pieces';

const UNIT_X = Math.sqrt(3) / 2;
const TOP = 0.15; // tile surface
const BOARD_SPAN = 12.4; // world units that must fit across the view

const shift = ([x, y, z]: Point, dz: number): Point => [x, y, z + dz];

interface BoardProps {
  game: GameView;
  mode: BuildMode;
  onSettlement: (vertex: number) => void;
  onCity: (vertex: number) => void;
  onRoad: (edge: number) => void;
  onRobber: (tile: number) => void;
}

/** Keep the whole board in view at any panel size. */
function FitCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as OrthographicCamera;
    cam.zoom = Math.min(size.width / BOARD_SPAN, size.height / (BOARD_SPAN * 0.82));
    cam.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

export default function Board3D({ game, mode, onSettlement, onCity, onRoad, onRobber }: BoardProps) {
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

  return (
    <Canvas orthographic camera={{ position: [0, 14, 11], near: 0.1, far: 100 }} dpr={[1, 2]}>
      <FitCamera />
      <ambientLight intensity={1.1} />
      <directionalLight position={[6, 12, 4]} intensity={1.6} />
      <OrbitControls
        makeDefault
        enablePan={false}
        minPolarAngle={0}
        maxPolarAngle={Math.PI / 2.6}
        minZoom={20}
        maxZoom={140}
      />

      <mesh position={[0, -0.25, 0]}>
        <cylinderGeometry args={[5.6, 5.8, 0.2, 48]} />
        <meshStandardMaterial color="#15456b" />
      </mesh>

      {game.tiles.map((t) => (
        <group key={t.id}>
          <Tile
            position={tile(t.id)}
            color={typeColorMap[t.terrain]}
            selectable={!!legal && String(t.id) in legal.robber}
            onClick={() => onRobber(t.id)}
          />
          {t.token && <NumberToken value={t.token} position={shift(tile(t.id, 0.35), 0.16)} />}
          {t.terrain !== 'desert' && (
            <TerrainIcon emoji={typeEmojiMap[t.terrain]} position={shift(tile(t.id, 0.35), -0.5)} />
          )}
        </group>
      ))}

      {game.ports.map((port) => {
        const [a, b] = game.edges[port.edge].map((v) => vertex(v));
        const mid: Point = [(a[0] + b[0]) / 2, 0.2, (a[2] + b[2]) / 2];
        const out = 1 + 0.55 / Math.hypot(mid[0], mid[2]);
        const label: Point = [mid[0] * out, 0.25, mid[2] * out];
        return (
          <group key={port.edge}>
            {[a, b].map((end, i) => (
              <Road
                key={i}
                start={[(label[0] + end[0]) / 2 - 0.01, -0.1, (label[2] + end[2]) / 2]}
                end={[end[0], -0.1, end[2]]}
                color="#8b5a2b"
              />
            ))}
            <PortLabel
              position={label}
              text={port.type === 'any' ? '3:1' : '2:1'}
              emoji={port.type === 'any' ? '❔' : typeEmojiMap[port.type]}
            />
          </group>
        );
      })}

      <Robber position={[tile(game.robber)[0] + 0.42, TOP, tile(game.robber)[2] - 0.3]} />

      {game.roads.map(({ edge, owner }) => {
        const [a, b] = game.edges[edge];
        return <Road key={edge} start={vertex(a, 0.21)} end={vertex(b, 0.21)} color={color(owner)} />;
      })}

      {game.buildings.map(({ vertex: v, owner, kind }) =>
        kind === 'city' ? (
          <City key={v} position={vertex(v)} color={color(owner)} />
        ) : (
          <Settlement key={v} position={vertex(v)} color={color(owner)} />
        )
      )}

      {mode === 'settlement' &&
        legal?.settlements.map((v) => (
          <VertexSpot key={v} position={vertex(v, 0.25)} onClick={() => onSettlement(v)} />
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
              start={vertex(a, 0.24)}
              end={vertex(b, 0.24)}
              onClick={() => onRoad(e)}
            />
          );
        })}
    </Canvas>
  );
}
