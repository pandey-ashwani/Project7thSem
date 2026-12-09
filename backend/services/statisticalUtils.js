/**
 * Statistical & Count-Based Time-Series Surveillance Utilities
 * Designed for public health count data across healthcare facilities.
 */

const mean = (arr) => {
  if (!arr || arr.length === 0) return 0;
  return arr.reduce((sum, v) => sum + Number(v || 0), 0) / arr.length;
};

const sampleStdDev = (arr, avg = null) => {
  if (!arr || arr.length < 2) return 0;
  const m = avg !== null ? avg : mean(arr);
  const variance = arr.reduce((sum, v) => sum + Math.pow(Number(v || 0) - m, 2), 0) / (arr.length - 1);
  return Math.sqrt(Math.max(0, variance));
};

const round2 = (num) => Math.round((Number(num) || 0) * 100) / 100;

/**
 * Compute Simple Moving Average series
 */
const movingAverage = (series, windowSize = 7) => {
  if (!Array.isArray(series) || series.length === 0) return [];
  const w = Math.max(1, windowSize);
  return series.map((_, idx) => {
    const start = Math.max(0, idx - w + 1);
    const slice = series.slice(start, idx + 1);
    return round2(mean(slice));
  });
};

/**
 * Poisson-aware Z-score for count-based health data.
 * Prevents division by zero or inflated Z-scores on sparse counts.
 */
const computePoissonAwareZScore = (currentCount, baselineSeries) => {
  const validBaseline = Array.isArray(baselineSeries) ? baselineSeries.map((v) => Number(v || 0)) : [];
  const n = validBaseline.length;
  const mu = mean(validBaseline);
  const rawStd = sampleStdDev(validBaseline, mu);
  // Count-data variance floor: Poisson variance >= mu, minimum sigma >= 0.75
  const effectiveSigma = Math.max(rawStd, Math.sqrt(Math.max(mu, 0.25)), 0.75);
  const zScore = (Number(currentCount || 0) - mu) / effectiveSigma;

  return {
    zScore: round2(zScore),
    mu: round2(mu),
    rawStd: round2(rawStd),
    effectiveSigma: round2(effectiveSigma),
    baselinePoints: n,
    sufficientBaseline: n >= 7
  };
};

/**
 * Exponentially Weighted Moving Average (EWMA) Upper Control Chart
 */
const computeEWMA = (series, baselineLength = null, lambda = 0.25, L = 2.6) => {
  if (!Array.isArray(series) || series.length === 0) {
    return {
      ewmaSeries: [],
      latestEwma: 0,
      ucl: 0,
      triggered: false,
      mu0: 0,
      sigma0: 0.75
    };
  }

  const splitIdx = baselineLength !== null
    ? Math.max(1, Math.min(baselineLength, series.length))
    : Math.max(1, Math.floor(series.length * 0.7));

  const baseline = series.slice(0, splitIdx).map((v) => Number(v || 0));
  const mu0 = mean(baseline);
  const rawStd = sampleStdDev(baseline, mu0);
  const sigma0 = Math.max(rawStd, Math.sqrt(Math.max(mu0, 0.25)), 0.75);

  let zPrev = mu0;
  const ewmaSeries = [];
  let latestUcl = mu0 + L * sigma0 * Math.sqrt(lambda / (2 - lambda));

  for (let i = 0; i < series.length; i++) {
    const x = Number(series[i] || 0);
    const zCurr = lambda * x + (1 - lambda) * zPrev;
    const t = i + 1;
    const asymptoticFactor = Math.sqrt((lambda / (2 - lambda)) * (1 - Math.pow(1 - lambda, 2 * t)));
    const ucl = mu0 + L * sigma0 * asymptoticFactor;
    ewmaSeries.push(round2(zCurr));
    latestUcl = ucl;
    zPrev = zCurr;
  }

  const latestEwma = ewmaSeries[ewmaSeries.length - 1] || 0;
  return {
    ewmaSeries,
    latestEwma: round2(latestEwma),
    ucl: round2(latestUcl),
    triggered: latestEwma > latestUcl && series[series.length - 1] > mu0,
    mu0: round2(mu0),
    sigma0: round2(sigma0)
  };
};

