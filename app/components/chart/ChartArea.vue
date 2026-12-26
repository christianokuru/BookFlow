<script setup lang="ts">
const props = withDefaults(defineProps<{
  points: ChartPoint[]
  /** Accessible name; also the caption of the screen-reader table. */
  title?: string
  format?: (value: number) => string
  /** Shorter format for the y axis, e.g. compact currency. */
  axisFormat?: (value: number) => string
  color?: ChartColor
  height?: number
}>(), {
  title: 'Trend',
  format: (value: number) => value.toLocaleString('en'),
  axisFormat: undefined,
  color: 'primary',
  height: 220
})

const gradient = useId()
type Scale = (value: number) => number
const linePath = (x: Scale, y: Scale) => monotonePath(props.points.map((p, i) => ({ x: x(i), y: y(p.value) })))
const areaPath = (x: Scale, y: Scale) => `${linePath(x, y)}L${x(props.points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`
</script>

<template>
  <ChartFrame :points="points" :title="title" :format="format" :axis-format="axisFormat" :color="color" :height="height">
    <template #default="{ x, y, active, top }">
      <defs>
        <linearGradient :id="gradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="currentColor" stop-opacity="0.42" />
          <stop offset="1" stop-color="currentColor" stop-opacity="0.03" />
        </linearGradient>
      </defs>
      <template v-if="points.length > 1">
        <path :d="areaPath(x, y)" :fill="`url(#${gradient})`" />
        <path :d="linePath(x, y)" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      </template>
      <circle v-else :cx="x(0)" :cy="y(points[0]!.value)" r="4.5" fill="currentColor" />
      <g v-if="active !== null && points[active]">
        <line :x1="x(active)" :x2="x(active)" :y1="top" :y2="y(0)" stroke="var(--ui-border-accented)" />
        <circle :cx="x(active)" :cy="y(points[active]!.value)" r="5" fill="currentColor" stroke="var(--ui-bg)" stroke-width="2" />
      </g>
    </template>
  </ChartFrame>
</template>
