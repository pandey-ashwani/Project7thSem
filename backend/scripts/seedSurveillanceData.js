const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../../.env') });
dotenv.config();

const mongoose = require('mongoose');
const connectDB = require('../config/db');
const { Admin, Doctor, Patient, TrendAlert, AnalysisRun } = require('../models');
const scheduledAnalysisJob = require('../services/scheduledAnalysisJob');

const DAY_MS = 86400000;
const now = new Date();
const daysAgo = (d, hourOffset = 10) => {
  const dt = new Date(now.getTime() - d * DAY_MS);
  dt.setUTCHours(hourOffset, 0, 0, 0);
  return dt;
};

const HOSPITALS = [
  {
    key: 'pune_civil',
    username: 'seed_admin_pune_civil',
    name: 'Dr. Rajesh Kulkarni',
    email: 'seed.pune.civil@swasthyasankalp.local',
    phone: 9822001001,
    hospital: 'Pune District Civil Hospital',
    district: 'Pune',
    state: 'Maharashtra',
    village: 'Shivajinagar',
    community: 'Shivajinagar Urban',
    coordinates: { lat: 18.5308, lng: 73.8475 },
    docName: 'Dr. Sneha Deshmukh',
    docSpec: 'General Medicine'
  },
  {
    key: 'sahyadri_phc',
    username: 'seed_admin_sahyadri_phc',
    name: 'Dr. Priya Joshi',
    email: 'seed.sahyadri.phc@swasthyasankalp.local',
    phone: 9822001002,
    hospital: 'Sahyadri Rural PHC',
    district: 'Pune',
    state: 'Maharashtra',
    village: 'Khedgaon',
    community: 'Khedgaon Gram Panchayat',
    coordinates: { lat: 18.5812, lng: 74.1245 },
    docName: 'Dr. Amit Pawar',
    docSpec: 'Community Medicine'
  },
  {
    key: 'baramati_clinic',
    username: 'seed_admin_baramati',
    name: 'Dr. Vivek Shinde',
    email: 'seed.baramati@swasthyasankalp.local',
    phone: 9822001003,
    hospital: 'Baramati Community Clinic',
    district: 'Pune',
    state: 'Maharashtra',
    village: 'Baramati',
    community: 'Baramati Block',
    coordinates: { lat: 18.1516, lng: 74.5768 },
    docName: 'Dr. Kavita More',
    docSpec: 'Internal Medicine'
  },
  {
    key: 'nagpur_hub',
    username: 'seed_admin_nagpur_hub',
    name: 'Dr. Arvind Meshram',
    email: 'seed.nagpur.hub@swasthyasankalp.local',
    phone: 9822001004,
    hospital: 'Nagpur Medical Hub',
    district: 'Nagpur',
    state: 'Maharashtra',
    village: 'Sitabuldi',
    community: 'Sitabuldi Sector',
    coordinates: { lat: 21.1458, lng: 79.0882 },
    docName: 'Dr. Neha Tiwari',
    docSpec: 'Infectious Diseases'
  },
  {
    key: 'nagpur_east',
    username: 'seed_admin_nagpur_east',
    name: 'Dr. Sunita Bawankar',
    email: 'seed.nagpur.east@swasthyasankalp.local',
    phone: 9822001005,
    hospital: 'Kamptee Rural Hospital',
    district: 'Nagpur',
    state: 'Maharashtra',
    village: 'Kamptee',
    community: 'Kamptee Cluster',
    coordinates: { lat: 21.2232, lng: 79.1965 },
    docName: 'Dr. Rohan Gadkari',
    docSpec: 'General Medicine'
  },
  {
    key: 'wardha_sub',
    username: 'seed_admin_wardha_sub',
    name: 'Dr. Meera Patwardhan',
    email: 'seed.wardha.sub@swasthyasankalp.local',
    phone: 9822001006,
    hospital: 'Wardha Village Subcenter',
    district: 'Wardha',
    state: 'Maharashtra',
    village: 'Karanji',
    community: 'Karanji Village',
    coordinates: { lat: 20.7453, lng: 78.6022 },
    docName: 'Dr. Manoj Kale',
    docSpec: 'Rural Health'
  },
  {
    key: 'lucknow_metro',
    username: 'seed_admin_lucknow_metro',
    name: 'Dr. Alok Verma',
    email: 'seed.lucknow.metro@swasthyasankalp.local',
    phone: 9822001007,
    hospital: 'Lucknow Metro Referral Hospital',
    district: 'Lucknow',
    state: 'Uttar Pradesh',
    village: 'Gomti Nagar',
    community: 'Gomti Nagar Zone',
    coordinates: { lat: 26.8467, lng: 80.9462 },
    docName: 'Dr. Fatima Siddiqui',
    docSpec: 'Internal Medicine'
  },
  {
    key: 'satara_lag',
    username: 'seed_admin_satara_lag',
    name: 'Dr. Prakash Chavan',
    email: 'seed.satara.lag@swasthyasankalp.local',
    phone: 9822001008,
    hospital: 'Satara Hill Clinic',
    district: 'Satara',
    state: 'Maharashtra',
    village: 'Wai',
    community: 'Wai Block',
    coordinates: { lat: 17.9542, lng: 73.8919 },
    docName: 'Dr. Pooja Jadhav',
    docSpec: 'General Medicine'
  }
];

