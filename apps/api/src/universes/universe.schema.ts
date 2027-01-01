import type { UniverseInput } from '@swade-repo/rules';
import mongoose, { type HydratedDocument } from 'mongoose';

export const UNIVERSE_MODEL = 'Universe';
export type UniverseDocument = HydratedDocument<UniverseInput>;

/** Tri et unicité des noms sans tenir compte de la casse. */
export const NAME_COLLATION = { locale: 'fr', strength: 2 };

const effect = new mongoose.Schema(
  { target: { type: String, required: true }, amount: { type: Number, required: true } },
  { _id: false },
);

const rule = new mongoose.Schema(
  { name: { type: String, required: true }, description: { type: String, default: '' }, effects: [effect] },
  { _id: false },
);

export const universeSchema = new mongoose.Schema<UniverseInput>(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    theme: { type: String, required: true },
    companions: [{ type: String }],
    rules: [rule],
  },
  { timestamps: true },
);

universeSchema.index({ name: 1 }, { unique: true, collation: NAME_COLLATION });
