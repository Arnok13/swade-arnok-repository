import { CanDeactivateFn, Routes } from '@angular/router';

const list = () => import('./universes/universe-list').then((m) => m.UniverseList);
const form = () => import('./universes/universe-form').then((m) => m.UniverseForm);
const catalogue = () => import('./universes/catalogue-page').then((m) => m.CataloguePage);
const characters = () => import('./characters/character-list').then((m) => m.CharacterList);
const editor = () => import('./characters/character-editor').then((m) => m.CharacterEditor);
const print = () => import('./characters/character-print').then((m) => m.CharacterPrint);
const leave: CanDeactivateFn<{ canLeave(): boolean }> = (component) => component.canLeave();
const content = () => import('./content/content-page').then((m) => m.ContentPage);

export const routes: Routes = [
  { path: 'universes', loadComponent: list },
  { path: 'universes/new', loadComponent: form },
  { path: 'universes/:id', loadComponent: form },
  { path: 'universes/:id/catalogue', loadComponent: catalogue },
  { path: 'universes/:id/characters', loadComponent: characters },
  { path: 'universes/:id/characters/new', loadComponent: editor, canDeactivate: [leave] },
  { path: 'universes/:id/characters/:characterId', loadComponent: editor, canDeactivate: [leave] },
  { path: 'universes/:id/characters/:characterId/print', loadComponent: print },
  { path: 'content', loadComponent: content },
  { path: '**', redirectTo: 'universes' },
];
