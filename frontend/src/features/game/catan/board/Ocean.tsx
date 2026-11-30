import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vPos;
  varying float vWave;
  void main() {
    vPos = position.xy;
    float d = length(position.xy);
    float calm = smoothstep(4.0, 7.0, d);
    vWave = sin(position.x * 0.9 + uTime * 0.8) * 0.5
          + sin(position.y * 1.3 - uTime * 0.6 + position.x * 0.4) * 0.5;
    vec3 p = position;
    p.z += vWave * 0.06 * calm;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  varying vec2 vPos;
  varying float vWave;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Distance to the island: a flat-topped hexagon of radius r.
  float island(vec2 p, float r) {
    p = abs(p);
    return max(dot(p, vec2(0.5, 0.8660254)), p.x) - r;
  }

  void main() {
    float wobble = (noise(vPos * 1.4 + uTime * 0.12) - 0.5) * 0.5;
    float shore = island(vPos, 4.05) + wobble;
    vec3 shallow = vec3(0.20, 0.72, 0.74);
    vec3 mid = vec3(0.05, 0.42, 0.60);
    vec3 deep = vec3(0.02, 0.17, 0.33);
    vec3 color = mix(shallow, mid, smoothstep(0.0, 1.5, shore));
    color = mix(color, deep, smoothstep(1.2, 7.0, shore));

    // Drifting caustics.
    float c = abs(noise(vPos * 2.6 + vec2(uTime * 0.25, -uTime * 0.18)) - noise(vPos * 3.3 - vec2(uTime * 0.2, uTime * 0.22)));
    color += (1.0 - smoothstep(0.0, 0.09, c)) * mix(0.10, 0.035, smoothstep(0.0, 4.0, shore));
    color += vWave * 0.018;

    // Waves rolling on to the beach.
    float band = fract(shore * 0.85 + uTime * 0.16);
    float foam = smoothstep(0.86, 0.98, band) * (1.0 - smoothstep(0.1, 1.7, shore));
    foam *= smoothstep(0.25, 0.55, noise(vPos * 4.0 + uTime * 0.2));
    foam += 1.0 - smoothstep(0.02, 0.2, abs(shore - 0.02));
    color = mix(color, vec3(0.93, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.75);

    // Fade into the page background.
    float fade = 1.0 - smoothstep(9.0, 17.0, length(vPos));
    // The colours above are sRGB; the output step expects linear.
    gl_FragColor = vec4(pow(color, vec3(2.2)), fade);
    #include <colorspace_fragment>
  }
`;

export default function Ocean({ still = false }: { still?: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    if (!still) material.uniforms.uTime.value += Math.min(delta, 0.1);
  });
  return (
    <mesh
      position={[0, -0.22, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      material={material}
      raycast={() => null}
    >
      <planeGeometry args={[36, 36, 72, 72]} />
    </mesh>
  );
}
