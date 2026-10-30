// The people someone messaged most lately, one to one: the faces along the top of the share sheet (the owner's spec,
// 29 October 2026: "Share sheet with friend avatars on top, then copy link, repost and other apps"). Tapping one starts
// a message to them with the thing shared on it (components/posts/share-button.tsx). Only the person's own
// conversations, accepted, and nobody they blocked or who blocked them.
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";

const SHOWN = 8;

export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ people: [] }, { headers: { "cache-control": "private, no-store" } });
  const blocks = await db.block.findMany({ where: { OR: [{ blockerId: viewer.id }, { blockedId: viewer.id }] }, select: { blockerId: true, blockedId: true } });
  const apart = new Set(blocks.flatMap((block) => [block.blockerId, block.blockedId]).filter((id) => id !== viewer.id));
  const memberships = await db.conversationMember.findMany({
    where: { userId: viewer.id, acceptedAt: { not: null }, conversation: { isGroup: false } },
    orderBy: { conversation: { lastMessageAt: "desc" } },
    take: SHOWN * 2,
    select: { conversation: { select: { members: { where: { userId: { not: viewer.id } }, select: { user: { select: { id: true, username: true, displayName: true, avatarId: true } } } } } } },
  });
  const people = memberships
    .map((membership) => membership.conversation.members[0]?.user)
    .filter((person): person is NonNullable<typeof person> => Boolean(person?.username) && !apart.has(person!.id))
    .slice(0, SHOWN)
    .map(({ username, displayName, avatarId }) => ({ username, displayName, avatarId }));
  return Response.json({ people }, { headers: { "cache-control": "private, no-store" } });
}