async function clearPreviousSeedData() {
  const [delPatients, delDoctors, delAdmins, delAlerts] = await Promise.all([
    Patient.deleteMany({
      $or: [{ username: /^seed_pat_/ }, { aadhar: /^9990/ }]
    }),
    Doctor.deleteMany({ username: /^seed_doc_/ }),
    Admin.deleteMany({ username: /^seed_admin_/ }),
    TrendAlert.deleteMany({})
  ]);
  await AnalysisRun.deleteMany({});
  console.log(
    `[Seed] Cleared previous seed records -> Admins: ${delAdmins.deletedCount}, Doctors: ${delDoctors.deletedCount}, Patients: ${delPatients.deletedCount}, Alerts: ${delAlerts.deletedCount}`
  );
}

async function ensureAdminAndDoctor(h) {
  let admin = await Admin.findOne({ username: h.username });
  if (!admin) {
    admin = await Admin.register(
      new Admin({
        name: h.name,
        email: h.email,
        phone: h.phone,
        district: h.district,
        state: h.state,
        hospital: h.hospital,
        village: h.village,
        community: h.community,
        country: 'India',
        coordinates: h.coordinates,
        username: h.username,
        role: 'admin'
      }),
      'SeedAdmin@123'
    );
  }

  const docUsername = `seed_doc_${h.key}`;
  let doctor = await Doctor.findOne({ username: docUsername });
  if (!doctor) {
    doctor = await Doctor.register(
      new Doctor({
        name: h.docName,
        email: `${docUsername}@swasthyasankalp.local`,
        phone: h.phone + 100,
        specialization: h.docSpec,
        experience: 8,
        qualification: 'MBBS, MD',
        hospital: h.hospital,
        district: h.district,
        state: h.state,
        admin: admin._id,
        username: docUsername,
        role: 'doctor'
      }),
      'SeedDoctor@123'
    );
  }

  return { admin, doctor };
}

