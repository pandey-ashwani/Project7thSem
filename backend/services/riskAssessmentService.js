const { round2 } = require('./statisticalUtils');

class RiskAssessmentService {
  /**
   * Evaluate explainable statistical confidence, data quality, and risk severity separately.
   * Prevents high-risk alerts from percentage change alone when case counts are tiny.
   */
  assessSignalRisk({
    signalType,
    currentCaseCount = 0,
    uniquePatients = 0,
    historicalBaseline = 0,
    zScore = 0,
    ewmaTriggered = false,
    cusumTriggered = false,
    gradualSlope = 0,
    affectedHospitalsCount = 1,
    affectedAreasCount = 1,
    sufficientBaseline = false,
    dataQuality = { score: 75, indicator: 'medium', warnings: [] }
  }) {
    // 1. Statistical Confidence (0 - 100)
    let confidenceScore = 0;
    if (zScore >= 3.5) confidenceScore += 40;
    else if (zScore >= 2.5) confidenceScore += 32;
    else if (zScore >= 2.0) confidenceScore += 24;
    else if (zScore >= 1.5) confidenceScore += 15;

    if (ewmaTriggered) confidenceScore += 20;
    if (cusumTriggered) confidenceScore += 20;
    if (gradualSlope > 0.3) confidenceScore += 10;
    if (sufficientBaseline) confidenceScore += 10;
    if (currentCaseCount >= 10) confidenceScore += 10;
    else if (currentCaseCount >= 5) confidenceScore += 5;

    confidenceScore = Math.max(10, Math.min(100, Math.round(confidenceScore)));
    const confidenceLevel =
      confidenceScore >= 75 ? 'high' : confidenceScore >= 45 ? 'moderate' : 'low';

    // 2. Data Quality Indicator (kept strictly separate from statistical confidence & severity)
    const dqWarnings = [...(dataQuality.warnings || [])];
    let dqScore = Number(dataQuality.score ?? 75);
    if (!sufficientBaseline) {
      dqScore = Math.min(dqScore, 65);
      if (!dqWarnings.some((w) => w.includes('historical'))) {
        dqWarnings.push('Historical baseline is shorter than 14 days; statistical thresholds carry wider uncertainty.');
      }
    }
    const dqIndicator = dqScore >= 75 ? 'high' : dqScore >= 50 ? 'medium' : 'low';

    // 3. Risk Severity (Low / Moderate / High / Critical)
    // Guardrail: Small counts cannot produce High or Critical solely via % change!
    let riskScore = 0;

    // Statistical signal strength
    if (zScore >= 3.5) riskScore += 3;
    else if (zScore >= 2.5) riskScore += 2;
    else if (zScore >= 1.8) riskScore += 1;

    if (ewmaTriggered) riskScore += 1;
    if (cusumTriggered) riskScore += 1;

    // Cross-hospital & geographic corroboration
    if (affectedHospitalsCount >= 3) riskScore += 3;
    else if (affectedHospitalsCount >= 2) riskScore += 2;

    if (affectedAreasCount >= 3) riskScore += 2;
    else if (affectedAreasCount >= 2) riskScore += 1;

    // Absolute magnitude guardrail
    if (currentCaseCount >= 20) riskScore += 3;
    else if (currentCaseCount >= 10) riskScore += 2;
    else if (currentCaseCount >= 5) riskScore += 1;

    // Enforce strict count ceilings so tiny counts remain Low or Moderate
    let riskLevel = 'low';
    if (riskScore >= 8 && currentCaseCount >= 12 && affectedHospitalsCount >= 2) {
      riskLevel = 'critical';
    } else if (riskScore >= 5 && currentCaseCount >= 6) {
      riskLevel = 'high';
    } else if (riskScore >= 3 && currentCaseCount >= 3) {
      riskLevel = 'moderate';
    } else {
      riskLevel = 'low';
    }

    // Single-hospital spikes without cross-hospital corroboration are capped at Moderate unless very large
    if (affectedHospitalsCount <= 1 && signalType !== 'community_cluster' && currentCaseCount < 15) {
      if (riskLevel === 'critical' || riskLevel === 'high') {
        riskLevel = 'moderate';
      }
    }

    // 4. Explainable evidence summary & suggested investigation steps
    const reasons = [];
    if (zScore >= 1.8) reasons.push(`Z-score of ${round2(zScore)} above historical baseline (${round2(historicalBaseline)}/wk)`);
    if (ewmaTriggered) reasons.push('EWMA upper control limit exceeded');
    if (cusumTriggered) reasons.push('CUSUM sustained upward shift detected');
    if (affectedHospitalsCount >= 2) reasons.push(`Corroborated across ${affectedHospitalsCount} connected hospitals`);
    if (affectedAreasCount >= 2) reasons.push(`Spanning ${affectedAreasCount} geographical areas/communities`);
    if (currentCaseCount < 6) reasons.push('Small absolute case count limits severity escalation');

    const suggestedSteps = buildSuggestedSteps(signalType, riskLevel, affectedHospitalsCount);

    // Never auto-classify as confirmed outbreak; starts as statistical_anomaly or investigation_required
    const initialStage =
      riskLevel === 'high' || riskLevel === 'critical'
        ? 'investigation_required'
        : 'statistical_anomaly';

    return {
      riskLevel,
      riskScore,
      statisticalConfidence: {
        score: confidenceScore,
        level: confidenceLevel
      },
      dataQuality: {
        score: Math.round(dqScore),
        indicator: dqIndicator,
        warnings: dqWarnings
      },
      classificationStage: initialStage,
      explanation: reasons.join('; ') || 'Elevated case pattern detected against baseline.',
      suggestedSteps,
      uniquePatients
    };
  }
}

function buildSuggestedSteps(signalType, riskLevel, hospitalsCount) {
  const steps = [];

  if (signalType === 'symptom_cluster') {
    steps.push('Conduct syndromic clinical review across reporting hospitals without assuming a single etiology.');
    steps.push('Collect targeted laboratory samples (blood/swab/water as clinically indicated) to confirm underlying pathogen.');
  } else if (signalType === 'community_cluster') {
    steps.push('Dispatch district rapid response / ASHA community team to verify household clustering and local environmental factors.');
    steps.push('Cross-check Aadhaar-deduplicated patient visits across nearby PHCs and district hospitals.');
  } else {
    steps.push('Verify case definitions and clinical diagnosis consistency across reporting hospital admins.');
    steps.push('Review hospital patient-volume denominators to rule out referral or reporting-backlog artifacts.');
  }

  if (hospitalsCount >= 2) {
    steps.push('Coordinate inter-hospital surveillance briefing across affected facilities in the district.');
  }
  if (riskLevel === 'high' || riskLevel === 'critical') {
    steps.push('Escalate to District Surveillance Officer (DSO) for field investigation before any outbreak declaration.');
  }

  return steps;
}

module.exports = new RiskAssessmentService();
module.exports.RiskAssessmentService = RiskAssessmentService;
