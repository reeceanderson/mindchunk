import { loadFile } from "@/lib/files";
import { fail, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Serves one of the signed-in user's pictures. A picture never changes, so browsers keep it. */
export const GET = withUser(async (user, _req, { params }: Ctx) => {
  const { id } = await params;
  const file = await loadFile(user.id, id);
  if (!file) return fail("Not found", 404);
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mime,
      "Content-Length": String(file.bytes.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
});
