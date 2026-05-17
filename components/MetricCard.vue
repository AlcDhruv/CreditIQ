<script setup lang="ts">
defineProps<{
  value: string
  label: string
  sub?: string
  variant?: 'default' | 'high' | 'low' | 'warn'
}>()
</script>

<template>
  <div class="metric-card-outer" :class="variant">
    <div class="mc-value">{{ value }}</div>
    <div class="mc-label">{{ label }}</div>
    <div v-if="sub" class="mc-sub">{{ sub }}</div>
  </div>
</template>

<style scoped>
.metric-card-outer {
  background: var(--ink-700);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 20px 16px;
  position: relative;
  overflow: hidden;
  transition: border-color 0.2s, transform 0.2s;
}
.metric-card-outer:hover { border-color: rgba(184,255,60,0.25); transform: translateY(-2px); }
.metric-card-outer::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--acid), transparent);
  opacity: 0.4;
}
.metric-card-outer.high::before { background: linear-gradient(90deg, transparent, var(--crimson), transparent); }
.metric-card-outer.low::before  { background: linear-gradient(90deg, transparent, var(--acid), transparent); }
.mc-value {
  font-family: 'JetBrains Mono', monospace;
  font-size: 1.7rem;
  font-weight: 500;
  color: var(--acid);
  line-height: 1;
}
.metric-card-outer.high .mc-value { color: var(--crimson); }
.metric-card-outer.warn .mc-value { color: #f39c12; }
.mc-label {
  font-size: 0.65rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--text-muted);
  margin-top: 8px;
  font-weight: 600;
}
.mc-sub {
  font-size: 0.72rem;
  color: #5a5a78;
  margin-top: 4px;
  font-family: 'JetBrains Mono', monospace;
}
</style>
