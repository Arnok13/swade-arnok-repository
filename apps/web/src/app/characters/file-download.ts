import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Copie un texte mis en forme, pour le coller tel quel dans un document. */
@Injectable({ providedIn: 'root' })
export class Clipboard {
  async richText(html: string, text: string): Promise<void> {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ]);
  }
}

/** Remet un fichier au navigateur. */
@Injectable({ providedIn: 'root' })
export class FileDownload {
  private readonly document = inject(DOCUMENT);

  json(name: string, content: unknown): void {
    this.file(name, JSON.stringify(content, null, 2), 'application/json');
  }

  file(name: string, content: string, type: string): void {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }
}
