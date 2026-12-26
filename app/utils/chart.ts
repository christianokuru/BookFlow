/** A chart value: one label on the x axis and its measure. */
export interface ChartPoint { label: string, value: number }
export type ChartColor = 'primary' | 'secondary'

/** Round axis ticks (1, 2 or 5 times a power of ten) that always include zero. Steps never go below 1. */
export function niceTicks(values: number[], target = 4): number[] {
  const max = Math.max(0, ...values)
  const min = Math.min(0, ...values)
  if (max === min) return [0, 1]
  const rough = (max - min) / target
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, ([1, 2, 5, 10].find(m => m * power >= rough) ?? 10) * power)
  const ticks: number[] = []
  for (let i = Math.floor(min / step); i <= Math.ceil(max / step); i++) ticks.push(i * step)
  return ticks
}

/** Smooth path through the points that never overshoots them (monotone cubic, Fritsch-Carlson). */
export function monotonePath(points: { x: number, y: number }[]): string {
  const n = points.length
  if (!n) return ''
  const first = points[0]!
  if (n === 1) return `M${first.x},${first.y}`

  const slopes = points.slice(1).map((p, i) => (p.y - points[i]!.y) / (p.x - points[i]!.x))
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0]!
    if (i === n - 1) return slopes[n - 2]!
    const a = slopes[i - 1]!
    const b = slopes[i]!
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return points.slice(1).reduce((path, p, i) => {
    const from = points[i]!
    const third = (p.x - from.x) / 3
    return `${path}C${from.x + third},${from.y + tangents[i]! * third} ${p.x - third},${p.y - tangents[i + 1]! * third} ${p.x},${p.y}`
  }, `M${first.x},${first.y}`)
}
