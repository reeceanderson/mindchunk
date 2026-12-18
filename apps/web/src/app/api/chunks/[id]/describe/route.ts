import { describeChunk } from "@/lib/chunks";
import { fail, json, withUser } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/i;

/** Has the AI write the description of a capture that has none yet. */
export const POST = withUser(async (user, _req, { params }: Ctx) => {
  const { id } = await params;
  if (!UUID.test(id)) return fail("Not found", 404);
  try {
    const chunk = await describeChunk(user.id, id);
    return chunk ? json({ chunk }) : fail("Not found", 404);
  } catch (err) {
    console.warn("[mindchunk] describe failed:", (err as Error).message);
    return fail("The AI couldn't write a description right now.", 503);
  }
});
