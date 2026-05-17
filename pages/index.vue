<script setup lang="ts">
import { ref, computed, reactive } from 'vue'
import Papa from 'papaparse'
import { useML } from '~/composables/useML'

const { trainModel, predictSingle } = useML()

// ── State ─────────────────────────────────────────────────────────────────
const activeTab   = ref(0)
const rawData     = ref<Record<string, number>[]>([])
const fileName    = ref('')
const isDrag      = ref(false)
const isTraining  = ref(false)
const trainResult = ref<any>(null)
const trainError  = ref('')

const config = reactive({
  modelType:       'Random Forest' as 'Random Forest' | 'Gradient Boosting' | 'Logistic Regression',
  classWeight:     'balanced' as 'balanced' | 'none',
  testSize:        0.2,
  threshold:       0.5,
  useEngineering:  true,
})

// Single prediction
const pred = reactive({
  LIMIT_BAL: 50000, SEX: 2, EDUCATION: 2, MARRIAGE: 2, AGE: 35,
  PAY_0: 0, PAY_2: 0, PAY_3: 0, PAY_4: 0, PAY_5: 0, PAY_6: 0,
  BILL_AMT1: 20000, BILL_AMT2: 19000, BILL_AMT3: 18000,
  BILL_AMT4: 17000, BILL_AMT5: 16000, BILL_AMT6: 15000,
  PAY_AMT1: 2000,   PAY_AMT2: 2000,   PAY_AMT3: 2000,
  PAY_AMT4: 2000,   PAY_AMT5: 2000,   PAY_AMT6: 2000,
})
const predResult   = ref<number | null>(null)
const isPredicting = ref(false)

// ── CSV parsing ───────────────────────────────────────────────────────────
function handleFile(file: File) {
  if (!file) return
  fileName.value = file.name
  Papa.parse(file, {
    header: true, dynamicTyping: true, skipEmptyLines: true,
    complete(results) {
      const rows = (results.data as any[]).map((r: any) => {
        const clean: Record<string, number> = {}
        Object.keys(r).forEach(k => {
          const key = k.trim() === 'default.payment.next.month' ? 'DEFAULT' : k.trim()
          if (key !== 'ID') clean[key] = Number(r[k]) || 0
        })
        return clean
      })
      rawData.value = rows
      trainResult.value = null
      activeTab.value = 0
    }
  })
}

function onFileInput(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (f) handleFile(f)
}
function onDrop(e: DragEvent) {
  isDrag.value = false
  const f = e.dataTransfer?.files?.[0]
  if (f) handleFile(f)
}

// ── Training ──────────────────────────────────────────────────────────────
async function runTraining() {
  if (!rawData.value.length) return
  isTraining.value = true
  trainError.value = ''
  try {
    await new Promise(r => setTimeout(r, 50)) // let UI update
    const result = await trainModel(rawData.value, {
      modelType:       config.modelType,
      classWeight:     config.classWeight,
      testSize:        config.testSize,
      threshold:       config.threshold,
      useEngineering:  config.useEngineering,
    })
    trainResult.value = result
    activeTab.value = 1
  } catch (e: any) {
    trainError.value = e.message || 'Training failed'
  } finally {
    isTraining.value = false
  }
}

function runPredict() {
  if (!trainResult.value) return
  isPredicting.value = true
  setTimeout(() => {
    predResult.value = predictSingle({ ...pred }, trainResult.value, config.useEngineering)
    isPredicting.value = false
  }, 200)
}

// ── Data stats ────────────────────────────────────────────────────────────
const stats = computed(() => {
  const d = rawData.value
  if (!d.length) return null
  const defaults = d.filter(r => r.DEFAULT === 1).length
  const ages = d.map(r => r.AGE).sort((a, b) => a - b)
  const medianAge = ages[Math.floor(ages.length / 2)] || 0
  const limits = d.map(r => r.LIMIT_BAL)
  const avgLimit = limits.reduce((a, b) => a + b, 0) / limits.length
  return {
    total: d.length,
    features: Object.keys(d[0]).filter(k => k !== 'DEFAULT').length,
    defaultRate: (defaults / d.length * 100).toFixed(1),
    medianAge: medianAge.toFixed(0),
    avgLimit: (avgLimit / 1000).toFixed(0) + 'K',
    defaults,
  }
})

// ── Chart configs ─────────────────────────────────────────────────────────
const chartDefaults = {
  color: '#9090b0',
  plugins: { legend: { labels: { color: '#9090b0', font: { family: 'JetBrains Mono', size: 11 } } } },
  scales: {
    x: { ticks: { color: '#5a5a78', font: { family: 'JetBrains Mono', size: 10 } }, grid: { color: 'rgba(42,42,66,0.6)' } },
    y: { ticks: { color: '#5a5a78', font: { family: 'JetBrains Mono', size: 10 } }, grid: { color: 'rgba(42,42,66,0.6)' } },
  }
}

const defaultDistChart = computed(() => {
  if (!stats.value) return null
  const d = rawData.value
  const no_def = d.filter(r => r.DEFAULT === 0).length
  const def    = d.filter(r => r.DEFAULT === 1).length
  return {
    type: 'bar' as const,
    data: {
      labels: ['No Default', 'Default'],
      datasets: [{
        data: [no_def, def],
        backgroundColor: ['rgba(184,255,60,0.7)', 'rgba(255,60,110,0.7)'],
        borderColor: ['#b8ff3c', '#ff3c6e'],
        borderWidth: 1,
        borderRadius: 4,
      }]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins, legend: { display: false },
        tooltip: { callbacks: { label: (c: any) => ` ${c.parsed.y.toLocaleString()} (${(c.parsed.y/d.length*100).toFixed(1)}%)` } } },
      scales: chartDefaults.scales,
    }
  }
})

