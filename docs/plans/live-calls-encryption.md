# Live video, calls, and end-to-end encrypted messages (proposal: each needs the owner's choice)

The owner, 13 November 2026, from "good to have" in docs/plans/review-2026-11-12.md: "live video from a scene,
end-to-end encrypted messages for sources, ... calls in messages". Each needs a service outside WePeep's own code, or a
change in what WePeep can see, so each waits for a yes and a choice. What each would take:

## Live video from a scene

- **What it is:** a reporter at a scene goes live from the camera; readers watch on the event's page and the map.
- **Safety, built in:** a delay of 30 to 60 seconds; the place widened as for any post (never live location); no live
  from a serious event's danger zone without the warning screen; moderators can end a live at once; the recording kept
  as a post afterwards, with its label, so it is checked like anything else.
- **What it needs:** a streaming service, because a phone cannot send video to every watcher itself. Cloudflare Stream
  (WePeep is behind Cloudflare already), Mux or Amazon IVS take the phone's stream and send it on. Each charges by the
  minute watched and stored: check their current prices before choosing. A small start could cap a live at 30 minutes and
  only for verified reporters.
- **Decisions:** which service; who may go live (everyone, verified people, or verified reporters first).

## Calls in messages (voice and video)

- **What it is:** a call between two people in a conversation, for a reporter and a source.
- **What it needs:** calls go phone to phone (WebRTC, built into browsers), but many phones cannot reach each other
  directly, so a relay (a TURN server) is needed: Cloudflare Calls, Twilio's Network Traversal, or one run on a server.
  The relay sees only encrypted traffic. Charged by the gigabyte relayed: check current prices.
- **Decisions:** voice only first, or video too; which relay.

## End-to-end encrypted messages

- **What it is:** messages that only the people in the conversation can read: not WePeep, not a server, not a court
  order to WePeep. For sources, this is the point.
- **What changes:** each phone makes its own keys; messages are locked on the phone and opened on the other. WePeep then
  cannot read them, so: moderators see a message only when someone in the conversation reports it (their phone sends it
  in the open); search, translation and previews of messages stop working for encrypted conversations; a message is lost
  if every phone of a person is lost (as on Signal). A new phone needs its keys moved from an old one, or starts fresh.
- **Size:** the largest of the three: a key system for each phone, safety numbers to check, and encrypted groups. The
  proven way is the Signal Protocol (libsignal), rather than anything written for WePeep alone.
- **Decisions:** yes or no; encrypted for every conversation, or one a person turns on ("secret conversations", as
  Messenger began).

Nothing here is built until the owner chooses. docs/plans/review-2026-11-12.md lists these as "good to have".
