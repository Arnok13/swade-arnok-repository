import { Injectable } from '@angular/core';
import { isBackground, isLogo, isPortrait } from '@swade-repo/rules';

/** Réduit les images choisies : elles sont enregistrées en base. */
@Injectable({ providedIn: 'root' })
export class ImageReader {
  logo(file: File): Promise<string> {
    return reduced(file, 192, isLogo);
  }

  portrait(file: File): Promise<string> {
    return reduced(file, 600, isPortrait);
  }

  background(file: File): Promise<string> {
    return reduced(file, 1920, isBackground);
  }
}

async function reduced(file: File, size: number, accepted: (image: string) => boolean): Promise<string> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const result = canvas.toDataURL('image/webp', 0.85);
  if (!accepted(result)) throw new Error('image');
  return result;
}
