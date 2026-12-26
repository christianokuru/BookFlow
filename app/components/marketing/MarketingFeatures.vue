<script setup lang="ts">
const FEATURES = [
  { icon: 'i-lucide-calendar-clock', title: 'Hours that match real life', text: 'Weekly hours, breaks, public holidays, one-off closures and clean-up time between appointments.' },
  { icon: 'i-lucide-rotate-ccw', title: 'Changes without the back and forth', text: 'Customers move or cancel from their own private link, up to the cut-off you choose.' },
  { icon: 'i-lucide-mail-check', title: 'Emails you do not have to write', text: 'Requests, confirmations, changes and reminders go out by email on their own.' },
  { icon: 'i-lucide-contact', title: 'A record of every customer', text: 'Past visits, missed appointments, contact details and your private notes in one place.' },
  { icon: 'i-lucide-users', title: 'A calendar for each person', text: 'Customers can choose who they see. Invite your team with admin or staff access.' },
  { icon: 'i-lucide-chart-column', title: 'Numbers from your own bookings', text: 'Money received, busiest days, popular services, cancellations and no-shows.' }
]
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-2">
    <article class="glass glow-primary p-6 sm:p-8">
      <h3 class="text-lg font-semibold text-highlighted">One time, one customer</h3>
      <p class="mt-2 max-w-md text-muted">
        When two people tap the same slot at the same moment, the first one gets it and the other is asked to pick again. The rule is enforced where bookings are stored, so it holds on your busiest day too.
      </p>
      <div aria-hidden="true" class="mt-6 space-y-2 text-sm">
        <div class="flex items-center gap-3 rounded-lg border border-default bg-elevated/60 px-3 py-2.5">
          <UAvatar alt="Tolu A" size="sm" />
          <span class="text-highlighted">Sat 11:00</span>
          <BookingStatusBadge status="confirmed" class="ms-auto" />
        </div>
        <div class="flex items-center gap-3 rounded-lg border border-dashed border-accented px-3 py-2.5">
          <UAvatar alt="Kemi O" size="sm" />
          <span class="whitespace-nowrap text-muted">Sat 11:00</span>
          <span class="ms-auto text-end text-muted">Just taken</span>
        </div>
      </div>
    </article>

    <article class="glass glow-secondary p-6 sm:p-8">
      <h3 class="text-lg font-semibold text-highlighted">Know who has paid what</h3>
      <p class="mt-2 max-w-md text-muted">
        Show the deposit before anyone books. When cash, a transfer or a POS payment comes in, record it and the balance updates itself.
      </p>
      <dl aria-hidden="true" class="mt-6 rounded-lg border border-default bg-elevated/60 p-4 text-sm tabular-nums">
        <div class="flex justify-between"><dt class="text-muted">Bridal makeup</dt><dd class="text-highlighted">{{ formatMoney(12_000_000) }}</dd></div>
        <div class="mt-2 flex justify-between"><dt class="text-muted">Deposit, bank transfer</dt><dd class="text-success">{{ formatMoney(4_000_000) }}</dd></div>
        <div class="mt-2 flex justify-between border-t border-default pt-2 font-medium"><dt class="text-highlighted">Balance</dt><dd class="text-highlighted">{{ formatMoney(8_000_000) }}</dd></div>
      </dl>
    </article>

    <ul class="grid gap-x-8 gap-y-8 pt-6 sm:grid-cols-2 lg:col-span-2 lg:grid-cols-3">
      <li v-for="feature in FEATURES" :key="feature.title" class="flex gap-4">
        <span class="grid size-10 shrink-0 place-items-center rounded-lg border border-default bg-elevated/60">
          <UIcon :name="feature.icon" class="size-5 text-primary" />
        </span>
        <div>
          <h3 class="font-medium text-highlighted">{{ feature.title }}</h3>
          <p class="mt-1 text-sm text-muted">{{ feature.text }}</p>
        </div>
      </li>
    </ul>
  </div>
</template>
