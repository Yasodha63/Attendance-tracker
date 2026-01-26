/**
 * Check for potential document forgery using pixel variance analysis
 * Low variance may indicate a printed photo of a document
 */
export async function checkForgery(imageData: ImageData): Promise<{
  isForged: boolean;
  confidence: number;
  variance: number;
}> {
  const pixels = imageData.data;
  const pixelCount = imageData.width * imageData.height;
  
  // Calculate mean brightness
  let sum = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const brightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
    sum += brightness;
  }
  const mean = sum / pixelCount;

  // Calculate variance
  let variance = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const brightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
    variance += Math.pow(brightness - mean, 2);
  }
  variance = variance / pixelCount;

  // Low variance (< 2500) may indicate a photo of a document
  // High variance (> 3000) is more likely an original document
  const isForged = variance < 2500;
  const confidence = Math.min(1, variance / 3000);

  return { isForged, confidence, variance };
}

/**
 * Extract signature region from image (assumed bottom-right area)
 */
export async function extractSignature(
  image: HTMLImageElement | HTMLCanvasElement,
  cropX: number = 0.6,
  cropY: number = 0.7,
  cropWidth: number = 0.4,
  cropHeight: number = 0.3
): Promise<ImageData> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context not available');

  const width = image instanceof HTMLImageElement ? image.width : image.width;
  const height = image instanceof HTMLImageElement ? image.height : image.height;

  canvas.width = width * cropWidth;
  canvas.height = height * cropHeight;

  ctx.drawImage(
    image,
    width * cropX,
    height * cropY,
    width * cropWidth,
    height * cropHeight,
    0,
    0,
    canvas.width,
    canvas.height
  );

  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Compare two signatures using pixel similarity
 * Returns similarity score (0-1)
 */
export async function compareSignatures(
  sig1: ImageData,
  sig2: ImageData
): Promise<number> {
  if (sig1.width !== sig2.width || sig1.height !== sig2.height) {
    return 0;
  }

  let similarity = 0;
  const pixelCount = sig1.width * sig1.height;

  for (let i = 0; i < sig1.data.length; i += 4) {
    const r1 = sig1.data[i];
    const g1 = sig1.data[i + 1];
    const b1 = sig1.data[i + 2];

    const r2 = sig2.data[i];
    const g2 = sig2.data[i + 1];
    const b2 = sig2.data[i + 2];

    const diff = Math.sqrt(
      Math.pow(r1 - r2, 2) + Math.pow(g1 - g2, 2) + Math.pow(b1 - b2, 2)
    );
    const normalizedDiff = 1 - diff / (255 * Math.sqrt(3));

    similarity += normalizedDiff;
  }

  return similarity / pixelCount;
}
