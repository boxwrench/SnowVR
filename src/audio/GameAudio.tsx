import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { GameWorld } from '../game/gameWorld'
import { installTestHook } from '../ui/testHook'
import { xrStore } from '../xr/store'
import { AudioDirector } from './AudioDirector'
import { createListener, listen } from './listen'

const MUSIC_SETTING = 'snowvr-music'

async function loadFile(file: string): Promise<ArrayBuffer> {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/${file}.mp3`)
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return response.arrayBuffer()
}

/** Storage can be switched off; the setting then lasts until the page closes. */
function readMusicSetting(): boolean {
  try {
    return localStorage.getItem(MUSIC_SETTING) !== 'off'
  } catch {
    return true
  }
}

function saveMusicSetting(on: boolean): void {
  try {
    localStorage.setItem(MUSIC_SETTING, on ? 'on' : 'off')
  } catch {
    // Nothing to do: it still applies now.
  }
}

/** Music, effects, wind and board. M turns the music on and off. */
export function GameAudio({ world, speed, carving }: {
  readonly world: GameWorld
  readonly speed: number
  readonly carving: number
}) {
  const directorRef = useRef<AudioDirector | null>(null)
  const listenerRef = useRef(createListener(world))
  const play = useRef<AudioDirector['play']>((name, volume) => directorRef.current?.play(name, volume))

  useEffect(() => {
    const director = new AudioDirector(() => new AudioContext(), loadFile)
    directorRef.current = director
    let musicOn = readMusicSetting()
    director.setMusic(musicOn)

    const unlock = () => void director.unlock()
    const handleKey = (event: KeyboardEvent) => {
      unlock()
      if (event.code !== 'KeyM' || event.repeat) return
      musicOn = !musicOn
      director.setMusic(musicOn)
      saveMusicSetting(musicOn)
    }
    const handleVisibility = () => {
      // In VR the page behind the headset may count as hidden.
      if (document.hidden && !xrStore.getState().session) director.pause()
      else director.resume()
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', handleKey)
    document.addEventListener('visibilitychange', handleVisibility)
    const removeHook = installTestHook({ sounds: () => director.report() })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', handleKey)
      document.removeEventListener('visibilitychange', handleVisibility)
      removeHook()
      director.dispose()
      directorRef.current = null
    }
  }, [])

  useFrame((_, delta) => {
    listen(listenerRef.current, world, delta, play.current)
    directorRef.current?.update(world.rider.position.z, speed, carving)
  })

  return null
}
