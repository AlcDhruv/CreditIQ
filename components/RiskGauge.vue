<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ probability: number }>()

const pct = computed(() => props.probability * 100)
// Arc: 180° gauge, needle angle
const needleAngle = computed(() => 180 - props.probability * 180) // degrees from left

function polarToXY(angleDeg: number, r: number, cx = 150, cy = 120) {
  const rad = (angleDeg * Math.PI) / 180
  return { x: cx + r * Math.cos(Math.PI - rad), y: cy - r * Math.sin(Math.PI - rad) }
}

const arcPath = (startDeg: number, endDeg: number, r = 90) => {
  const s = polarToXY(startDeg, r)
  const e = polarToXY(endDeg, r)
  const large = endDeg - startDeg > 180 ? 1 : 0
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 0 ${e.x} ${e.y}`
}

const needle = computed(() => {
  const tip = polarToXY(needleAngle.value, 78)
  return `M 150 120 L ${tip.x} ${tip.y}`
})

const riskColor = computed(() => {
  if (pct.value >= 60) return '#ff3c6e'
  if (pct.value >= 35) return '#f39c12'
  return '#b8ff3c'
})

const riskLabel = computed(() => {
  if (pct.value >= 60) return 'HIGH RISK'
  if (pct.value >= 35) return 'MEDIUM'
  return 'LOW RISK'
})
</script>

<template>
  <div class="gauge-wrap">
    <svg viewBox="0 0 300 160" xmlns="http://www.w3.org/2000/svg">
      <!-- Background arcs -->
      <path :d="arcPath(0, 60)"   fill="none" stroke="rgba(184,255,60,0.15)"  stroke-width="18" stroke-linecap="round"/>
      <path :d="arcPath(60, 120)" fill="none" stroke="rgba(243,156,18,0.15)"  stroke-width="18" stroke-linecap="round"/>
      <path :d="arcPath(120, 180)" fill="none" stroke="rgba(255,60,110,0.15)" stroke-width="18" stroke-linecap="round"/>
      <!-- Filled arc -->
      <path :d="arcPath(0, Math.max(1, probability * 180))" fill="none"
        :stroke="riskColor" stroke-width="18" stroke-linecap="round"
        style="transition: all 0.8s cubic-bezier(0.34,1.56,0.64,1)"
        :style="{ filter: `drop-shadow(0 0 6px ${riskColor}88)` }" />
      <!-- Tick marks -->
      <template v-for="t in [0, 0.25, 0.5, 0.75, 1]" :key="t">
        <line
          :x1="polarToXY(t * 180, 100).x" :y1="polarToXY(t * 180, 100).y"
          :x2="polarToXY(t * 180, 108).x" :y2="polarToXY(t * 180, 108).y"
          stroke="#3a3a5a" stroke-width="2"/>
      </template>
      <!-- Needle -->
      <path :d="needle" stroke="#e0e0f0" stroke-width="2.5" stroke-linecap="round"
        style="transition: all 0.8s cubic-bezier(0.34,1.56,0.64,1)"/>
      <circle cx="150" cy="120" r="5" fill="var(--ink-800)" stroke="#4a4a68" stroke-width="2"/>
      <!-- Labels -->
      <text x="56" y="142" fill="#5a5a78" font-size="9" font-family="JetBrains Mono" text-anchor="middle">0%</text>
      <text x="244" y="142" fill="#5a5a78" font-size="9" font-family="JetBrains Mono" text-anchor="middle">100%</text>
    </svg>
    <div class="gauge-center">
      <div class="gauge-pct" :style="{ color: riskColor }">{{ pct.toFixed(1) }}%</div>
      <div class="gauge-label">{{ riskLabel }}</div>
    </div>
  </div>
</template>

<style scoped>
.gauge-wrap { position: relative; }
.gauge-center {
  position: absolute;
  bottom: 0; left: 50%;
  transform: translateX(-50%);
  text-align: center;
  padding-bottom: 4px;
}
.gauge-pct {
  font-family: 'JetBrains Mono', monospace;
  font-size: 1.6rem;
  font-weight: 600;
  line-height: 1;
  transition: color 0.5s;
}
.gauge-label {
  font-size: 0.65rem;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: var(--text-muted);
  margin-top: 2px;
}
</style>
