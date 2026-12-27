<script setup lang="ts">
const PRIMARY_TABS = 4

const route = useRoute()
const { items, isAdmin } = useNavigation()
const { me } = useMe()
const signOut = useSignOut()
const moreOpen = ref(false)

const tabs = computed(() => items.value.slice(0, PRIMARY_TABS))
const more = computed(() => items.value.slice(PRIMARY_TABS))
const moreActive = computed(() => more.value.some(item => item.active))

watch(() => route.path, () => { moreOpen.value = false })

const tabClass = (active: boolean) => [
  'flex h-14 w-full flex-col items-center justify-center gap-1 rounded-md text-[0.6875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary',
  active ? 'text-primary' : 'text-muted'
]
</script>

<template>
  <nav aria-label="Main" class="fixed inset-x-0 bottom-0 z-40 border-t border-default bg-default/85 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
    <ul class="mx-auto grid max-w-lg" :class="isAdmin ? 'grid-cols-4' : 'grid-cols-5'">
      <li v-for="item in tabs" :key="item.to">
        <NuxtLink :to="item.to" :aria-current="item.active ? 'page' : undefined" :class="tabClass(item.active)">
          <UIcon :name="item.icon" class="size-5" />{{ item.label }}
        </NuxtLink>
      </li>
      <li v-if="!isAdmin">
        <UDrawer v-model:open="moreOpen" title="More" description="Other areas of your dashboard" :ui="{ header: 'sr-only', container: 'pb-[calc(1rem+env(safe-area-inset-bottom))]' }">
          <button type="button" :class="tabClass(moreActive)">
            <UIcon name="i-lucide-menu" class="size-5" />More
          </button>
          <template #body>
            <ul class="grid grid-cols-3 gap-2">
              <li v-for="item in more" :key="item.to">
                <NuxtLink
                  :to="item.to"
                  :aria-current="item.active ? 'page' : undefined"
                  class="flex h-20 flex-col items-center justify-center gap-2 rounded-md border border-default text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary"
                  :class="item.active ? 'bg-accented text-highlighted' : 'bg-elevated/50 text-toned'"
                >
                  <UIcon :name="item.icon" class="size-5" />{{ item.label }}
                </NuxtLink>
              </li>
            </ul>
            <div v-if="me" class="mt-4 flex items-center gap-3 border-t border-default pt-4">
              <UAvatar :src="me.user.image ?? undefined" :alt="me.user.name" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium text-highlighted">{{ me.user.name }}</p>
                <p class="truncate text-xs text-muted">{{ me.user.email }}</p>
              </div>
              <UButton icon="i-lucide-log-out" color="neutral" variant="subtle" label="Sign out" @click="signOut" />
            </div>
          </template>
        </UDrawer>
      </li>
    </ul>
  </nav>
</template>
