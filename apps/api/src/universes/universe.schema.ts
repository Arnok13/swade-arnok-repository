import type { UniverseInput, VersionChoice } from '@swade-repo/rules';
import mongoose, { type HydratedDocument } from 'mongoose';

export const UNIVERSE_MODEL = 'Universe';
export type UniverseRecord = UniverseInput & { banned: string[]; coreSkills?: string[]; versions: VersionChoice[]; logo?: string; background?: string; backgroundVersion?: number };
export type UniverseDocument = HydratedDocument<UniverseRecord>;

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

export const universeSchema = new mongoose.Schema<UniverseRecord>(
  {
    name: { type: String, required: true },
    description: { type: String, default: '' },
    theme: { type: String, required: true },
    companions: [{ type: String }],
    packs: [{ type: String }],
    rules: [rule],
    ancestryPoints: { type: Number },
    backgroundEdgesLater: { type: Boolean },
    logo: { type: String },
    background: { type: String, select: false },
    backgroundVersion: { type: Number },
    banned: [{ type: String }],
    // Sans valeur par défaut : une liste vide est un choix, pas une absence.
    coreSkills: { type: [String], default: undefined },
    versions: [new mongoose.Schema({ ref: String, source: String }, { _id: false })],
  },
  { timestamps: true },
);

universeSchema.index({ name: 1 }, { unique: true, collation: NAME_COLLATION });
