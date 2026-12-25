import { useFrame } from '@react-three/fiber'
import { useXR, useXRInputSourceState } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { createShape, type SnowShape } from '../snow/snowShape'
import { cancelGesture, createGesture, gestureProgress, isTracked, stepGesture, type GestureSample } from './castGesture'
import type { DesktopHand } from './desktopHand'
import type { Power } from './powers'

const COLUMNS = 6
const ROWS = 16
/** Length of the marker shown where a painted stroke will reach. */
const PAINT_MARK = 2.5
const PAINT_REACH = 20
const HAPTIC_INTERVAL = 60

interface PowerCasterProps {
  readonly world: GameWorld
  readonly power: Power
  readonly hand: DesktopHand
}

/** An outline draped over the snow, showing the shape a cast would make. */
function createOutline(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform vec3 uColor;
uniform vec2 uSize;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 metres = min(vUv, 1.0 - vUv) * uSize;
  float inside = min(metres.x, metres.y);
  float edge = 1.0 - smoothstep(0.1, 0.22, inside);
  gl_FragColor = vec4(uColor, (edge * 0.8 + 0.1) * uOpacity);
  #include <colorspace_fragment>
}`,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uSize: { value: new THREE.Vector2(1, 1) },
      uOpacity: { value: 0.4 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, COLUMNS, ROWS), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return mesh
}

/** Reads the player's hand, casts, and shows where the cast will go. */
export function PowerCaster({ world, power, hand }: PowerCasterProps) {
  const session = useXR((state) => state.session)
  const xrOrigin = useXR((state) => state.origin)
  const controller = useXRInputSourceState('controller', 'right')
  const gesture = useRef(createGesture())
  const lastPower = useRef(power.id)
  const lastHaptic = useRef(0)
  const outline = useMemo(createOutline, [])
  const scratch = useMemo(() => ({
    sample: { held: false, tracked: true, x: 0, y: 0, z: 0 } as GestureSample,
    point: new THREE.Vector3(),
    aimOffset: new THREE.Vector3(),
    aim: new THREE.Vector3(),
    plan: createShape('raise', 0, 0, 0, 1) as SnowShape,
  }), [])

  useEffect(() => () => {
    outline.geometry.dispose()
    outline.material.dispose()
  }, [outline])

  useFrame(() => {
    const { rider, caster, surface } = world
    const { sample, aim, aimOffset, plan, point } = scratch
    const painting = power.mode === 'paint'
    const kind = power.id === 'push' ? 'push' : 'raise'
    const gamepad = controller?.inputSource?.gamepad as Gamepad | undefined

    if (session === undefined) {
      hand.sample(kind, sample)
    } else {
      sample.held = Boolean(gamepad?.buttons[0]?.pressed)
      sample.tracked = isTracked(controller?.object) && session.visibilityState === 'visible'
      if (controller?.object) {
        // Measured inside the room, so riding is never mistaken for a sweep.
        controller.object.getWorldPosition(point)
        xrOrigin?.worldToLocal(point)
        sample.x = point.x
        sample.y = point.y
        sample.z = point.z
      }
    }

    const pulse = (strength: number, milliseconds: number, now = performance.now()) => {
      if (milliseconds < HAPTIC_INTERVAL && now - lastHaptic.current < HAPTIC_INTERVAL) return
      lastHaptic.current = now
      void gamepad?.hapticActuators?.[0]?.pulse(strength, milliseconds)
    }

    // A different power, or a fall, must not finish what was started.
    if (lastPower.current !== power.id || rider.fallen > 0) {
      lastPower.current = power.id
      cancelGesture(gesture.current, sample.held)
      caster.release()
      if (rider.fallen > 0) {
        outline.visible = false
        return
      }
    }

    const wasMoving = gesture.current.phase === 'moving'
    if (painting) {
      cancelGesture(gesture.current, sample.held)
      if (sample.held && sample.tracked) {
        if (caster.paint(power.id, rider, world.aim) > 0) pulse(0.35, 35)
      } else {
        caster.release()
      }
      if (!sample.held) stepGesture(gesture.current, sample, kind)
    } else {
      // The sweep moves the hand, so the aim is taken from where it began.
      if (!wasMoving) aimOffset.copy(world.aim).sub(rider.position)
      aim.copy(rider.position).add(aimOffset)
      const strength = stepGesture(gesture.current, sample, kind)
      if (strength > 0) {
        caster.fire(power.id, strength, rider, aim)
        pulse(1, 90)
      } else if (gesture.current.phase === 'moving') {
        pulse(0.1 + 0.6 * gestureProgress(gesture.current, kind), 30)
      }
    }

    // ─── Outline ───
    const progress = gestureProgress(gesture.current, kind)
    if (painting) {
      const dx = world.aim.x - rider.position.x
      const dz = world.aim.z - rider.position.z
      const near = Math.min(1, PAINT_REACH / Math.max(0.01, Math.hypot(dx, dz)))
      createShape(power.id, 0, 0, Math.atan2(dx, dz), 1, plan)
      plan.length = PAINT_MARK
      plan.x = rider.position.x + dx * near - Math.sin(plan.heading) * PAINT_MARK
      plan.z = rider.position.z + dz * near - Math.cos(plan.heading) * PAINT_MARK
    } else {
      caster.plan(power.id, progress > 0.1 ? progress : 0.6, rider, aim, plan)
    }
    const sin = Math.sin(plan.heading)
    const cos = Math.cos(plan.heading)
    // Ice reaches over a gap at the rider's level; everything else lies on snow.
    const floor = power.id === 'freeze' ? rider.position.y - 4 : -Infinity
    const positions = outline.geometry.attributes.position
    for (let row = 0; row <= ROWS; row += 1) {
      const u = (row / ROWS) * plan.length
      for (let column = 0; column <= COLUMNS; column += 1) {
        const v = (column / COLUMNS - 0.5) * plan.width
        const x = plan.x + sin * u + cos * v
        const z = plan.z + cos * u - sin * v
        const snow = surface.getSnowHeight(x, z)
        positions.setXYZ(row * (COLUMNS + 1) + column, x, (snow < floor ? rider.position.y : snow) + 0.08, z)
      }
    }
    positions.needsUpdate = true
    outline.visible = true
    outline.material.uniforms.uColor.value.set(power.color)
    outline.material.uniforms.uSize.value.set(plan.width, plan.length)
    outline.material.uniforms.uOpacity.value = sample.held ? 0.85 : 0.35
  })

  return <primitive object={outline} />
}
