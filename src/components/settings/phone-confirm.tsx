"use client";

// Confirming a phone, to be a verified person (lib/accounts/phone.ts): the number, then the code sent to it. The number
// stays on this screen between the two steps; the site keeps only a fingerprint of it once it is confirmed.
import { useState, useTransition } from "react";

import { confirmPhoneCodeAction, sendPhoneCodeAction } from "@/app/actions";
import { useT } from "@/components/shell/language";

export function PhoneConfirm() {
  const t = useT();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [said, setSaid] = useState<{ error?: string; ok?: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <div className="mt-3 space-y-2" data-phone-confirm>
      <label htmlFor="phone-number" className="label">{t("Your phone number, with its country code")}</label>
      <input id="phone-number" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+1 555 123 4567" className="field" disabled={sent} />
      {sent ? (
        <>
          <label htmlFor="phone-code" className="label">{t("The code from the text message")}</label>
          <input id="phone-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} className="field w-40" />
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {sent ? (
          <>
            <button type="button" className="button button-small button-primary" disabled={busy || !code.trim()} onClick={() => start(async () => setSaid(await confirmPhoneCodeAction(phone, code)))}>{t("Confirm")}</button>
            <button type="button" className="button button-small button-quiet" disabled={busy} onClick={() => { setSent(false); setCode(""); setSaid(null); }}>{t("Another number")}</button>
          </>
        ) : (
          <button
            type="button"
            className="button button-small"
            disabled={busy || !phone.trim()}
            onClick={() =>
              start(async () => {
                const answer = await sendPhoneCodeAction(phone);
                setSaid(answer);
                if (answer.ok) setSent(true);
              })
            }
          >
            {t("Send me a code")}
          </button>
        )}
      </div>
      {said?.error ? <p role="alert" className="error text-sm">{t(said.error)}</p> : null}
      {said?.ok ? <p role="status" className="text-sm text-brand-ink">{t(said.ok)}</p> : null}
    </div>
  );
}
