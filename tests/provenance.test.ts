// Content Credentials (C2PA). What a file's own credentials say must be read and checked before the file is rewritten:
// a genuine one recognised, a tampered one caught, nothing about a person kept. And the copy Prosophic publishes must
// carry Prosophic's own, valid, saying what was done to it. Real files signed here with certificates made here (one
// stands in for a camera maker), the real library, a real (temporary) database and storage folder.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Builder, Context, LocalSigner, Reader } from "@contentauth/c2pa-node";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { makeSigningCertificate, type SigningCertificate } from "../scripts/lib/c2pa-cert";
import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = mkdtempSync(path.join(tmpdir(), "prosophic-provenance-storage-"));
delete process.env.C2PA_SIGN_CERT;
delete process.env.C2PA_SIGN_KEY;
delete process.env.C2PA_TRUST_ANCHORS;
const { db } = await import("@/lib/db");
const { describeProvenance, publishedManifest, readProvenance, signPublished, signingConfigured, summarise } = await import("@/lib/media/provenance");
const { blurQueuedVideo, saveUpload } = await import("@/lib/media/upload");
const { getStorage } = await import("@/lib/storage");

const CAPTURE = "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture";
const AI = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
const QUIET = { verifyAfterSign: false, verifyTrust: false, ocspFetch: false, remoteManifestFetch: false };

let camera: SigningCertificate;
let site: SigningCertificate;
let stranger: SigningCertificate;
let reporter: string;
let work: string;
beforeAll(async () => {
  [camera, site, stranger] = await Promise.all([makeSigningCertificate("ExampleCam"), makeSigningCertificate("Prosophic Test"), makeSigningCertificate("Someone Else")]);
  reporter = (await db.user.create({ data: { email: "reporter@example.test", username: "field_reporter" }, select: { id: true } })).id;
  work = await mkdtemp(path.join(tmpdir(), "prosophic-provenance-test-"));
});
afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

const signing = () => ({ C2PA_SIGN_CERT: site.chain, C2PA_SIGN_KEY: site.key });

async function photo(format: "jpeg" | "png" | "webp" = "jpeg"): Promise<Buffer> {
  const image = sharp({ create: { width: 96, height: 64, channels: 3, background: { r: 40, g: 110, b: 80 } } }).withExif({
    IFD0: { Make: "ExampleCam", Model: "Field 7", Artist: "A Named Person" },
    IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "0/1 7/1 30/1" },
  });
  return format === "jpeg" ? image.jpeg().toBuffer() : format === "png" ? image.png().toBuffer() : image.webp().toBuffer();
}

/** The file as a camera (or an AI tool) that supports the standard would write it: signed, with a person's name in it. */
async function signedAtSource(file: Buffer, mimeType: string, options: { source?: string; by?: SigningCertificate; made?: string } = {}): Promise<Buffer> {
  const context = new Context({ verify: QUIET, builder: { generateC2paArchive: true, thumbnail: { enabled: false } } });
  const builder = await Builder.withJsonAsync(
    {
      title: "IMG_0412 by A Named Person",
      claim_generator_info: [{ name: options.made ?? "ExampleCam Field 7", version: "2.1" }],
      assertions: [{ label: "stds.schema-org.CreativeWork", data: { "@context": "https://schema.org", "@type": "CreativeWork", author: [{ "@type": "Person", name: "A Named Person" }] } }],
    } as unknown as Parameters<typeof Builder.withJsonAsync>[0],
    context,
  );
  builder.setIntent({ create: (options.source ?? CAPTURE) as typeof CAPTURE });
  const by = options.by ?? camera;
  const out: { buffer: Buffer | null } = { buffer: null };
  builder.sign(LocalSigner.newSigner(Buffer.from(by.chain), Buffer.from(by.key), "es256"), { buffer: file, mimeType }, out);
  return out.buffer!;
}

