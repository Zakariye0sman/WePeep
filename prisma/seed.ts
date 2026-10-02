// Made-up data FOR DEVELOPERS AND TESTS ONLY: `npm run db:seed`, and `npm run db:unseed` to take it out again.
//
// The site itself shows real information and real pictures only. This data must never be loaded into a database that
// people visit: it refuses to load in production, and it is not part of setting the site up.
//
// EVERYTHING HERE IS INVENTED. The towns (Ashby Vale, Holloway, Port Merrin), the people, the outlets and the events do
// not exist; every web address ends in ".example", which can never be a real site. Nothing describes a real person,
// place or event.
//
// The data is made the way a person would make it: posts go through the same code as the composer, evidence through
// the same code as the "add evidence" form, flags through the moderation code. The analyses are hand-written examples
// (they are stored as provider "seed", and the page says so instead of claiming an AI wrote them), but they pass
// through the real pipeline, which checks them against the evidence like any other.
//
// Between them the claims below show every badge: Unsupported, Supported, Corroborated, Disputed, Contradicted -- and
// "insufficient evidence", a badge the analysis lowered, sources that share an owner, a wire story repeated by two
// outlets, an opinion piece that does not count, footage from one post cited as evidence in another, a challenge, a
// removed post, and flags on a Breakdown (open, upheld, not upheld).
import { pathToFileURL } from "node:url";

import sharp from "sharp";

const SEED_DOMAIN = "seed.prosophic.example";
const SEED_PLACES = ["ashby-vale", "marlow-road", "holloway", "port-merrin"];
const SEED_TOPICS = ["public-transport", "local-news"];
const SEED_GROUPS = ["Northfield Media", "Coastal Wire ferry report"];

type Answer = {
  rating: string;
  confidence: "LOW" | "MEDIUM" | "HIGH";
  reasoning: string;
  /** ref -> [what it shows, what it does not show] */
  evidence: Record<string, [string, string]>;
  earliest: string | null;
  origin: string;
  loadedness: number;
  leans?: string;
  framing: string;
  phrases?: [string, string][];
  oneSided?: boolean;
  change: string[];
};

const answerJson = (answer: Answer) =>
  JSON.stringify({
    rating: answer.rating,
    confidence: answer.confidence,
    reasoning: answer.reasoning,
    evidence: Object.entries(answer.evidence).map(([id, [proves, doesNotProve]]) => ({ id, proves, doesNotProve })),
    origin: { earliestEvidenceId: answer.earliest, account: answer.origin },
    framing: { loadedness: answer.loadedness, leansToward: answer.leans ?? "", reasoning: answer.framing, phrases: (answer.phrases ?? []).map(([text, why]) => ({ text, why })), oneSidedSourcing: answer.oneSided ?? false },
    whatWouldChange: answer.change,
  });

/** What the invented pages "say", for the analysis to have been given something to read. */
const PAGES: Record<string, string> = {
  "https://council.ashbyvale.example/notices/2026-114": "Notice 114. Marlow Road bridge is closed to all vehicles and pedestrians from 06:00 on Thursday until further notice, on the advice of the structures team.",
  "https://valegazette.example/news/marlow-road-bridge-closed": "Marlow Road bridge was shut at six this morning. Barriers are in place at both ends and a diversion is signed via Cutler Lane, the council confirmed.",
  "https://council.holloway.example/minutes/2026-09-24": "Minute 88. The committee RESOLVED, by 7 votes to 4, to close the Tanner Street branch library with effect from 31 January.",
  "https://northfield-herald.example/holloway/library-vote": "Councillors voted on 24 September to close Tanner Street library. The vote was seven to four.",
  "https://northfield-echo.example/news/tanner-street-library": "Tanner Street library will close after a council vote on 24 September.",
  "https://council.holloway.example/budget/2027/paper-6": "Paper 6: Libraries. Closing the Tanner Street branch is projected to save £210,000 per year in staffing and premises costs.",
  "https://hollowaystaffunion.example/briefings/tanner-street-costs": "Our analysis of Paper 6: once redundancy payments and the lease break fee are included, the net saving in the first three years averages £95,000 a year.",
  "https://hollowaypost.example/news/library-staff-react": "Library staff said they were saddened by the decision. A petition against the closure has 2,300 signatures.",
  "https://thebranchline.example/holloway-library": "The closure of Tanner Street follows years of falling opening hours. Staff are being offered posts at other branches.",
  "https://merrinmercury.example/news/ferry-suspended": "(Coastal Wire) The Port Merrin harbour ferry will not run for seven days from Monday, the operator said.",
  "https://quaysidenews.example/ferry-week-off": "The harbour ferry is suspended for a week from Monday, the operator has said. (Coastal Wire)",
  "https://merrinmercury.example/opinion/ferry-neglect": "OPINION: Anyone who uses the ferry knows that engine has been failing for years. This is what neglect looks like.",
  "https://transport.ashbyvale.example/data/bus-boardings-2026": "Boardings, all routes. Trial period (Mar-Aug): 1,412,000. Same period previous year: 1,078,000. Change: +31%.",
  "https://ashbyvale-university.example/research/free-fare-trial": "We find a 31% increase in boardings over the trial period relative to the previous year, concentrated on routes serving the hospital and the college.",
  "https://council.ashbyvale.example/accounts/2026/transport": "Free-fare trial: fare revenue forgone £640,000; additional vehicle hours £118,000. Funded from the transport reserve.",
  "https://ashbyvale-audit.example/reports/free-fare-trial": "The trial cost the council £758,000 in the six months examined. No external grant was received.",
};

