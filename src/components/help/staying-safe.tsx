// Staying safe, on the Help page (the owner, 5 November 2026: "One Help page, and onboarding trimmed to name, place and
// topics"): what setting up used to say on its "Staying safe" step (the owner's spec, 29 October 2026: "guide new users
// through [Safety and source protection]"), with where the choices are. The choices themselves are in Settings.
import Link from "next/link";

export function StayingSafe() {
  return (
    <div className="max-w-2xl">
      <h2 className="headline text-3xl">Staying safe</h2>
      <h3 className="mt-5 font-semibold">What WePeop always does</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>Takes the hidden details out of every picture and video before anyone sees it: where it was taken, and with which phone.</li>
        <li>Shows only the town or neighbourhood of a report. Its exact spot is shown only if you choose to, for that one report.</li>
        <li>Lets you blur faces in a picture or a video before you post it.</li>
        <li>Never shows who looked at your reports.</li>
      </ul>
      <p className="mt-4">
        Your own choices are in <Link href="/settings#settings-safety" className="link">Settings, Safety</Link>: posting as an anonymous source, holding back where a report was made, and the panic button. Calm mode and quiet hours are under <Link href="/settings#settings-wellbeing" className="link">Wellbeing</Link>.
      </p>
      <p className="hint mt-3">Never put yourself in danger for a report. If something is happening near you, report it from where you are safe.</p>
    </div>
  );
}
