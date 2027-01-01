import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Catalogue, Character, CharacterSummary } from '@swade-repo/rules';

type Saved = Character & { id: string };

@Injectable({ providedIn: 'root' })
export class CharacterApi {
  private readonly http = inject(HttpClient);

  catalogue(universeId: string) {
    return this.http.get<Catalogue>(`/api/universes/${universeId}/catalogue`);
  }

  list(universeId: string) {
    return this.http.get<CharacterSummary[]>(url(universeId));
  }

  get(universeId: string, id: string) {
    return this.http.get<Saved>(url(universeId, id));
  }

  save(universeId: string, character: Character, id?: string) {
    return id ? this.http.put<Saved>(url(universeId, id), character) : this.http.post<Saved>(url(universeId), character);
  }

  remove(universeId: string, id: string) {
    return this.http.delete<void>(url(universeId, id));
  }
}

const url = (universeId: string, id?: string) => `/api/universes/${universeId}/characters${id ? `/${id}` : ''}`;
