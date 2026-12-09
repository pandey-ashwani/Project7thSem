const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../app');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const centralAggregationService = require('../services/centralAggregationService');
const diseaseTrendService = require('../services/diseaseTrendService');
const symptomTrendService = require('../services/symptomTrendService');
const crossHospitalAnalysisService = require('../services/crossHospitalAnalysisService');
const communityDetectionService = require('../services/communityDetectionService');
const earlyWarningService = require('../services/earlyWarningService');
const forecastingService = require('../services/forecastingService');

const DAY_MS = 86400000;
const REF_DATE = new Date('2026-12-09T12:00:00.000Z');

const daysAgo = (n) => new Date(REF_DATE.getTime() - n * DAY_MS);

const makePatient = ({
  id,
  aadhar,
  name = 'Redacted Name',
  disease,
  symptoms = [],
  hospital,
  district,
  state = 'Maharashtra',
  village = '',
  daysBack = 0,
  consultations = [],
  appointments = [],
  diagnosisConfirmed = false
}) => ({
  _id: id,
  aadhar,
  name,
  disease,
  symptoms,
  hospital,
  district,
  state,
  village,
  diagnosisConfirmed,
  createdAt: daysAgo(daysBack),
  updatedAt: daysAgo(daysBack),
  consultations,
  appointments
});

const runPipeline = async (dataset, options = {}) => {
  const opts = { referenceDate: REF_DATE, ...options };
  const aggregation = await centralAggregationService.aggregateEncounters({}, dataset);
  const diseaseAnalysis = diseaseTrendService.analyzeDiseases(aggregation, opts);
  const symptomAnalysis = symptomTrendService.analyzeSymptoms(aggregation, opts);
  const hospitalAnalysis = crossHospitalAnalysisService.analyzeHospitals(aggregation, opts);
  const communityAnalysis = communityDetectionService.analyzeCommunities(aggregation, opts);
  const forecast = forecastingService.generateForecast(diseaseAnalysis, opts);
  const candidates = earlyWarningService.evaluateCandidateSignals({
    diseaseAnalysis,
    symptomAnalysis,
    crossHospitalAnalysis: hospitalAnalysis,
    communityAnalysis,
    dataQuality: aggregation.dataQuality
  });
  return {
    aggregation,
    diseaseAnalysis,
    symptomAnalysis,
    hospitalAnalysis,
    communityAnalysis,
    forecast,
    candidates
  };
};

test('Scenario 1: Disease increases in one hospital but not in others', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Hospital Alpha', district: 'Pune', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'Hospital Beta', district: 'Pune', state: 'Maharashtra' },
    { _id: 'a3', hospital: 'Hospital Gamma', district: 'Pune', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Baseline over days 10..40: ~1/week across hospitals
  for (let d = 10; d <= 40; d += 5) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `1000000000${String(seq).padStart(2, '0')}`,
        disease: 'Typhoid',
        hospital: 'Hospital Beta',
        district: 'Pune',
        daysBack: d
      })
    );
  }
  // Recent surge ONLY in Hospital Alpha (7 cases in last 5 days)
  for (let i = 0; i < 7; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `1000000001${String(seq).padStart(2, '0')}`,
        disease: 'Typhoid',
        hospital: 'Hospital Alpha',
        district: 'Pune',
        daysBack: i % 5
      })
    );
  }

  const res = await runPipeline({ patients, admins, doctors: [] });
  const typhoidCross = res.hospitalAnalysis.crossHospitalSignals.find((s) => s.disease === 'Typhoid');
  assert.ok(typhoidCross, 'Expected cross-hospital correlation entry for Typhoid');
  assert.equal(typhoidCross.patternScope, 'single_hospital_isolated');
  assert.equal(typhoidCross.elevatedHospitalsCount, 1);

  const alert = res.candidates.find((c) => c.category === 'Typhoid');
  assert.ok(alert);
  assert.notEqual(alert.riskLevel, 'critical', 'Single-hospital modest spike should not escalate to critical');
});

