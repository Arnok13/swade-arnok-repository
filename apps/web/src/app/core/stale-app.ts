/**
 * Après une reconstruction, les fichiers changent de nom : une page restée ouverte ne trouve plus
 * ceux des écrans pas encore visités. Le texte de l'erreur dépend du navigateur.
 */
export const isMissingChunk = (error: unknown): boolean =>
  /dynamically imported module|importing a module script failed/i.test((error as Error | undefined)?.message ?? '');
