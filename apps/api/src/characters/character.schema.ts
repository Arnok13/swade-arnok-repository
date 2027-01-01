import type { Character } from '@swade-repo/rules';
import mongoose from 'mongoose';

export const CHARACTER_MODEL = 'Character';
export type CharacterRecord = { universeId: string; sheet: Character };

/** La fiche est déjà validée par `parseCharacter` : la base n'en répète pas la forme. */
export const characterSchema = new mongoose.Schema<CharacterRecord>(
  {
    universeId: { type: String, required: true, index: true },
    sheet: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true, minimize: false },
);