/**
 * One-sided Tabular CUSUM (Cumulative Sum) for gradual and sustained shift detection
 */
const computeCUSUM = (series, baselineLength = null, kFactor = 0.5, hFactor = 3.8) => {
  if (!Array.isArray(series) || series.length === 0) {
    return {
      cusumSeries: [],
      latestCusum: 0,
      threshold: 0,
      triggered: false,
      consecutivePositive: 0
    };
  }

  const splitIdx = baselineLength !== null
    ? Math.max(1, Math.min(baselineLength, series.length))
    : Math.max(1, Math.floor(series.length * 0.7));

  const baseline = series.slice(0, splitIdx).map((v) => Number(v || 0));
  const mu0 = mean(baseline);
  const rawStd = sampleStdDev(baseline, mu0);
  const sigma0 = Math.max(rawStd, Math.sqrt(Math.max(mu0, 0.25)), 0.75);

  const k = kFactor * sigma0;
  const h = hFactor * sigma0;

  let cPrev = 0;
  let consecutivePositive = 0;
  const cusumSeries = [];

  for (let i = 0; i < series.length; i++) {
    const x = Number(series[i] || 0);
    const cCurr = Math.max(0, cPrev + (x - mu0 - k));
    cusumSeries.push(round2(cCurr));
    if (cCurr > 0) {
      consecutivePositive += 1;
    } else {
      consecutivePositive = 0;
    }
    cPrev = cCurr;
  }

  const latestCusum = cusumSeries[cusumSeries.length - 1] || 0;
  return {
    cusumSeries,
    latestCusum: round2(latestCusum),
    threshold: round2(h),
    triggered: latestCusum > h,
    consecutivePositive
  };
};

/**
 * Ordinary Least Squares linear trend slope & Pearson correlation
 * Useful for detecting gradual increases over multiple weeks.
 */
const computeLinearTrend = (series) => {
  if (!Array.isArray(series) || series.length < 3) {
    return { slope: 0, relativeSlope: 0, rSquared: 0, correlation: 0, isGradualIncrease: false };
  }

  const n = series.length;
  const y = series.map((v) => Number(v || 0));
  const x = series.map((_, i) => i);

  const meanX = mean(x);
  const meanY = mean(y);

  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const slope = denX > 0 ? num / denX : 0;
  const correlation = denX > 0 && denY > 0 ? num / Math.sqrt(denX * denY) : 0;
  const rSquared = correlation * correlation;
  const relativeSlope = meanY > 0 ? slope / meanY : slope;

  const totalCount = y.reduce((a, b) => a + b, 0);
  const isGradualIncrease = n >= 3 && slope > 0.25 && correlation >= 0.55 && totalCount >= 5;

  return {
    slope: round2(slope),
    relativeSlope: round2(relativeSlope),
    correlation: round2(correlation),
    rSquared: round2(rSquared),
    isGradualIncrease
  };
};

/**
 * Day-of-week / cycle seasonal baseline check
 */
const computeSeasonalDeviation = (dailySeries, currentWindowDays = 7) => {
  if (!Array.isArray(dailySeries) || dailySeries.length < currentWindowDays + 14) {
    return { available: false, seasonalRatio: 1, seasonalAnomaly: false, expectedSeasonalSum: 0 };
  }

  const history = dailySeries.slice(0, dailySeries.length - currentWindowDays);
  const current = dailySeries.slice(dailySeries.length - currentWindowDays);

  // Average by day-of-week index (modulo 7)
  const dowBuckets = Array.from({ length: 7 }, () => []);
  history.forEach((val, idx) => {
    dowBuckets[idx % 7].push(Number(val || 0));
  });

  const dowMeans = dowBuckets.map((b) => (b.length > 0 ? mean(b) : 0));
  let expectedSum = 0;
  const startOffset = history.length;
  current.forEach((_, idx) => {
    expectedSum += dowMeans[(startOffset + idx) % 7];
  });

  const currentSum = current.reduce((a, b) => a + Number(b || 0), 0);
  const seasonalRatio = expectedSum >= 1 ? currentSum / expectedSum : currentSum > 3 ? currentSum : 1;

  return {
    available: true,
    expectedSeasonalSum: round2(expectedSum),
    currentSum: round2(currentSum),
    seasonalRatio: round2(seasonalRatio),
    seasonalAnomaly: expectedSum >= 2 && seasonalRatio >= 1.75 && currentSum - expectedSum >= 4
  };
};

