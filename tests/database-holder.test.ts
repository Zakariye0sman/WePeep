// Who holds the database, read from its address (lib/site/database-holder.ts), which the Privacy Policy follows. What
// must hold: Supabase's addresses, pooled or direct, are Supabase's, with the region and country the pooler names;
// anything else (this computer, a made-up host, an address that is not one) is nobody's but the site's.
import { describe, expect, it } from "vitest";

import { databaseHolder } from "@/lib/site/database-holder";

describe("who holds the database", () => {
  it("is Supabase for its pooler, with the region's country", () => {
    expect(databaseHolder("postgresql://postgres.abcdefgh:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres")).toEqual({ company: "Supabase", region: "us-east-1", country: "the United States" });
    expect(databaseHolder("postgresql://postgres.abcdefgh:pw@aws-1-eu-west-2.pooler.supabase.com:5432/postgres")?.country).toBe("the United Kingdom");
  });

  it("is Supabase for its direct address too, though that does not say where", () => {
    expect(databaseHolder("postgresql://postgres:pw@db.abcdefgh.supabase.co:5432/postgres")).toEqual({ company: "Supabase", region: null, country: null });
  });

  it("is nobody else's for this computer's, or anything that only looks like Supabase's", () => {
    expect(databaseHolder("postgresql://postgres:postgres@127.0.0.1:54329/prosophic_live")).toBeNull();
    expect(databaseHolder("postgresql://x@notsupabase.com/db")).toBeNull();
    expect(databaseHolder("postgresql://x@supabase.com.example.test/db")).toBeNull();
    expect(databaseHolder("not an address")).toBeNull();
    expect(databaseHolder("")).toBeNull();
  });
});
