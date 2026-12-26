/** Matches the server's limit for logos and service images. */
const MAX_BYTES = 512 * 1024
const MAX_SOURCE_BYTES = 25 * 1024 * 1024

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality))

/**
 * Shrinks a picked image in the browser so its longest side is at most `maxSize` pixels and
 * it fits the upload limit. Re-encoding also strips EXIF data such as GPS coordinates.
 * Throws an Error whose message can be shown to the user.
 */
export async function prepareImage(file: File, maxSize: number): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > MAX_SOURCE_BYTES) throw new Error('That image is too large. Choose one under 25 MB.')

  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) throw new Error('That image could not be read. Try a JPG or PNG.')

  try {
    const canvas = document.createElement('canvas')
    // Lower quality first, then dimensions: detail matters less than fitting the limit.
    for (let scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height)); scale > 0.02; scale *= 0.75) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const context = canvas.getContext('2d')
      if (!context) break
      context.imageSmoothingQuality = 'high'
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      for (const quality of [0.85, 0.7, 0.55]) {
        let blob = await toBlob(canvas, 'image/webp', quality)
        // Safari cannot encode WebP and silently returns a (large) PNG instead.
        if (blob?.type !== 'image/webp') {
          context.globalCompositeOperation = 'destination-over'
          context.fillStyle = '#ffffff'
          context.fillRect(0, 0, canvas.width, canvas.height)
          blob = await toBlob(canvas, 'image/jpeg', quality)
        }
        if (blob && blob.size <= MAX_BYTES) return blob
      }
    }
  } finally {
    bitmap.close()
  }
  throw new Error('That image could not be processed. Try another one.')
}
