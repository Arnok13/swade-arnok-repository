import { HttpErrorResponse } from '@angular/common/http';

/** Codes d'erreur à traduire (clés sous `errors.`) tirés d'une réponse de l'API. */
export function errorCodes(response: HttpErrorResponse): string[] {
  const anomalies: { code: string }[] = response.error?.anomalies ?? [];
  if (anomalies.length) return anomalies.map(({ code }) => code);
  return [response.status === 404 ? 'notFound' : 'server'];
}
