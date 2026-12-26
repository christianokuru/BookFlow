<script setup lang="ts">
/**
 * An illustration built from the product's own components. The business, people and
 * amounts are made up, which the caption says; nothing here is interactive.
 */
const HOURS = ['09:00', '11:00', '13:00', '15:00']
const DAYS = ['Mon 12', 'Tue 13', 'Wed 14', 'Thu 15', 'Fri 16']

const TONES = {
  violet: 'border-purple-400/60 bg-purple-500/20',
  cyan: 'border-cyan-400/60 bg-cyan-500/20',
  blue: 'border-blue-400/60 bg-blue-500/20',
  amber: 'border-amber-400/60 bg-amber-500/20',
  green: 'border-emerald-400/60 bg-emerald-500/20'
}
/** `row` counts hours from 09:00. */
const APPOINTMENTS: { day: number, row: number, span: number, time: string, name: string, tone: keyof typeof TONES }[] = [
  { day: 1, row: 1, span: 2, time: '09:00', name: 'Soft glam', tone: 'violet' },
  { day: 1, row: 5, span: 2, time: '13:00', name: 'Gele styling', tone: 'cyan' },
  { day: 2, row: 2, span: 3, time: '10:00', name: 'Bridal trial', tone: 'blue' },
  { day: 3, row: 1, span: 2, time: '09:00', name: 'Soft glam', tone: 'violet' },
  { day: 3, row: 4, span: 3, time: '12:00', name: 'Bridal trial', tone: 'blue' },
  { day: 4, row: 3, span: 2, time: '11:00', name: 'Lash set', tone: 'green' },
  { day: 5, row: 1, span: 4, time: '09:00', name: 'Bridal makeup', tone: 'amber' },
  { day: 5, row: 6, span: 2, time: '14:00', name: 'Gele styling', tone: 'cyan' }
]
const TIMES = ['09:00', '09:30', '11:00', '13:30', '14:00', '15:30']
</script>

<template>
  <figure>
    <div aria-hidden="true" class="relative select-none lg:pb-16">
      <div class="glass hidden p-5 sm:block">
        <div class="mb-4 flex items-center justify-between">
          <p class="font-semibold text-highlighted">This week</p>
          <p class="text-sm text-muted">{{ APPOINTMENTS.length }} appointments</p>
        </div>
        <div class="grid grid-cols-[2.75rem_repeat(5,minmax(0,1fr))] text-xs text-muted">
          <span />
          <span v-for="day in DAYS" :key="day" class="pb-2 text-center">{{ day }}</span>
        </div>
        <div class="grid grid-cols-[2.75rem_minmax(0,1fr)]">
          <div class="grid grid-rows-[repeat(4,4.5rem)] text-[0.6875rem] text-dimmed tabular-nums">
            <span v-for="hour in HOURS" :key="hour" class="-translate-y-1.5">{{ hour }}</span>
          </div>
          <div class="relative">
            <div class="absolute inset-0 grid grid-cols-5 grid-rows-4 divide-x divide-default border border-default">
              <span v-for="n in 20" :key="n" class="border-b border-default" />
            </div>
            <div class="relative grid grid-cols-5 grid-rows-[repeat(8,2.25rem)]">
              <div
                v-for="item in APPOINTMENTS"
                :key="`${item.day}-${item.row}`"
                class="m-1 overflow-hidden rounded-md border px-2 py-1 leading-tight"
                :class="TONES[item.tone]"
                :style="{ gridColumn: item.day, gridRow: `${item.row} / span ${item.span}` }"
              >
                <p class="truncate text-xs font-medium text-highlighted">{{ item.name }}</p>
                <p class="text-[0.6875rem] text-toned tabular-nums">{{ item.time }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="glass glow-primary bg-default/90 mx-auto w-full max-w-sm p-5 sm:absolute sm:-bottom-10 sm:-left-6 sm:w-72 lg:bottom-0 lg:-left-10">
        <div class="flex items-center gap-3">
          <PublicBusinessMark name="Zuri Studio" :logo-url="null" :size="40" />
          <div class="min-w-0">
            <p class="font-semibold text-highlighted">Zuri Studio</p>
            <p class="text-xs text-muted">Makeup artist · Lagos</p>
          </div>
        </div>
        <div class="mt-4 flex items-baseline justify-between gap-3 text-sm">
          <p class="font-medium text-highlighted">Soft glam</p>
          <p class="font-semibold text-highlighted tabular-nums">{{ formatMoney(4_000_000) }}</p>
        </div>
        <p class="text-xs text-muted">1 hr 30 min · {{ formatMoney(1_500_000) }} deposit</p>
        <p class="mt-4 mb-2 text-xs text-muted">Thursday 15 January</p>
        <div class="grid grid-cols-3 gap-1.5 text-center text-xs font-medium tabular-nums">
          <span
            v-for="slot in TIMES"
            :key="slot"
            class="rounded-md border py-2"
            :class="slot === '13:30' ? 'border-primary bg-primary text-inverted' : 'border-default bg-elevated text-highlighted'"
          >{{ slot }}</span>
        </div>
        <p class="mt-3 rounded-md bg-primary py-2.5 text-center text-sm font-medium text-inverted">Book 13:30</p>
      </div>
    </div>
    <figcaption class="mt-4 text-center text-xs text-muted sm:mt-14 lg:mt-3 lg:text-end">Illustration with sample data.</figcaption>
  </figure>
</template>