const ageDistChart = computed(() => {
  if (!rawData.value.length) return null
  const d = rawData.value
  const bins = Array.from({ length: 12 }, (_, i) => 20 + i * 5)
  const count0 = Array(12).fill(0), count1 = Array(12).fill(0)
  d.forEach(r => {
    const bi = Math.min(Math.floor((r.AGE - 20) / 5), 11)
    if (bi >= 0) { if (r.DEFAULT === 0) count0[bi]++; else count1[bi]++ }
  })
  return {
    type: 'bar' as const,
    data: {
      labels: bins.map(b => `${b}-${b+4}`),
      datasets: [
        { label: 'No Default', data: count0, backgroundColor: 'rgba(184,255,60,0.5)', borderColor: '#b8ff3c', borderWidth: 1, borderRadius: 2 },
        { label: 'Default',    data: count1, backgroundColor: 'rgba(255,60,110,0.5)', borderColor: '#ff3c6e', borderWidth: 1, borderRadius: 2 },
      ]
    },
    options: { ...chartDefaults, scales: chartDefaults.scales, plugins: chartDefaults.plugins }
  }
})

const eduDefaultChart = computed(() => {
  if (!rawData.value.length) return null
  const d = rawData.value
  const edu = { 1: { n: 0, def: 0, label: 'Grad' }, 2: { n: 0, def: 0, label: 'Uni' }, 3: { n: 0, def: 0, label: 'HS' }, 4: { n: 0, def: 0, label: 'Other' } }
  d.forEach(r => {
    const e = (r.EDUCATION <= 4 && r.EDUCATION >= 1) ? r.EDUCATION as keyof typeof edu : 4
    edu[e].n++; if (r.DEFAULT === 1) edu[e].def++
  })
  const labels = Object.values(edu).map(e => e.label)
  const rates  = Object.values(edu).map(e => e.n ? +(e.def/e.n*100).toFixed(1) : 0)
  return {
    type: 'bar' as const,
    data: {
      labels,
      datasets: [{ data: rates, backgroundColor: 'rgba(45,106,159,0.7)', borderColor: '#2d6a9f', borderWidth: 1, borderRadius: 4 }]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins, legend: { display: false } },
      scales: { ...chartDefaults.scales, y: { ...chartDefaults.scales.y, title: { display: true, text: 'Default Rate (%)', color: '#5a5a78' } } },
    }
  }
})

const limitDistChart = computed(() => {
  if (!rawData.value.length) return null
  const d = rawData.value
  const bins = [0,50000,100000,200000,300000,500000,1000001]
  const labels = ['<50K','50-100K','100-200K','200-300K','300-500K','>500K']
  const count0 = Array(6).fill(0), count1 = Array(6).fill(0)
  d.forEach(r => {
    const bi = bins.findIndex((b,i) => r.LIMIT_BAL >= b && r.LIMIT_BAL < bins[i+1])
    if (bi >= 0) { if (r.DEFAULT === 0) count0[bi]++; else count1[bi]++ }
  })
  return {
    type: 'bar' as const,
    data: {
      labels,
      datasets: [
        { label: 'No Default', data: count0, backgroundColor: 'rgba(184,255,60,0.45)', borderColor: '#b8ff3c', borderWidth: 1, borderRadius: 2 },
        { label: 'Default',    data: count1, backgroundColor: 'rgba(255,60,110,0.45)', borderColor: '#ff3c6e', borderWidth: 1, borderRadius: 2 },
      ]
    },
    options: { ...chartDefaults, scales: chartDefaults.scales, plugins: chartDefaults.plugins }
  }
})

// Training charts
const rocChart = computed(() => {
  if (!trainResult.value) return null
  const { fpr, tpr } = trainResult.value.roc
  return {
    type: 'line' as const,
    data: {
      labels: fpr.map((v: number) => v.toFixed(3)),
      datasets: [
        { label: `ROC (AUC=${trainResult.value.metrics.auc.toFixed(3)})`, data: tpr, borderColor: '#b8ff3c', borderWidth: 2, fill: true, backgroundColor: 'rgba(184,255,60,0.06)', pointRadius: 0, tension: 0.2 },
        { label: 'Random', data: fpr, borderColor: '#3a3a5a', borderWidth: 1, borderDash: [4,4], pointRadius: 0 },
      ]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins },
      scales: {
        x: { ...chartDefaults.scales.x, title: { display: true, text: 'FPR', color: '#5a5a78' } },
        y: { ...chartDefaults.scales.y, title: { display: true, text: 'TPR', color: '#5a5a78' } },
      }
    }
  }
})

const prChart = computed(() => {
  if (!trainResult.value) return null
  const { prec, rec } = trainResult.value.pr
  return {
    type: 'line' as const,
    data: {
      labels: rec.map((v: number) => v.toFixed(3)),
      datasets: [
        { label: 'Precision-Recall', data: prec, borderColor: '#ff3c6e', borderWidth: 2, fill: true, backgroundColor: 'rgba(255,60,110,0.06)', pointRadius: 0, tension: 0.2 },
      ]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins },
      scales: {
        x: { ...chartDefaults.scales.x, title: { display: true, text: 'Recall', color: '#5a5a78' } },
        y: { ...chartDefaults.scales.y, title: { display: true, text: 'Precision', color: '#5a5a78' }, min: 0, max: 1 },
      }
    }
  }
})

