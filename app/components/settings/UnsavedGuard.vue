<script setup lang="ts">
/** Asks before in-app navigation, closing or reloading would throw away edits. */
const props = defineProps<{ dirty: boolean }>()

let decide: ((leave: boolean) => void) | undefined
const open = ref(false)

onBeforeRouteLeave(() => {
  if (!props.dirty) return true
  open.value = true
  return new Promise<boolean>((resolve) => { decide = resolve })
})
function answer(leave: boolean) {
  decide?.(leave)
  decide = undefined
  open.value = false
}
watch(open, (isOpen) => { if (!isOpen) answer(false) })

function warn(event: BeforeUnloadEvent) {
  if (props.dirty) event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', warn))
onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
</script>

<template>
  <AppConfirmModal
    v-model:open="open"
    title="Leave without saving?"
    description="Your changes on this page have not been saved."
    confirm-label="Discard changes"
    color="error"
    @confirm="answer(true)"
  />
</template>
