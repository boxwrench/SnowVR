import { useFrame } from '@react-three/fiber'
import { useXR, useXRInputSourceState } from '@react-three/xr'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { GameWorld } from '../game/gameWorld'
import { createShape, type SnowShape } from '../snow/snowShape'
import { cancelGesture, createGesture, isTracked, PLAIN_PULL, stepGesture, type GestureSample } from './castGesture'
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
  readonly powerRef: React.RefObject<Power>
  readonly hand: DesktopHand
  /** False while a menu is open. */
  readonly playing: boolean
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
export function PowerCaster({ world, powerRef, hand, playing }: PowerCasterProps) {
  const session = useXR((state) => state.session)
  const xrOrigin = useXR((state) => state.origin)
  const controller = useXRInputSourceState('controller', 'right')
  const gesture = useRef(createGesture())
  const lastPower = useRef(powerRef.current.id)
  const wasHeld = useRef(false)
  /** The pull that chose something in a menu is not a cast: wait until it is let go. */
  const spent = useRef(false)
  const lastHaptic = useRef(0)
  const outline = useMemo(createOutline, [])
  const scratch = useMemo(() => ({
    sample: { held: false, tracked: true, x: 0, y: 0, z: 0 } as GestureSample,
    point: new THREE.Vector3(),
    plan: createShape('raise', 0, 0, 0, 1) as SnowShape,
  }), [])

  useEffect(() => () => {
    outline.geometry.dispose()
    outline.material.dispose()
  }, [outline])

  useFrame(() => {
    const power = powerRef.current
    const { rider, caster, surface } = world
    const { sample, plan, point } = scratch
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

    if (!playing) {
      spent.current = sample.held
      cancelGesture(gesture.current, sample.held)
      caster.release()
      outline.visible = false
      return
    }
    if (!sample.held) spent.current = false
    if (spent.current) return

    const pulse = (strength: number, milliseconds: number, now = performance.now()) => {
      if (milliseconds < HAPTIC_INTERVAL && now - lastHaptic.current < HAPTIC_INTERVAL) return
      lastHaptic.current = now
      void gamepad?.hapticActuators?.[0]?.pulse(strength, milliseconds)
    }

    // A different power, or a fall, must not finish what was started.
    if (lastPower.current !== power.id || rider.fallen > 0) {
      lastPower.current = power.id
      // A pull that begins in this very frame is meant for the new power.
      cancelGesture(gesture.current, sample.held && (wasHeld.current || rider.fallen > 0))
      caster.release()
      if (rider.fallen > 0) {
        wasHeld.current = sample.held
        outline.visible = false
        return
      }
    }

    wasHeld.current = sample.held
    if (painting) {
      cancelGesture(gesture.current, sample.held)
      if (sample.held && sample.tracked) {
        if (caster.paint(power.id, rider, world.aim) > 0) pulse(0.35, 35)
      } else {
        caster.release()
      }
      if (!sample.held) stepGesture(gesture.current, sample, kind)
    } else {
      const starting = gesture.current.phase === 'idle'
      const strength = stepGesture(gesture.current, sample, kind)
      if (strength > 0 && starting) {
        caster.fire(power.id, strength, rider, world.aim)
        pulse(1, 90)
      } else if (strength > 0) {
        // The snow keeps rising with the hand.
        caster.swell(strength, rider)
        pulse(0.2 + 0.6 * strength, 30)
      }
    }

    // ─── Outline ───
    if (painting) {
      const dx = world.aim.x - rider.position.x
      const dz = world.aim.z - rider.position.z
      const near = Math.min(1, PAINT_REACH / Math.max(0.01, Math.hypot(dx, dz)))
      createShape(power.id, 0, 0, Math.atan2(dx, dz), 1, plan)
      plan.length = PAINT_MARK
      plan.x = rider.position.x + dx * near - Math.sin(plan.heading) * PAINT_MARK
      plan.z = rider.position.z + dz * near - Math.cos(plan.heading) * PAINT_MARK
    } else {
      caster.plan(power.id, PLAIN_PULL, rider, world.aim, plan)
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
    // A cast already under way is its own marker.
    outline.visible = painting || !sample.held
    outline.material.uniforms.uColor.value.set(power.color)
    outline.material.uniforms.uSize.value.set(plan.width, plan.length)
    outline.material.uniforms.uOpacity.value = sample.held ? 0.85 : 0.35
  })

  return <primitive object={outline} />
}
