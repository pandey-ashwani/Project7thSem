const mongoose = require('mongoose');

const trendAlertSchema = new mongoose.Schema(
  {
    alertCode: {
      type: String,
      required: true,
      unique: true
    },
    signalKey: {
      type: String,
      required: true,
      index: true
    },
    signalType: {
      type: String,
      enum: ['disease_trend', 'symptom_cluster', 'community_cluster', 'cross_hospital_surge'],
      required: true
    },
    category: {
      type: String,
      required: true
    },
    title: {
      type: String,
      required: true
    },
    summary: {
      type: String,
      required: true
    },
    affectedRegion: {
      level: { type: String, enum: ['country', 'state', 'district', 'hospital', 'village', 'community'], default: 'district' },
      country: { type: String, default: 'India' },
      state: { type: String, default: '' },
      district: { type: String, default: '' },
      village: { type: String, default: '' },
      communities: [{ type: String }]
    },
    reportingHospitals: [
      {
        hospital: String,
        district: String,
        state: String,
        currentCases: Number,
        historicalBaseline: Number,
        reportingRatePer100: Number
      }
    ],
    metrics: {
      currentCaseCount: { type: Number, default: 0 },
      uniquePatients: { type: Number, default: 0 },
      totalVisits: { type: Number, default: 0 },
      historicalBaseline: { type: Number, default: 0 },
      percentageChange: { type: Number, default: null },
      absoluteChange: { type: Number, default: 0 },
      growthRate: { type: Number, default: 0 },
      affectedHospitalsCount: { type: Number, default: 0 },
      affectedAreasCount: { type: Number, default: 0 }
    },
    detectionDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    lastObservedAt: {
      type: Date,
      default: Date.now
    },
    riskLevel: {
      type: String,
      enum: ['low', 'moderate', 'high', 'critical'],
      required: true,
      index: true
    },
    statisticalConfidence: {
      score: { type: Number, min: 0, max: 100, default: 0 },
      level: { type: String, enum: ['low', 'moderate', 'high'], default: 'low' }
    },
    dataQuality: {
      score: { type: Number, min: 0, max: 100, default: 100 },
      indicator: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
      warnings: [{ type: String }]
    },
    statisticalEvidence: {
      zScore: { type: Number, default: 0 },
      ewmaValue: { type: Number, default: 0 },
      ewmaUcl: { type: Number, default: 0 },
      ewmaTriggered: { type: Boolean, default: false },
      cusumValue: { type: Number, default: 0 },
      cusumThreshold: { type: Number, default: 0 },
      cusumTriggered: { type: Boolean, default: false },
      movingAverage7d: { type: Number, default: 0 },
      movingAverage14d: { type: Number, default: 0 },
      gradualSlope: { type: Number, default: 0 },
      patternTypes: [{ type: String }],
      explanation: { type: String, default: '' }
    },
    suggestedSteps: [{ type: String }],
    classificationStage: {
      type: String,
      enum: ['statistical_anomaly', 'investigation_required', 'verified_outbreak', 'resolved', 'dismissed'],
      default: 'statistical_anomaly',
      index: true
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuperAdmin'
    },
    reviewNotes: {
      type: String,
      default: ''
    },
    reviewedAt: {
      type: Date
    },
    occurrenceCount: {
      type: Number,
      default: 1
    }
  },
  { timestamps: true }
);

trendAlertSchema.index({ signalKey: 1, isActive: 1 });

module.exports = mongoose.model('TrendAlert', trendAlertSchema);