/** Everything a published file's credentials hold, as the library reads them. */
async function credentialsOf(file: Buffer, mimeType: string) {
  const reader = await Reader.fromAsset({ buffer: file, mimeType }, new Context({ verify: QUIET }));
  if (!reader) return null;
  const store = reader.json() as { validation_state?: string; manifests?: Record<string, unknown> };
  const active = reader.getActive() as { claim_generator_info?: { name?: string }[]; signature_info?: { issuer?: string }; assertions?: { label: string; data: Record<string, unknown> }[] };
  return { state: store.validation_state, manifests: Object.keys(store.manifests ?? {}).length, active, text: JSON.stringify(store) };
}

const actionsOf = (credentials: NonNullable<Awaited<ReturnType<typeof credentialsOf>>>) =>
  (credentials.active.assertions ?? []).filter((assertion) => assertion.label.startsWith("c2pa.actions")).flatMap((assertion) => (assertion.data.actions as { action: string }[]).map((action) => action.action));

describe("reading a file's own credentials", () => {
  it("finds none in an ordinary photo, a PDF or a file that is not one", async () => {
    expect(await readProvenance(await photo(), "image/jpeg")).toBeNull();
    expect(await readProvenance(await photo("png"), "image/png")).toBeNull();
    expect(await readProvenance(Buffer.from("%PDF-1.4 not really"), "application/pdf")).toBeNull();
    expect(await readProvenance(Buffer.from("nothing at all, of any kind"), "image/jpeg")).toBeNull();
  });

  it("recognises a photo signed by the camera that took it", async () => {
    for (const [format, mimeType] of [["jpeg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"]] as const) {
      const read = await readProvenance(await signedAtSource(await photo(format), mimeType), mimeType);
      expect(read, format).toMatchObject({ state: "valid", signer: "ExampleCam", generator: "ExampleCam Field 7 2.1", source: "capture" });
      expect(read!.actions, format).toContain("created");
    }
  });

  it("keeps nothing about a person: no name, no title, nothing but what made the file and who signed it", async () => {
    const read = await readProvenance(await signedAtSource(await photo(), "image/jpeg"), "image/jpeg");
    expect(Object.keys(read!).sort()).toEqual(["actions", "generator", "signedAt", "signer", "source", "state"]);
    expect(JSON.stringify(read)).not.toMatch(/Named Person|IMG_0412/);
  });

  it("catches a file changed after it was signed", async () => {
    const signed = await signedAtSource(await photo(), "image/jpeg");
    const changed = Buffer.from(signed);
    changed[changed.length - 40] ^= 0xff;   // one byte of the picture
    expect((await readProvenance(signed, "image/jpeg"))!.state).toBe("valid");
    const read = await readProvenance(changed, "image/jpeg");
    expect(read!.state).toBe("invalid");
    expect(describeProvenance(read!)).toMatchObject({ tone: "bad", headline: "Its Content Credentials do not hold" });
  });

  it("says a signer is recognised only when the site was given that signer's authority", async () => {
    const signed = await signedAtSource(await photo(), "image/jpeg");
    expect((await readProvenance(signed, "image/jpeg", { C2PA_TRUST_ANCHORS: camera.authority }))!.state).toBe("trusted");
    expect((await readProvenance(signed, "image/jpeg", { C2PA_TRUST_ANCHORS: stranger.authority }))!.state).not.toBe("trusted");
    expect((await readProvenance(signed, "image/jpeg", {}))!.state).toBe("valid");
  });

  it("recognises a picture whose own credentials say it was made by AI", async () => {
    const read = await readProvenance(await signedAtSource(await photo("png"), "image/png", { source: AI, by: stranger, made: "Example Image Maker" }), "image/png");
    expect(read).toMatchObject({ state: "valid", source: "ai", generator: "Example Image Maker 2.1" });
    const said = describeProvenance(read!);
    expect(said.tone).toBe("warn");
    expect(said.headline).toBe("Its own Content Credentials say it was made with AI");
  });
});

