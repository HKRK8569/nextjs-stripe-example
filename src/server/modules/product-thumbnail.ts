// 出品者用の画像APIを公開せず、一覧には縮小した画像を添付する。
export async function productThumbnailUrl(
  thumbnail: Buffer | null | undefined,
  image?: string
) {
  if (thumbnail) {
    const { default: sharp } = await import("sharp");
    try {
      const preview = await sharp(thumbnail)
        .resize(480, 360, { withoutEnlargement: true })
        .webp()
        .toBuffer();
      return `data:image/webp;base64,${preview.toString("base64")}`;
    } catch {
      // 画像が破損している場合もStripeの商品画像で代替する。
    }
  }
  return image?.startsWith("https://") ? image : null;
}
