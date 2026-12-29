"use client";

export const imageUrl = (id: string) => `/api/files/${id}`;

const MAX_SIDE = 2048;

/** Image files from a paste, a drop or a file picker. */
export function imageFiles(list: FileList | DataTransferItemList | File[] | null | undefined): File[] {
  if (!list) return [];
  const out: File[] = [];
  for (const it of Array.from(list as ArrayLike<File | DataTransferItem>)) {
    const f = it instanceof File ? it : it.kind === "file" ? it.getAsFile() : null;
    if (f && (f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(f.name))) out.push(f);
  }
  return out;
}

/**
 * Shrinks a photo to at most 2048px on its longest side and re-encodes it, which also
 * drops its metadata (such as where it was taken). GIFs stay as they are, so they keep
 * moving; small files that need no shrinking are sent as they are.
 */
async function prepare(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // The browser can't read it (HEIC outside Safari, say): let the server decide.
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 600_000 && file.type !== "image/heic") {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // WebP keeps transparency; browsers that can't write it give PNG, then JPEG is smaller.
  const encode = (type: string, q?: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  let out = await encode("image/webp", 0.85);
  if (!out || out.type !== "image/webp") out = await encode("image/jpeg", 0.86);
  return out && out.size < file.size ? out : file;
}

/** Uploads a picture and returns its id. */
export async function uploadImage(file: File): Promise<string> {
  const blob = await prepare(file);
  const form = new FormData();
  form.append("file", blob, file.name || "image");
  const res = await fetch("/api/files", { method: "POST", body: form });
  if (res.status === 401) {
    window.location.replace("/login");
    throw new Error("signed out");
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!res.ok || !data.id) throw new Error(data.error ?? (res.status === 413 ? "That picture is too big" : "Couldn't upload that picture"));
  return data.id;
}