test('Scenario 2: Disease increases across multiple nearby hospitals', async () => {
  const admins = [
    { _id: 'a1', hospital: 'PHC North', district: 'Nagpur', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'PHC East', district: 'Nagpur', state: 'Maharashtra' },
    { _id: 'a3', hospital: 'District Hospital Nagpur', district: 'Nagpur', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Low historical baseline over 35 days
  for (let d = 10; d <= 42; d += 7) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `2000000000${String(seq).padStart(2, '0')}`,
        disease: 'Dengue Fever',
        hospital: 'District Hospital Nagpur',
        district: 'Nagpur',
        daysBack: d
      })
    );
  }

  // Recent surge across all 3 hospitals (5 + 5 + 6 = 16 cases in last 5 days)
  const counts = [
    ['PHC North', 5],
    ['PHC East', 5],
    ['District Hospital Nagpur', 6]
  ];
  for (const [hosp, count] of counts) {
    for (let i = 0; i < count; i++) {
      patients.push(
        makePatient({
          id: `p${seq++}`,
          aadhar: `20000001${String(seq).padStart(4, '0')}`,
          disease: i % 2 === 0 ? 'Dengue' : 'Dengue Fever',
          hospital: hosp,
          district: 'Nagpur',
          daysBack: i % 5
        })
      );
    }
  }

  const res = await runPipeline({ patients, admins, doctors: [] });
  const dengueCross = res.hospitalAnalysis.crossHospitalSignals.find((s) => s.disease === 'Dengue');
  assert.ok(dengueCross);
  assert.equal(dengueCross.patternScope, 'multi_hospital_synchronized');
  assert.equal(dengueCross.elevatedHospitalsCount, 3);

  const surgeAlert = res.candidates.find(
    (c) => c.signalType === 'cross_hospital_surge' && c.category === 'Dengue'
  );
  assert.ok(surgeAlert, 'Expected cross_hospital_surge alert for Dengue');
  assert.ok(['high', 'critical'].includes(surgeAlert.riskLevel));
  assert.notEqual(surgeAlert.classificationStage, 'verified_outbreak', 'Must never auto-verify outbreak');
});

test('Scenario 3: Similar symptoms appear across different hospitals (syndromic surveillance)', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Clinic A', district: 'Satara', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'Clinic B', district: 'Satara', state: 'Maharashtra' },
    { _id: 'a3', hospital: 'Clinic C', district: 'Satara', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Baseline noise of routine checkups
  for (let d = 12; d <= 40; d += 4) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `30000000${String(seq).padStart(4, '0')}`,
        disease: 'Routine Checkup',
        hospital: 'Clinic A',
        district: 'Satara',
        daysBack: d
      })
    );
  }

  // Hospital A: 6 patients with Fever and Headache
  for (let i = 0; i < 6; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `30000100${String(seq).padStart(4, '0')}`,
        disease: 'High Fever, Headache',
        hospital: 'Clinic A',
        district: 'Satara',
        daysBack: i % 4
      })
    );
  }
  // Hospital B: 5 patients with Fever and Body Pain
  for (let i = 0; i < 5; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `30000200${String(seq).padStart(4, '0')}`,
        disease: 'Fever, Body Pain',
        hospital: 'Clinic B',
        district: 'Satara',
        daysBack: i % 4
      })
    );
  }
  // Hospital C: 6 patients with Fever and Fatigue
  for (let i = 0; i < 6; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `30000300${String(seq).padStart(4, '0')}`,
        disease: 'Fever, Fatigue',
        hospital: 'Clinic C',
        district: 'Satara',
        daysBack: i % 4
      })
    );
  }

  const res = await runPipeline({ patients, admins, doctors: [] });
  const febrileSignal = res.symptomAnalysis.syndromicSignals.find(
    (s) => s.syndrome === 'Acute Febrile Syndrome' && s.district === 'Satara'
  );
  assert.ok(febrileSignal, 'Expected syndromic signal for Acute Febrile Syndrome in Satara');
  assert.equal(febrileSignal.isConfirmedDiagnosis, false);
  assert.equal(febrileSignal.reportingHospitalsCount, 3);
  assert.equal(febrileSignal.recentCases7d, 17);

  const symAlert = res.candidates.find((c) => c.signalType === 'symptom_cluster');
  assert.ok(symAlert, 'Expected symptom_cluster early warning signal');
});

test('Scenario 4: Unusual pattern appears in a small village', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Rural Subcenter A', district: 'Wardha', state: 'Maharashtra', village: 'Karanji' },
    { _id: 'a2', hospital: 'District Hub', district: 'Wardha', state: 'Maharashtra', village: 'Wardha Town' }
  ];
  const patients = [];
  let seq = 1;

  // Baseline in Wardha Town
  for (let d = 10; d <= 40; d += 3) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `40000000${String(seq).padStart(4, '0')}`,
        disease: 'Hypertension',
        hospital: 'District Hub',
        district: 'Wardha',
        village: 'Wardha Town',
        daysBack: d
      })
    );
  }

  // Sudden 5 cases in small village Karanji over 3 days (zero prior history)
  for (let i = 0; i < 5; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `40000100${String(seq).padStart(4, '0')}`,
        disease: 'Acute Gastroenteritis',
        symptoms: ['Diarrhea', 'Vomiting'],
        hospital: 'Rural Subcenter A',
        district: 'Wardha',
        village: 'Karanji',
        daysBack: i % 3
      })
    );
  }

  const res = await runPipeline({ patients, admins, doctors: [] });
  const karanji = res.communityAnalysis.communities.find((c) => c.community === 'Karanji');
  assert.ok(karanji, 'Expected village Karanji in community analysis');
  assert.equal(karanji.abnormalPattern, true);
  assert.equal(karanji.recentCases7d, 5);
  assert.ok(res.communityAnalysis.geographicalClusters.length >= 1);
});