describe("what is said about them", () => {
  it("puts a capture plainly, and never calls an unchecked signer recognised", () => {
    const said = describeProvenance({ state: "valid", signer: "ExampleCam", generator: "ExampleCam Field 7", source: "capture", actions: ["created"], signedAt: null });
    expect(said).toMatchObject({ tone: "good", headline: "Content Credentials: captured with ExampleCam Field 7" });
    expect(said.detail).toContain("Signed by ExampleCam");
    expect(said.detail).toContain("has not been checked against a list");
    expect(said.detail).not.toContain("edits");
    const trusted = describeProvenance({ state: "trusted", signer: "ExampleCam", generator: null, source: "capture", actions: ["created", "cropped"], signedAt: null });
    expect(trusted.detail).toContain("a signer Prosophic recognises");
    expect(trusted.detail).toContain("Its history records edits");
  });

  it("reads only the first maker and the action names from a manifest, whatever else is in it", () => {
    const read = summarise(
      {
        claim_generator_info: [{ name: "  Editor  ", version: 7 }, { name: "ignored" }],
        signature_info: { issuer: "Example Software Ltd", time: "2031-05-04T10:11:12+00:00" },
        assertions: [
          { label: "c2pa.actions.v2", data: { actions: [{ action: "c2pa.opened" }, { action: "c2pa.cropped", parameters: { secret: "A Named Person" } }, { action: 12 }, { action: "c2pa.cropped" }] } },
          { label: "stds.exif", data: { "exif:GPSLatitude": "51,30N" } },
          { label: "c2pa.actions", data: "not a list" },
        ],
      },
      "valid",
    );
    expect(read).toEqual({ state: "valid", signer: "Example Software Ltd", generator: "Editor", source: null, actions: ["opened", "cropped"], signedAt: "2031-05-04T10:11:12.000Z" });
  });
});

describe("signing what Prosophic publishes", () => {
  it("is off until the site has a certificate and its key", async () => {
    expect(signingConfigured({})).toBe(false);
    expect(signingConfigured({ C2PA_SIGN_CERT: "x" })).toBe(false);
    expect(signingConfigured(signing())).toBe(true);
    const file = await photo();
    const unsigned = await signPublished(file, "image/jpeg", { rewritten: "re-encoded", facesBlurred: false, original: null }, {});
    expect(unsigned.signed).toBe(false);
    expect(unsigned.data.equals(file)).toBe(true);
  });

  it("publishes the file unsigned, not at all broken, when the certificate is wrong or the kind cannot carry credentials", async () => {
    const file = await photo();
    for (const env of [{ C2PA_SIGN_CERT: "-----BEGIN CERTIFICATE-----\nnonsense\n-----END CERTIFICATE-----", C2PA_SIGN_KEY: site.key }, { C2PA_SIGN_CERT: path.join(work, "missing.pem"), C2PA_SIGN_KEY: site.key }]) {
      const result = await signPublished(file, "image/jpeg", { rewritten: "re-encoded", facesBlurred: false, original: null }, env);
      expect(result.signed).toBe(false);
      expect(result.data.equals(file)).toBe(true);
    }
    const webm = await signPublished(Buffer.from("not signed"), "video/webm", { rewritten: "repackaged", facesBlurred: false, original: null }, signing());
    expect(webm.signed).toBe(false);
  });

  it("says what was done: metadata removed, faces blurred only when they were, published", () => {
    const names = (facts: Parameters<typeof publishedManifest>[0]) =>
      ((publishedManifest(facts).assertions as { label: string; data: { actions?: { action: string }[] } }[])[0].data.actions ?? []).map((action) => action.action);
    expect(names({ rewritten: "re-encoded", facesBlurred: false, original: null })).toEqual(["c2pa.transcoded", "c2pa.edited.metadata", "c2pa.published"]);
    expect(names({ rewritten: "repackaged", facesBlurred: true, original: null })).toEqual(["c2pa.repackaged", "c2pa.edited.metadata", "c2pa.edited", "c2pa.published"]);
    // a picture edited before it was posted says what was done to it (lib/media/picture-edits.ts)
    expect(names({ rewritten: "re-encoded", facesBlurred: false, edits: ["text", "drawing", "filter"], original: null })).toEqual(["c2pa.transcoded", "c2pa.edited.metadata", "c2pa.filtered", "c2pa.drawing", "c2pa.edited", "c2pa.published"]);
  });

  it("signs every kind of picture it can, and the signature holds", async () => {
    for (const [format, mimeType] of [["jpeg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"]] as const) {
      const file = await photo(format);
      const result = await signPublished(file, mimeType, { rewritten: "re-encoded", facesBlurred: false, original: null }, signing());
      expect(result.signed, format).toBe(true);
      expect(result.data.length - file.length, `${format}: what signing adds`).toBeLessThan(24_000);
      const credentials = await credentialsOf(result.data, mimeType);
      expect(credentials!.state, format).toBe("Valid");
      expect(credentials!.active.signature_info?.issuer, format).toBe("Prosophic Test");
      expect((await sharp(result.data).metadata()).width, `${format} still opens`).toBe(96);
    }
  });
});

