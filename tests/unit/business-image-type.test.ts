import { describe, expect, it } from 'vitest'
import { assertImageSize, MAX_IMAGE_BYTES, mediaUrl } from '../../server/modules/media/service'
import { sniffImageType } from '../../server/modules/media/sniff'

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap(p => typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : p))

describe('sniffImageType', () => {
  it('recognises supported images from their content', () => {
    expect(sniffImageType(bytes([0x89], 'PNG\r\n', [0x1A], '\n', 'IHDR'))).toBe('image/png')
    expect(sniffImageType(bytes([0xFF, 0xD8, 0xFF, 0xE0]))).toBe('image/jpeg')
    expect(sniffImageType(bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '))).toBe('image/webp')
  })

  it.each([
    ['svg', bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['html', bytes('<!doctype html>')],
    ['gif', bytes('GIF89a')],
    ['wav, which is also RIFF', bytes('RIFF', [1, 2, 3, 4], 'WAVE')],
    ['a truncated PNG signature', bytes([0x89], 'PNG')],
    ['nothing', bytes()]
  ])('rejects %s', (_name, input) => expect(sniffImageType(input)).toBeNull())
})

it('caps images at 512 KB', () => {
  expect(() => assertImageSize(MAX_IMAGE_BYTES)).not.toThrow()
  expect(() => assertImageSize(MAX_IMAGE_BYTES + 1)).toThrow('512 KB')
})

it('builds media URLs', () => {
  expect(mediaUrl('abc')).toBe('/media/abc')
  expect(mediaUrl(null)).toBeNull()
})
