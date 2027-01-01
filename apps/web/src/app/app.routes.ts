import { Routes } from '@angular/router';
import { UniverseForm } from './universes/universe-form';
import { UniverseList } from './universes/universe-list';

export const routes: Routes = [
  { path: 'universes', component: UniverseList },
  { path: 'universes/new', component: UniverseForm },
  { path: 'universes/:id', component: UniverseForm },
  { path: '**', redirectTo: 'universes' },
];
