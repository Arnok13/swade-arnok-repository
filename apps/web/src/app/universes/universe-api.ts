import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Universe, UniverseInput } from '@swade-repo/rules';

const URL = '/api/universes';

@Injectable({ providedIn: 'root' })
export class UniverseApi {
  private readonly http = inject(HttpClient);

  list() {
    return this.http.get<Universe[]>(URL);
  }

  get(id: string) {
    return this.http.get<Universe>(`${URL}/${id}`);
  }

  save(input: UniverseInput, id?: string) {
    return id ? this.http.put<Universe>(`${URL}/${id}`, input) : this.http.post<Universe>(URL, input);
  }

  setLogo(id: string, logo: string | null) {
    return this.http.put<void>(`${URL}/${id}/logo`, { logo });
  }

  setBackground(id: string, image: string | null) {
    return this.http.put<void>(`${URL}/${id}/background`, { image });
  }

  duplicate(id: string, name: string, characters: boolean) {
    return this.http.post<Universe>(`${URL}/${id}/duplicate`, { name, characters });
  }

  remove(id: string) {
    return this.http.delete<void>(`${URL}/${id}`);
  }
}
