import { Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoDirective } from '@jsverse/transloco';
import { ImageReader } from '../universes/image-reader';

/** Choix du portrait, facultatif. */
@Component({
  selector: 'app-portrait-picker',
  imports: [MatButtonModule, MatIconModule, TranslocoDirective],
  template: `
    <ng-container *transloco="let t">
      @if (portrait(); as image) {
        <img data-portrait [src]="image" [alt]="t('editor.portraitOf', { name: name() })" />
      }
      <input #file type="file" data-image="portrait" accept="image/png,image/jpeg,image/webp" hidden (change)="choose(file)" />
      <button matButton="outlined" type="button" (click)="file.click()">
        <mat-icon>add_photo_alternate</mat-icon>{{ t(portrait() ? 'editor.changePortrait' : 'editor.choosePortrait') }}
      </button>
      @if (portrait()) {
        <button matButton type="button" data-action="remove-portrait" (click)="changed.emit(undefined)">
          <mat-icon>delete</mat-icon>{{ t('editor.removePortrait') }}
        </button>
      }
      @if (failed()) {
        <p role="alert">{{ t('editor.portraitInvalid') }}</p>
      }
    </ng-container>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-bottom: 1rem; }
    img { width: 8rem; height: 8rem; object-fit: cover; border-radius: 0.75rem; }
    p { flex-basis: 100%; color: var(--mat-sys-error); }
  `,
})
export class PortraitPicker {
  readonly portrait = input<string>();
  readonly name = input('');
  readonly changed = output<string | undefined>();
  private readonly images = inject(ImageReader);
  protected readonly failed = signal(false);

  protected async choose(field: HTMLInputElement): Promise<void> {
    const file = field.files?.[0];
    if (!file) return;
    // Le même fichier doit pouvoir être choisi à nouveau.
    field.value = '';
    try {
      this.changed.emit(await this.images.portrait(file));
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
