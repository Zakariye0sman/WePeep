// A website proved to be an account's own (lib/accounts/domain.ts; the owner's list, 5 November 2026: "Outlets
// verified by website domain"): the record to add is the account's own and stays the same; the website is proved only
// when the record is found on it exactly, at _wepeop.<its name>; and a link to another website takes the proof away.
// DNS is never asked here: each test gives its own answers. Against a real (temporary) database; the sites are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { DomainError, domainProved, domainRecord, keepProofFor, proveDomain, recordName } = await import("@/lib/accounts/domain");

let made = 0;
const outlet = async (website: string | null) =>
  (await db.user.create({ data: { email: `desk-${(made += 1)}@example.test`, username: `desk_${made}`, website }, select: { id: true } })).id;
/** DNS that answers only for `name`, with these records. */
const dns = (name: string, records: string[][]) => async (asked: string) => (asked === name ? records : Promise.reject(Object.assign(new Error("not found"), { code: "ENOTFOUND" })));
const shown = async (id: string) => domainProved(await db.user.findUniqueOrThrow({ where: { id }, select: { website: true, domainVerified: true } }));

describe("proving a website", () => {
  it("names the record's place without www, and gives each account one record that stays the same", async () => {
    expect(recordName("https://www.kelso-gazette.example/news")).toBe("_wepeop.kelso-gazette.example");
    const id = await outlet("https://kelso-gazette.example");
    const record = await domainRecord(id);
    expect(record).toMatch(/^wepeop-verify=[A-Za-z0-9_-]{16}$/);
    expect(await domainRecord(id)).toBe(record);
  });

  it("is proved only when the record is found there, as it was given (DNS may split it in two)", async () => {
    const id = await outlet("https://www.kelso-gazette.example");
    await expect(proveDomain(id, dns("_wepeop.kelso-gazette.example", []))).rejects.toThrow(DomainError);
    const record = await domainRecord(id);
    await expect(proveDomain(id, dns("_wepeop.kelso-gazette.example", [["wepeop-verify=someone-else"]]))).rejects.toThrow("not on kelso-gazette.example yet");
    await expect(proveDomain(id, dns("kelso-gazette.example", [[record]]))).rejects.toThrow(DomainError);   // (not at its own name)
    expect(await shown(id)).toBe(false);
    expect(await proveDomain(id, dns("_wepeop.kelso-gazette.example", [["v=spf1 -all"], [record.slice(0, 10), record.slice(10)]]))).toBe("kelso-gazette.example");
    expect(await shown(id)).toBe(true);
  });

  it("asks for a website and a record first", async () => {
    await expect(proveDomain(await outlet(null), dns("x", []))).rejects.toThrow("Add your website's link");
    await expect(proveDomain(await outlet("https://mill-road.example"), dns("x", []))).rejects.toThrow("Get the record");
  });

  it("stops being proved when the profile's link is to another website, and not when it is still to it", async () => {
    const id = await outlet("https://kelso-gazette.example");
    await proveDomain(id, dns("_wepeop.kelso-gazette.example", [[await domainRecord(id)]]));
    await db.user.update({ where: { id }, data: { website: "https://www.kelso-gazette.example/about" } });
    await keepProofFor(id, "https://www.kelso-gazette.example/about");
    expect(await shown(id)).toBe(true);
    await db.user.update({ where: { id }, data: { website: "https://other-paper.example" } });
    await keepProofFor(id, "https://other-paper.example");
    expect(await shown(id)).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id }, select: { domainVerified: true } })).domainVerified).toBeNull();
  });
});
