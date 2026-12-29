import { MAX_BYTES, fileUrl, saveFile } from "@/lib/files";
import { fail, json, withUser } from "@/lib/http";

/** Uploads one picture (form field "file"). Attach it by sending its id in a capture's `images`. */
export const POST = withUser(async (user, req) => {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES + 64 * 1024) return fail("That picture is too big (15 MB at most)", 413);
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("Send the picture as form data");
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return fail("No picture");
  if (file.size > MAX_BYTES) return fail("That picture is too big (15 MB at most)", 413);
  const id = await saveFile(user.id, new Uint8Array(await file.arrayBuffer()));
  if (!id) return fail("Only JPEG, PNG, WebP, GIF or AVIF pictures", 415);
  return json({ id, url: fileUrl(id) }, 201);
});