const importanceChart = computed(() => {
  if (!trainResult.value) return null
  const { featureKeys, importances } = trainResult.value
  const paired = featureKeys.map((k: string, i: number) => ({ k, v: importances[i] }))
    .sort((a: any, b: any) => b.v - a.v).slice(0, 15)
  return {
    type: 'bar' as const,
    data: {
      labels: paired.map((p: any) => p.k),
      datasets: [{
        data: paired.map((p: any) => +(p.v * 100).toFixed(2)),
        backgroundColor: paired.map((_: any, i: number) => i < 5 ? 'rgba(255,60,110,0.7)' : 'rgba(45,106,159,0.6)'),
        borderColor: paired.map((_: any, i: number) => i < 5 ? '#ff3c6e' : '#2d6a9f'),
        borderWidth: 1, borderRadius: 3,
      }]
    },
    options: {
      indexAxis: 'y' as const,
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins, legend: { display: false } },
      scales: {
        x: { ...chartDefaults.scales.x, title: { display: true, text: 'Importance (%)', color: '#5a5a78' } },
        y: { ...chartDefaults.scales.y, ticks: { ...chartDefaults.scales.y.ticks, font: { family: 'JetBrains Mono', size: 9 } } },
      }
    }
  }
})

const thresholdChart = computed(() => {
  if (!trainResult.value) return null
  const rows = trainResult.value.threshAnal
  return {
    type: 'line' as const,
    data: {
      labels: rows.map((r: any) => r.threshold.toFixed(2)),
      datasets: [
        { label: 'Precision', data: rows.map((r: any) => +r.precision.toFixed(3)), borderColor: '#2d6a9f', borderWidth: 2, pointRadius: 0, tension: 0.3 },
        { label: 'Recall',    data: rows.map((r: any) => +r.recall.toFixed(3)),    borderColor: '#ff3c6e', borderWidth: 2, pointRadius: 0, tension: 0.3 },
        { label: 'F1',        data: rows.map((r: any) => +r.f1.toFixed(3)),        borderColor: '#b8ff3c', borderWidth: 2, pointRadius: 0, tension: 0.3 },
        { label: 'Accuracy',  data: rows.map((r: any) => +r.accuracy.toFixed(3)), borderColor: '#f39c12', borderWidth: 2, pointRadius: 0, tension: 0.3 },
      ]
    },
    options: {
      ...chartDefaults,
      plugins: { ...chartDefaults.plugins,
        annotation: { annotations: { line1: { type: 'line', xMin: config.threshold, xMax: config.threshold, borderColor: 'rgba(255,255,255,0.3)', borderWidth: 1, borderDash: [4,4] } } }
      },
      scales: {
        x: { ...chartDefaults.scales.x, title: { display: true, text: 'Threshold', color: '#5a5a78' } },
        y: { ...chartDefaults.scales.y, min: 0, max: 1 },
      }
    }
  }
})

// ── Confusion matrix ──────────────────────────────────────────────────────
const confMatrix = computed(() => trainResult.value?.metrics)

const TABS = ['Data Explorer', 'Train & Evaluate', 'Model Insights', 'Single Predict']

const featureDesc: Record<string, string> = {
  LIMIT_BAL:'Credit limit (NT$)', PAY_0:'Repayment Sep', PAY_2:'Repayment Aug',
  PAY_3:'Repayment Jul', PAY_4:'Repayment Jun', PAY_5:'Repayment May', PAY_6:'Repayment Apr',
  BILL_AMT1:'Bill Sep',BILL_AMT2:'Bill Aug',BILL_AMT3:'Bill Jul',BILL_AMT4:'Bill Jun',
  BILL_AMT5:'Bill May',BILL_AMT6:'Bill Apr',PAY_AMT1:'Paid Sep',PAY_AMT2:'Paid Aug',
  PAY_AMT3:'Paid Jul',PAY_AMT4:'Paid Jun',PAY_AMT5:'Paid May',PAY_AMT6:'Paid Apr',
  AGE:'Age (years)',SEX:'Gender',EDUCATION:'Education level',MARRIAGE:'Marital status',
  AVG_BILL:'Avg bill amount',AVG_PAY:'Avg payment',UTIL_RATIO:'Utilisation ratio',
  PAY_RATIO:'Payment ratio',MISSED_PAYS:'Missed payments',MAX_DELAY:'Max delay months',
}

// ── preview rows ──────────────────────────────────────────────────────────
const previewCols = computed(() => rawData.value.length ? Object.keys(rawData.value[0]).slice(0, 10) : [])
const previewRows = computed(() => rawData.value.slice(0, 50))
</script>

