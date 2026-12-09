const mongoose = require('mongoose');

const analysisRunSchema = new mongoose.Schema(
  {
    jobKey: {
      type: String,
      required: true,
      unique: true,
      default: 'central-disease-trend-analyzer'
    },
    status: {
      type: String,
      enum: ['idle', 'running', 'completed', 'failed'],
      default: 'idle'
    },
    triggerType: {
      type: String,
      enum: ['scheduled', 'manual', 'startup'],
      default: 'scheduled'
    },
    triggeredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SuperAdmin',
      default: null
    },
    lockOwner: {
      type: String,
      default: null
    },
    lockExpiresAt: {
      type: Date,
      default: null
    },
    lastRunStartedAt: {
      type: Date,
      default: null
    },
    lastRunCompletedAt: {
      type: Date,
      default: null
    },
    lastSuccessfulAt: {
      type: Date,
      default: null
    },
    lastProcessedRecordAt: {
      type: Date,
      default: null
    },
    lastDurationMs: {
      type: Number,
      default: 0
    },
    summary: {
      recordsScanned: { type: Number, default: 0 },
      newRecordsDetected: { type: Number, default: 0 },
      hospitalsAnalyzed: { type: Number, default: 0 },
      alertsCreated: { type: Number, default: 0 },
      alertsUpdated: { type: Number, default: 0 },
      activeAlertsTotal: { type: Number, default: 0 },
      skippedNoNewData: { type: Boolean, default: false }
    },
    lastError: {
      message: { type: String, default: null },
      occurredAt: { type: Date, default: null }
    },
    history: [
      {
        startedAt: Date,
        completedAt: Date,
        status: String,
        triggerType: String,
        recordsScanned: Number,
        newRecordsDetected: Number,
        alertsCreated: Number,
        alertsUpdated: Number,
        skippedNoNewData: Boolean,
        error: String
      }
    ]
  },
  { timestamps: true }
);

module.exports = mongoose.model('AnalysisRun', analysisRunSchema);
