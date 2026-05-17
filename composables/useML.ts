// composables/useML.ts
// Pure JS implementation of credit risk ML pipeline

export function useML() {

  // ── Feature engineering ───────────────────────────────────────────────────
  function engineerFeatures(rows: Record<string, number>[]): Record<string, number>[] {
    return rows.map(r => {
      const bills = [r.BILL_AMT1, r.BILL_AMT2, r.BILL_AMT3, r.BILL_AMT4, r.BILL_AMT5, r.BILL_AMT6]
      const pays  = [r.PAY_AMT1,  r.PAY_AMT2,  r.PAY_AMT3,  r.PAY_AMT4,  r.PAY_AMT5,  r.PAY_AMT6]
      const payStatus = [r.PAY_0, r.PAY_2, r.PAY_3, r.PAY_4, r.PAY_5, r.PAY_6]
      const avgBill = bills.reduce((a, b) => a + b, 0) / 6
      const avgPay  = pays.reduce((a, b) => a + b, 0) / 6
      const utilRatio = Math.min(Math.max(avgBill / (r.LIMIT_BAL + 1), -1), 5)
      const payRatio  = Math.min(avgPay / (Math.abs(avgBill) + 1), 10)
      const missedPays = payStatus.filter(p => p > 0).length
      const maxDelay   = Math.max(...payStatus)
      return {
        ...r,
        AVG_BILL:    avgBill,
        AVG_PAY:     avgPay,
        UTIL_RATIO:  utilRatio,
        PAY_RATIO:   payRatio,
        MISSED_PAYS: missedPays,
        MAX_DELAY:   maxDelay,
      }
    })
  }

  // ── Standardization ───────────────────────────────────────────────────────
  function fitScaler(X: number[][]): { means: number[], stds: number[] } {
    const n = X.length, m = X[0].length
    const means = Array(m).fill(0)
    const stds  = Array(m).fill(0)
    for (const row of X) row.forEach((v, j) => { means[j] += v })
    means.forEach((_, j) => { means[j] /= n })
    for (const row of X) row.forEach((v, j) => { stds[j] += (v - means[j]) ** 2 })
    stds.forEach((_, j) => { stds[j] = Math.sqrt(stds[j] / n) || 1 })
    return { means, stds }
  }
  function applyScaler(X: number[][], { means, stds }: { means: number[], stds: number[] }): number[][] {
    return X.map(row => row.map((v, j) => (v - means[j]) / stds[j]))
  }

  // ── Logistic Regression (SGD) ─────────────────────────────────────────────
  function trainLogistic(Xtrain: number[][], ytrain: number[], classWeight: string) {
    const n = Xtrain.length, m = Xtrain[0].length
    let w = Array(m).fill(0), b = 0
    const lr = 0.1, epochs = 60, lambda = 0.001
    const posW = classWeight === 'balanced'
      ? (ytrain.filter(y => y === 0).length / ytrain.filter(y => y === 1).length)
      : 1
    for (let ep = 0; ep < epochs; ep++) {
      const gw = Array(m).fill(0); let gb = 0
      for (let i = 0; i < n; i++) {
        const z = Xtrain[i].reduce((s, x, j) => s + x * w[j], b)
        const pred = 1 / (1 + Math.exp(-z))
        const err  = (pred - ytrain[i]) * (ytrain[i] === 1 ? posW : 1)
        Xtrain[i].forEach((x, j) => { gw[j] += err * x })
        gb += err
      }
      w = w.map((wj, j) => wj - lr * (gw[j] / n + lambda * wj))
      b -= lr * (gb / n)
    }
    return { w, b, type: 'logistic' as const }
  }

  function predictLogistic(model: any, X: number[][]): number[] {
    return X.map(row => {
      const z = row.reduce((s, x, j) => s + x * model.w[j], model.b)
      return 1 / (1 + Math.exp(-z))
    })
  }

  // ── Naïve Random Forest (bootstrap + decision stumps, fast JS) ────────────
  function gini(labels: number[]): number {
    if (!labels.length) return 0
    const p1 = labels.filter(l => l === 1).length / labels.length
    return 1 - p1 * p1 - (1 - p1) * (1 - p1)
  }

  function buildStump(X: number[][], y: number[], features: number[], classWeight: string): any {
    let bestGain = -Infinity, bestFeat = 0, bestThresh = 0
    const posW = classWeight === 'balanced'
      ? (y.filter(v => v === 0).length / (y.filter(v => v === 1).length || 1))
      : 1
    const w = y.map(v => v === 1 ? posW : 1)
    const wSum = w.reduce((a, b) => a + b, 0)
    const baseG = gini(y)
    for (const f of features) {
      const vals = X.map(r => r[f])
      const uniq = [...new Set(vals)].sort((a, b) => a - b)
      const threshs = uniq.slice(0, uniq.length - 1).map((v, i) => (v + uniq[i + 1]) / 2)
      for (const t of threshs.slice(0, 20)) {
        const left = y.filter((_, i) => X[i][f] <= t)
        const right = y.filter((_, i) => X[i][f] > t)
        if (!left.length || !right.length) continue
        const gain = baseG - (left.length / y.length) * gini(left) - (right.length / y.length) * gini(right)
        if (gain > bestGain) { bestGain = gain; bestFeat = f; bestThresh = t }
      }
    }
    // Leaf values
    const leftY = y.filter((_, i) => X[i][bestFeat] <= bestThresh)
    const rightY = y.filter((_, i) => X[i][bestFeat] > bestThresh)
    const leafVal = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0.5
    return { feat: bestFeat, thresh: bestThresh, leftVal: leafVal(leftY), rightVal: leafVal(rightY) }
  }

  function trainForest(Xtrain: number[][], ytrain: number[], classWeight: string, nTrees = 80) {
    const m = Xtrain[0].length
    const sqrtM = Math.ceil(Math.sqrt(m))
    const trees: any[] = []
    for (let t = 0; t < nTrees; t++) {
      // Bootstrap sample
      const idx = Array.from({ length: Xtrain.length }, () => Math.floor(Math.random() * Xtrain.length))
      const Xb = idx.map(i => Xtrain[i])
      const yb = idx.map(i => ytrain[i])
      // Random feature subset
      const feats = shuffleArr(Array.from({ length: m }, (_, i) => i)).slice(0, sqrtM)
      trees.push(buildStump(Xb, yb, feats, classWeight))
    }
    return { trees, type: 'forest' as const }
  }

  function predictForest(model: any, X: number[][]): number[] {
    return X.map(row => {
      const votes = model.trees.map((t: any) => row[t.feat] <= t.thresh ? t.leftVal : t.rightVal)
      return votes.reduce((a: number, b: number) => a + b, 0) / votes.length
    })
  }

  function shuffleArr<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]]
    }
    return arr
  }

  // ── Gradient Boosting (simplified) ────────────────────────────────────────
  function sigmoid(x: number) { return 1 / (1 + Math.exp(-x)) }

  function trainGBM(Xtrain: number[][], ytrain: number[], classWeight: string, nIter = 60) {
    const n = Xtrain.length, m = Xtrain[0].length
    const lr = 0.1
    const posW = classWeight === 'balanced'
      ? ytrain.filter(y => y === 0).length / (ytrain.filter(y => y === 1).length || 1)
      : 1
    let F = Array(n).fill(0)
    const stumps: any[] = []
    const gammas: number[] = []

    for (let it = 0; it < nIter; it++) {
      // Pseudo-residuals
      const residuals = ytrain.map((y, i) => {
        const w = y === 1 ? posW : 1
        return w * (y - sigmoid(F[i]))
      })
      // Fit stump to residuals (treat as regression)
      const allFeats = Array.from({ length: m }, (_, i) => i)
      const feats = shuffleArr(allFeats).slice(0, Math.ceil(Math.sqrt(m)))
      let bestGain = -Infinity, bestFeat = 0, bestThresh = 0
      for (const f of feats) {
        const vals = Xtrain.map(r => r[f])
        const uniq = [...new Set(vals)].sort((a, b) => a - b)
        const threshs = uniq.slice(0, uniq.length - 1).map((v, i) => (v + uniq[i + 1]) / 2)
        for (const t of threshs.slice(0, 15)) {
          const leftRes = residuals.filter((_, i) => Xtrain[i][f] <= t)
          const rightRes = residuals.filter((_, i) => Xtrain[i][f] > t)
          if (!leftRes.length || !rightRes.length) continue
          const varLeft = variance(leftRes), varRight = variance(rightRes)
          const gain = residuals.reduce((s, r) => s + r*r, 0) / n
                     - leftRes.length/n * varLeft - rightRes.length/n * varRight
          if (gain > bestGain) { bestGain = gain; bestFeat = f; bestThresh = t }
        }
      }
      const leftRes = residuals.filter((_, i) => Xtrain[i][bestFeat] <= bestThresh)
      const rightRes = residuals.filter((_, i) => Xtrain[i][bestFeat] > bestThresh)
      const leftMean  = leftRes.length  ? leftRes.reduce((a, b) => a + b, 0)  / leftRes.length  : 0
      const rightMean = rightRes.length ? rightRes.reduce((a, b) => a + b, 0) / rightRes.length : 0
      stumps.push({ feat: bestFeat, thresh: bestThresh, leftMean, rightMean })
      gammas.push(lr)
      F = F.map((f, i) => {
        const step = Xtrain[i][bestFeat] <= bestThresh ? leftMean : rightMean
        return f + lr * step
      })
    }
    return { stumps, gammas, type: 'gbm' as const }
  }

  function variance(arr: number[]): number {
    if (!arr.length) return 0
    const m = arr.reduce((a, b) => a + b, 0) / arr.length
    return arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length
  }

  function predictGBM(model: any, X: number[][]): number[] {
    return X.map(row => {
      let F = 0
      model.stumps.forEach((s: any, i: number) => {
        const step = row[s.feat] <= s.thresh ? s.leftMean : s.rightMean
        F += model.gammas[i] * step
      })
      return sigmoid(F)
    })
  }

  // ── Evaluation metrics ────────────────────────────────────────────────────
  function evaluate(ytrue: number[], yscores: number[], threshold = 0.5) {
    const ypred = yscores.map(s => s >= threshold ? 1 : 0)
    let tp = 0, fp = 0, fn = 0, tn = 0
    ytrue.forEach((y, i) => {
      if (y === 1 && ypred[i] === 1) tp++
      else if (y === 0 && ypred[i] === 1) fp++
      else if (y === 1 && ypred[i] === 0) fn++
      else tn++
    })
    const precision   = tp / (tp + fp) || 0
    const recall      = tp / (tp + fn) || 0
    const f1          = 2 * precision * recall / (precision + recall) || 0
    const accuracy    = (tp + tn) / ytrue.length
    const auc         = computeAUC(ytrue, yscores)
    return { tp, fp, fn, tn, precision, recall, f1, accuracy, auc }
  }

  function computeAUC(ytrue: number[], scores: number[]): number {
    const pos = scores.filter((_, i) => ytrue[i] === 1)
    const neg = scores.filter((_, i) => ytrue[i] === 0)
    let wins = 0
    for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0
    return wins / (pos.length * neg.length) || 0
  }

  function rocCurve(ytrue: number[], scores: number[]): { fpr: number[], tpr: number[] } {
    const thresholds = [...new Set(scores)].sort((a, b) => b - a)
    const fpr: number[] = [0], tpr: number[] = [0]
    const P = ytrue.filter(y => y === 1).length
    const N = ytrue.filter(y => y === 0).length
    for (const t of thresholds) {
      let tp = 0, fp = 0
      ytrue.forEach((y, i) => {
        if (scores[i] >= t) { if (y === 1) tp++; else fp++ }
      })
      fpr.push(fp / N); tpr.push(tp / P)
    }
    fpr.push(1); tpr.push(1)
    return { fpr, tpr }
  }

  function prCurve(ytrue: number[], scores: number[]): { prec: number[], rec: number[] } {
    const thresholds = [...new Set(scores)].sort((a, b) => b - a)
    const prec: number[] = [], rec: number[] = []
    const P = ytrue.filter(y => y === 1).length
    for (const t of thresholds) {
      let tp = 0, fp = 0, fn = 0
      ytrue.forEach((y, i) => {
        const pred = scores[i] >= t ? 1 : 0
        if (y === 1 && pred === 1) tp++
        else if (y === 0 && pred === 1) fp++
        else if (y === 1 && pred === 0) fn++
      })
      prec.push(tp / (tp + fp) || 1)
      rec.push(tp / P)
    }
    return { prec, rec }
  }

  function thresholdAnalysis(ytrue: number[], scores: number[]) {
    const thresholds = Array.from({ length: 17 }, (_, i) => 0.1 + i * 0.05)
    return thresholds.map(t => {
      const m = evaluate(ytrue, scores, t)
      return { threshold: +t.toFixed(2), ...m }
    })
  }

  // ── Full training pipeline ─────────────────────────────────────────────────
  async function trainModel(
    data: Record<string, number>[],
    options: {
      modelType: 'Random Forest' | 'Gradient Boosting' | 'Logistic Regression',
      classWeight: 'balanced' | 'none',
      testSize: number,
      threshold: number,
      useEngineering: boolean,
    }
  ) {
    const { modelType, classWeight, testSize, threshold, useEngineering } = options
    let rows = useEngineering ? engineerFeatures(data) : data
    const featureKeys = Object.keys(rows[0]).filter(k => k !== 'DEFAULT')

    // Train/test split (stratified approximation)
    const pos = rows.filter(r => r.DEFAULT === 1)
    const neg = rows.filter(r => r.DEFAULT === 0)
    const shuffle = (arr: any[]) => [...arr].sort(() => Math.random() - 0.5)
    const testN_pos = Math.floor(pos.length * testSize)
    const testN_neg = Math.floor(neg.length * testSize)
    const posShuf = shuffle(pos), negShuf = shuffle(neg)
    const testSet  = [...posShuf.slice(0, testN_pos), ...negShuf.slice(0, testN_neg)]
    const trainSet = [...posShuf.slice(testN_pos),    ...negShuf.slice(testN_neg)]

    const toXy = (set: Record<string, number>[]) => ({
      X: set.map(r => featureKeys.map(k => r[k] ?? 0)),
      y: set.map(r => r.DEFAULT),
    })
    const train = toXy(trainSet)
    const test  = toXy(testSet)

    const scaler = fitScaler(train.X)
    const Xtr = applyScaler(train.X, scaler)
    const Xte = applyScaler(test.X,  scaler)

    let model: any
    if (modelType === 'Logistic Regression') {
      model = trainLogistic(Xtr, train.y, classWeight)
    } else if (modelType === 'Random Forest') {
      model = trainForest(Xtr, train.y, classWeight, 80)
    } else {
      model = trainGBM(Xtr, train.y, classWeight, 60)
    }

    const scoreFn = (m: any, X: number[][]) =>
      m.type === 'logistic' ? predictLogistic(m, X) :
      m.type === 'forest'   ? predictForest(m, X)   :
                              predictGBM(m, X)

    const testScores = scoreFn(model, Xte)
    const metrics = evaluate(test.y, testScores, threshold)
    const roc = rocCurve(test.y, testScores)
    const pr  = prCurve(test.y, testScores)
    const threshAnal = thresholdAnalysis(test.y, testScores)

    // Feature importance (for tree models: count feat usage in trees)
    let importances: number[] = Array(featureKeys.length).fill(0)
    if (model.type === 'forest') {
      model.trees.forEach((t: any) => { importances[t.feat] += 1 })
    } else if (model.type === 'gbm') {
      model.stumps.forEach((s: any) => { importances[s.feat] += 1 })
    } else {
      importances = model.w.map((v: number) => Math.abs(v))
    }
    const totalImp = importances.reduce((a, b) => a + b, 0) || 1
    const normImportances = importances.map(v => v / totalImp)

    return {
      metrics,
      roc,
      pr,
      threshAnal,
      featureKeys,
      importances: normImportances,
      scaler,
      model,
      scoreFn: scoreFn.toString(), // won't persist, use closure
      _scoreFn: scoreFn,
      _model: model,
      _scaler: scaler,
      _featureKeys: featureKeys,
    }
  }

  function predictSingle(
    row: Record<string, number>,
    trained: any,
    useEngineering: boolean
  ): number {
    let rows = useEngineering ? engineerFeatures([row]) : [row]
    const X = [trained._featureKeys.map((k: string) => rows[0][k] ?? 0)]
    const Xs = applyScaler(X, trained._scaler)
    const scores = trained._scoreFn(trained._model, Xs)
    return scores[0]
  }

  return {
    engineerFeatures,
    trainModel,
    predictSingle,
    evaluate,
    rocCurve,
    prCurve,
  }
}
