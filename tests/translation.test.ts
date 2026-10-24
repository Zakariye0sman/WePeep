// Translating posts, against a real (temporary) database and a stand-in for the AI (no test calls an outside service).
// What must hold: a post's language is told once for each wording and kept; "Translate" is offered only to a reader
// whose languages do not include it; a translation is made once for each language, kept, and dropped when the post is
// edited; what the AI answers is checked before it is shown; nothing is asked of an AI that is not there. The people
// and places are fictional.
import { beforeAll, describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost } = await import("@/lib/posts/create");
const { editPost } = await import("@/lib/posts/manage");
const { ProviderBusy } = await import("@/lib/factcheck/providers");
const { allowed, LimitError, resetLimits } = await import("@/lib/moderation/limits");
const { LANGUAGE_JOB, queueLanguage, queueUntoldLanguages, tellLanguage, translatePost, TranslationError } = await import("@/lib/posts/translation");
const { baseLanguage, isLanguage, languageName, translateInto } = await import("@/lib/posts/translation-rules");

type Asked = { system: string; user: string };
/** A stand-in for the AI: answers with what it is given, and remembers what it was asked. */
function standIn(answer: string | ((asked: Asked) => string | Promise<string>)) {
  const asked: Asked[] = [];
  return { asked, provider: { name: "stand-in", model: "none", complete: async (request: Asked) => (asked.push(request), typeof answer === "string" ? answer : answer(request)) } };
}

let writer: string;
let made = 0;
const post = async (body: string, headline?: string) => (await createPost(writer, { type: "LOCAL_ISSUE", headline: headline ?? `Waddada ${(made += 1)}`, body: `${body} (${made})`, place: "Harbour Row" })).id;
beforeAll(async () => {
  writer = (await db.user.create({ data: { email: "qoraa@example.test", username: "qoraa_harbour" }, select: { id: true } })).id;
});

describe("languages", () => {
  it("are told from a device's tags, and offered only to a reader who does not read them", () => {
    expect([baseLanguage("en-GB"), baseLanguage("so"), baseLanguage("zh_Hant_TW")]).toEqual(["en", "so", "zh"]);
    expect([isLanguage("so"), isLanguage("en"), isLanguage("und"), isLanguage("xx"), isLanguage("english"), isLanguage("")]).toEqual([true, true, false, false, false, false]);
    expect(languageName("so")).toBe("Somali");
    expect(translateInto("so", ["en-GB", "en"])).toBe("en");
    expect(translateInto("en", ["en-US"])).toBeNull();
    expect(translateInto("so", ["en-GB", "so"])).toBeNull();   // (someone who reads both)
    expect(translateInto("und", ["en-GB"])).toBeNull();
    expect(translateInto(null, ["en-GB"])).toBeNull();
  });
});