test('Scenario 5: Same patient visits multiple hospitals & overlapping appointment deduplication', async () => {
  const doctors = [
    { _id: 'doc1', name: 'Dr A', hospital: 'Hospital One', district: 'Pune', state: 'Maharashtra' },
    { _id: 'doc2', name: 'Dr B', hospital: 'Hospital Two', district: 'Pune', state: 'Maharashtra' }
  ];

  // Single Aadhaar patient with overlapping consultation+appointment at Hospital One, plus later visit at Hospital Two
  const patients = [
    makePatient({
      id: 'p1',
      aadhar: '555566667777',
      name: 'Sensitive Secret Name',
      disease: 'Dengue',
      hospital: 'Hospital One',
      district: 'Pune',
      daysBack: 3,
      consultations: [
        { disease: 'Dengue', doctor: 'doc1', startDate: daysAgo(3), status: 'completed' },
        { disease: 'Dengue', doctor: 'doc2', startDate: daysAgo(1), status: 'active' }
      ],
      appointments: [
        // Same day, same doctor/hospital, same disease -> must be merged with consultation above!
        { disease: 'Dengue', doctor: 'doc1', appointmentDate: daysAgo(3), status: 'completed' }
      ]
    })
  ];

  const res = await runPipeline({ patients, admins: [], doctors });
  assert.equal(res.aggregation.summaryCounts.uniquePatients, 1, 'Unique patient must count Aadhaar once');
  assert.equal(res.aggregation.summaryCounts.totalVisits, 2, 'Two distinct hospital visits expected (merged overlapping appointment)');
  assert.equal(res.aggregation.summaryCounts.confirmedEpisodes, 1, 'Same disease within 14-day window = 1 episode');

  // Privacy verification: serialized output must never expose patient name or Aadhaar
  const serialized = JSON.stringify(res);
  assert.equal(serialized.includes('Sensitive Secret Name'), false);
  assert.equal(serialized.includes('555566667777'), false);
});

test('Scenario 6: High-volume referral hospital vs small community hospital', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Mega Metro Hospital', district: 'Mumbai', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'Small Rural Clinic', district: 'Gadchiroli', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Mega Metro: 100 recent visits (last 6 days), only 10 Malaria (10% rate)
  for (let i = 0; i < 100; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `600000${String(seq).padStart(6, '0')}`,
        disease: i < 10 ? 'Malaria' : 'Routine Checkup',
        hospital: 'Mega Metro Hospital',
        district: 'Mumbai',
        daysBack: i % 6
      })
    );
  }
  // Small Rural Clinic: 12 recent visits, 9 Malaria (75% rate!)
  for (let i = 0; i < 12; i++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `610000${String(seq).padStart(6, '0')}`,
        disease: i < 9 ? 'Malaria' : 'Routine Checkup',
        hospital: 'Small Rural Clinic',
        district: 'Gadchiroli',
        daysBack: i % 6
      })
    );
  }

  const res = await runPipeline({ patients, admins, doctors: [] }, { disease: 'Malaria' });
  const metro = res.hospitalAnalysis.hospitals.find((h) => h.hospital === 'Mega Metro Hospital');
  const rural = res.hospitalAnalysis.hospitals.find((h) => h.hospital === 'Small Rural Clinic');
  assert.ok(metro && rural);
  assert.equal(metro.currentCases7d, 10);
  assert.equal(rural.currentCases7d, 9);
  assert.equal(metro.currentRatePer100Visits, 10);
  assert.equal(rural.currentRatePer100Visits, 75);
  assert.ok(rural.currentRatePer100Visits > metro.currentRatePer100Visits);
});

test('Scenario 7: Insufficient historical records disable forecast & prevent high-risk % alert', async () => {
  const admins = [{ _id: 'a1', hospital: 'New Clinic', district: 'Latur', state: 'Maharashtra' }];
  // Only 2 cases over 3 days (zero prior history)
  const patients = [
    makePatient({ id: 'p1', aadhar: '700000000001', disease: 'Measles', hospital: 'New Clinic', district: 'Latur', daysBack: 1 }),
    makePatient({ id: 'p2', aadhar: '700000000002', disease: 'Measles', hospital: 'New Clinic', district: 'Latur', daysBack: 0 })
  ];

  const res = await runPipeline({ patients, admins, doctors: [] });
  assert.equal(res.forecast.available, false, 'Forecast must be disabled when historical records are insufficient');
  const highAlerts = res.candidates.filter((c) => ['high', 'critical'].includes(c.riskLevel));
  assert.equal(highAlerts.length, 0, 'Tiny counts must never generate high/critical alerts');
});

