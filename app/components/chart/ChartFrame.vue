<script setup lang="ts">
/**
 * Axes, grid, hover/keyboard readout and the screen-reader table shared by every chart.
 * The default slot draws the marks with the scales it receives.
 */
const props = withDefaults(defineProps<{
  points: ChartPoint[]
  title: string
  format: (value: number) => string
  axisFormat?: (value: number) => string
  color: ChartColor
  height: number
  /** Bars sit in the middle of equal bands; lines run edge to edge. */
  banded?: boolean
}>(), { axisFormat: undefined, banded: false })

const PAD_TOP = 10
const AXIS_HEIGHT = 26
const MIN_LABEL_GAP = 58

const root = useTemplateRef<HTMLElement>('root')
const width = ref(0)
const active = ref<number | null>(null)

// The plot is only mounted while there is data, so follow the element rather than the component.
watch(root, (element, _previous, onCleanup) => {
  if (!element) return
  const observer = new ResizeObserver(([entry]) => { width.value = Math.round(entry!.contentRect.width) })
  observer.observe(element)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
watch(() => props.points, () => { active.value = null })

const isEmpty = computed(() => props.points.every(p => p.value === 0))
const ticks = computed(() => niceTicks(props.points.map(p => p.value)))
const tickLabels = computed(() => ticks.value.map(props.axisFormat ?? props.format))
const left = computed(() => Math.max(...tickLabels.value.map(label => label.length)) * 7 + 12)
const plotWidth = computed(() => Math.max(0, width.value - left.value - 8))
const bottom = computed(() => props.height - AXIS_HEIGHT)
const band = computed(() => plotWidth.value / Math.max(1, props.points.length))

const x = (index: number) => {
  if (props.banded) return left.value + band.value * (index + 0.5)
  if (props.points.length === 1) return left.value + plotWidth.value / 2
  return left.value + (plotWidth.value * index) / (props.points.length - 1)
}
const y = (value: number) => {
  const low = ticks.value[0]!
  const high = ticks.value.at(-1)!
  return PAD_TOP + (1 - (value - low) / (high - low)) * (bottom.value - PAD_TOP)
}

const xLabels = computed(() => {
  const every = Math.ceil(props.points.length / Math.max(1, Math.floor(plotWidth.value / (props.banded ? 34 : MIN_LABEL_GAP))))
  return props.points.flatMap((point, index) => index % every ? [] : [{
    label: point.label,
    x: x(index),
    anchor: props.banded || props.points.length === 1 ? 'middle' : index === 0 ? 'start' : index === props.points.length - 1 ? 'end' : 'middle'
  }])
})

const activePoint = computed(() => active.value === null ? null : props.points[active.value] ?? null)
const tooltipStyle = computed(() => {
  if (active.value === null || !activePoint.value) return {}
  // Keep the bubble inside the chart at both edges.
  const centre = Math.min(Math.max(x(active.value), 56), width.value - 56)
  return { left: `${centre}px`, top: `${Math.max(y(Math.max(0, activePoint.value.value)) - 10, 44)}px` }
})

function onPointer(event: PointerEvent) {
  const offset = event.clientX - root.value!.getBoundingClientRect().left - left.value
  const position = props.banded ? Math.floor(offset / band.value) : Math.round((offset / plotWidth.value) * (props.points.length - 1))
  active.value = Math.min(Math.max(position || 0, 0), props.points.length - 1)
}

function onKey(event: KeyboardEvent) {
  const last = props.points.length - 1
  const at = active.value ?? -1
  const next = { ArrowRight: Math.min(at + 1, last), ArrowLeft: Math.max(at - 1, 0), Home: 0, End: last }[event.key]
  if (event.key === 'Escape') active.value = null
  if (next === undefined) return
  event.preventDefault()
  active.value = next
}
</script>

<template>
  <figure class="relative">
    <div v-if="isEmpty" class="grid place-items-center text-sm text-muted" :style="{ height: `${height}px` }">
      Nothing recorded in this period
    </div>
    <div
      v-else
      ref="root"
      tabindex="0"
      role="group"
      :aria-label="`${title}. Use the arrow keys to read each value.`"
      class="relative touch-pan-y rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      :class="color === 'primary' ? 'text-primary' : 'text-secondary-600 dark:text-secondary-400'"
      :style="{ height: `${height}px` }"
      @pointermove="onPointer"
      @pointerdown="onPointer"
      @pointerleave="active = null"
      @focus="active ??= points.length - 1"
      @blur="active = null"
      @keydown="onKey"
    >
      <svg v-if="width" :width="width" :height="height" aria-hidden="true" class="block overflow-visible">
        <g v-for="(tick, i) in ticks" :key="tick">
          <line :x1="left" :x2="left + plotWidth" :y1="y(tick)" :y2="y(tick)" stroke="var(--ui-border)" />
          <text :x="left - 10" :y="y(tick)" dy="0.32em" text-anchor="end" class="fill-(--ui-text-muted) text-[0.6875rem] tabular-nums">{{ tickLabels[i] }}</text>
        </g>
        <text v-for="item in xLabels" :key="item.x" :x="item.x" :y="height - 6" :text-anchor="item.anchor" class="fill-(--ui-text-muted) text-[0.6875rem]">{{ item.label }}</text>
        <slot :x="x" :y="y" :band="band" :active="active" :top="PAD_TOP" />
      </svg>
      <div
        v-if="activePoint"
        class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-default bg-default/95 px-2.5 py-1.5 text-center whitespace-nowrap shadow-lg"
        :style="tooltipStyle"
      >
        <p class="text-sm font-semibold text-highlighted">{{ format(activePoint.value) }}</p>
        <p class="text-xs text-muted">{{ activePoint.label }}</p>
      </div>
      <p class="sr-only" aria-live="polite">{{ activePoint ? `${activePoint.label}: ${format(activePoint.value)}` : '' }}</p>
    </div>
    <!-- Tables ignore the 1px size of `sr-only`, so a wrapper has to do the clipping. -->
    <div v-if="!isEmpty" class="sr-only">
      <table>
        <caption>{{ title }}</caption>
        <tbody>
          <tr v-for="(point, i) in points" :key="i">
            <th scope="row">{{ point.label }}</th>
            <td>{{ format(point.value) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </figure>
</template>