function buildSeedPatients(facilities) {
  const records = [];
  let seq = 1;

  const pushPatient = ({
    facilityKey,
    disease,
    symptoms = [],
    diagnosisConfirmed = false,
    daysBack = 0,
    age = '32',
    villageOverride = null,
    extraConsultations = []
  }) => {
    const f = facilities[facilityKey];
    const aadhar = `9990${String(seq).padStart(8, '0')}`;
    const username = `seed_pat_${String(seq).padStart(4, '0')}`;
    const visitDt = daysAgo(daysBack, 9 + (seq % 8));
    seq += 1;

    const consultations = [
      {
        disease,
        symptoms,
        diagnosisConfirmed,
        doctor: f.doctor._id,
        doctorName: f.doctor.name,
        startDate: visitDt,
        status: daysBack <= 2 ? 'active' : 'completed'
      },
      ...extraConsultations
    ];

    records.push({
      name: `Citizen Sample ${seq - 1}`,
      age: String(age),
      aadhar,
      username,
      disease,
      symptoms,
      diagnosisConfirmed,
      visitDate: visitDt,
      village: villageOverride || f.meta.village,
      community: villageOverride || f.meta.community,
      country: 'India',
      coordinates: f.meta.coordinates,
      district: f.meta.district,
      state: f.meta.state,
      hospital: f.meta.hospital,
      admin: f.admin._id,
      doctor: f.doctor._id,
      role: 'patient',
      assignmentStatus: 'assigned',
      consultations,
      appointments: [],
      createdAt: visitDt,
      updatedAt: visitDt
    });
  };

  // 1. 45-day Dengue historical baseline in Pune (1-2 cases/week) -> enables forecasting + realistic baseline
  for (let d = 44; d >= 9; d -= 4) {
    const fKey = d % 8 === 0 ? 'sahyadri_phc' : 'pune_civil';
    pushPatient({
      facilityKey: fKey,
      disease: d % 2 === 0 ? 'Dengue' : 'Dengue Fever',
      symptoms: ['Fever', 'Headache', 'Joint Pain'],
      diagnosisConfirmed: true,
      daysBack: d,
      age: 24 + (d % 25)
    });
  }

  // 2. Recent 7-day Cross-Hospital Dengue Surge across 3 Pune hospitals (15 cases)
  const puneSurge = [
    ['pune_civil', 6],
    ['sahyadri_phc', 5],
    ['baramati_clinic', 4]
  ];
  puneSurge.forEach(([fKey, count]) => {
    for (let i = 0; i < count; i++) {
      pushPatient({
        facilityKey: fKey,
        disease: i % 3 === 0 ? 'Dengue Fever' : 'Dengue',
        symptoms: ['Fever', 'Headache', 'Body Pain'],
        diagnosisConfirmed: true,
        daysBack: i % 5,
        age: 19 + ((i * 5) % 40)
      });
    }
  });

  // 3. Cross-Hospital Syndromic Cluster in Nagpur (Fever + Headache / Body Pain / Fatigue without confirmed diagnosis)
  // Historical routine baseline in Nagpur
  for (let d = 35; d >= 10; d -= 5) {
    pushPatient({
      facilityKey: 'nagpur_hub',
      disease: 'Routine Checkup',
      symptoms: [],
      daysBack: d
    });
  }
  // Recent 7-day overlapping symptoms at Nagpur Medical Hub & Kamptee Rural Hospital
  for (let i = 0; i < 6; i++) {
    pushPatient({
      facilityKey: 'nagpur_hub',
      disease: 'High Fever, Headache',
      symptoms: ['Fever', 'Headache'],
      diagnosisConfirmed: false,
      daysBack: i % 4
    });
  }
  for (let i = 0; i < 5; i++) {
    pushPatient({
      facilityKey: 'nagpur_east',
      disease: i % 2 === 0 ? 'Fever, Body Pain' : 'Fever, Fatigue',
      symptoms: i % 2 === 0 ? ['Fever', 'Body Pain'] : ['Fever', 'Fatigue'],
      diagnosisConfirmed: false,
      daysBack: i % 4
    });
  }

  // 4. Small Village Community Spike in Karanji (Wardha District)
  for (let d = 32; d >= 12; d -= 6) {
    pushPatient({
      facilityKey: 'wardha_sub',
      disease: 'Hypertension',
      diagnosisConfirmed: true,
      daysBack: d
    });
  }
  for (let i = 0; i < 6; i++) {
    pushPatient({
      facilityKey: 'wardha_sub',
      disease: i % 2 === 0 ? 'Acute Gastroenteritis' : 'Diarrhea, Vomiting',
      symptoms: ['Diarrhea', 'Vomiting', 'Abdominal Pain'],
      diagnosisConfirmed: i % 2 === 0,
      daysBack: i % 3,
      villageOverride: 'Karanji'
    });
  }

  // 5. High-volume Metro Hospital (Lucknow) with mostly steady chronic/routine load (volume denominator test)
  for (let d = 40; d >= 0; d -= 1) {
    const isRecent = d < 7;
    pushPatient({
      facilityKey: 'lucknow_metro',
      disease: isRecent && d % 2 === 0 ? 'Influenza-Like Illness' : d % 3 === 0 ? 'Diabetes' : 'Hypertension',
      symptoms: isRecent && d % 2 === 0 ? ['Fever', 'Cough', 'Sore Throat'] : [],
      diagnosisConfirmed: true,
      daysBack: d
    });
  }

  // 6. Duplicate patient visiting multiple hospitals (Sahyadri Rural PHC -> Pune District Civil Hospital)
  pushPatient({
    facilityKey: 'sahyadri_phc',
    disease: 'Dengue',
    symptoms: ['Fever', 'Rash'],
    diagnosisConfirmed: true,
    daysBack: 4,
    extraConsultations: [
      {
        disease: 'Dengue',
        symptoms: ['Fever', 'Headache'],
        diagnosisConfirmed: true,
        doctor: facilities.pune_civil.doctor._id,
        doctorName: facilities.pune_civil.doctor.name,
        startDate: daysAgo(1, 14),
        status: 'active'
      }
    ]
  });

  // 7. Hospital with reporting delay (Satara Hill Clinic last submitted 9 days ago)
  for (let d = 28; d >= 9; d -= 4) {
    pushPatient({
      facilityKey: 'satara_lag',
      disease: 'Viral Fever',
      symptoms: ['Fever'],
      daysBack: d
    });
  }

  return records;
}

