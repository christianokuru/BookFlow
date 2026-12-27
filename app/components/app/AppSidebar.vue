<script setup lang="ts">
const { items, home, isAdmin } = useNavigation()
const { me } = useMe()
const { business, can } = useBusiness()
const signOut = useSignOut()
</script>

<template>
  <aside class="glass flex flex-col p-3">
    <NuxtLink :to="home" class="flex justify-center rounded-md py-6 focus-visible:outline-2 focus-visible:outline-primary" aria-label="BookFlow overview">
      <span class="drop-shadow-[0_0_18px_rgb(168_85_247/0.55)]"><AppLogo :size="48" :show-text="false" /></span>
    </NuxtLink>

    <nav aria-label="Main" class="-mx-1 flex-1 overflow-y-auto px-1 py-1">
      <ul class="space-y-1">
        <li v-for="item in items" :key="item.to">
          <NuxtLink
            :to="item.to"
            :aria-current="item.active ? 'page' : undefined"
            class="flex h-10 items-center gap-3 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary"
            :class="item.active
              ? 'border-default bg-accented/70 text-highlighted shadow-[inset_0_1px_0_var(--glass-highlight)]'
              : 'border-transparent text-muted hover:bg-elevated/70 hover:text-highlighted'"
          >
            <UIcon :name="item.icon" class="size-4.5 shrink-0" />
            {{ item.label }}
          </NuxtLink>
        </li>
      </ul>
    </nav>

    <div v-if="me" class="mt-2 flex items-center gap-2 border-t border-default px-1 pt-3">
      <UAvatar :src="me.user.image ?? undefined" :alt="me.user.name" size="md" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-sm font-medium text-highlighted">{{ me.user.name }}</p>
        <p class="truncate text-xs capitalize text-muted">{{ isAdmin ? 'BookFlow admin' : business?.role }}</p>
      </div>
      <UButton v-if="!isAdmin && can('business:update')" to="/dashboard/settings" icon="i-lucide-settings" color="neutral" variant="ghost" size="sm" aria-label="Settings" />
      <UButton icon="i-lucide-log-out" color="neutral" variant="ghost" size="sm" aria-label="Sign out" @click="signOut" />
    </div>
  </aside>
</template>
