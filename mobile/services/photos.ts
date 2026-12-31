import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';

/** Compress on the phone: no Storage bucket, hosted image processor or subscription. */
export async function preparePhoto(asset: ImagePickerAsset, kind: 'product' | 'offer' | 'qr' = 'product'): Promise<string> {
  const width = kind === 'qr' ? 800 : kind === 'offer' ? 720 : 320;
  const cap = kind === 'qr' ? 280_000 : kind === 'offer' ? 140_000 : 55_000;
  const qualities = kind === 'qr' ? [0.85, 0.75, 0.65] : [0.65, 0.45, 0.25];
  for (const quality of qualities) {
    const image = await manipulateAsync(asset.uri, [{ resize: { width: Math.min(asset.width || width, width) } }], { format: SaveFormat.JPEG, compress: quality, base64: true });
    if (image.base64 && image.base64.length <= cap) return 'data:image/jpeg;base64,' + image.base64;
  }
  throw new Error('This photo is too detailed. Crop it more tightly or choose a simpler image.');
}
