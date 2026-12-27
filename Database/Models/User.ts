import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
    id: string;           // UUID for CitizenOne compatibility
    name: string;
    email?: string;
    phone: string;
    password: string;     // bcrypt hash
    role: 'farmer' | 'agronomist' | 'admin';
    plan: 'free' | 'premium' | 'organization';
    preferences: Record<string, any>;
    emailVerified: boolean;
    phoneVerified: boolean;
    tokenVersion?: number;
    recoveryCodeHashes?: string[];
    adminResetCodeHash?: string;
    adminResetCodeExpiresAt?: Date;
    isDemo?: boolean;
    googleId?: string;
    farmName?: string;
    location?: string;
    createdAt: Date;
    updatedAt: Date;
}

const UserSchema: Schema = new Schema({
    id:           { type: String, unique: true, required: true },
    name:         { type: String, required: true, maxlength: 100 },
    email:        { type: String, unique: true, sparse: true, lowercase: true },
    phone:        { type: String, required: false },
    password:     { type: String, required: true, select: false },
    role:         { type: String, enum: ['farmer', 'agronomist', 'admin'], default: 'farmer' },
    plan:         { type: String, enum: ['free', 'premium', 'organization'], default: 'free' },
    preferences:  { type: Object, default: {} },
    emailVerified:{ type: Boolean, default: false },
    phoneVerified:{ type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    recoveryCodeHashes: { type: [String], default: [], select: false },
    adminResetCodeHash: { type: String, select: false },
    adminResetCodeExpiresAt: { type: Date, select: false },
    isDemo:       { type: Boolean, default: false },
    googleId:     { type: String, sparse: true },
    farmName:     { type: String, maxlength: 150 },
    location:     { type: String, maxlength: 200 },
}, { timestamps: true });

// Optimized indexes for authentication and administrative queries
UserSchema.index({ phone: 1 }, { unique: true, sparse: true });
UserSchema.index({ role: 1, createdAt: -1 });

export default mongoose.model<IUser>('User', UserSchema);
