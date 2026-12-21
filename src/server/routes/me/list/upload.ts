import { listingLimits } from "@/lib/listing-limits";

export const maxFileSize = listingLimits.fileSize;

export async function makeThumbnail(file: File) {
  const { default: sharp } = await import("sharp");
  try {
    const image = sharp(await file.arrayBuffer(), {
      limitInputPixels: 25_000_000,
    });
    const { format } = await image.metadata();
    if (file.type !== `image/${format}`) return null;
    return await image
      .autoOrient()
      .resize(640, 640, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
  } catch {
    return null;
  }
}
