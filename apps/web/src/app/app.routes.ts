import { Routes } from '@angular/router';
import { UniverseList } from './universes/universe-list';

export const routes: Routes = [
  { path: 'universes', component: UniverseList },
  { path: '**', redirectTo: 'universes' },
];
