import Link from "next/link";

export default function NotFound() {
  return (
    <section className="max-w-md">
      <h1 className="headline text-3xl">Nothing at this address</h1>
      <p className="mt-2 text-ink-soft">The page may have moved, or the link may be mistyped.</p>
      <p className="mt-4">
        <Link href="/" className="button button-primary">Go to the news</Link>
      </p>
    </section>
  );
}
