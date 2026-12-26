<script setup lang="ts">
withDefaults(defineProps<{
  points: ChartPoint[]
  /** Accessible name; also the caption of the screen-reader table. */
  title?: string
  format?: (value: number) => string
  /** Shorter format for the y axis, e.g. compact currency. */
  axisFormat?: (value: number) => string
  color?: ChartColor
  height?: number
}>(), {
  title: 'Comparison',
  format: (value: number) => value.toLocaleString('en'),
  axisFormat: undefined,
  color: 'secondary',
  height: 220
})

const MAX_BAR = 24

/** Rounded at the data end, square on the baseline. Works for values below zero too. */
function barPath(centre: number, base: number, end: number, band: number) {
  const width = Math.max(2, Math.min(MAX_BAR, band * 0.62))
  const left = centre - width / 2
  const radius = Math.min(4, width / 2, Math.abs(base - end))
  const direction = end < base ? 1 : -1
  return `M${left},${base}V${end + radius * direction}Q${left},${end} ${left + radius},${end}H${left + width - radius}Q${left + width},${end} ${left + width},${end + radius * direction}V${base}Z`
}
</script>

<template>
  <ChartFrame :points="points" :title="title" :format="format" :axis-format="axisFormat" :color="color" :height="height" banded>
    <template #default="{ x, y, band, active }">
      <template v-for="(point, i) in points" :key="i">
        <path
          v-if="point.value"
          :d="barPath(x(i), y(0), y(point.value), band)"
          fill="currentColor"
          class="transition-opacity"
          :opacity="active === null || active === i ? 1 : 0.45"
        />
      </template>
    </template>
  </ChartFrame>
</template>