<template>
  <div class="app-shell grid-bg">
    <!-- ── Header ── -->
    <header class="app-header">
      <div class="header-inner">
        <div class="header-brand">
          <div class="brand-icon">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <rect width="28" height="28" rx="6" fill="rgba(184,255,60,0.12)"/>
              <path d="M6 18 L10 10 L14 15 L18 8 L22 18" stroke="#b8ff3c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="14" cy="15" r="1.5" fill="#b8ff3c"/>
            </svg>
          </div>
          <div>
            <div class="brand-name">CreditIQ</div>
            <div class="brand-sub">Risk Analytics Platform</div>
          </div>
        </div>
        <div class="header-badge" v-if="rawData.length">
          <span class="hb-dot"></span>
          <span>{{ rawData.length.toLocaleString() }} records loaded</span>
        </div>
      </div>
    </header>

    <div class="main-layout">
      <!-- ── Sidebar ── -->
      <aside class="sidebar">
        <div class="sidebar-section">
          <div class="sb-label">Dataset</div>
          <div class="dropzone" :class="{ 'drag-over': isDrag }"
            @dragover.prevent="isDrag=true" @dragleave="isDrag=false" @drop.prevent="onDrop">
            <input type="file" accept=".csv" @change="onFileInput" />
            <div v-if="!fileName">
              <div class="drop-icon">
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                  <path d="M16 4v18M8 14l8-10 8 10M6 24h20" stroke="#5a5a78" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
              </div>
              <div class="drop-text">Drop UCI CSV here</div>
              <div class="drop-hint">or click to browse</div>
            </div>
            <div v-else class="drop-loaded">
              <div class="dl-icon">✓</div>
              <div class="dl-name">{{ fileName }}</div>
              <div class="dl-count">{{ rawData.length.toLocaleString() }} rows</div>
            </div>
          </div>
        </div>

        <div class="sidebar-section">
          <div class="sb-label">Algorithm</div>
          <select class="inp" v-model="config.modelType">
            <option>Random Forest</option>
            <option>Gradient Boosting</option>
            <option>Logistic Regression</option>
          </select>
        </div>

        <div class="sidebar-section">
          <div class="sb-label">Class Weighting</div>
          <select class="inp" v-model="config.classWeight">
            <option value="balanced">Balanced (recommended)</option>
            <option value="none">None</option>
          </select>
        </div>

        <div class="sidebar-section">
          <div class="sb-label-row">
            <div class="sb-label">Test Size</div>
            <div class="sb-val">{{ (config.testSize * 100).toFixed(0) }}%</div>
          </div>
          <input type="range" min="0.1" max="0.4" step="0.05" v-model.number="config.testSize"/>
        </div>

        <div class="sidebar-section">
          <div class="sb-label-row">
            <div class="sb-label">Decision Threshold</div>
            <div class="sb-val">{{ config.threshold.toFixed(2) }}</div>
          </div>
          <input type="range" min="0.1" max="0.9" step="0.05" v-model.number="config.threshold"/>
          <div class="sb-hint">Lower → more recall, lower precision</div>
        </div>

        <div class="sidebar-section">
          <label class="check-row">
            <input type="checkbox" v-model="config.useEngineering"/>
            <span>Feature Engineering</span>
          </label>
          <div class="sb-hint">Adds utilisation ratio, missed payments, etc.</div>
        </div>

        <div class="sidebar-section">
          <button class="btn-primary w-full" :disabled="!rawData.length || isTraining" @click="runTraining">
            <span v-if="isTraining" class="btn-loading">
              <span class="mini-spinner"></span> Training…
            </span>
            <span v-else>▶ Train Model</span>
          </button>
          <div v-if="trainError" class="error-msg">{{ trainError }}</div>
        </div>

        <div class="sidebar-footer">
          <div>UCI Credit Card Default</div>
          <div>Taiwan 2005 · 30K customers</div>
        </div>
      </aside>

      <!-- ── Content ── -->
      <main class="content-area">
        <!-- Tab bar -->
        <div class="tab-bar">
          <button v-for="(tab, i) in TABS" :key="i"
            class="tab-btn" :class="{ active: activeTab === i }"
            @click="activeTab = i">
            <span class="tab-num">0{{ i+1 }}</span> {{ tab }}
          </button>
        </div>

        <!-- ══ TAB 0: Data Explorer ══ -->
        <div v-show="activeTab === 0" class="tab-content">
          <div v-if="!rawData.length" class="empty-state">
            <div class="es-icon">
              <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                <rect x="8" y="8" width="48" height="48" rx="8" stroke="#2a2a42" stroke-width="1.5" stroke-dasharray="4 3"/>
                <path d="M32 24v16M24 32h16" stroke="#3a3a5a" stroke-width="2" stroke-linecap="round"/>
              </svg>
            </div>
            <div class="es-title">No data loaded</div>
            <div class="es-sub">Upload the UCI Credit Card CSV using the sidebar</div>
          </div>

          <template v-else>
            <div class="metrics-row fade-up">
              <MetricCard :value="stats!.total.toLocaleString()" label="Total Records" />
              <MetricCard :value="stats!.features.toString()" label="Features" />
              <MetricCard :value="stats!.defaultRate + '%'" label="Default Rate" variant="high" />
              <MetricCard :value="stats!.medianAge" label="Median Age" />
              <MetricCard :value="stats!.avgLimit" label="Avg Credit Limit" />
            </div>

            <div class="charts-2col fade-up-1">
              <div class="card">
                <div class="section-eyebrow">Distribution</div>
                <div class="section-title">Default vs No Default</div>
                <BaseChart v-if="defaultDistChart" :config="defaultDistChart" :height="220"/>
              </div>
              <div class="card">
                <div class="section-eyebrow">Demographics</div>
                <div class="section-title">Age by Default Status</div>
                <BaseChart v-if="ageDistChart" :config="ageDistChart" :height="220"/>
              </div>
            </div>

            <div class="charts-2col fade-up-2">
              <div class="card">
                <div class="section-eyebrow">Education</div>
                <div class="section-title">Default Rate by Education Level</div>
                <BaseChart v-if="eduDefaultChart" :config="eduDefaultChart" :height="220"/>
              </div>
              <div class="card">
                <div class="section-eyebrow">Credit Limit</div>
                <div class="section-title">Distribution by Default</div>
                <BaseChart v-if="limitDistChart" :config="limitDistChart" :height="220"/>
              </div>
            </div>

            <div class="card fade-up-3">
              <div class="section-eyebrow">Raw Data</div>
              <div class="section-title" style="margin-bottom:16px">First 50 Records</div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr><th v-for="col in previewCols" :key="col">{{ col }}</th></tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, i) in previewRows" :key="i">
                      <td v-for="col in previewCols" :key="col">
                        <span v-if="col === 'DEFAULT'" :class="row[col] === 1 ? 'badge-high' : 'badge-low'">
                          {{ row[col] === 1 ? 'Yes' : 'No' }}
                        </span>
                        <span v-else>{{ typeof row[col] === 'number' ? row[col].toLocaleString() : row[col] }}</span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>
        </div>

        <!-- ══ TAB 1: Train & Evaluate ══ -->
        <div v-show="activeTab === 1" class="tab-content">
          <div v-if="isTraining" class="training-state">
            <div class="spinner"></div>
            <div class="ts-title">Training {{ config.modelType }}…</div>
            <div class="ts-sub">Running on {{ rawData.length.toLocaleString() }} records</div>
          </div>

          <div v-else-if="!trainResult" class="empty-state">
            <div class="es-icon">
              <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                <circle cx="32" cy="32" r="22" stroke="#2a2a42" stroke-width="1.5" stroke-dasharray="4 3"/>
                <path d="M24 32l6 6 10-12" stroke="#3a3a5a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </div>
            <div class="es-title">No model trained yet</div>
            <div class="es-sub">Configure settings and click Train Model in the sidebar</div>
          </div>

          <template v-else>
            <div class="eval-header fade-up">
              <div class="eh-title">
                <span class="model-badge">{{ config.modelType }}</span>
                <span style="color:#5a5a78;font-weight:400"> · threshold {{ config.threshold.toFixed(2) }}</span>
              </div>
            </div>

            <div class="metrics-row fade-up-1">
              <MetricCard :value="trainResult.metrics.auc.toFixed(3)" label="ROC-AUC" />
              <MetricCard :value="(trainResult.metrics.accuracy*100).toFixed(1)+'%'" label="Accuracy" />
              <MetricCard :value="trainResult.metrics.precision.toFixed(3)" label="Precision" />
              <MetricCard :value="trainResult.metrics.recall.toFixed(3)" label="Recall" variant="warn"/>
              <MetricCard :value="trainResult.metrics.f1.toFixed(3)" label="F1 Score" />
            </div>

            <!-- Confusion Matrix + ROC -->
            <div class="charts-2col fade-up-2">
              <div class="card">
                <div class="section-eyebrow">Evaluation</div>
                <div class="section-title" style="margin-bottom:16px">Confusion Matrix</div>
                <div v-if="confMatrix" class="conf-matrix-wrap">
                  <div class="cm-grid">
                    <div></div>
                    <div class="cm-header">Predicted No</div>
                    <div class="cm-header">Predicted Yes</div>
                    <div class="cm-header cm-row-label">Actual No</div>
                    <div class="cm-cell cm-tn">
                      <div class="cm-tag">TN</div>
                      <div class="cm-num">{{ confMatrix.tn.toLocaleString() }}</div>
                    </div>
                    <div class="cm-cell cm-fp">
                      <div class="cm-tag">FP</div>
                      <div class="cm-num">{{ confMatrix.fp.toLocaleString() }}</div>
                    </div>
                    <div class="cm-header cm-row-label">Actual Yes</div>
                    <div class="cm-cell cm-fn">
                      <div class="cm-tag">FN</div>
                      <div class="cm-num">{{ confMatrix.fn.toLocaleString() }}</div>
                    </div>
                    <div class="cm-cell cm-tp">
                      <div class="cm-tag">TP</div>
                      <div class="cm-num">{{ confMatrix.tp.toLocaleString() }}</div>
                    </div>
                  </div>
                  <div class="cm-legend">
                    <span><span class="cm-dot good"></span>Correct</span>
                    <span><span class="cm-dot bad"></span>Incorrect</span>
                  </div>
                </div>
              </div>

              <div class="card">
                <div class="section-eyebrow">Performance</div>
                <div class="section-title">ROC Curve</div>
                <BaseChart v-if="rocChart" :config="rocChart" :height="240"/>
              </div>
            </div>

            <!-- PR curve -->
            <div class="card fade-up-3">
              <div class="section-eyebrow">Performance</div>
              <div class="section-title">Precision–Recall Curve</div>
              <BaseChart v-if="prChart" :config="prChart" :height="220"/>
            </div>
          </template>
        </div>

        <!-- ══ TAB 2: Model Insights ══ -->
        <div v-show="activeTab === 2" class="tab-content">
          <div v-if="!trainResult" class="empty-state">
            <div class="es-title">Train a model first</div>
            <div class="es-sub">Go to the sidebar and click Train Model</div>
          </div>

          <template v-else>
            <div class="card fade-up">
              <div class="section-eyebrow">Explainability</div>
              <div class="section-title" style="margin-bottom:16px">Feature Importances (Top 15)</div>
              <BaseChart v-if="importanceChart" :config="importanceChart" :height="340"/>
            </div>

            <div class="card fade-up-1">
              <div class="section-eyebrow">Calibration</div>
              <div class="section-title" style="margin-bottom:16px">Threshold Analysis</div>
              <BaseChart v-if="thresholdChart" :config="thresholdChart" :height="240"/>
            </div>

            <div class="card fade-up-2">
              <div class="section-eyebrow">Features</div>
              <div class="section-title" style="margin-bottom:16px">Importance Table</div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>#</th><th>Feature</th><th>Description</th><th>Importance</th><th></th></tr></thead>
                  <tbody>
                    <tr v-for="(k, i) in [...trainResult.featureKeys]
                      .map((k: string, idx: number) => ({ k, v: trainResult.importances[idx] }))
                      .sort((a: any,b: any) => b.v - a.v)
                      .slice(0, 20)" :key="k.k">
                      <td style="color:#5a5a78">{{ i+1 }}</td>
                      <td style="color:#b8ff3c">{{ k.k }}</td>
                      <td style="color:#9090b0">{{ featureDesc[k.k] || 'Engineered feature' }}</td>
                      <td>
                        <div class="imp-bar-wrap">
                          <div class="imp-bar-fill" :style="{ width: (k.v * 100).toFixed(1) + '%' }"></div>
                        </div>
                      </td>
                      <td style="font-family:monospace;color:#9090b0;font-size:0.75rem">
                        {{ (k.v * 100).toFixed(2) }}%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </template>
        </div>

        <!-- ══ TAB 3: Single Prediction ══ -->
        <div v-show="activeTab === 3" class="tab-content">
          <div v-if="!trainResult" class="empty-state">
            <div class="es-title">Train a model first</div>
            <div class="es-sub">Go to the sidebar and click Train Model</div>
          </div>

          <template v-else>
            <div class="predict-header fade-up">
              <div class="section-eyebrow">Risk Assessment</div>
              <div class="section-title">Single Customer Prediction</div>
            </div>

            <div class="predict-layout fade-up-1">
              <!-- Form -->
              <div class="predict-form">
                <div class="pf-section">
                  <div class="pf-section-title">Personal Information</div>
                  <div class="pf-grid">
                    <div>
                      <label class="inp-label">Credit Limit (NT$)</label>
                      <input class="inp" type="number" v-model.number="pred.LIMIT_BAL" min="5000" max="1000000" step="5000"/>
                    </div>
                    <div>
                      <label class="inp-label">Age</label>
                      <input class="inp" type="number" v-model.number="pred.AGE" min="18" max="80"/>
                    </div>
                    <div>
                      <label class="inp-label">Gender</label>
                      <select class="inp" v-model.number="pred.SEX">
                        <option :value="1">Male</option>
                        <option :value="2">Female</option>
                      </select>
                    </div>
                    <div>
                      <label class="inp-label">Education</label>
                      <select class="inp" v-model.number="pred.EDUCATION">
                        <option :value="1">Graduate</option>
                        <option :value="2">University</option>
                        <option :value="3">High School</option>
                        <option :value="4">Other</option>
                      </select>
                    </div>
                    <div>
                      <label class="inp-label">Marital Status</label>
                      <select class="inp" v-model.number="pred.MARRIAGE">
                        <option :value="1">Married</option>
                        <option :value="2">Single</option>
                        <option :value="3">Other</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="pf-section">
                  <div class="pf-section-title">Repayment History <span class="pf-hint">(-1 = paid duly, +N = N months late)</span></div>
                  <div class="pf-grid-6">
                    <div v-for="(m, field) in { 'PAY_0': 'Sep', 'PAY_2': 'Aug', 'PAY_3': 'Jul', 'PAY_4': 'Jun', 'PAY_5': 'May', 'PAY_6': 'Apr' }" :key="field">
                      <label class="inp-label">{{ m }}</label>
                      <div class="inp-slider-row">
                        <input type="range" min="-2" max="8" step="1" v-model.number="(pred as any)[field]"/>
                        <span class="slider-val" :class="{ 'val-bad': (pred as any)[field] > 0 }">{{ (pred as any)[field] }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="pf-section">
                  <div class="pf-section-title">Bill Statements (NT$)</div>
                  <div class="pf-grid">
                    <div v-for="(m, f) in { 'BILL_AMT1':'Sep','BILL_AMT2':'Aug','BILL_AMT3':'Jul','BILL_AMT4':'Jun','BILL_AMT5':'May','BILL_AMT6':'Apr' }" :key="f">
                      <label class="inp-label">{{ m }}</label>
                      <input class="inp" type="number" v-model.number="(pred as any)[f]" min="0" step="1000"/>
                    </div>
                  </div>
                </div>

                <div class="pf-section">
                  <div class="pf-section-title">Previous Payments (NT$)</div>
                  <div class="pf-grid">
                    <div v-for="(m, f) in { 'PAY_AMT1':'Sep','PAY_AMT2':'Aug','PAY_AMT3':'Jul','PAY_AMT4':'Jun','PAY_AMT5':'May','PAY_AMT6':'Apr' }" :key="f">
                      <label class="inp-label">{{ m }}</label>
                      <input class="inp" type="number" v-model.number="(pred as any)[f]" min="0" step="500"/>
                    </div>
                  </div>
                </div>

                <button class="btn-primary" style="width:100%;margin-top:8px" :disabled="isPredicting" @click="runPredict">
                  <span v-if="isPredicting"><span class="mini-spinner"></span> Calculating…</span>
                  <span v-else">⬡ Assess Risk</span>
                </button>
              </div>

              <!-- Result -->
              <div class="predict-result">
                <div v-if="predResult === null" class="pr-placeholder">
                  <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                    <circle cx="24" cy="24" r="18" stroke="#2a2a42" stroke-width="1.5"/>
                    <path d="M16 24 Q24 14 32 24" stroke="#3a3a5a" stroke-width="1.5" stroke-linecap="round"/>
                    <circle cx="24" cy="28" r="3" fill="#3a3a5a"/>
                  </svg>
                  <div style="color:#3a3a5a;margin-top:12px;font-size:0.8rem">Fill form and assess</div>
                </div>
                <template v-else>
                  <div class="pr-gauge-wrap">
                    <RiskGauge :probability="predResult" />
                  </div>
                  <div class="pr-verdict" :class="predResult >= config.threshold ? 'verdict-high' : 'verdict-low'">
                    <div class="pv-indicator"></div>
                    <div class="pv-text">
                      {{ predResult >= config.threshold ? '⚠ HIGH RISK · Likely to default' : '✓ LOW RISK · Unlikely to default' }}
                    </div>
                  </div>
                  <div class="pr-details">
                    <div class="prd-row">
                      <span>Default Probability</span>
                      <span style="font-family:monospace;color:#b8ff3c">{{ (predResult*100).toFixed(2) }}%</span>
                    </div>
                    <div class="prd-row">
                      <span>Decision Threshold</span>
                      <span style="font-family:monospace;color:#9090b0">{{ config.threshold.toFixed(2) }}</span>
                    </div>
                    <div class="prd-row">
                      <span>Model Used</span>
                      <span style="font-family:monospace;color:#9090b0;font-size:0.72rem">{{ config.modelType }}</span>
                    </div>
                    <div class="prd-row">
                      <span>Verdict</span>
                      <span :class="predResult >= config.threshold ? 'badge-high' : 'badge-low'">
                        {{ predResult >= config.threshold ? 'DEFAULT' : 'NO DEFAULT' }}
                      </span>
                    </div>
                  </div>
                  <div class="pr-bar-wrap">
                    <div class="prb-label">
                      <span>Low Risk</span><span>High Risk</span>
                    </div>
                    <div class="prb-track">
                      <div class="prb-fill" :style="{
                        width: (predResult*100).toFixed(1)+'%',
                        background: predResult >= 0.6 ? 'linear-gradient(90deg,#ff3c6e88,#ff3c6e)' :
                                    predResult >= 0.35 ? 'linear-gradient(90deg,#f39c1288,#f39c12)' :
                                    'linear-gradient(90deg,#b8ff3c88,#b8ff3c)'
                      }"></div>
                      <div class="prb-thresh" :style="{ left: (config.threshold*100).toFixed(1)+'%' }"></div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </template>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

