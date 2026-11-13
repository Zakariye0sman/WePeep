// A quiet card with the help line, shown under a search or under what someone is writing when the words may be about
// thinking of suicide or of hurting themselves (lib/safety/crisis.ts). It blocks nothing and is never sent anywhere; it is
// only there, plainly, for whoever needs it.
import { CRISIS_LINE, HELPLINES_ELSEWHERE } from "@/lib/safety/crisis";

export function CrisisHelp({ t }: { t: (words: string, values?: Record<string, string | number>) => string }) {
  return (
    <aside className="rounded-2xl border border-rule bg-surface p-4" aria-label={t("Help is there")} data-crisis-help>
      <p className="font-semibold">{t("If you are thinking about suicide or hurting yourself, you are not alone.")}</p>
      <p className="mt-1 text-sm">
        {t("In the United States, call or text {number} ({name}), at any hour, for free.", { number: CRISIS_LINE.call, name: CRISIS_LINE.name })}
      </p>
      <p className="mt-3 flex flex-wrap gap-2">
        <a href={`tel:${CRISIS_LINE.call}`} className="button button-small button-primary">{t("Call {number}", { number: CRISIS_LINE.call })}</a>
        <a href={`sms:${CRISIS_LINE.text}`} className="button button-small">{t("Text {number}", { number: CRISIS_LINE.text })}</a>
        <a href={HELPLINES_ELSEWHERE} className="button button-small button-quiet" target="_blank" rel="noopener noreferrer">{t("A help line in another country")}</a>
      </p>
    </aside>
  );
}
