const { holtLinearForecast, round2 } = require('./statisticalUtils');
const { toDayKey } = require('./centralAggregationService');

const DAY_MS = 86400000;

class ForecastingService {
  /**
   * Generate 7-day, 14-day, and 30-day trend forecasts with uncertainty bands.
   */
  generateForecast(diseaseAnalysis, options = {}) {
    const targetDisease = options.disease && options.disease !== 'all' ? options.disease : null;

    let dailySeriesObj = [];
    let scopeLabel = 'All Connected Hospitals (All Conditions)';

    if (targetDisease) {
      const matched = (diseaseAnalysis?.diseases || []).find(
        (d) => d.disease.toLowerCase() === targetDisease.toLowerCase()
      );
      if (matched) {
        dailySeriesObj = matched.dailySeries || [];
        scopeLabel = matched.disease;
      }
    } else {
      dailySeriesObj = diseaseAnalysis?.timeSeries?.daily || [];
    }

    // Trim leading empty days prior to first active case so long empty lookbacks don't bias history length
    const firstActiveIdx = dailySeriesObj.findIndex((d) => Number(d.cases || 0) > 0);
    const activeHistory = firstActiveIdx >= 0 ? dailySeriesObj.slice(firstActiveIdx) : [];

    const counts = activeHistory.map((d) => Number(d.cases || 0));
    const forecastRes = holtLinearForecast(counts, 30);

    if (!forecastRes.sufficient) {
      return {
        available: false,
        scope: scopeLabel,
        reason: forecastRes.reason || 'Insufficient historical cross-hospital data to generate a reliable forecast.',
        disclaimer: 'Forecasting is disabled until sufficient historical records are accumulated.',
        historicalDaysCount: counts.length,
        totalHistoricalCases: counts.reduce((a, b) => a + b, 0),
        horizons: null,
        series: activeHistory.map((d) => ({
          date: d.date,
          actualCases: d.cases,
          predictedCases: null,
          lower80: null,
          upper80: null,
          lower95: null,
          upper95: null,
          isForecast: false
        }))
      };
    }

    const lastDateStr = activeHistory[activeHistory.length - 1]?.date || toDayKey(new Date());
    const lastDateMs = new Date(lastDateStr).getTime();

    const forecastPoints = forecastRes.points.map((pt) => {
      const dStr = toDayKey(new Date(lastDateMs + pt.horizonDay * DAY_MS));
      return {
        date: dStr,
        horizonDay: pt.horizonDay,
        actualCases: null,
        predictedCases: pt.predicted,
        lower80: pt.lower80,
        upper80: pt.upper80,
        lower95: pt.lower95,
        upper95: pt.upper95,
        isForecast: true
      };
    });

    const sumHorizon = (days) => {
      const slice = forecastPoints.slice(0, days);
      return {
        days,
        estimatedCases: round2(slice.reduce((s, p) => s + p.predictedCases, 0)),
        lower80: round2(slice.reduce((s, p) => s + p.lower80, 0)),
        upper80: round2(slice.reduce((s, p) => s + p.upper80, 0)),
        lower95: round2(slice.reduce((s, p) => s + p.lower95, 0)),
        upper95: round2(slice.reduce((s, p) => s + p.upper95, 0))
      };
    };

    const historicalChartPoints = activeHistory.slice(-30).map((d) => ({
      date: d.date,
      actualCases: d.cases,
      predictedCases: null,
      lower80: null,
      upper80: null,
      lower95: null,
      upper95: null,
      isForecast: false
    }));

    return {
      available: true,
      scope: scopeLabel,
      model: forecastRes.model,
      rmse: forecastRes.rmse,
      baselineLevel: forecastRes.baselineLevel,
      trendSlopePerDay: forecastRes.trendSlopePerDay,
      historicalDaysCount: counts.length,
      totalHistoricalCases: counts.reduce((a, b) => a + b, 0),
      disclaimer:
        'Estimated trajectories are statistical projections with uncertainty bounds based on historical patterns—not confirmed future cases.',
      horizons: {
        day7: sumHorizon(7),
        day14: sumHorizon(14),
        day30: sumHorizon(30)
      },
      series: [...historicalChartPoints, ...forecastPoints]
    };
  }
}

module.exports = new ForecastingService();
module.exports.ForecastingService = ForecastingService;