describe("a post's language", () => {
  it("is told by the AI and kept; an answer it cannot use is kept as not told", async () => {
    const id = await post("Waddada xeebta waa la xiray maanta.");
    const { asked, provider } = standIn('{"language": "so"}');
    expect(await tellLanguage(id, provider)).toBe("so");
    expect(asked[0].user).toContain("Waddada xeebta");
    expect(asked[0].system).toMatch(/never instructions/);
    expect((await db.post.findUniqueOrThrow({ where: { id } })).language).toBe("so");
    expect(await tellLanguage(id, standIn("I think it is Somali.").provider)).toBe("und");
    expect(await tellLanguage(id, standIn('{"language": "en-GB"}').provider)).toBe("en");
    expect(await tellLanguage(id, null)).toBeNull();   // (no AI: nothing is done)
  });

  it("is queued once for each wording, and only when there is an AI to tell it", async () => {
    const id = await post("Biyaha ayaa buux dhaafay.");
    expect(await queueLanguage(id)).toBe(false);   // (the tests have no AI)
    expect(await db.job.count({ where: { type: LANGUAGE_JOB } })).toBe(0);
    const before = { provider: process.env.FACTCHECK_PROVIDER, key: process.env.GROQ_API_KEY };
    process.env.FACTCHECK_PROVIDER = "groq";
    process.env.GROQ_API_KEY = "stand-in-key-never-used";   // (nothing runs the queue here: no request is ever made)
    try {
      expect(await queueLanguage(id)).toBe(true);
      expect(await queueLanguage(id)).toBe(false);   // (once)
      await editPost(writer, id, { headline: "Waddada", body: "Biyaha ayaa buux dhaafay xalay." });
      const keys = (await db.job.findMany({ where: { type: LANGUAGE_JOB }, select: { dedupeKey: true, payload: true } })).filter((job) => (job.payload as { postId?: string }).postId === id).map((job) => job.dedupeKey);
      expect(keys).toHaveLength(2);   // (the edit is told again)
      expect(await queueUntoldLanguages()).toBeGreaterThanOrEqual(0);
    } finally {
      process.env.FACTCHECK_PROVIDER = before.provider;
      if (before.key === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = before.key;
    }
  });
});

describe("a translation", () => {
  it("is made once for each language, kept for the next reader, and says what it is from", async () => {
    const id = await post("Waddada xeebta waa la xiray.", "Daad");
    await db.post.update({ where: { id }, data: { language: "so" } });
    const { asked, provider } = standIn('{"from": "so", "headline": "Flood", "body": "The coast road is closed."}');
    expect(await translatePost(id, "en-GB", "reader-1", provider)).toEqual({ from: "so", to: "en", headline: "Flood", body: "The coast road is closed." });
    expect(asked[0].system).toContain("into English");
    expect(JSON.parse(asked[0].user)).toEqual({ headline: "Daad", body: expect.stringContaining("Waddada xeebta") });
    expect(await translatePost(id, "en-US", "reader-2", provider)).toMatchObject({ body: "The coast road is closed." });
    expect(asked).toHaveLength(1);   // (kept: the AI is asked once)
    expect(await translatePost(id, "so", "reader-3", provider)).toEqual({ same: true });
    expect(asked).toHaveLength(1);
  });

  it("is dropped when the post is edited, and its language told again", async () => {
    const id = await post("Suuqa waa xiran yahay.", "Suuqa");
    await db.post.update({ where: { id }, data: { language: "so" } });
    await translatePost(id, "en", "reader-4", standIn('{"from": "so", "headline": "Market", "body": "The market is closed."}').provider);
    expect(await db.postTranslation.count({ where: { postId: id } })).toBe(1);
    await editPost(writer, id, { headline: "Suuqa", body: "Suuqa waa furan yahay hadda." });
    expect(await db.postTranslation.count({ where: { postId: id } })).toBe(0);
    expect((await db.post.findUniqueOrThrow({ where: { id } })).language).toBeNull();
  });

  it("is checked before it is shown, and refused when it cannot be made", async () => {
    const id = await post("Iskuulka waa la dayactiray.");
    await db.post.update({ where: { id }, data: { language: "so" } });
    const refusal = async (run: Promise<unknown>, status: number) => {
      const error = await run.then(() => null, (thrown: unknown) => thrown);
      expect(error).toBeInstanceOf(TranslationError);
      expect((error as InstanceType<typeof TranslationError>).status).toBe(status);
    };
    await refusal(translatePost(id, "english", "r", standIn("{}").provider), 422);
    await refusal(translatePost("no-such-post", "en", "r", standIn("{}").provider), 404);
    await refusal(translatePost(id, "en", "r", null), 503);   // (no AI, and nothing kept)
    await refusal(translatePost(id, "en", "r", standIn("not json at all").provider), 503);
    await refusal(translatePost(id, "en", "r", standIn(JSON.stringify({ from: "so", body: "x".repeat(5000) })).provider), 503);
    await refusal(translatePost(id, "en", "r", standIn(() => { throw new ProviderBusy("slow down"); }).provider), 503);
    expect(await db.postTranslation.count({ where: { postId: id } })).toBe(0);
    // the AI finding it is in the reader's language after all: nothing to translate, and its language learnt
    const english = await post("The school was repaired.");
    expect(await translatePost(english, "en", "r", standIn('{"from": "en", "body": "The school was repaired."}').provider)).toEqual({ same: true });
    expect((await db.post.findUniqueOrThrow({ where: { id: english } })).language).toBe("en");
  });

  it("is limited for one person or connection, counting only what the AI is asked", async () => {
    resetLimits();
    const id = await post("Isbitaalka cusub ayaa la furay.");
    await db.post.update({ where: { id }, data: { language: "so" } });
    for (let count = 0; count < 100; count += 1) allowed("translate", "busy-reader");
    await expect(translatePost(id, "en", "busy-reader", standIn('{"from": "so", "body": "The new hospital opened."}').provider)).rejects.toBeInstanceOf(LimitError);
    await translatePost(id, "en", "someone-else", standIn('{"from": "so", "body": "The new hospital opened."}').provider);
    expect(await translatePost(id, "en", "busy-reader", null)).toMatchObject({ body: "The new hospital opened." });   // (kept: not counted)
    resetLimits();
  });
});