test('Scenario 8: Reporting delays flag silent hospitals in data quality warnings', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Delayed Hospital', district: 'Nashik', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'Active Hospital', district: 'Nashik', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Delayed Hospital stopped submitting 12 days ago
  for (let d = 12; d <= 20; d += 2) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `80000000${String(seq).padStart(4, '0')}`,
        disease: 'Viral Fever',
        hospital: 'Delayed Hospital',
        district: 'Nashik',
        daysBack: d
      })
    );
  }
  // Active Hospital submitted today
  patients.push(
    makePatient({
      id: `p${seq++}`,
      aadhar: `80000001${String(seq).padStart(4, '0')}`,
      disease: 'Viral Fever',
      hospital: 'Active Hospital',
      district: 'Nashik',
      daysBack: 0
    })
  );

  const res = await runPipeline({ patients, admins, doctors: [] });
  const delayed = res.hospitalAnalysis.hospitals.find((h) => h.hospital === 'Delayed Hospital');
  assert.equal(delayed.possibleReportingLag, true);
  assert.ok(
    res.aggregation.dataQuality.warnings.some((w) => w.includes('reporting delay') && w.includes('Delayed Hospital')),
    'Data quality warnings must surface reporting delays'
  );
});

test('Scenario 9: Repeated detection deduplicates alerts instead of creating duplicates', async () => {
  const candidates = [
    {
      signalKey: 'disease::dengue::network::nagpur',
      signalType: 'cross_hospital_surge',
      category: 'Dengue',
      title: 'Cross-Hospital Surge Signal: Dengue',
      riskLevel: 'high',
      metrics: { currentCaseCount: 14 }
    }
  ];

  const firstRun = earlyWarningService.deduplicateInMemory([], candidates);
  assert.equal(firstRun.created, 1);
  assert.equal(firstRun.updated, 0);
  assert.equal(firstRun.alerts.length, 1);

  const secondRun = earlyWarningService.deduplicateInMemory(firstRun.alerts, candidates);
  assert.equal(secondRun.created, 0);
  assert.equal(secondRun.updated, 1);
  assert.equal(secondRun.alerts.length, 1);
  assert.equal(secondRun.alerts[0].occurrenceCount, 2);
});

test('Scenario 10: Stable uniform baseline produces no false-positive anomalies', async () => {
  const admins = [
    { _id: 'a1', hospital: 'Steady Hospital A', district: 'Kolhapur', state: 'Maharashtra' },
    { _id: 'a2', hospital: 'Steady Hospital B', district: 'Kolhapur', state: 'Maharashtra' }
  ];
  const patients = [];
  let seq = 1;

  // Steady 2 cases/day across 35 days (completely flat baseline)
  for (let d = 0; d < 35; d++) {
    patients.push(
      makePatient({
        id: `p${seq++}`,
        aadhar: `900000${String(seq).padStart(6, '0')}`,
        disease: 'Hypertension',
        hospital: d % 2 === 0 ? 'Steady Hospital A' : 'Steady Hospital B',
        district: 'Kolhapur',
        daysBack: d
      })
    );
  }

  const res = await runPipeline({ patients, admins, doctors: [] });
  assert.equal(res.diseaseAnalysis.anomalousDiseasesCount, 0);
  assert.equal(res.candidates.length, 0);
  // Forecast SHOULD be available here because we have 35 days and 35 cases!
  assert.equal(res.forecast.available, true);
  assert.equal(res.forecast.horizons.day7.days, 7);
  assert.equal(res.forecast.horizons.day14.days, 14);
  assert.equal(res.forecast.horizons.day30.days, 30);
});

test('Authorization & Regression: SuperAdmin trend endpoints enforce auth and existing health route works', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Existing health check remains operational
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, 'online');

    // 2. Unauthenticated call to trends/overview must be rejected with 401
    const unauthRes = await fetch(`${baseUrl}/api/superadmin/trends/overview`);
    assert.equal(unauthRes.status, 401);

    // 3. Unauthenticated POST /analyze must be rejected with 401
    const unauthAnalyze = await fetch(`${baseUrl}/api/superadmin/trends/analyze`, { method: 'POST' });
    assert.equal(unauthAnalyze.status, 401);

    // 4. Token with invalid signature must be rejected with 401
    const badToken = jwt.sign({ id: '000000000000000000000001', role: 'admin' }, 'wrong-secret');
    const badRes = await fetch(`${baseUrl}/api/superadmin/trends/diseases`, {
      headers: { Authorization: `Bearer ${badToken}` }
    });
    assert.equal(badRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
