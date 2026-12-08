import { Schema, model, type HydratedDocument, type Model } from 'mongoose';

import type { Role } from '../types/auth';

interface IUser {
  tenantId: string;
  /** Also the user ID in tokens and reservations; must be a safe identifier. */
  username: string;
  /** scrypt hash in the format produced by utils/password.ts; never the password itself. */
  passwordHash: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}

type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    tenantId: { type: String, required: true },
    username: { type: String, required: true },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true, enum: ['student', 'staff'], default: 'student' },
  },
  { timestamps: true },
);

// Usernames are unique within a tenant; different campuses may reuse the same name.
userSchema.index({ tenantId: 1, username: 1 }, { unique: true });

const UserModel: Model<IUser> = model<IUser>('User', userSchema);

export { UserModel, userSchema, type IUser, type UserDocument };
