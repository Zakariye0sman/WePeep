// A person's picture: the one they chose for their profile, or the first letter of their name on the site's green.
// (The picture is the small one the site makes of an upload: app/media/[id]/small.)
export function Avatar({ person, size = 40, className = "" }: { person: { avatarId?: string | null; username?: string | null; displayName?: string | null }; size?: number; className?: string }) {
  const box = { width: size, height: size };
  if (person.avatarId) {
    // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture served by this site, already small and stripped
    return <img src={`/media/${person.avatarId}/small`} alt="" width={size} height={size} loading="lazy" className={`shrink-0 rounded-full border border-rule bg-surface object-cover ${className}`} style={box} />;
  }
  const letter = (person.displayName || person.username || "").trim().charAt(0).toUpperCase() || "?";
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full bg-brand font-semibold leading-none text-on-brand ${className}`} style={{ ...box, fontSize: Math.round(size * 0.42) }}>
      {letter}
    </span>
  );
}

/** The same picture, small, in a line of text: before a name in a byline. */
export function InlineAvatar({ person, size = 20 }: { person: { avatarId?: string | null; username?: string | null; displayName?: string | null }; size?: number }) {
  return (
    <span className="mr-1.5 inline-flex align-middle">
      <Avatar person={person} size={size} />
    </span>
  );
}