/* Header */
.app-header {
  border-bottom: 1px solid var(--border);
  background: rgba(10,10,18,0.8);
  backdrop-filter: blur(12px);
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-inner {
  max-width: 1600px;
  margin: 0 auto;
  padding: 0 24px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.header-brand { display: flex; align-items: center; gap: 12px; }
.brand-icon { flex-shrink: 0; }
.brand-name { font-size: 1.1rem; font-weight: 800; letter-spacing: -0.02em; color: #e8e8f8; }
.brand-sub  { font-size: 0.62rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); }
.header-badge {
  display: flex; align-items: center; gap: 8px;
  font-size: 0.72rem; color: var(--text-muted);
  background: var(--ink-700);
  border: 1px solid var(--border);
  padding: 4px 12px; border-radius: 20px;
  font-family: 'JetBrains Mono', monospace;
}
.hb-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--acid); animation: pulse 2s infinite; box-shadow: 0 0 6px var(--acid); }

/* Layout */
.main-layout {
  display: flex;
  flex: 1;
  max-width: 1600px;
  margin: 0 auto;
  width: 100%;
}

/* Sidebar */
.sidebar {
  width: 260px;
  flex-shrink: 0;
  border-right: 1px solid var(--border);
  padding: 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: rgba(10,10,18,0.5);
}
.sidebar-section { margin-bottom: 16px; }
.sb-label {
  font-size: 0.62rem;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--text-muted);
  font-weight: 700;
  margin-bottom: 6px;
}
.sb-label-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.sb-val { font-family: 'JetBrains Mono', monospace; font-size: 0.8rem; color: var(--acid); }
.sb-hint { font-size: 0.65rem; color: #3a3a5a; margin-top: 4px; line-height: 1.4; }

/* Dropzone */
.dropzone {
  border: 1.5px dashed var(--border);
  border-radius: 8px;
  padding: 20px 12px;
  text-align: center;
  cursor: pointer;
  transition: all 0.3s;
  position: relative;
  overflow: hidden;
}
.dropzone:hover, .dropzone.drag-over {
  border-color: rgba(184,255,60,0.35);
  background: rgba(184,255,60,0.03);
}
.dropzone input[type=file] { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }
.drop-icon { margin-bottom: 8px; opacity: 0.5; }
.drop-text { font-size: 0.75rem; color: var(--text-slate); font-weight: 600; }
.drop-hint { font-size: 0.65rem; color: #3a3a5a; margin-top: 2px; }
.drop-loaded { }
.dl-icon { font-size: 1.2rem; color: var(--acid); margin-bottom: 4px; }
.dl-name { font-size: 0.72rem; color: #e0e0f0; font-weight: 600; word-break: break-all; }
.dl-count { font-size: 0.65rem; color: var(--text-muted); font-family: 'JetBrains Mono', monospace; margin-top: 2px; }

/* Checkbox */
.check-row { display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 0.8rem; color: var(--text-slate); }

/* Button loading */
.btn-loading { display: flex; align-items: center; gap: 8px; justify-content: center; }
.mini-spinner {
  width: 14px; height: 14px;
  border: 2px solid rgba(10,10,18,0.3);
  border-top-color: var(--ink-950);
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
}
.error-msg { color: var(--crimson); font-size: 0.72rem; margin-top: 8px; }

.sidebar-footer {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--border);
  font-size: 0.62rem;
  color: #3a3a5a;
  line-height: 1.6;
  text-align: center;
}

.w-full { width: 100%; }

/* Content */
.content-area { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

/* Tabs */
.tab-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 12px 24px 0;
  border-bottom: 1px solid var(--border);
  background: rgba(10,10,18,0.3);
  overflow-x: auto;
}
.tab-btn { flex-shrink: 0; }
.tab-num {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.6rem;
  opacity: 0.5;
  margin-right: 4px;
}

/* Tab content */
.tab-content {
  padding: 24px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* Empty state */
.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 300px;
  color: var(--text-muted);
}
.es-icon { opacity: 0.6; }
.es-title { font-size: 1rem; font-weight: 600; color: #4a4a68; }
.es-sub { font-size: 0.78rem; color: #3a3a5a; }

/* Metrics row */
.metrics-row {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
}
@media (max-width: 1100px) { .metrics-row { grid-template-columns: repeat(3, 1fr); } }

/* Charts 2-col */
.charts-2col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
@media (max-width: 900px) { .charts-2col { grid-template-columns: 1fr; } }

/* Table */
.table-wrap { overflow-x: auto; max-height: 360px; overflow-y: auto; }

/* Training state */
.training-state {
  flex: 1; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 16px; min-height: 300px;
}
.ts-title { font-size: 1rem; color: var(--acid); font-weight: 600; }
.ts-sub { font-size: 0.78rem; color: var(--text-muted); }

/* Eval header */
.eval-header { margin-bottom: 4px; }
.eh-title { font-size: 0.9rem; font-weight: 700; }
.model-badge {
  background: rgba(184,255,60,0.12);
  color: var(--acid);
  border: 1px solid rgba(184,255,60,0.25);
  padding: 3px 10px; border-radius: 4px;
  font-size: 0.75rem; font-weight: 700;
}

/* Confusion matrix */
.conf-matrix-wrap { display: flex; flex-direction: column; align-items: center; gap: 16px; }
.cm-grid {
  display: grid;
  grid-template-columns: auto 1fr 1fr;
  grid-template-rows: auto 1fr 1fr;
  gap: 8px;
  width: 100%;
  max-width: 360px;
}
.cm-header {
  font-size: 0.65rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  text-align: center;
  padding: 4px;
  font-weight: 700;
}
.cm-row-label { writing-mode: horizontal-tb; text-align: right; padding-right: 8px; }
.cm-cell {
  border-radius: 8px;
  padding: 20px 12px;
  text-align: center;
  border: 1px solid var(--border);
}
.cm-tag { font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.1em; font-weight: 700; opacity: 0.7; }
.cm-num { font-family: 'JetBrains Mono', monospace; font-size: 1.4rem; font-weight: 500; margin-top: 4px; }
.cm-tn { background: rgba(184,255,60,0.08); border-color: rgba(184,255,60,0.2); }
.cm-tn .cm-tag { color: var(--acid); }
.cm-tn .cm-num { color: var(--acid); }
.cm-fp { background: rgba(255,60,110,0.08); border-color: rgba(255,60,110,0.15); }
.cm-fp .cm-tag { color: var(--crimson); }
.cm-fp .cm-num { color: var(--crimson); }
.cm-fn { background: rgba(255,60,110,0.08); border-color: rgba(255,60,110,0.15); }
.cm-fn .cm-tag { color: var(--crimson); }
.cm-fn .cm-num { color: var(--crimson); }
.cm-tp { background: rgba(184,255,60,0.08); border-color: rgba(184,255,60,0.2); }
.cm-tp .cm-tag { color: var(--acid); }
.cm-tp .cm-num { color: var(--acid); }
.cm-legend { display: flex; gap: 16px; font-size: 0.7rem; color: var(--text-muted); }
.cm-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 4px; }
.cm-dot.good { background: var(--acid); }
.cm-dot.bad  { background: var(--crimson); }

/* Feature importance bar */
.imp-bar-wrap {
  background: var(--ink-900);
  border-radius: 3px;
  height: 5px;
  width: 120px;
  overflow: hidden;
}
.imp-bar-fill {
  height: 100%;
  border-radius: 3px;
  background: linear-gradient(90deg, #2d6a9f, #b8ff3c);
  max-width: 100%;
  min-width: 1%;
}

/* Predict layout */
.predict-header { }
.predict-layout { display: grid; grid-template-columns: 1fr 320px; gap: 24px; }
@media (max-width: 900px) { .predict-layout { grid-template-columns: 1fr; } }

.predict-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.pf-section {
  background: var(--ink-800);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 20px;
}
.pf-section-title {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--acid);
  font-weight: 700;
  margin-bottom: 14px;
}
.pf-hint { color: #3a3a5a; font-weight: 400; text-transform: none; letter-spacing: 0; }
.pf-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
.pf-grid-6 { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
@media (max-width: 700px) { .pf-grid-6 { grid-template-columns: repeat(3, 1fr); } }

.inp-slider-row { display: flex; align-items: center; gap: 8px; }
.slider-val {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.75rem;
  color: var(--text-muted);
  min-width: 20px;
  text-align: right;
}
.slider-val.val-bad { color: var(--crimson); }

/* Predict result */
.predict-result {
  background: var(--ink-800);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  position: sticky;
  top: 80px;
  align-self: start;
}
.pr-placeholder {
  flex: 1; display: flex; flex-direction: column;
  align-items: center; justify-content: center; opacity: 0.4;
  min-height: 200px;
}
.pr-gauge-wrap { width: 100%; }
.pr-verdict {
  width: 100%;
  border-radius: 8px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid;
}
.pr-verdict.verdict-high { background: rgba(255,60,110,0.08); border-color: rgba(255,60,110,0.2); }
.pr-verdict.verdict-low  { background: rgba(184,255,60,0.06); border-color: rgba(184,255,60,0.2); }
.pv-indicator { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.verdict-high .pv-indicator { background: var(--crimson); box-shadow: 0 0 8px var(--crimson); }
.verdict-low  .pv-indicator { background: var(--acid); box-shadow: 0 0 8px var(--acid); }
.pv-text { font-size: 0.78rem; font-weight: 700; }
.verdict-high .pv-text { color: var(--crimson); }
.verdict-low  .pv-text { color: var(--acid); }

.pr-details { width: 100%; display: flex; flex-direction: column; gap: 8px; }
.prd-row {
  display: flex; justify-content: space-between; align-items: center;
  font-size: 0.75rem; color: var(--text-muted);
  padding: 8px 0;
  border-bottom: 1px solid rgba(42,42,66,0.5);
}

.pr-bar-wrap { width: 100%; }
.prb-label { display: flex; justify-content: space-between; font-size: 0.6rem; color: #3a3a5a; margin-bottom: 4px; }
.prb-track {
  background: var(--ink-900);
  border-radius: 4px;
  height: 8px;
  position: relative;
  overflow: visible;
}
.prb-fill {
  height: 100%;
  border-radius: 4px;
  transition: width 0.6s cubic-bezier(0.34,1.56,0.64,1);
  max-width: 100%;
}
.prb-thresh {
  position: absolute;
  top: -4px;
  width: 2px;
  height: 16px;
  background: rgba(255,255,255,0.3);
  border-radius: 1px;
  transform: translateX(-50%);
}
</style>
