const {
  round2,
  mean,
  movingAverage,
  computePoissonAwareZScore,
  computeEWMA,
  computeCUSUM,
  computeLinearTrend,
  computeSeasonalDeviation,
  computeSafePercentChange
} = require('./statisticalUtils');
const { toDayKey } = require('./centralAggregationService');

const DAY_MS = 86400000;

const buildDateRangeKeys = (endDate, totalDays) => {
  const keys = [];
  const end = new Date(endDate);
  end.setUTCHours(0, 0, 0, 0);
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * DAY_MS);
    keys.push(toDayKey(d));
  }
  return keys;
};

const getWeekKey = (date) => {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  const day = d.getUTCDay();
  const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setUTCDate(diff));
  return toDayKey(monday);
};

const getMonthKey = (date) => {
  const d = new Date(date);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${yyyy}-${mm}`;
};

class DiseaseTrendService {
  /**
   * Analyze disease-wise occurrence, baselines, statistical anomalies, and time series
   */
  analyzeDiseases(aggregationResult, options = {}) {
    const { encounters } = aggregationResult;
    const refDate = options.referenceDate
      ? new Date(options.referenceDate)
      : options.endDate
      ? new Date(options.endDate)
      : new Date();
    refDate.setUTCHours(23, 59, 59, 999);

    const lookbackDays = Math.max(30, Math.min(180, Number(options.lookbackDays) || 60));
    const dayKeys = buildDateRangeKeys(refDate, lookbackDays);
    const dayIndexMap = new Map(dayKeys.map((k, idx) => [k, idx]));

    // Group encounters by canonical disease
    const byDisease = new Map();
    encounters.forEach((e) => {
      const name = e.canonicalDisease || 'Unspecified';
      if (!byDisease.has(name)) {
        byDisease.set(name, []);
      }
      byDisease.get(name).push(e);
    });

    // Overall daily series across all diseases
    const overallDailyCounts = new Array(lookbackDays).fill(0);
    const overallDailyUniqueSets = Array.from({ length: lookbackDays }, () => new Set());

    const diseaseSummaries = [];

    byDisease.forEach((events, diseaseName) => {
      const dailyCounts = new Array(lookbackDays).fill(0);
      const uniquePatientKeys = new Set();
      const confirmedEpisodeKeys = new Set();
      const hospitalsSet = new Set();
      const districtsSet = new Set();
      const villagesSet = new Set();

      const weeklyBucketMap = new Map();
      const monthlyBucketMap = new Map();

      events.forEach((e) => {
        uniquePatientKeys.add(e.patientKey);
        if (e.isConfirmedCategory) {
          const epBucket = Math.floor(e.date.getTime() / (14 * DAY_MS));
          confirmedEpisodeKeys.add(`${e.patientKey}|${epBucket}`);
        }
        hospitalsSet.add(e.hospital);
        if (e.district && e.district !== 'Unknown District') districtsSet.add(e.district);
        if (e.village) villagesSet.add(e.village);

        const idx = dayIndexMap.get(e.dayKey);
        if (idx !== undefined) {
          dailyCounts[idx] += 1;
          overallDailyCounts[idx] += 1;
          overallDailyUniqueSets[idx].add(e.patientKey);
        }

        const wk = getWeekKey(e.date);
        weeklyBucketMap.set(wk, (weeklyBucketMap.get(wk) || 0) + 1);
        const mk = getMonthKey(e.date);
        monthlyBucketMap.set(mk, (monthlyBucketMap.get(mk) || 0) + 1);
      });

      // Window metrics: current 7 days vs prior baseline days
      const currentWindow = 7;
      const splitIdx = Math.max(0, dailyCounts.length - currentWindow);
      const currentDailySlice = dailyCounts.slice(splitIdx);
      const baselineDailySlice = dailyCounts.slice(0, splitIdx);

      // Trim leading zeros before the disease's first recorded day if span is long,
      // but keep at least 14 baseline days so zero-history stays explicit
      const firstNonZeroIdx = baselineDailySlice.findIndex((c) => c > 0);
      const trimIdx =
        firstNonZeroIdx >= 0 && baselineDailySlice.length - firstNonZeroIdx >= 14
          ? firstNonZeroIdx
          : 0;
      const effectiveBaselineSlice = baselineDailySlice.slice(trimIdx);
      const activeDailyCounts = dailyCounts.slice(trimIdx);
      const activeSplitIdx = Math.max(1, splitIdx - trimIdx);

      const latestDayCount = dailyCounts[dailyCounts.length - 1] || 0;
      const weeklyCases = currentDailySlice.reduce((a, b) => a + b, 0);
      const previousWeekCases = dailyCounts
        .slice(Math.max(0, splitIdx - 7), splitIdx)
        .reduce((a, b) => a + b, 0);
      const monthlyCases = dailyCounts
        .slice(Math.max(0, dailyCounts.length - 30))
        .reduce((a, b) => a + b, 0);

      const historicalDailyAvg = mean(effectiveBaselineSlice);
      const historicalWeeklyAvg = historicalDailyAvg * 7;
      const currentDailyAvg = mean(currentDailySlice);

      const safePct = computeSafePercentChange(weeklyCases, historicalWeeklyAvg, 2.0);
      const weekOverWeekPct = computeSafePercentChange(weeklyCases, previousWeekCases, 2.0);

      // Statistical detectors on active daily series (without pre-history leading-zero dilution)
      const zResult = computePoissonAwareZScore(currentDailyAvg, effectiveBaselineSlice);
      const weeklyZResult = computePoissonAwareZScore(weeklyCases, chunkIntoWeeks(effectiveBaselineSlice));
      const ewmaResult = computeEWMA(activeDailyCounts, activeSplitIdx);
      const cusumResult = computeCUSUM(activeDailyCounts, activeSplitIdx);

      // Weekly series for multi-week trend analysis
      const sortedWeeks = Array.from(weeklyBucketMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([week, count]) => ({ week, count }));
      const weeklyTrend = computeLinearTrend(sortedWeeks.slice(-6).map((w) => w.count));

      const seasonal = computeSeasonalDeviation(activeDailyCounts, 7);
      const sma7 = movingAverage(dailyCounts, 7);
      const sma14 = movingAverage(dailyCounts, 14);

      // Classify detected statistical patterns (avoiding false positives from tiny percentage jumps)
      const patternTypes = [];
      const hasSufficientCases = weeklyCases >= 3;
      const effectiveZ = Math.max(zResult.zScore, weeklyZResult.zScore);

      if (hasSufficientCases && (effectiveZ >= 2.0 || (ewmaResult.triggered && weeklyCases >= 4))) {
        patternTypes.push('sudden_spike');
      }
      if (hasSufficientCases && (weeklyTrend.isGradualIncrease || cusumResult.triggered)) {
        patternTypes.push('gradual_increase');
      }
      if (hasSufficientCases && seasonal.seasonalAnomaly) {
        patternTypes.push('seasonal_anomaly');
      }
      if (hasSufficientCases && hospitalsSet.size >= 2 && patternTypes.length > 0) {
        patternTypes.push('cross_hospital_pattern');
      }

      const rateOfGrowth = round2(
        previousWeekCases >= 1
          ? ((weeklyCases - previousWeekCases) / previousWeekCases) * 100
          : weeklyTrend.slope
      );

      const anomalyDetected = patternTypes.length > 0;
      let trendDirection = 'stable';
      if (anomalyDetected || (weeklyCases >= 3 && weeklyCases > Math.max(historicalWeeklyAvg * 1.25, previousWeekCases + 1))) {
        trendDirection = 'increasing';
      } else if (historicalWeeklyAvg >= 2 && weeklyCases < historicalWeeklyAvg * 0.75) {
        trendDirection = 'decreasing';
      }

      diseaseSummaries.push({
        disease: diseaseName,
        trendDirection,
        isConfirmedCategory: events.some((e) => e.isConfirmedCategory),
        totalCases: events.length,
        uniquePatients: uniquePatientKeys.size,
        totalVisits: events.length,
        confirmedEpisodes: confirmedEpisodeKeys.size,
        dailyCases: latestDayCount,
        weeklyCases,
        previousWeekCases,
        monthlyCases,
        historicalAverageDaily: round2(historicalDailyAvg),
        historicalAverageWeekly: round2(historicalWeeklyAvg),
        currentAverageDaily: round2(currentDailyAvg),
        absoluteChangeWeekly: round2(weeklyCases - historicalWeeklyAvg),
        percentageChange: safePct.percentageChange,
        isBaselineTooSmall: safePct.isBaselineTooSmall,
        weekOverWeekChangePct: weekOverWeekPct.percentageChange,
        rateOfGrowth,
        reportingHospitalsCount: hospitalsSet.size,
        reportingHospitals: Array.from(hospitalsSet),
        affectedAreasCount: districtsSet.size + villagesSet.size || districtsSet.size,
        affectedDistricts: Array.from(districtsSet),
        affectedVillages: Array.from(villagesSet),
        anomalyDetected,
        patternTypes,
        statistics: {
          zScore: round2(effectiveZ),
          dailyZScore: zResult.zScore,
          weeklyZScore: weeklyZResult.zScore,
          ewmaLatest: ewmaResult.latestEwma,
          ewmaUcl: ewmaResult.ucl,
          ewmaTriggered: ewmaResult.triggered,
          cusumLatest: cusumResult.latestCusum,
          cusumThreshold: cusumResult.threshold,
          cusumTriggered: cusumResult.triggered,
          movingAverage7d: sma7[sma7.length - 1] || 0,
          movingAverage14d: sma14[sma14.length - 1] || 0,
          linearSlope: weeklyTrend.slope,
          linearCorrelation: weeklyTrend.correlation,
          seasonalExpected: seasonal.expectedSeasonalSum,
          seasonalRatio: seasonal.seasonalRatio,
          sufficientBaseline: zResult.sufficientBaseline && effectiveBaselineSlice.length >= 14
        },
        dailySeries: dayKeys.map((date, idx) => ({
          date,
          cases: dailyCounts[idx],
          movingAvg7d: sma7[idx],
          movingAvg14d: sma14[idx],
          ewma: idx >= trimIdx ? (ewmaResult.ewmaSeries[idx - trimIdx] || 0) : 0,
          baseline: round2(historicalDailyAvg)
        })),
        weeklySeries: sortedWeeks,
        monthlySeries: Array.from(monthlyBucketMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([month, count]) => ({ month, count }))
      });
    });

    diseaseSummaries.sort((a, b) => {
      if (a.anomalyDetected !== b.anomalyDetected) return a.anomalyDetected ? -1 : 1;
      return b.weeklyCases - a.weeklyCases || b.totalCases - a.totalCases;
    });

    // Overall network time series (daily, weekly, monthly)
    const overallSma7 = movingAverage(overallDailyCounts, 7);
    const overallSma14 = movingAverage(overallDailyCounts, 14);
    const overallDailySeries = dayKeys.map((date, idx) => ({
      date,
      cases: overallDailyCounts[idx],
      uniquePatients: overallDailyUniqueSets[idx].size,
      movingAvg7d: overallSma7[idx],
      movingAvg14d: overallSma14[idx]
    }));

    const overallWeeklyMap = new Map();
    const overallMonthlyMap = new Map();
    encounters.forEach((e) => {
      const wk = getWeekKey(e.date);
      overallWeeklyMap.set(wk, (overallWeeklyMap.get(wk) || 0) + 1);
      const mk = getMonthKey(e.date);
      overallMonthlyMap.set(mk, (overallMonthlyMap.get(mk) || 0) + 1);
    });

    const overallRecent7d = overallDailyCounts.slice(-7).reduce((a, b) => a + b, 0);
    const overallHistWeekly = overallDailyCounts.length > 7
      ? (overallDailyCounts.slice(0, -7).reduce((a, b) => a + b, 0) / Math.max(1, (overallDailyCounts.length - 7) / 7))
      : overallRecent7d;
    let overallTrendDirection = 'stable';
    if (overallRecent7d >= 3 && overallRecent7d > overallHistWeekly * 1.2) {
      overallTrendDirection = 'increasing';
    } else if (overallHistWeekly >= 2 && overallRecent7d < overallHistWeekly * 0.8) {
      overallTrendDirection = 'decreasing';
    }

    return {
      diseases: diseaseSummaries,
      anomalousDiseasesCount: diseaseSummaries.filter((d) => d.anomalyDetected).length,
      overallTrendDirection,
      timeSeries: {
        daily: overallDailySeries,
        weekly: Array.from(overallWeeklyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([week, cases]) => ({ week, cases })),
        monthly: Array.from(overallMonthlyMap.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .map(([month, cases]) => ({ month, cases }))
      }
    };
  }
}

function chunkIntoWeeks(dailyArr) {
  if (!dailyArr || dailyArr.length === 0) return [0];
  const weeks = [];
  for (let i = 0; i < dailyArr.length; i += 7) {
    const chunk = dailyArr.slice(i, i + 7);
    if (chunk.length === 7 || weeks.length === 0) {
      weeks.push(chunk.reduce((a, b) => a + Number(b || 0), 0));
    }
  }
  return weeks.length > 0 ? weeks : [0];
}

module.exports = new DiseaseTrendService();
module.exports.DiseaseTrendService = DiseaseTrendService;
