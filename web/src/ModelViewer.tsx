import { useEffect, useRef, useState } from 'react';
import {
  AmbientLight,
  AnimationMixer,
  Box3,
  Color,
  DataTexture,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  LoadingManager,
  LoopOnce,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShadowMaterial,
  Timer,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
  type Material,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Button } from '@/components/ui/button';
import type { GameLook } from '../../server/project.ts';

type Props = { link: string; title: string; stage?: GameLook; picture: string };

const BLEND_S = 0.12;
/** These go on until something else is played. */
const LOOPS = /^(idle|walk|run|fly|swim|crawl)/i;
/** How bright each step of cartoon light is, from the shadow side to the lit side. */
const TOON_STEPS = [120, 175, 225, 255];

function toonSteps() {
  const steps = new DataTexture(new Uint8Array(TOON_STEPS), TOON_STEPS.length, 1, RedFormat);
  steps.minFilter = NearestFilter;
  steps.magFilter = NearestFilter;
  steps.needsUpdate = true;
  return steps;
}

/** Models hold their own pictures. Anything else they point to is not loaded. */
function ownFilesOnly(link: string) {
  const files = new LoadingManager();
  files.setURLModifier((url) => (url === link || /^(blob|data):/.test(url) ? url : 'data:,'));
  return new GLTFLoader(files);
}

function canDraw() {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
}

const SOFT: GameLook = {};

function setUpScene(stage: GameLook) {
  const scene = new Scene();
  const sky = stage.sky ?? '#d8cfc2';
  scene.background = new Color(sky);
  scene.add(stage.toon ? new HemisphereLight('#cfeafc', '#52602a', 1.5) : new HemisphereLight('#ffffff', '#b8a88f', 1.6));
  if (!stage.toon) scene.add(new AmbientLight('#ffffff', 0.4));
  const sun = new DirectionalLight('#fff0d0', stage.toon ? 2.3 : 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun, sun.target);
  return { scene, sun, sky };
}

