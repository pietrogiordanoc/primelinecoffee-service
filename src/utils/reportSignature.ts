/** Draft signatures are private report data; publish an image only when submitting. */
export const isSignatureData = (value: unknown): value is string =>
  typeof value === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value);

export function restoreReportSignature(stored: unknown, embedded: unknown): string {
  // Old CF103 saved the image in form_data even if Storage did not return a URL.
  if (isSignatureData(embedded)) return embedded;
  if (typeof stored === 'string' && stored) return stored;
  if (typeof embedded === 'string' && /^https:\/\//.test(embedded)) return embedded;
  return '';
}

export async function persistReportSignature(
  signature: string,
  isDraft: boolean,
  upload: (signature: string) => Promise<string>,
): Promise<string | null> {
  if (!signature) return null;
  if (isDraft || !signature.startsWith('data:')) return signature;
  if (!isSignatureData(signature)) throw new Error('Invalid signature image. Please sign again.');
  const url = await upload(signature);
  if (!url) throw new Error('The signature could not be uploaded. Please try again; your signature is still here.');
  return url;
}
