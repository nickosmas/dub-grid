import type { NextRequest } from "next/server";

const parsedBodies = new WeakMap<NextRequest, unknown>();

/**
 * Reads the JSON body and keeps it for `readParsedBody`. A route whose POST
 * holds both reads and changes must use this: a body can be read only once, and
 * the view-only check runs after the route has read it.
 */
export async function readJsonBody(req: NextRequest): Promise<unknown> {
  const body: unknown = await req.json();
  parsedBodies.set(req, body);
  return body;
}

/** The body a route already read, or a copy that leaves it unread. */
export async function readParsedBody(req: NextRequest): Promise<unknown> {
  return parsedBodies.has(req) ? parsedBodies.get(req) : req.clone().json();
}
