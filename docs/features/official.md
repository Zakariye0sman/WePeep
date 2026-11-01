# What official bodies are saying

The first area is the United States, beginning with Minnesota (the owner, 1 November 2026). `lib/places/official.ts`
reads four public feeds. None needs a key or an account. Each was fetched and looked at on 1 November 2026.

| What | From | Terms | Read every |
| --- | --- | --- | --- |
| Weather warnings | National Weather Service, `api.weather.gov/alerts/active` | "open data, free to use for any purpose"; a User-Agent is required | 5 minutes |
| Closed roads | MnDOT's work zone feed, `mn.carsprogram.org/carsapi_v1/api/wzdx` (found through the US DOT's WZDx registry) | CC0, public domain | 10 minutes |
| Open emergency shelters | FEMA, `gis.fema.gov/.../NSS/OpenShelters` | a public government service | 20 minutes |
| Earthquakes | USGS summary feed | a public government service | 10 minutes |

## Where they show

- **Discover**: the map's "Official" button opens a list, with marks on the map for what has a spot. Most weather
  warnings have no shape of their own (they are for named areas), so the list is what counts.
- **A place's page**: every warning in force at that place.
- **Home**: only what is Severe or Extreme, at the person's own place.

## Rules

- **The server asks, never the reader's browser**, so no agency learns who is looking. For a place's warnings it says
  the place's position, rounded to two decimals, and nothing else. It is the place someone chose, never where they
  are, as the Privacy Policy says.
- **Only real warnings**: `status` must be `Actual`, so a test or an exercise is never shown, and a `Cancel` is dropped.
- **Only roads closed outright**: `all-lanes-closed`. Most of the feed is lanes and shoulders.
- **A feed that cannot be reached is named**. An empty list would otherwise read as nothing to fear. What was last read
  stays, less anything that has ended, and a feed that failed is left alone for a minute so that nobody waits for it.
- **What the feeds say is text**: it never goes into a marker's HTML (`officialHtml` draws fixed pictures only).

## Not here yet

- **Other states' roads.** Each state has its own feed. The WZDx registry lists 43, some needing a key.
- **Minnesota 511's own incidents** (crashes, weather closures, as against work zones): access is by a request to the
  vendor, Castle Rock, and that has to come from the owner.
- **Power outages.** No free national feed exists; each utility publishes its own, if at all.
- **Hospitals, pharmacies and other local essentials.** Who is listed, and from where, is the owner's to choose. The
  public Overpass servers say commercial use should self-host or pay, so a live query to them is not the way.
- **Telling people.** A warning is shown when someone looks; a phone notification for one is not built.
