/** Sounds keep their names when they change, so a saved copy is checked before it is used. */
export async function loadSound(file: string): Promise<ArrayBuffer> {
  const response = await fetch(`${import.meta.env.BASE_URL}audio/${file}.mp3`, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`${file}: ${response.status}`)
  return response.arrayBuffer()
}
