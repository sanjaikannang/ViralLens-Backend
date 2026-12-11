import { HydratedDocument, Schema, model } from "mongoose";

export interface IUser {
    email: string;
    passwordHash: string;
    refreshTokenHash?: string;
    refreshExpiresAt?: Date;
    createdAt: Date;
}

export type UserDoc = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
    {
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        // select: false means queries do NOT return the hash unless it is asked for explicitly.
        passwordHash: { type: String, required: true, select: false },
        refreshTokenHash: { type: String, index: true, select: false },
        refreshExpiresAt: { type: Date },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);

export const User = model<IUser>("User", userSchema);