async function picture(label: string): Promise<Buffer> {
  // a drawn placeholder, plainly labelled: demo data has no real photographs
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
    <rect width="1200" height="800" fill="#9db4c0"/>
    <rect y="520" width="1200" height="280" fill="#5c6b73"/>
    <rect x="0" y="470" width="1200" height="60" fill="#3a4750"/>
    <path d="M100 470 Q600 250 1100 470" fill="none" stroke="#253237" stroke-width="18"/>
    <g fill="#e36414"><rect x="380" y="430" width="120" height="50"/><rect x="540" y="430" width="120" height="50"/><rect x="700" y="430" width="120" height="50"/></g>
    <g fill="#fff"><rect x="400" y="445" width="80" height="12"/><rect x="560" y="445" width="80" height="12"/><rect x="720" y="445" width="80" height="12"/></g>
    <text x="600" y="700" font-family="sans-serif" font-size="44" text-anchor="middle" fill="#ffffff">${label}</text>
    <text x="600" y="750" font-family="sans-serif" font-size="28" text-anchor="middle" fill="#e0e0e0">Illustration: demo data, not a photograph</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

/** Adds the demo data to the database in DATABASE_URL. Returns false (and changes nothing) if it is already there. */
export async function seedDemoData(log: (line: string) => void = console.log): Promise<boolean> {
  if (process.env.NODE_ENV === "production") {
    log("This is made-up data for developers. It is not loaded into a live site.");
    return false;
  }
  const { db } = await import("@/lib/db");
  const { createPost } = await import("@/lib/posts/create");
  const { attachEvidence } = await import("@/lib/claims/attach");
  const { factCheckClaim } = await import("@/lib/factcheck/pipeline");
  const { NotFetchable } = await import("@/lib/factcheck/retrieve");
  const { saveUpload } = await import("@/lib/media/upload");
  const { raiseFlag, resolveFlag } = await import("@/lib/moderation");
  const { toggleFollow, toggleHelpful, toggleLike } = await import("@/lib/votes");

  if (await db.user.count({ where: { email: { endsWith: `@${SEED_DOMAIN}` } } })) {
    log("The demo data is already here. Nothing was changed.");
    return false;
  }

  // ---------------------------------------------------------------- people (pseudonyms are normal here)
  const person = (username: string, displayName: string | null, bio: string, role: "USER" | "MODERATOR" = "USER") =>
    db.user.create({ data: { email: `${username}@${SEED_DOMAIN}`, emailVerified: new Date(), username, displayName, bio, role }, select: { id: true } });
  const mara = (await person("mara_k", "Mara K.", "Ashby Vale. I walk to work over the Marlow Road bridge.")).id;
  const tobias = (await person("tobias_reed", "Tobias Reed", "Port Merrin and Ashby Vale. Mostly photos.")).id;
  const nurse = (await person("nightshift_nurse", null, "Port Merrin. Writing under a pseudonym.")).id;
  const lin = (await person("lin_w", "Lin W.", "Transport and council budgets.")).id;
  const watch = (await person("council_watch", "Council Watch", "Reading Holloway's committee papers so you do not have to.")).id;
  const deals = (await person("bargain_deals_77", null, "")).id;
  const moderator = { id: (await person("desk_mod", "Moderation desk", "Moderator. Decisions and reasons are on the public record.", "MODERATOR")).id, role: "MODERATOR" };

  // ---------------------------------------------------------------- places, topics, sources
  const ashby = await db.location.create({ data: { slug: "ashby-vale", name: "Ashby Vale", region: "Wold County" } });
  await db.location.create({ data: { slug: "marlow-road", name: "Marlow Road", region: "Wold County", parentId: ashby.id } });
  const holloway = await db.location.create({ data: { slug: "holloway", name: "Holloway", region: "Wold County" } });
  const merrin = await db.location.create({ data: { slug: "port-merrin", name: "Port Merrin", region: "Merrin Coast" } });
  await db.user.update({ where: { id: mara }, data: { homeLocationId: ashby.id } });
  await db.user.update({ where: { id: watch }, data: { homeLocationId: holloway.id } });
  await db.user.update({ where: { id: nurse }, data: { homeLocationId: merrin.id } });

  const transport = await db.topic.create({ data: { slug: "public-transport", name: "Public transport", description: "Buses, ferries, fares and who pays for them." } });
  await db.topic.create({ data: { slug: "local-news", name: "Local news", description: "How towns find out what is happening in them." } });

  // Sources that must count as one: two outlets with one owner, and two outlets repeating one wire story.
  const northfield = await db.sourceGroup.create({ data: { name: "Northfield Media", kind: "OWNER", note: "The Herald and the Echo have the same owner." } });
  const wire = await db.sourceGroup.create({ data: { name: "Coastal Wire ferry report", kind: "ORIGIN", note: "Both outlets printed the same Coastal Wire story." } });
  const source = (domain: string, name: string, kind: "NEWS_OUTLET" | "OFFICIAL_BODY" | "ACADEMIC" | "OTHER", groupId?: string) => db.source.create({ data: { domain, name, kind, groupId } });
  await Promise.all([
    source("council.ashbyvale.example", "Ashby Vale Council", "OFFICIAL_BODY"),
    source("transport.ashbyvale.example", "Ashby Vale Transport Authority", "OFFICIAL_BODY"),
    source("ashbyvale-audit.example", "Ashby Vale Audit Office", "OFFICIAL_BODY"),
    source("ashbyvale-university.example", "Ashby Vale University", "ACADEMIC"),
    source("valegazette.example", "Vale Gazette", "NEWS_OUTLET"),
    source("council.holloway.example", "Holloway Council", "OFFICIAL_BODY"),
    source("northfield-herald.example", "Northfield Herald", "NEWS_OUTLET", northfield.id),
    source("northfield-echo.example", "Northfield Echo", "NEWS_OUTLET", northfield.id),
    source("hollowaystaffunion.example", "Holloway Council Staff Union", "OTHER"),
    source("hollowaypost.example", "Holloway Post", "NEWS_OUTLET"),
    source("thebranchline.example", "The Branch Line", "NEWS_OUTLET"),
    source("merrinmercury.example", "Merrin Mercury", "NEWS_OUTLET", wire.id),
    source("quaysidenews.example", "Quayside News", "NEWS_OUTLET", wire.id),
  ]);

  // ---------------------------------------------------------------- helpers
  const link = (type: string, url: string, title: string, note?: string) => ({ type, url, title, note });
  /** The sentences of `body` that are claims, with their evidence: each found where it sits in the text. */
  const claims = (body: string, marked: [string, unknown[]][]) =>
    marked.map(([sentence, evidence]) => {
      const start = body.indexOf(sentence);
      if (start < 0) throw new Error(`seed: the sentence is not in the text: ${sentence}`);
      return { start, end: start + sentence.length, evidence };
    });
  const claimIds = async (postId: string) => (await db.claim.findMany({ where: { postId }, orderBy: { position: "asc" }, select: { id: true } })).map((claim) => claim.id);
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const backdate = (postId: string, posted: number, happened?: number) => db.post.update({ where: { id: postId }, data: { createdAt: hoursAgo(posted), eventAt: happened === undefined ? undefined : hoursAgo(happened) } });
  const readPage = async (url: string) => {
    if (!(url in PAGES)) throw new NotFetchable("could not be reached");
    return { title: null, text: PAGES[url] };
  };
  const analyse = async (claimId: string, answer: Answer) => {
    const outcome = await factCheckClaim(claimId, {
      provider: { name: "seed", model: "an example written by hand for the demo data", complete: async () => answerJson(answer) },
      readPage,
    });
    if (outcome.outcome !== "stored") throw new Error(`seed: an analysis was not stored (${outcome.outcome})`);
    return outcome.factCheckId;
  };

  // ---------------------------------------------------------------- 1. a report: corroborated, insufficient, unsupported
  const bridgeBody =
    "The Marlow Road bridge has been closed to all traffic since six this morning. Barriers are up at both ends and the diversion runs along Cutler Lane. An inspection on Tuesday found a cracked bearing on the eastern pier. The council has known about the fault since March. I think it should have been closed sooner.";
  const bridge = await createPost(mara, {
    type: "REPORT",
    headline: "Marlow Road bridge closed after inspection",
    body: bridgeBody,
    place: "Ashby Vale",
    claims: claims(bridgeBody, [
      [
        "The Marlow Road bridge has been closed to all traffic since six this morning.",
        [
          link("OFFICIAL_RECORD", "https://council.ashbyvale.example/notices/2026-114", "Council notice 114: Marlow Road bridge closure", "The closure notice, with the time it took effect."),
          link("NEWS_ARTICLE", "https://valegazette.example/news/marlow-road-bridge-closed", "Marlow Road bridge shut this morning"),
        ],
      ],
      ["An inspection on Tuesday found a cracked bearing on the eastern pier.", [link("PRIMARY_DOCUMENT", "https://council.ashbyvale.example/structures/inspection-0922.pdf", "Structures inspection report, 22 September", "Page 3 describes the bearing.")]],
      ["The council has known about the fault since March.", []],
    ]),
  });
  await backdate(bridge.id, 5, 9);
  const [bridgeClosed, bridgeBearing, bridgeKnown] = await claimIds(bridge.id);

  // ---------------------------------------------------------------- 2. footage: supported by the reporter's own picture
  const photo = await saveUpload(tobias, await picture("Barriers on Marlow Road bridge"), { altText: "Orange barriers across the roadway of a bridge, seen from the western end." });
  const footageBody = "Both ends of the bridge were blocked by barriers at 6.40 this morning. Nobody was working on it while I was there.";
  const footage = await createPost(tobias, {
    type: "FOOTAGE",
    headline: "Barriers on Marlow Road bridge this morning",
    body: footageBody,
    place: "Ashby Vale",
    mediaIds: [photo.id],
    claims: claims(footageBody, [["Both ends of the bridge were blocked by barriers at 6.40 this morning.", [{ type: "FOOTAGE", mediaId: photo.id, title: "Photo from the western end", note: "Taken from the footpath on the western side." }]]]),
  });
  await backdate(footage.id, 8, 9);
  const [footageBarriers] = await claimIds(footage.id);
  // ...and that footage is cited as evidence for the report's first claim: a third independent source
  await attachEvidence(tobias, { claimId: bridgeClosed, side: "supporting", evidence: { type: "FOOTAGE", linkedPostId: footage.id, title: "Footage: barriers on the bridge at 6.40am" } });

  // ---------------------------------------------------------------- 3. a local issue: same-owner outlets, a dispute, a lowered badge
  const libraryBody =
    "Holloway council voted on 24 September to close the Tanner Street library. The closure will save £210,000 a year. Staff were told about the closure before councillors voted. The building has been a library since it opened.";
  const library = await createPost(watch, {
    type: "LOCAL_ISSUE",
    headline: "Tanner Street library to close in January",
    body: libraryBody,
    place: "Holloway",
    claims: claims(libraryBody, [
      [
        "Holloway council voted on 24 September to close the Tanner Street library.",
        [
          link("OFFICIAL_RECORD", "https://council.holloway.example/minutes/2026-09-24", "Committee minutes, 24 September", "Minute 88 records the vote."),
          link("NEWS_ARTICLE", "https://northfield-herald.example/holloway/library-vote", "Councillors vote to close Tanner Street library"),
          link("NEWS_ARTICLE", "https://northfield-echo.example/news/tanner-street-library", "Tanner Street library to shut"),
        ],
      ],
      ["The closure will save £210,000 a year.", [link("PRIMARY_DOCUMENT", "https://council.holloway.example/budget/2027/paper-6", "Budget paper 6: Libraries")]],
      [
        "Staff were told about the closure before councillors voted.",
        [link("NEWS_ARTICLE", "https://hollowaypost.example/news/library-staff-react", "Library staff react to closure"), link("NEWS_ARTICLE", "https://thebranchline.example/holloway-library", "What the Tanner Street closure means")],
      ],
    ]),
  });
  await backdate(library.id, 30, 190);
  const [libraryVote, librarySaving, libraryStaff] = await claimIds(library.id);

  // someone disputes the saving, with a reply that challenges that one claim
  const savingChallenge = await createPost(lin, {
    type: "DEBATE",
    body: "The £210,000 figure leaves out the cost of closing. The union's own reading of the same paper gives a much smaller number.",
    parentId: library.id,
    challenge: {
      claimId: librarySaving,
      explanation: "Once redundancy payments and the lease break fee are counted, the net saving is about £95,000 a year, not £210,000.",
      evidence: [link("DATA", "https://hollowaystaffunion.example/briefings/tanner-street-costs", "Union briefing: the real cost of closing Tanner Street")],
    },
  });
  await backdate(savingChallenge.id, 26);
  const watchReply = await createPost(watch, { type: "DEBATE", body: "Fair point. The paper gives the gross figure; I should have said so.", parentId: savingChallenge.id });
  await backdate(watchReply.id, 25);

  // ---------------------------------------------------------------- 4. a report: a wire story printed twice, and an opinion piece
  const ferryBody = "The harbour ferry will not run for seven days from Monday. The operator blames a failed engine. The replacement bus leaves from the fish market.";
  const ferry = await createPost(nurse, {
    type: "REPORT",
    headline: "Harbour ferry suspended for a week",
    body: ferryBody,
    place: "Port Merrin",
    claims: claims(ferryBody, [
      [
        "The harbour ferry will not run for seven days from Monday.",
        [link("NEWS_ARTICLE", "https://merrinmercury.example/news/ferry-suspended", "Ferry suspended for seven days"), link("NEWS_ARTICLE", "https://quaysidenews.example/ferry-week-off", "Harbour ferry off for a week")],
      ],
      ["The operator blames a failed engine.", [link("OPINION", "https://merrinmercury.example/opinion/ferry-neglect", "Opinion: this is what neglect looks like")]],
    ]),
  });
  await backdate(ferry.id, 2, 3);
  const [ferrySuspended, ferryEngine] = await claimIds(ferry.id);

  // ---------------------------------------------------------------- 5. a debate: corroborated, and contradicted
  const busBody = "Free buses would pay for themselves in Ashby Vale. Bus use in Ashby Vale rose 31% during the free-fare trial. The trial cost the council nothing. More passengers means more people in the town centre, and that is worth paying for.";
  const buses = await createPost(lin, {
    type: "DEBATE",
    headline: "Free buses would pay for themselves",
    body: busBody,
    topic: "Public transport",
    place: "Ashby Vale",
    claims: claims(busBody, [
      [
        "Bus use in Ashby Vale rose 31% during the free-fare trial.",
        [link("DATA", "https://transport.ashbyvale.example/data/bus-boardings-2026", "Bus boardings, 2026"), link("PRIMARY_DOCUMENT", "https://ashbyvale-university.example/research/free-fare-trial", "Evaluation of the free-fare trial")],
      ],
      ["The trial cost the council nothing.", []],
    ]),
  });
  await backdate(buses.id, 50);
  const [busUse, busCost] = await claimIds(buses.id);

  const costChallenge = await createPost(tobias, {
    type: "DEBATE",
    body: "It did cost something. The council's own accounts put a number on it.",
    parentId: buses.id,
    challenge: {
      claimId: busCost,
      explanation: "The transport accounts list £640,000 of fares forgone and £118,000 of extra vehicle hours, paid from the reserve.",
      evidence: [link("OFFICIAL_RECORD", "https://council.ashbyvale.example/accounts/2026/transport", "Transport accounts 2026")],
    },
  });
  await backdate(costChallenge.id, 44);
  await attachEvidence(watch, {
    claimId: busCost,
    side: "countering",
    evidence: link("PRIMARY_DOCUMENT", "https://ashbyvale-audit.example/reports/free-fare-trial", "Audit Office report on the free-fare trial", "The auditor puts the six-month cost at £758,000 and found no outside grant."),
  });
  const linReply = await createPost(lin, { type: "DEBATE", body: "I accept the trial was paid for from the reserve. My argument is about what it brought in, and I will find figures for that.", parentId: costChallenge.id });
  await backdate(linReply.id, 40);
  const spam = await createPost(deals, { type: "DEBATE", body: "CHEAP COACH TICKETS!!! Best prices, all routes, message now for 70% off today only.", parentId: buses.id });
  await backdate(spam.id, 38);

  // ---------------------------------------------------------------- 6. a debate that cites a citizen's footage as its evidence
  const newsBody = "Residents filmed the barriers before any official notice was published. That is the argument for citizen reporting in one morning.";
  const citizen = await createPost(watch, {
    type: "DEBATE",
    headline: "The bridge closure shows why citizen footage matters",
    body: newsBody,
    topic: "Local news",
    claims: claims(newsBody, [["Residents filmed the barriers before any official notice was published.", [{ type: "FOOTAGE", linkedPostId: footage.id, title: "Footage: barriers on the bridge at 6.40am" }]]]),
  });
  await backdate(citizen.id, 4);
  const [citizenFilmed] = await claimIds(citizen.id);

  // ---------------------------------------------------------------- 7. a post with no claims
  const fog = await createPost(tobias, { type: "REPORT", headline: "Fog over the harbour", body: "Thick fog over the harbour this morning. Lovely, if you are not trying to catch a boat.", place: "Port Merrin" });
  await backdate(fog.id, 1, 2);

  // ---------------------------------------------------------------- the analyses (hand-written examples, checked by the real pipeline)
  const neutral = "The sentence states what happened without judging it.";
  const closedCheck = await analyse(bridgeClosed, {
    rating: "CORROBORATED",
    confidence: "HIGH",
    reasoning: "The council's own notice (E1) says the bridge closed at 06:00. A newspaper report (E2) says the same and adds that barriers are at both ends. A resident's post (E3) says barriers were in place at 6.40am; the photo in that post could not be viewed by this analysis. The notice and the newspaper are independent of each other and agree.",
    evidence: {
      E1: ["That the council closed the bridge to vehicles and pedestrians from 06:00.", "Why it was closed, or for how long."],
      E2: ["That the bridge was shut this morning with barriers at both ends, which the council confirmed to the paper.", "Anything the council notice does not already say; it partly relies on the council."],
      E3: ["That a resident reported barriers at both ends at 6.40am.", "What the photo itself shows: this analysis read the post's words but cannot view its picture."],
    },
    earliest: "E1",
    origin: "The earliest item in the material is the council notice. The newspaper report and the footage appeared the same morning.",
    loadedness: 0,
    framing: neutral,
    change: ["A council statement that the bridge was open at the time.", "Evidence that the notice or the article has been withdrawn."],
  });
  await analyse(bridgeBearing, {
    rating: "INSUFFICIENT_EVIDENCE",
    confidence: "LOW",
    reasoning: "One document is attached (E1), described as the inspection report. It could not be read, so this analysis cannot confirm that it mentions a cracked bearing, the eastern pier, or Tuesday. A description of a document is not enough to judge the claim.",
    evidence: { E1: ["Nothing that could be checked: the document could not be read.", "Whether an inspection took place on Tuesday, or what it found."] },
    earliest: null,
    origin: "It cannot be told from the material where this claim first appeared.",
    loadedness: 0,
    framing: neutral,
    change: ["A readable copy of the inspection report.", "A council statement, or a second source, describing what the inspection found."],
  });
  await analyse(bridgeKnown, {
    rating: "UNSUPPORTED",
    confidence: "HIGH",
    reasoning: "Nothing is attached to this claim. It may be true, but there is nothing here to check it against.",
    evidence: {},
    earliest: null,
    origin: "The claim appears in this post only; nothing attached shows where it came from.",
    loadedness: 2,
    leans: "against the council",
    framing: "The sentence implies the council delayed, which is a serious charge to make without a source.",
    phrases: [["has known about the fault since March", "It asserts prior knowledge, which is exactly what would need evidence."]],
    change: ["An earlier inspection report, council minutes or correspondence from March that mentions the fault."],
  });
  await analyse(footageBarriers, {
    rating: "SUPPORTED",
    confidence: "MEDIUM",
    reasoning: "The reporter attached their own photo (E1), described as showing barriers from the western end. This analysis cannot view uploaded files, and one photo from one end cannot show both ends. It supports the claim as one source: the reporter.",
    evidence: { E1: ["According to its description, barriers across the roadway at the western end.", "The eastern end, or the time; it was not viewed by this analysis."] },
    earliest: "E1",
    origin: "The reporter's own photo is the only item.",
    loadedness: 0,
    framing: neutral,
    change: ["A second, independent source showing the eastern end at that time would corroborate it.", "Evidence that either end was open at 6.40am."],
  });
  await analyse(libraryVote, {
    rating: "CORROBORATED",
    confidence: "HIGH",
    reasoning: "The committee minutes (E1) record the vote on 24 September. Two newspapers report it (E2, E3), but they have the same owner, so together they count as one source. That still leaves two independent sources that agree: the council's minutes and Northfield Media.",
    evidence: {
      E1: ["That the committee resolved on 24 September, by 7 votes to 4, to close the branch.", "Anything about savings or staff."],
      E2: ["That councillors voted on 24 September, seven to four.", "It is not independent of E3: the two papers share an owner."],
      E3: ["That the library will close after a vote on 24 September.", "It is not independent of E2: the two papers share an owner."],
    },
    earliest: "E1",
    origin: "The minutes are the original record; both newspaper reports follow from the meeting.",
    loadedness: 0,
    framing: neutral,
    change: ["Corrected minutes showing a different date or outcome."],
  });
  const savingCheck = await analyse(librarySaving, {
    rating: "DISPUTED",
    confidence: "MEDIUM",
    reasoning: "The council's budget paper (E1) projects a saving of £210,000 a year. A staff union briefing (C1) reads the same paper and says that after redundancy payments and a lease break fee the net saving averages £95,000 a year for the first three years. Both describe real figures; they differ on what counts as the saving. The claim states the higher figure without that qualification.",
    evidence: {
      E1: ["That the council projects £210,000 a year in staffing and premises savings.", "The one-off costs of closing, which it does not mention in the text read."],
      C1: ["That the union calculates a net saving of about £95,000 a year over three years.", "That the £210,000 figure is wrong as a gross figure. The union has an interest in the outcome."],
    },
    earliest: "E1",
    origin: "The figure comes from the council's budget paper. The union's briefing responds to it.",
    loadedness: 1,
    framing: "Giving the gross figure alone makes the saving sound larger than the net effect.",
    phrases: [["will save £210,000 a year", "Stated as certain; the source calls it a projection."]],
    change: ["An independent costing, for example from an auditor.", "The council publishing the one-off costs alongside the saving."],
  });
  await analyse(libraryStaff, {
    rating: "UNSUPPORTED",
    confidence: "MEDIUM",
    reasoning: "Two independent news reports are attached (E1, E2), and both are about the closure and the staff. Neither says when staff were told. One says staff were saddened by the decision; the other says they are being offered posts elsewhere. Neither shows they were told before the vote, which is what the claim says.",
    evidence: {
      E1: ["That staff reacted to the decision and that a petition exists.", "When staff were told."],
      E2: ["That staff are being offered posts at other branches.", "When staff were told."],
    },
    earliest: null,
    origin: "Neither article contains the claim, so the material does not show where it came from.",
    loadedness: 1,
    framing: "The sentence suggests the vote was a formality. Nothing attached supports that.",
    change: ["A dated message to staff, or a statement from the council or the union, showing staff were told before 24 September."],
  });
  await analyse(ferrySuspended, {
    rating: "SUPPORTED",
    confidence: "MEDIUM",
    reasoning: "Two outlets report the suspension (E1, E2), but both print the same Coastal Wire story, so they are one source repeated, not two that confirm each other. The claim is supported by that one report, which quotes the operator.",
    evidence: {
      E1: ["That the operator said the ferry will not run for seven days from Monday.", "It is the same wire story as E2, not a separate confirmation."],
      E2: ["The same statement from the operator.", "It is the same wire story as E1, not a separate confirmation."],
    },
    earliest: "E1",
    origin: "Both reports credit Coastal Wire, which attributes the statement to the operator.",
    loadedness: 0,
    framing: neutral,
    change: ["The operator's own notice, or the harbour authority's, would make it corroborated.", "A statement that sailings will run."],
  });
  await analyse(ferryEngine, {
    rating: "UNSUPPORTED",
    confidence: "HIGH",
    reasoning: "The only item attached (E1) is an opinion column. It says the engine has been failing for years, but that is the columnist's view; it does not report the operator giving any reason. An opinion piece is not evidence for a claim of fact.",
    evidence: { E1: ["That a columnist believes the engine has been failing.", "What the operator said, or what actually caused the suspension."] },
    earliest: null,
    origin: "The wire story attached to the other claim does not give a reason. This claim's origin is not shown.",
    loadedness: 1,
    framing: "“Blames” attributes a statement to the operator that nothing attached shows it made.",
    phrases: [["The operator blames", "It reports a statement by the operator; no such statement is in the material."]],
    oneSided: true,
    change: ["A statement from the operator giving the reason."],
  });
  await analyse(busUse, {
    rating: "CORROBORATED",
    confidence: "HIGH",
    reasoning: "The transport authority's boardings data (E1) shows 1,412,000 boardings in the trial period against 1,078,000 a year earlier, a rise of 31%. A university evaluation (E2) independently finds a 31% increase. Two independent sources give the same figure.",
    evidence: {
      E1: ["A 31% rise in boardings between the two periods.", "That the free fares caused all of it."],
      E2: ["A 31% increase over the trial period, concentrated on some routes.", "Whether the rise would last without free fares."],
    },
    earliest: "E1",
    origin: "The figure originates in the transport authority's data; the university's evaluation reaches it separately.",
    loadedness: 0,
    framing: neutral,
    change: ["A correction to the boardings data.", "Evidence that the comparison period was unusual."],
  });
  await analyse(busCost, {
    rating: "CONTRADICTED",
    confidence: "HIGH",
    reasoning: "Nothing is attached in support. Two independent official sources contradict it: the council's transport accounts (C1) list £640,000 of fares forgone and £118,000 of extra vehicle hours, and the Audit Office (C2) puts the six-month cost at £758,000 with no outside grant.",
    evidence: {
      C1: ["That the trial cost the council £758,000 in forgone fares and extra hours, paid from its reserve.", "Any wider benefit to the town."],
      C2: ["That the cost over six months was £758,000 and that no external grant covered it.", "Any wider benefit to the town."],
    },
    earliest: null,
    origin: "The claim appears in this post; no source for it is given.",
    loadedness: 2,
    leans: "in favour of free fares",
    framing: "“Nothing” is absolute, and it is the part the evidence contradicts.",
    phrases: [["cost the council nothing", "An absolute statement that the accounts contradict."]],
    oneSided: true,
    change: ["Evidence of a grant or income that offset the £758,000."],
  });
  await analyse(citizenFilmed, {
    rating: "SUPPORTED",
    confidence: "LOW",
    reasoning: "The claim cites a resident's post on Prosophic (E1), which says barriers were in place at 6.40am. That supports residents having recorded the barriers. It does not show when the official notice was published, so the “before” in the claim rests on this one source.",
    evidence: { E1: ["That a resident reported barriers on the bridge at 6.40am.", "When the council's notice was published."] },
    earliest: "E1",
    origin: "The cited post is the only item.",
    loadedness: 1,
    framing: "“Before any official notice” is the part that is not shown.",
    change: ["The publication time of the council's notice."],
  });

  // ---------------------------------------------------------------- flags: on a Breakdown (open, not upheld, upheld), and on a post
  await raiseFlag(lin, { kind: "BREAKDOWN_WRONG", factCheckId: savingCheck, reason: "It treats the council's projection and the union's figure as equally solid. The union's figure includes costs the council has confirmed." });
  const rejected = await raiseFlag(tobias, { kind: "BREAKDOWN_WRONG", factCheckId: closedCheck, reason: "It says it could not view my footage, so it should not count it as evidence at all." });
  await resolveFlag(moderator, {
    flagId: rejected.id,
    upheld: false,
    resolution: "The analysis says plainly that it did not view the footage and relies on the notice and the newspaper for its rating. The footage still counts as a source under the fixed rules, which do not depend on the analysis.",
  });
  const engineFirst = (await db.factCheck.findFirstOrThrow({ where: { claimId: ferryEngine, supersededAt: null }, select: { id: true } })).id;
  const upheld = await raiseFlag(nurse, { kind: "BREAKDOWN_WRONG", factCheckId: engineFirst, reason: "The framing section calls my wording loaded, but the operator did tell passengers at the quay that it was the engine. I just have no link for that." });
  await resolveFlag(moderator, {
    flagId: upheld.id,
    upheld: true,
    resolution: "Upheld in part. The rating is right for the evidence attached, but the analysis should not have suggested the reporter invented the statement. It has been withdrawn and written again.",
  });
  await analyse(ferryEngine, {
    rating: "UNSUPPORTED",
    confidence: "HIGH",
    reasoning: "The only item attached (E1) is an opinion column, which gives the columnist's view of the engine and does not report the operator's reason. An opinion piece is not evidence for a claim of fact. The reporter may have heard the reason directly; nothing attached records it.",
    evidence: { E1: ["That a columnist believes the engine has been failing.", "What the operator said, or what caused the suspension."] },
    earliest: null,
    origin: "The material does not show where the reason came from.",
    loadedness: 0,
    framing: "The sentence reports a reason plainly. Whether the operator gave it is a question of evidence, not of wording.",
    change: ["A statement from the operator giving the reason, or a second person's account of what passengers were told."],
  });

  const spamFlag = await raiseFlag(lin, { kind: "SPAM", postId: spam.id, reason: "An advert for coach tickets, nothing to do with the discussion." });
  await resolveFlag(moderator, { flagId: spamFlag.id, upheld: true, resolution: "Advertising unrelated to the discussion. Removed as spam." });

  // ---------------------------------------------------------------- a little life: follows, likes (which rank nothing), helpful marks
  await toggleFollow(mara, { userId: tobias });
  await toggleFollow(mara, { locationId: ashby.id });
  await toggleFollow(lin, { topicId: transport.id });
  await toggleFollow(tobias, { userId: mara });
  for (const fan of [tobias, lin, watch, nurse]) await toggleLike(fan, fog.id);   // the most-liked post has no claims: it is not boosted
  await toggleLike(lin, bridge.id);
  const notice = await db.evidence.findFirstOrThrow({ where: { claimId: bridgeClosed, type: "OFFICIAL_RECORD" }, select: { id: true } });
  for (const reader of [tobias, lin, watch]) await toggleHelpful(reader, { evidenceId: notice.id });

  // Nothing is left for the background worker: every demo claim already has its example analysis.
  await db.job.deleteMany({ where: { type: "factcheck.claim" } });

  const [posts, claimCount, checks] = await Promise.all([db.post.count(), db.claim.count(), db.factCheck.count()]);
  log(`Demo data added: ${posts} posts, ${claimCount} claims, ${checks} analyses. Everything in it is fictional.`);
  log(`To sign in as a demo person in development, ask for a sign-in link for <username>@${SEED_DOMAIN} (for example mara_k, or desk_mod for the moderator).`);
  return true;
}

/**
 * Takes the made-up data out again: the invented people and everything they made, and the invented places, topics and
 * outlets, where nothing real has come to depend on them. Returns how many invented accounts were removed.
 */
export async function removeDemoData(log: (line: string) => void = console.log): Promise<number> {
  const { db } = await import("@/lib/db");
  const { deleteAccount } = await import("@/lib/account");
  const people = await db.user.findMany({ where: { email: { endsWith: `@${SEED_DOMAIN}` } }, select: { id: true } });
  for (const person of people) await deleteAccount(person.id);

  // (an invented place or topic that a real person has since used is left alone)
  const unused = { posts: { none: {} }, followers: { none: {} } };
  const places = await db.location.deleteMany({ where: { slug: { in: SEED_PLACES }, residents: { none: {} }, children: { none: {} }, ...unused } });
  const parents = await db.location.deleteMany({ where: { slug: { in: SEED_PLACES }, residents: { none: {} }, children: { none: {} }, ...unused } });
  const topics = await db.topic.deleteMany({ where: { slug: { in: SEED_TOPICS }, ...unused } });
  const outlets = await db.source.deleteMany({ where: { domain: { endsWith: ".example" }, evidence: { none: {} }, counterEvidence: { none: {} }, links: { none: {} } } });
  const groups = await db.sourceGroup.deleteMany({ where: { name: { in: SEED_GROUPS }, sources: { none: {} } } });
  log(`Made-up data removed: ${people.length} invented accounts and what they posted, ${places.count + parents.count} places, ${topics.count} topics, ${outlets.count} outlets, ${groups.count} outlet groups.`);
  return people.length;
}

// `npm run db:seed` and `npm run db:unseed` run this file directly; a test imports it and calls the functions on its
// own database.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  import("dotenv/config")
    .then(async () => {
      if (process.argv.includes("--remove")) await removeDemoData();
      else await seedDemoData();
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}
