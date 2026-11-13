// Example posts for trying the Discover map on a developer's computer (`npx tsx scripts/map-demo.ts`, and
// `--remove` to take them out again): every layer and every zoom of the map, in one go. DEVELOPMENT ONLY: it refuses
// any database but the development one, as prisma/seed.ts refuses production.
//
// EVERYTHING HERE IS INVENTED, as in prisma/seed.ts: the places (Ashby Vale, Holloway, Port Merrin...) and what is
// reported from them do not exist. They are put down around the Twin Cities only so that the map has somewhere to draw
// them, and Minnesota's official warnings and road closures beside them. Each post is marked as an example on its card,
// and each picture is a drawing that says it is not a photograph.
import "dotenv/config";

import sharp from "sharp";

const DOMAIN = "map-demo.prosophic.example";
const MINUTE = 60_000;

/** Each place, where the map puts it: around Saint Paul and Minneapolis, and three far off (the heat of a region). */
const PLACES: Record<string, [number, number]> = {
  "Ashby Vale": [44.9537, -93.09],
  Holloway: [44.9445, -93.1185],
  "Port Merrin": [44.9625, -93.0655],
  "Marlow Road": [44.9335, -93.1505],
  "Kelso Street": [44.9705, -93.1305],
  Larkfield: [44.915, -93.1],
  Wexmoor: [44.978, -93.265],
  "Quarry Vale": [44.948, -93.29],
  "Brennan Mills": [45.015, -93.275],
  Thornbury: [46.783, -92.106],
  Rookwood: [44.022, -92.47],
  "Elm Crossing": [45.56, -94.16],
};

