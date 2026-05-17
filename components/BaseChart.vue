<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { ChartConfiguration } from 'chart.js'

const props = defineProps<{ config: ChartConfiguration, height?: number }>()
const canvas = ref<HTMLCanvasElement | null>(null)
let chart: any = null

async function initChart() {
  if (!canvas.value) return
  const { Chart, registerables } = await import('chart.js')
  Chart.register(...registerables)
  if (chart) chart.destroy()
  chart = new Chart(canvas.value, props.config as any)
}

onMounted(() => initChart())
onUnmounted(() => { if (chart) chart.destroy() })
watch(() => props.config, () => initChart(), { deep: true })
</script>

<template>
  <div :style="{ position: 'relative', height: (height || 280) + 'px' }">
    <canvas ref="canvas" />
  </div>
</template>
