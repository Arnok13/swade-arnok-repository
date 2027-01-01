import { Routes } from '@angular/router';

const list = () => import('./universes/universe-list').then((m) => m.UniverseList);
const form = () => import('./universes/universe-form').then((m) => m.UniverseForm);
const catalogue = () => import('./universes/catalogue-page').then((m) => m.CataloguePage);
const content = () => import('./content/content-page').then((m) => m.ContentPage);

export const routes: Routes = [
  { path: 'universes', loadComponent: list },
  { path: 'universes/new', loadComponent: form },
  { path: 'universes/:id', loadComponent: form },
  { path: 'universes/:id/catalogue', loadComponent: catalogue },
  { path: 'content', loadComponent: content },
  { path: '**', redirectTo: 'universes' },
];
