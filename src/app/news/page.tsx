// The News page is gone (the owner, 22 October 2026: "remove the news feature on the app"): the newsrooms' stories are
// in Home's feed, each opening on a page of its own (app/news/[id]). An old link to a story (?read=<its id>) goes to
// that page; any other goes Home.
import { redirect } from "next/navigation";

const READ = /^[0-9a-f]{16}$/;

export default async function OldNewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const asked = (await searchParams).read;
  const read = Array.isArray(asked) ? asked[0] : asked;
  redirect(read && READ.test(read) ? `/news/${read}${(await searchParams).show === "score" ? "#reliability" : ""}` : "/");
}
