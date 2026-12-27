import { RoundedBox, useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { type Character, CHARACTERS } from './characters'
import { createPoser, type Doing, stepPose } from './pose'
import { type Body, createBody, placeBoard, poseBody } from './poseBody'
import { BONES, createBones, type Rig, RIGS, skinGeometry } from './rig'

/** Per-frame rider motion, mutated by the controller and read in useFrame. */
export type CharacterMotion = { -readonly [part in keyof Doing]: Doing[part] } & {
  /** Radians the body pitches against the board, to stay upright on a slope. */
  pitch: number
}

interface RiderCharacterProps {
  readonly character: Character
  /** Color accent for active spell / energy trim */
  readonly spellColor?: string
  /** Per-frame rider motion ref */
  readonly motionRef: React.RefObject<CharacterMotion>
}

/** Served from `public/`, so the path must carry Vite's base: the site lives in a subfolder. */
const modelPath = (file: string) => `${import.meta.env.BASE_URL}models/${file}`

/** Binding pads top out at y = 0.20; the feet sit just into the straps. */
const FEET_Y = 0.18

function createBoardTexture([base, wide, middle, stripe]: Character['board']): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 1024
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = base
  ctx.fillRect(0, 0, 512, 1024)

  // Cyber Grid Lines
  ctx.strokeStyle = '#334155'
  ctx.lineWidth = 3
  for (let y = 0; y < 1024; y += 40) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(512, y)
    ctx.stroke()
  }
  for (let x = 0; x < 512; x += 40) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, 1024)
    ctx.stroke()
  }

  // Matte Deck Racing Stripes
  ctx.fillStyle = wide
  ctx.fillRect(96, 60, 320, 904)

  ctx.fillStyle = middle
  ctx.fillRect(160, 100, 192, 824)

  ctx.fillStyle = stripe
  ctx.fillRect(224, 140, 64, 744)

  // Retro Typography Text
  ctx.fillStyle = '#f8fafc'
  ctx.font = 'bold 44px sans-serif'
  ctx.textAlign = 'center'
  ctx.save()
  ctx.translate(256, 512)
  ctx.rotate(-Math.PI / 2)
  ctx.fillText('SNOW VR ★ 1980', 0, 14)
  ctx.restore()

  return new THREE.CanvasTexture(canvas)
}

/** One copy of each skinned shape, however often its rider is chosen. */
const skinned = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()

/**
 * A rider's model: one unit tall, centred, facing +X, which is across the board.
 * The files have no skeleton, so one is fitted here. `useGLTF` keeps one copy of
 * each file, which is left as it was.
 */
function RiderModel({ file, rig, bodyRef }: { readonly file: string; readonly rig: Rig; readonly bodyRef: React.RefObject<Body | null> }) {
  const { scene } = useGLTF(modelPath(file))
  const { model, body, dispose } = useMemo(() => {
    const model = new THREE.Group()
    const materials: THREE.Material[] = []
    const bones = createBones(rig)
    model.add(bones.hips)
    model.updateMatrixWorld(true)
    const skeleton = new THREE.Skeleton(BONES.map((name) => bones[name]))
    scene.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return
      const { geometry, material } = child as THREE.Mesh
      if (!skinned.has(geometry)) skinned.set(geometry, skinGeometry(geometry, rig))
      // Both sides are drawn: where an arm was cut loose from the body, the inside shows and not the snow behind.
      const cloth = (material as THREE.Material).clone()
      cloth.side = THREE.DoubleSide
      materials.push(cloth)
      const mesh = new THREE.SkinnedMesh(skinned.get(geometry), cloth)
      // Its bounds are those of the pose at rest.
      mesh.frustumCulled = false
      model.add(mesh)
      mesh.bind(skeleton, new THREE.Matrix4())
    })
    const dispose = () => {
      skeleton.dispose()
      for (const cloth of materials) cloth.dispose()
    }
    return { model, dispose, body: createBody(rig, bones) }
  }, [rig, scene])
  useEffect(() => {
    bodyRef.current = body
    return () => { bodyRef.current = null }
  }, [body, bodyRef])
  useEffect(() => dispose, [dispose])
  return <primitive object={model} />
}

