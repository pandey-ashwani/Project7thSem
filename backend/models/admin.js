const mongoose = require("mongoose");
const passportLocalMongoose = require("passport-local-mongoose");

const adminSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    email: {
        type: String,
        required: true
    },
    phone: {
        type: Number,
        required: true
    },
    district: {
        type: String,
        required: true
    },
    state: {
        type: String,
        required: true
    },
    hospital: {
        type: String,
        required: true
    },
    village: {
        type: String,
        trim: true
    },
    community: {
        type: String,
        trim: true
    },
    country: {
        type: String,
        trim: true,
        default: 'India'
    },
    coordinates: {
        lat: { type: Number },
        lng: { type: Number }
    },
    role: { 
        type: String, 
        default: 'admin',
        required: true 
    }
}, { timestamps: true });

adminSchema.plugin(passportLocalMongoose);
module.exports = mongoose.model("Admin", adminSchema);
