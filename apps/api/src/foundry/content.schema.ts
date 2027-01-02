import type { ImportedSource, StoredElement } from '@swade-repo/rules';
import mongoose from 'mongoose';

export const ELEMENT_MODEL = 'Element';
export const SOURCE_MODEL = 'ImportedSource';
export const DOCUMENT_MODEL = 'FoundryDocument';

/** Document d'un compendium, en texte : ses clés peuvent contenir des points. */
export interface DocumentRecord {
  source: string;
  foundryId: string;
  json: string;
}

export const documentSchema = new mongoose.Schema<DocumentRecord>({
  source: { type: String, required: true },
  foundryId: { type: String, required: true },
  json: { type: String, required: true },
});
documentSchema.index({ source: 1, foundryId: 1 });

/** Élément importé, ou propre à un univers (`universeId`). */
export type ElementRecord = Omit<StoredElement, 'id'> & { foundryId?: string; universeId?: string };

export const elementSchema = new mongoose.Schema<ElementRecord>(
  {
    source: { type: String, required: true },
    kind: { type: String, required: true },
    key: { type: String, required: true },
    foundryId: String,
    universeId: String,
    name: { type: String, required: true },
    description: { type: String, default: '' },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { minimize: false },
);
elementSchema.index({ source: 1, kind: 1, key: 1 });
elementSchema.index({ universeId: 1 });

export const sourceSchema = new mongoose.Schema<ImportedSource>({
  source: { type: String, required: true, unique: true },
  title: String,
  version: String,
  world: String,
  importedAt: String,
  counts: { type: mongoose.Schema.Types.Mixed, default: {} },
});
