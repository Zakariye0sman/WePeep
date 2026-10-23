// The picture of a link's card (lib/posts/link-previews.ts): fetched by this server from the address the page gave, made small
// and shown from here (lib/news/images.ts), so the reader's browser goes nowhere else. Only for a page a post links to.
import { db } from "@/lib/db";
import { newsPictures } from "@/lib/news/images";

export async function GET(_request: Request, { params }: RouteContext<"/api/links/[id]/picture">) {
  const preview = await db.linkPreview.findUnique({ where: { id: (await params).id }, select: { imageUrl: true, ok: true } });
  const small = preview?.ok && preview.imageUrl ? await newsPictures().small(preview.imageUrl) : null;
  if (!small) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  return new Response(new Uint8Array(small), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