const PENGUIN_FILE = CHARACTERS[0].model!
useGLTF.preload(modelPath(PENGUIN_FILE))

/** Whoever is riding, and their board: bent knees, balancing arms, and tricks. */
export function RiderCharacter({ character, spellColor = '#00f0ff', motionRef }: RiderCharacterProps) {
  const { id, model, height, board, signature } = character
  const boardRef = useRef<THREE.Group>(null)
  const bodyRef = useRef<Body>(null)
  const poser = useMemo(createPoser, [])
  const rig = RIGS[model ? id : 'penguin']
  const boardTexture = useMemo(() => createBoardTexture(board), [board])

  useEffect(() => () => boardTexture.dispose(), [boardTexture])

  useFrame((_, delta) => {
    const motion = motionRef.current
    if (!boardRef.current || !motion) return
    stepPose(poser, motion, signature, Math.min(delta, 0.05))
    placeBoard(poser, boardRef.current)
    // The board already rolls everything into a turn; the body follows through a little further.
    if (bodyRef.current) poseBody(bodyRef.current, poser, boardRef.current, height, FEET_Y, motion.pitch, motion.bankRoll * 0.35)
  })

  return (
    <group>
      {/* ─── SNOWBOARD DECK & BINDINGS ─── */}
      <group ref={boardRef}>
        {/* Smooth Rounded Snowboard Base */}
        <RoundedBox position={[0, 0.08, 0]} args={[0.55, 0.07, 2.5]} radius={0.03} smoothness={8}>
          <meshStandardMaterial
            key={boardTexture.uuid}
            map={boardTexture}
            roughness={0.65}
            metalness={0.05}
          />
        </RoundedBox>

        {/* Dynamic Spell Energy Edge Rails */}
        <RoundedBox position={[-0.27, 0.08, 0]} args={[0.02, 0.06, 2.48]} radius={0.008} smoothness={4}>
          <meshStandardMaterial color={spellColor} emissive={spellColor} emissiveIntensity={1.8} />
        </RoundedBox>
        <RoundedBox position={[0.27, 0.08, 0]} args={[0.02, 0.06, 2.48]} radius={0.008} smoothness={4}>
          <meshStandardMaterial color={spellColor} emissive={spellColor} emissiveIntensity={1.8} />
        </RoundedBox>

        {/* Smooth Front & Rear Bindings */}
        <group position={[0, 0.16, -0.45]}>
          <RoundedBox args={[0.38, 0.08, 0.28]} radius={0.02} smoothness={6}>
            <meshStandardMaterial color="#334155" roughness={0.7} metalness={0.0} />
          </RoundedBox>
          <mesh position={[0, 0.06, 0]}>
            <torusGeometry args={[0.16, 0.03, 32, 64, Math.PI]} />
            <meshStandardMaterial color={board[1]} roughness={0.8} />
          </mesh>
        </group>
        <group position={[0, 0.16, 0.45]}>
          <RoundedBox args={[0.38, 0.08, 0.28]} radius={0.02} smoothness={6}>
            <meshStandardMaterial color="#334155" roughness={0.7} metalness={0.0} />
          </RoundedBox>
          <mesh position={[0, 0.06, 0]}>
            <torusGeometry args={[0.16, 0.03, 32, 64, Math.PI]} />
            <meshStandardMaterial color={board[1]} roughness={0.8} />
          </mesh>
        </group>
      </group>

      {/* ─── RIDER ─── standing with the feet over the middle of the board */}
      <group position={[-rig.ankle[0] * height, FEET_Y + height / 2, 0]} scale={height}>
        <Suspense fallback={null}>
          <RiderModel key={id} file={model ?? PENGUIN_FILE} rig={rig} bodyRef={bodyRef} />
        </Suspense>
      </group>
    </group>
  )
}
