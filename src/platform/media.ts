import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import type { KeptFile } from "@/actions/draft";
import type { Media } from "@/state/phone";

/** Where the photos and signatures of a load's delivery are. */
function folderOf(shipmentId: string): Directory {
  const folder = new Directory(Paths.document, "drafts", shipmentId);
  folder.create({ intermediates: true, idempotent: true });
  return folder;
}

function kept(file: File): KeptFile {
  const { uri, size: bytes, md5 } = file;
  if (!md5) throw new Error("media: a file just written can't be read");
  return { uri, bytes, md5 };
}

export const media: Media = {
  // Written anew, it carries nothing the camera wrote beside the picture.
  async shrink(picture, { maxPx, quality }) {
    const smaller = ImageManipulator.manipulate(picture, {
      maxWidth: maxPx,
      maxHeight: maxPx,
    });
    const image = await smaller.renderAsync();
    try {
      const saved = await image.saveAsync({ compress: quality, format: SaveFormat.JPEG });
      return saved.uri;
    } finally {
      // Tens of megabytes, which a phone with 2 GB can't wait to have back.
      for (const held of [image, smaller, picture]) held.release();
    }
  },

  async keepPhoto(uri, shipmentId) {
    const file = new File(uri);
    await file.move(new File(folderOf(shipmentId), `${randomUUID()}.jpg`));
    return kept(file);
  },

  async keepSignature(png, shipmentId) {
    const file = new File(folderOf(shipmentId), `${randomUUID()}.png`);
    await file.write(png, { encoding: "base64" });
    return kept(file);
  },
};