async function main() {
  const shouldReset = process.argv.includes('--reset');
  await connectDB();

  try {
    if (shouldReset) {
      await clearPreviousSeedData();
    }

    const existingSeedCount = await Patient.countDocuments({ username: /^seed_pat_/ });
    if (existingSeedCount > 0 && !shouldReset) {
      console.log(
        `[Seed] Found ${existingSeedCount} existing seeded patient records. Pass --reset to refresh them. Running central trend analysis now...`
      );
    } else {
      const facilities = {};
      for (const h of HOSPITALS) {
        const { admin, doctor } = await ensureAdminAndDoctor(h);
        facilities[h.key] = { meta: h, admin, doctor };
      }

      const patientDocs = buildSeedPatients(facilities);
      // Insert with explicit historical createdAt/updatedAt preserved
      await Patient.insertMany(patientDocs, { ordered: false, timestamps: false });
      console.log(`[Seed] Inserted ${patientDocs.length} surveillance patient records across ${HOSPITALS.length} connected hospitals.`);
    }

    const analysisResult = await scheduledAnalysisJob.runAnalysis({
      triggerType: 'manual',
      force: true
    });

    const activeAlerts = await TrendAlert.find({ isActive: true })
      .sort({ riskLevel: 1, detectionDate: -1 })
      .lean();

    console.log('\n=== Centralized Trend Analysis Summary ===');
    console.log(JSON.stringify(analysisResult.summary, null, 2));
    console.log(`\n=== Active Early Warning Signals (${activeAlerts.length}) ===`);
    activeAlerts.forEach((a) => {
      console.log(
        `- [${a.riskLevel.toUpperCase()}] ${a.title} | Stage: ${a.classificationStage} | Region: ${a.affectedRegion?.district}, ${a.affectedRegion?.state} | Current 7d: ${a.metrics?.currentCaseCount} (Baseline: ${a.metrics?.historicalBaseline}/wk)`
      );
    });
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[Seed] Fatal error:', err);
  process.exit(1);
});