describe("an upload", () => {
  it("records what the camera's credentials said, then publishes a copy with Prosophic's own and none of the original's", async () => {
    process.env.C2PA_SIGN_CERT = site.chain;
    process.env.C2PA_SIGN_KEY = site.key;
    try {
      const original = await signedAtSource(await photo(), "image/jpeg");
      expect(original.includes(Buffer.from("A Named Person"))).toBe(true);
      const saved = await saveUpload(reporter, original);
      const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
      expect(row.provenance).toMatchObject({ state: "valid", signer: "ExampleCam", source: "capture" });
      expect([row.signedBySite, row.metadataStripped]).toEqual([true, true]);

      const stored = (await getStorage().get(row.storageKey))!;
      expect(row.bytes).toBe(stored.length);   // the size and the fingerprint are of the file as published, signature and all
      const { createHash } = await import("node:crypto");
      expect(row.sha256).toBe(createHash("sha256").update(stored).digest("hex"));

      // nothing of the person: not in the picture's metadata, not in the credentials
      for (const leaked of ["A Named Person", "IMG_0412", "GPS", "schema-org"]) expect(stored.includes(Buffer.from(leaked)), leaked).toBe(false);
      expect((await sharp(stored).metadata()).exif).toBeUndefined();

      const credentials = (await credentialsOf(stored, "image/jpeg"))!;
      expect(credentials.state).toBe("Valid");
      expect(credentials.active.claim_generator_info?.[0].name).toBe("Prosophic");
      expect(credentials.active.signature_info?.issuer).toBe("Prosophic Test");
      expect(actionsOf(credentials)).toEqual(expect.arrayContaining(["c2pa.edited.metadata", "c2pa.published"]));
      expect(actionsOf(credentials)).not.toContain("c2pa.edited");
      const source = credentials.active.assertions!.find((assertion) => assertion.label === "com.prosophic.source")!;
      expect(source.data).toMatchObject({ credentials: "valid", signer: "ExampleCam", source: "capture" });
      expect(credentials.text).not.toMatch(/Named Person|IMG_0412/);

      // and Prosophic's own signature is what a later reader finds on the published copy
      expect(await readProvenance(stored, "image/jpeg")).toMatchObject({ state: "valid", signer: "Prosophic Test", generator: "Prosophic 1" });
    } finally {
      delete process.env.C2PA_SIGN_CERT;
      delete process.env.C2PA_SIGN_KEY;
    }
  });

  it("with no credentials of its own is recorded as having none, and says so in what Prosophic signs", async () => {
    process.env.C2PA_SIGN_CERT = site.chain;
    process.env.C2PA_SIGN_KEY = site.key;
    try {
      const saved = await saveUpload(reporter, await photo("png"), { faceBlurApplied: true });
      const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
      expect([row.provenance, row.signedBySite]).toEqual([null, true]);
      const credentials = (await credentialsOf((await getStorage().get(row.storageKey))!, "image/png"))!;
      expect(credentials.active.assertions!.find((assertion) => assertion.label === "com.prosophic.source")!.data).toEqual({ credentials: "none" });
      expect(actionsOf(credentials)).toContain("c2pa.edited");   // faces blurred by the reporter
    } finally {
      delete process.env.C2PA_SIGN_CERT;
      delete process.env.C2PA_SIGN_KEY;
    }
  });

  it("is stored unsigned, exactly as before, on a site with no certificate", async () => {
    const saved = await saveUpload(reporter, await signedAtSource(await photo(), "image/jpeg"));
    const row = await db.mediaAsset.findUniqueOrThrow({ where: { id: saved.id } });
    expect(row.signedBySite).toBe(false);
    expect(row.provenance).toMatchObject({ state: "valid", signer: "ExampleCam" });   // still read and recorded
    const stored = (await getStorage().get(row.storageKey))!;
    expect(await credentialsOf(stored, "image/jpeg")).toBeNull();   // the original's are gone with its metadata
    expect(stored.includes(Buffer.from("A Named Person"))).toBe(false);
  });

  it("of a video is signed too, and one waiting for its faces to be blurred is signed only once they are", async () => {
    const file = path.join(work, "clip.mp4");
    const made = spawnSync(ffmpegPath as string, [
      "-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc=s=160x120:d=1:r=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=1",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-metadata", "artist=A Named Person", file,
    ]);
    expect(made.status, made.stderr?.toString().slice(-400)).toBe(0);
    const original = await signedAtSource(await readFile(file), "video/mp4");
    expect((await readProvenance(original, "video/mp4"))!.state).toBe("valid");

    process.env.C2PA_SIGN_CERT = site.chain;
    process.env.C2PA_SIGN_KEY = site.key;
    try {
      const plain = await saveUpload(reporter, original);
      const plainRow = await db.mediaAsset.findUniqueOrThrow({ where: { id: plain.id } });
      expect([plainRow.signedBySite, plainRow.mimeType]).toEqual([true, "video/mp4"]);
      const plainStored = (await getStorage().get(plainRow.storageKey))!;
      const plainCredentials = (await credentialsOf(plainStored, "video/mp4"))!;
      expect([plainCredentials.state, plainCredentials.active.signature_info?.issuer]).toEqual(["Valid", "Prosophic Test"]);
      expect(actionsOf(plainCredentials)).toEqual(expect.arrayContaining(["c2pa.repackaged", "c2pa.published"]));
      expect(plainStored.includes(Buffer.from("A Named Person"))).toBe(false);

      const areas = [{ x: 0.25, y: 0.25, width: 0.5, height: 0.5 }];
      const waiting = await saveUpload(reporter, original, { blurBoxes: areas });
      const waitingRow = await db.mediaAsset.findUniqueOrThrow({ where: { id: waiting.id } });
      expect([waitingRow.status, waitingRow.signedBySite]).toEqual(["PROCESSING", false]);   // not what will be published
      expect(waitingRow.provenance).toMatchObject({ state: "valid", signer: "ExampleCam" });

      await blurQueuedVideo(waiting.id, areas);
      const done = await db.mediaAsset.findUniqueOrThrow({ where: { id: waiting.id } });
      expect([done.status, done.signedBySite, done.faceBlurApplied]).toEqual(["READY", true, true]);
      const blurred = (await getStorage().get(done.storageKey))!;
      expect(done.bytes).toBe(blurred.length);
      const credentials = (await credentialsOf(blurred, "video/mp4"))!;
      expect(credentials.state).toBe("Valid");
      expect(actionsOf(credentials)).toEqual(expect.arrayContaining(["c2pa.transcoded", "c2pa.edited", "c2pa.published"]));
      expect(credentials.active.assertions!.find((assertion) => assertion.label === "com.prosophic.source")!.data).toMatchObject({ credentials: "valid", signer: "ExampleCam" });
    } finally {
      delete process.env.C2PA_SIGN_CERT;
      delete process.env.C2PA_SIGN_KEY;
    }
  }, 90_000);
});
