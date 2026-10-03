// The picture that comes with a news story, as a small copy served from this site (lib/news/images.ts). Only for a
// story the News page holds: the address asks for a story by its id, never for a picture by its address.
import { newsService } from "@/lib/news";
import { newsPictures } from "@/lib/news/images";

const none = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=600" } });

export async function GET(_request: Request, context: RouteContext<"/news/image/[id]">) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{16}$/.test(id)) return none();
  const address = await newsService().pictureOf(id);
  if (!address) return none();
  const picture = await newsPictures().small(address);
  if (!picture) return none();
  return new Response(new Uint8Array(picture), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(picture.length),
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
