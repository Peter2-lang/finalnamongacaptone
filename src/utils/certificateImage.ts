import { mediaApi } from '../services/api';
import { imageFileToDataUrl } from './imageDataUrl';

export interface StoredCertificateImage {
  url: string;
  /** Private Storage path (signed again on every load); absent when the image is kept in the template. */
  storagePath?: string;
  /** True when Storage was unavailable and the image was saved inside the template instead. */
  embedded: boolean;
}

/**
 * Stores a logo/watermark for a certificate template. Uses private Storage when it works; otherwise
 * keeps a reduced copy inside the template itself, so the template can still be saved and printed.
 */
export async function storeCertificateImage(file: File, maxSide = 600): Promise<StoredCertificateImage> {
  try {
    const asset = await mediaApi.uploadCertificateAsset(file);
    return { url: asset.fileUrl, storagePath: asset.filePath, embedded: false };
  } catch (error) {
    console.warn('[certificate-image] Storage upload failed; keeping the image in the template.', error instanceof Error ? error.message : error);
    return { url: await imageFileToDataUrl(file, maxSide), embedded: true };
  }
}