/**
 * Safe percentage change guarding against tiny historical baselines
 */
const computeSafePercentChange = (current, baseline, minBaseline = 1.0) => {
  const curr = Number(current || 0);
  const base = Number(baseline || 0);
  if (base < minBaseline) {
    return {
      percentageChange: null,
      isBaselineTooSmall: true,
      absoluteChange: round2(curr - base)
    };
  }
  const pct = ((curr - base) / base) * 100;
  return {
    percentageChange: round2(pct),
    isBaselineTooSmall: false,
    absoluteChange: round2(curr - base)
  };
};

/**
 * Damped Holt's Linear Exponential Smoothing Forecast
 * Produces horizon point forecasts + 80% / 95% prediction intervals.
 */
const holtLinearForecast = (dailySeries, horizonDays = 30) => {
  const y = (dailySeries || []).map((v) => Math.max(0, Number(v || 0)));
  const n = y.length;
  if (n < 14) {
    return {
      sufficient: false,
      reason: 'Minimum 14 days of historical observations required for reliable time-series forecasting.',
      points: []
    };
  }

  const totalCases = y.reduce((a, b) => a + b, 0);
  if (totalCases < 5) {
    return {
      sufficient: false,
      reason: 'Insufficient case volume (fewer than 5 total recorded cases) to generate meaningful statistical forecasts.',
      points: []
    };
  }

  const alpha = 0.35;
  const beta = 0.15;
  const phi = 0.88; // Trend damping prevents runaway extrapolation

  let level = mean(y.slice(0, Math.min(7, n)));
  let trend = n >= 14 ? (mean(y.slice(7, 14)) - mean(y.slice(0, 7))) / 7 : 0;

  const residuals = [];
  for (let t = 0; t < n; t++) {
    const oneStepForecast = Math.max(0, level + phi * trend);
    residuals.push(y[t] - oneStepForecast);
    const prevLevel = level;
    level = alpha * y[t] + (1 - alpha) * (level + phi * trend);
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  const rmse = Math.sqrt(
    residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, residuals.length - 1)
  );
  const baseSigma = Math.max(rmse, Math.sqrt(Math.max(level, 0.25)), 0.5);

  const points = [];
  let cumulativePhi = 0;
  for (let h = 1; h <= horizonDays; h++) {
    cumulativePhi += Math.pow(phi, h);
    const point = Math.max(0, level + cumulativePhi * trend);
    // Uncertainty grows with sqrt(h)
    const sigmaH = baseSigma * Math.sqrt(1 + 0.12 * (h - 1));
    points.push({
      horizonDay: h,
      predicted: round2(point),
      lower80: round2(Math.max(0, point - 1.28 * sigmaH)),
      upper80: round2(point + 1.28 * sigmaH),
      lower95: round2(Math.max(0, point - 1.96 * sigmaH)),
      upper95: round2(point + 1.96 * sigmaH)
    });
  }

  return {
    sufficient: true,
    model: 'Damped Holt Linear Exponential Smoothing',
    rmse: round2(rmse),
    baselineLevel: round2(level),
    trendSlopePerDay: round2(trend),
    points
  };
};

module.exports = {
  mean,
  sampleStdDev,
  round2,
  movingAverage,
  computePoissonAwareZScore,
  computeEWMA,
  computeCUSUM,
  computeLinearTrend,
  computeSeasonalDeviation,
  computeSafePercentChange,
  holtLinearForecast
};