/** A drawing, plainly labelled (prisma/seed.ts, `picture`): demo data has no real photographs. */
function picture(label: string, sky: string, ground: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
    <rect width="900" height="900" fill="${sky}"/><rect y="560" width="900" height="340" fill="${ground}"/>
    <rect x="120" y="330" width="220" height="240" fill="#3a4750"/><rect x="380" y="260" width="180" height="310" fill="#253237"/>
    <rect x="600" y="360" width="200" height="210" fill="#4a5a63"/>
    <text x="450" y="760" font-family="sans-serif" font-size="46" text-anchor="middle" fill="#ffffff">${label}</text>
    <text x="450" y="820" font-family="sans-serif" font-size="30" text-anchor="middle" fill="#eeeeee">Illustration: example, not a photograph</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (process.env.NODE_ENV === "production" || !/\/prosophic_dev(\?|$)/.test(url)) {
    console.error("Example posts for the map go into the development database only (prosophic_dev).");
    process.exit(1);
  }
  const { db } = await import("@/lib/db");
  const { createPost } = await import("@/lib/posts/create");
  const { saveUpload } = await import("@/lib/media/upload");
  const { resetLimits } = await import("@/lib/moderation/limits");

  // (taken out first, whether or not they are put back)
  const before = await db.user.findMany({ where: { email: { endsWith: `@${DOMAIN}` } }, select: { id: true } });
  const ids = before.map((one) => one.id);
  if (ids.length) {
    await db.incident.deleteMany({ where: { title: { startsWith: "Example: " } } });
    await db.post.deleteMany({ where: { authorId: { in: ids } } });
    await db.mediaAsset.deleteMany({ where: { uploaderId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
  if (process.argv.includes("--remove")) {
    console.log(`Taken out: ${ids.length ? "the map's example posts" : "nothing (there were none)"}.`);
    return;
  }

  const person = (username: string, displayName: string) =>
    db.user.create({ data: { email: `${username}@${DOMAIN}`, emailVerified: new Date(), createdAt: new Date(Date.now() - 90 * 24 * 60 * MINUTE), username, displayName }, select: { id: true } }).then((one) => one.id);
  const [mara, theo, ines] = [await person("mara_example", "Mara (example)"), await person("theo_example", "Theo (example)"), await person("ines_example", "Ines (example)")];

  type Extra = { ago: number; status?: "VERIFIED" | "UNVERIFIED" | "DISPUTED" | "FALSE"; evidence?: number; fixed?: boolean; photo?: [string, string, string]; onScene?: boolean; near?: [number, number] };
  const made: Record<string, string> = {};
  async function post(key: string, author: string, input: Record<string, unknown>, extra: Extra) {
    resetLimits();
    const place = String(input.place);
    const [latitude, longitude] = PLACES[place];
    const photo = extra.photo ? await saveUpload(author, await picture(...extra.photo), { altText: `A drawing for an example post: ${extra.photo[0]}.` }) : null;
    // (a spot of its own, a little way from the place's middle: the map spreads them apart close in)
    const precise = extra.near ? { latitude: latitude + extra.near[0], longitude: longitude + extra.near[1] } : undefined;
    const { id } = await createPost(author, { type: "REPORT", ...input, ...(precise ? { precise } : {}), mediaIds: photo ? [photo.id] : [] });
    await db.post.update({
      where: { id },
      data: {
        example: true,
        createdAt: new Date(Date.now() - extra.ago * MINUTE),
        status: extra.status ?? "UNVERIFIED",
        visibilityScore: extra.evidence ?? 0.15,
        ...(extra.fixed ? { fixedAt: new Date() } : {}),
        ...(precise ? { spotCheckedAt: new Date(), spotWidened: false } : {}),
      },
    });
    if (photo && extra.onScene) await db.mediaAsset.update({ where: { id: photo.id }, data: { capturedInApp: true } });
    made[key] = id;
  }

  // ---- Ashby Vale: an event still developing, its reports spread over the neighbourhood, and every other layer
  await post("main1", mara, { headline: "Water main break floods Ashby Vale Road", body: "A water main broke under Ashby Vale Road this morning. Water is running down to the underpass.", place: "Ashby Vale" }, { ago: 40, status: "VERIFIED", evidence: 0.85, photo: ["Water on Ashby Vale Road", "#9db4c0", "#5c6b73"], onScene: true, near: [0.0015, -0.002] });
  await post("main2", theo, { headline: "Underpass closed by the water", body: "The underpass under the railway is closed. Police are turning cars back at both ends.", place: "Ashby Vale" }, { ago: 25, evidence: 0.45, photo: ["Underpass closed", "#a9c5d3", "#4f5d65"], near: [-0.001, 0.0025] });
  await post("main3", ines, { headline: "Crews pumping water out at Ashby Vale", body: "Two pumps are running at the low end of the road. The crew says it will take a few hours.", place: "Ashby Vale" }, { ago: 8, evidence: 0.3, near: [0.0005, 0.0045] });
  await post("pothole", theo, { type: "LOCAL_ISSUE", headline: "Deep pothole on Ashby Vale Road by the school", body: "The pothole outside the school gates is about a foot across. Cyclists swerve round it.", place: "Ashby Vale" }, { ago: 300, evidence: 0.2, near: [0.003, 0.001] });
  await post("light", mara, { type: "LOCAL_ISSUE", headline: "Streetlight out on Mill Lane", body: "The streetlight at the corner of Mill Lane has been out all week.", place: "Ashby Vale" }, { ago: 2 * 24 * 60, evidence: 0.2, fixed: true, near: [-0.0028, -0.0015] });
  await post("dog", ines, { headline: "Lost dog: brown spaniel near Ashby Vale park", body: "Our brown spaniel, Biscuit, ran off near the park gates at 7 this morning. She is friendly and has a red collar.", place: "Ashby Vale", appeal: "LOST_PET" }, { ago: 180, evidence: 0.1, near: [0.002, -0.0045] });
  const saturday = new Date(Date.now() + 2 * 24 * 60 * MINUTE);
  saturday.setHours(10, 0, 0, 0);
  await post("cleanup", mara, { headline: "Community clean-up at Ashby Vale park on Saturday", body: "Bring gloves if you have them. Bags and litter pickers are provided. We meet at the park gates.", place: "Ashby Vale", event: { startsAt: saturday, endsAt: new Date(saturday.getTime() + 3 * 60 * MINUTE), place: "Ashby Vale park gates" } }, { ago: 600, evidence: 0.1, near: [0.0022, -0.0052] });
  await post("ask1", theo, { type: "LOCAL_ISSUE", asking: true, headline: "Anyone near Ashby Vale station? Sirens heading that way.", body: "Three fire engines just went past towards the station. Does anyone know what is happening?", place: "Ashby Vale" }, { ago: 12, near: [-0.0035, 0.003] });

  // ---- Kelso Street: a serious event, developing; and a question about it
  await post("fire1", ines, { headline: "Smoke rising over a warehouse on Kelso Street", body: "Thick grey smoke is coming from the roof of the old warehouse at the north end of Kelso Street.", place: "Kelso Street" }, { ago: 30, evidence: 0.5, photo: ["Smoke over Kelso Street", "#b8b8b8", "#4a4a4a"], onScene: true, near: [0.001, 0.001] });
  await post("fire2", mara, { headline: "Fire crews at the Kelso Street warehouse", body: "Four fire engines are at the warehouse. The street is closed between the bridge and the market.", place: "Kelso Street" }, { ago: 6, status: "VERIFIED", evidence: 0.7, near: [-0.0012, 0.002] });
  await post("ask2", theo, { type: "LOCAL_ISSUE", asking: true, headline: "Is Kelso Street open to traffic yet?", body: "I need to get to the market. Has anyone been past the closure?", place: "Kelso Street" }, { ago: 4, near: [0.0025, -0.003] });

  // ---- the rest of Saint Paul: an older serious event, issues, appeals, a gathering, a disputed and a false report
  await post("crash1", theo, { headline: "Holloway Avenue closed after a crash", body: "Two cars collided at the Holloway Avenue junction. The road is closed in both directions.", place: "Holloway" }, { ago: 200, status: "VERIFIED", evidence: 0.75 });
  await post("crash2", ines, { headline: "Traffic backed up past Holloway bridge", body: "The queue reaches back over the bridge. Buses are being sent round by Grand Street.", place: "Holloway" }, { ago: 185, evidence: 0.35 });
  await post("ferry", mara, { headline: "Ferry service stopped in Port Merrin for high winds", body: "The harbour office says no ferries will run until the wind drops this evening.", place: "Port Merrin" }, { ago: 5 * 60, status: "VERIFIED", evidence: 0.6, photo: ["Port Merrin harbour", "#8fb3c7", "#3d5a6c"] });
  await post("cat", ines, { headline: "Found: grey cat by the Port Merrin harbour wall", body: "A grey cat with a white chest has been sitting by the harbour wall since yesterday. It is safe with us.", place: "Port Merrin", appeal: "FOUND_PET" }, { ago: 26 * 60, evidence: 0.1 });
  await post("tree", theo, { type: "LOCAL_ISSUE", headline: "Fallen tree across the cycle path on Marlow Road", body: "A tree came down in the night and blocks the cycle path near the allotments.", place: "Marlow Road" }, { ago: 4 * 60, evidence: 0.25 });
  await post("shelter", mara, { headline: "New bus shelter opens on Marlow Road", body: "The new shelter at the Marlow Road stop has a bench and a timetable screen.", place: "Marlow Road" }, { ago: 3 * 24 * 60, status: "VERIFIED", evidence: 0.4 });
  await post("market", ines, { headline: "Larkfield farmers' market opens for the season", body: "The market is back on Larkfield green from 8 till noon, with twenty stalls.", place: "Larkfield", event: { startsAt: new Date(Date.now() + 3 * 24 * 60 * MINUTE), place: "Larkfield green" } }, { ago: 24 * 60, evidence: 0.1 });
  await post("school", theo, { headline: "Larkfield school closed for good, says a message going round", body: "A message shared in a group chat says the Larkfield primary school will close for good next month.", place: "Larkfield" }, { ago: 9 * 60, status: "FALSE", evidence: 0.05 });
  await post("parking", mara, { headline: "Parking fees to double at Larkfield station", body: "A sign at the station car park says fees will double from next month. The council has not said so.", place: "Larkfield" }, { ago: 7 * 60, status: "DISPUTED", evidence: 0.2 });

  // ---- Minneapolis: groups for a city's zoom
  await post("bridge1", ines, { headline: "Wexmoor footbridge closed for repairs", body: "The footbridge over the creek at Wexmoor is fenced off. A notice says repairs take two weeks.", place: "Wexmoor" }, { ago: 6 * 60, status: "VERIFIED", evidence: 0.65 });
  await post("bridge2", mara, { headline: "Detour signs up around the Wexmoor footbridge", body: "Walkers are sent round by the road bridge, about ten minutes further.", place: "Wexmoor" }, { ago: 5 * 60, evidence: 0.3 });
  await post("graffiti", theo, { type: "LOCAL_ISSUE", headline: "Graffiti on the Quarry Vale underpass", body: "The walls of the underpass were sprayed over the weekend.", place: "Quarry Vale" }, { ago: 30 * 60, evidence: 0.15 });
  await post("ice", ines, { headline: "Brennan Mills pond is not safe to walk on yet, park office says", body: "The pond has frozen over, but the park office says the ice is too thin and has put up signs.", place: "Brennan Mills" }, { ago: 8 * 60, status: "VERIFIED", evidence: 0.55 });

  // ---- far off: the heat of a region
  await post("squall", mara, { headline: "Snow squall slows traffic on the Thornbury highway", body: "Visibility dropped to a few car lengths on the highway north of Thornbury.", place: "Thornbury" }, { ago: 3 * 60, status: "VERIFIED", evidence: 0.6 });
  await post("late", theo, { headline: "Thornbury schools start two hours late", body: "The school district says buses run two hours late because of the snow.", place: "Thornbury" }, { ago: 4 * 60, evidence: 0.4 });
  await post("carpark", ines, { headline: "Hospital car park closed for resurfacing in Rookwood", body: "The main car park at Rookwood hospital is closed this week. Visitors are sent to the north lot.", place: "Rookwood" }, { ago: 22 * 60, evidence: 0.3 });
  await post("path", mara, { type: "LOCAL_ISSUE", headline: "Ice on the Elm Crossing bridge path", body: "The path over the bridge at Elm Crossing has not been gritted and is slippery.", place: "Elm Crossing" }, { ago: 6 * 60, evidence: 0.2 });

  // the places, where the map puts them (as the background lookup would, for places that existed)
  for (const [name, [latitude, longitude]] of Object.entries(PLACES)) {
    await db.location.updateMany({ where: { name }, data: { latitude, longitude, geocodedAt: new Date() } });
  }
  // the events: each report of one thing on one page (lib/events)
  const event = (title: string, [latitude, longitude]: [number, number], keys: string[], serious = false) =>
    db.incident.create({ data: { title: `Example: ${title}`, latitude, longitude, serious, posts: { connect: keys.map((key) => ({ id: made[key] })) } } });
  await event("Water main break in Ashby Vale", PLACES["Ashby Vale"], ["main1", "main2", "main3"]);
  await event("Warehouse fire on Kelso Street", PLACES["Kelso Street"], ["fire1", "fire2"], true);
  await event("Crash on Holloway Avenue", PLACES.Holloway, ["crash1", "crash2"], true);
  console.log(`Put in: ${Object.keys(made).length} example posts and 3 events, around Saint Paul and Minneapolis. Take them out with --remove.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