/** Shows a model in the light of the game, and lets the user turn it and play its animations. */
export default function ModelViewer({ link, title, stage = SOFT, picture }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<(name: string) => void>(() => {});
  const [moves, setMoves] = useState<string[]>([]);
  const [playing, setPlaying] = useState('');
  // Without 3D on this PC there is still the picture.
  const [failed, setFailed] = useState(() => !canDraw());
  const { toon = false, pixelate = 1, sky, ground } = stage;

  useEffect(() => {
    if (failed) return;
    const renderer = new WebGLRenderer({ canvas: canvas.current!, antialias: pixelate === 1 });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const { scene, sun, sky: air } = setUpScene({ toon, sky });
    const camera = new PerspectiveCamera(35, 1, 0.01, 500);
    const controls = new OrbitControls(camera, canvas.current!);
    controls.enableDamping = true;
    controls.enablePan = false;
    const timer = new Timer();
    const steps = toonSteps();
    let mixer: AnimationMixer | null = null;
    let closed = false;

    const box = frame.current!;
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = box;
      if (!width || !height) return;
      renderer.setPixelRatio(pixelate === 1 ? Math.min(devicePixelRatio, 2) : 1);
      renderer.setSize(Math.ceil(width / pixelate), Math.ceil(height / pixelate), false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const watch = new ResizeObserver(resize);
    watch.observe(box);

    ownFilesOnly(link)
      .loadAsync(link)
      .then(({ scene: model, animations }) => {
        if (closed) return;
        scene.add(model);
        model.traverse((part) => {
          if (!(part instanceof Mesh)) return;
          // Bones move the points, so where the mesh itself is says nothing.
          part.frustumCulled = false;
          const { material } = part;
          if (!(material instanceof MeshStandardMaterial) || material.name === 'outline') return;
          part.castShadow = true;
          part.receiveShadow = true;
          if (toon) {
            const { map, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, side } = material;
            part.material = new MeshToonMaterial({ map, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, side, gradientMap: steps });
          }
        });

        const space = new Box3().setFromObject(model, true);
        const middle = space.getCenter(new Vector3());
        const reach = space.getSize(new Vector3()).length() / 2;
        const away = reach / Math.sin((camera.fov * Math.PI) / 360);
        camera.position.copy(middle).add(new Vector3(0.35, 0.22, 1).normalize().multiplyScalar(away * 1.05));
        Object.assign(controls, { minDistance: away * 0.35, maxDistance: away * 2.5 });
        controls.target.copy(middle);
        sun.target.position.copy(middle);
        sun.position.copy(middle).add(new Vector3(0.45, 0.9, 0.65).multiplyScalar(reach * 3));
        const room = reach * 1.8;
        Object.assign(sun.shadow.camera, { left: -room, right: room, top: room, bottom: -room, near: 0.01, far: reach * 9 });
        sun.shadow.normalBias = reach * 0.02;

        const floor = new Group();
        floor.position.y = Math.min(0, space.min.y);
        floor.rotation.x = -Math.PI / 2;
        const plane = new PlaneGeometry(reach * 80, reach * 80);
        if (ground) floor.add(new Mesh(plane, new MeshStandardMaterial({ color: ground, roughness: 1 })));
        const shadow = new Mesh(plane, new ShadowMaterial({ opacity: 0.3 }));
        shadow.position.z = reach * 0.002;
        shadow.receiveShadow = true;
        floor.add(shadow);
        scene.add(floor);
        if (ground) scene.fog = new Fog(air, away * 1.6, away * 6);

        if (animations.length === 0) return;
        const player = new AnimationMixer(model);
        mixer = player;
        const actions = new Map<string, AnimationAction>();
        for (const clip of animations) {
          const action = player.clipAction(clip);
          if (!LOOPS.test(clip.name)) {
            action.setLoop(LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          actions.set(clip.name, action);
        }
        const names = animations.map(({ name }) => name);
        const rest = names.find((name) => /^idle/i.test(name)) ?? names[0]!;
        let now: AnimationAction | null = null;
        play.current = (name) => {
          const next = actions.get(name)!;
          next.reset().play();
          if (now && now !== next) now.crossFadeTo(next, BLEND_S, false);
          now = next;
          setPlaying(name);
        };
        player.addEventListener('finished', ({ action }) => {
          // Whoever dies stays down until something else is played.
          if (action === now && !/^(death|die)/i.test(action.getClip().name)) play.current(rest);
        });
        setMoves(names);
        play.current(rest);
      })
      .catch(() => !closed && setFailed(true));

    renderer.setAnimationLoop((time) => {
      timer.update(time);
      mixer?.update(Math.min(0.05, timer.getDelta()));
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      closed = true;
      watch.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      scene.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        part.geometry.dispose();
        for (const material of [part.material].flat() as Material[]) {
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });
      steps.dispose();
      renderer.dispose();
    };
  }, [failed, link, toon, pixelate, sky, ground]);

  if (failed) {
    return (
      <div className="grid min-h-48 flex-1 place-items-center border bg-muted">
        <img src={picture} alt={title} className="max-h-full min-h-0 w-full object-contain" />
      </div>
    );
  }
  return (
    <>
      {/* The canvas never gives the box its size, or the two would make each other grow. */}
      <div ref={frame} className="relative min-h-72 flex-1 overflow-hidden border max-lg:aspect-square">
        <canvas
          ref={canvas}
          title="Drag to turn it, scroll to get closer"
          className="absolute inset-0 size-full cursor-grab touch-none active:cursor-grabbing"
          style={{ imageRendering: pixelate > 1 ? 'pixelated' : undefined }}
        >
          {title}
        </canvas>
      </div>
      {moves.length > 0 && (
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Animations</legend>
          {moves.map((name) => (
            <Button key={name} size="sm" variant={name === playing ? 'default' : 'outline'} aria-pressed={name === playing} onClick={() => play.current(name)}>
              {name}
            </Button>
          ))}
        </fieldset>
      )}
    </>
  );
}
