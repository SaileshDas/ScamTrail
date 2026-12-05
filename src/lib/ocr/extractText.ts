const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export async function extractTextFromImage(file: Blob): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image is larger than 5 MB. Please crop or use a smaller screenshot.');
  }
  if (file.type && !ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please upload a PNG, JPEG, or WebP screenshot.');
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const result = await worker.recognize(file);
    return result.data.text.trim();
  } finally {
    await worker.terminate();
  }
}
