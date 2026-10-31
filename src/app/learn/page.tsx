// Reporter training (the owner's spec, 29 October 2026: "Reporter training: short lessons on safety, ethics and filming";
// "Community guidelines and reporting ethics"; "Welcome for first-time reporters"). Short lessons anyone can read, the
// way a first report's notification points to. Plain practice, not legal advice: what the law allows differs by place,
// and a legal rights guide needs a lawyer (docs/decisions/news-app-spec.md).
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "How to report", description: "Short lessons on staying safe, reporting fairly and filming well." };

const LESSONS = [
  {
    id: "safety",
    title: "Stay safe first",
    points: [
      "No report is worth getting hurt. Never go toward a fire, a flood, a fight or a crowd that is turning.",
      "Stay behind police lines and out of the way of the emergency services.",
      "Before you film, know how you would leave. If it starts to feel wrong, leave.",
      "Tell someone where you are going. The check-in timer, on your You screen, alerts your emergency contacts if you do not check in.",
      "If your report could put you at risk, post as Anonymous source, delay when your place is shown, and blur faces.",
    ],
  },
  {
    id: "truth",
    title: "Say only what you know",
    points: [
      "Say what you saw yourself, and mark it Firsthand. If you did not see it, say where you heard it, and mark it Analysis.",
      "Keep what happened apart from what you think about it.",
      "Give the place and the time. Be exact about what you are sure of, and say what you are not sure of.",
      "If you got something wrong, correct it in plain view. A correction builds trust; it does not lose it.",
      "Never add to, stage or fake what happened, and say so if you used AI.",
    ],
  },
  {
    id: "people",
    title: "Respect the people in your footage",
    points: [
      "The people you film are real, and they are often having the worst day of their lives.",
      "Do not film or post injured people, or anyone who has died, in a way that shows who they are. Families should not find out from a post.",
      "Blur the faces of bystanders and of children. Keep their names, addresses and number plates out of it.",
      "Do not post someone's private details, whatever they did. It is against the rules, and it can get people hurt.",
      "If someone asks you to stop filming them, think hard about why you would not.",
    ],
  },
  {
    id: "filming",
    title: "Film so that it can be believed",
    points: [
      "Hold steady for at least five seconds, and hold the phone the same way throughout.",
      "Start wide, to show where you are; then go closer.",
      "Say where and when you are at the start. Show something that places it: a street sign, a landmark.",
      "Record with Prosophic's camera where you can: the post then says it was recorded in the app, and how near the place.",
      "Do not filter or speed up footage of what happened. Trimming and blurring are fine, and the post says so.",
    ],
  },
  {
    id: "sharing",
    title: "Think before you share",
    points: [
      "Open a post before you share it. A headline is not the story.",
      "Unverified means nobody has checked it yet. Wait for a second source when you can.",
      "Old footage is often posted as new: look at when it was recorded, not only when it was posted.",
      "During a serious event, share what helps people: official notices, closed roads, where to get help.",
    ],
  },
] as const;

export default function LearnPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="headline text-3xl">How to report</h1>
      <p className="mt-2 text-ink-soft">Five short lessons on staying safe, reporting fairly and filming well. What the law allows differs from place to place: these are good practice, not legal advice.</p>
      <nav aria-label="Lessons" className="mt-4 flex flex-wrap gap-2">
        {LESSONS.map((lesson) => <a key={lesson.id} href={`#${lesson.id}`} className="rounded-full border border-rule bg-raised px-3 py-1 text-sm hover:border-rule-strong">{lesson.title}</a>)}
      </nav>
      {LESSONS.map((lesson) => (
        <section key={lesson.id} aria-labelledby={lesson.id} className="card mt-5 scroll-mt-20 p-4">
          <h2 id={lesson.id} className="headline text-xl">{lesson.title}</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            {lesson.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </section>
      ))}
      <p className="mt-6 text-sm text-ink-soft">See also the <Link href="/rules" className="link">rules</Link> and <Link href="/how-it-works" className="link">how labels work</Link>.</p>
    </div>
  );
}
