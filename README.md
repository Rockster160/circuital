# Circuital

## Worlds and maps

A world holds however many maps you like — a surface, a cave layer, a second
copy at a different depth. Each map is named by you and
addressed as `/map/<world>-<map>`. The world's own address shows whichever map
it counts as its default, so `/map/everhaven` reaches EverHaven's Overworld.

Nothing has to be set up first. Make a map without naming a world and it gets
one of its own.

For a Minecraft world, **Create New World** on the map list takes just a name
and makes the world with an Overworld, a Nether at a scale of 8 and an End,
named the way the game reports them, so positions and pins from every
dimension land on the right map without anything else set up. The mod's
`/mapconfig new` asks for the same thing over JSON, and asking for a name the
server already has gets that world back, with any missing dimension filled in:

```sh
curl -X POST http://localhost:2472/worlds \
  -H "Content-Type: application/json" -H "Accept: application/json" \
  -d '{"world": {"name": "Cookie Run"}}'
```

Each of those maps also says how it should first look — a chunk grid, mobs
shown, and the Overworld and Nether each laid over the other. Those fill in
whatever a browser has never chosen for that map, and anything it has chosen
still wins.

A chunk grid keeps its lines on chunk boundaries, solid. Zoomed in past a chunk,
the lines it adds in between to count blocks by are dashed. Zoomed out, it draws
every second, fourth or eighth boundary, and ticks the ones it leaves out along
the lines it does draw, like the marks on a ruler.

The zoom level in the toolbar counts in chunks. **1×** is one line per chunk
and nothing in between; 2× splits each chunk with a dashed line, and ¼× draws
every fourth boundary. Clicking it goes to the closest 1× gets, with the chunks
as big as they go before they split, without moving the view.

A world's maps sit side by side at the left of the toolbar. A name swaps the
page over to that map in place, without leaving it; between two maps laid over
each other the same ground stays on screen, and they change places, so in the
Nether its own points are on top and the Overworld's are faded underneath. The
dot beside each of the others shows or hides its points on the map you are
looking at. Going to another dimension swaps the same way, centred on you.
Settings has a switch to stop it following. The map you left keeps coming along
underneath until you switch it off with its dot on the map you arrived at; only
that counts as a choice, not just having been there before.

Swapping keeps the zoom, the way the map is turned and every setting — grid,
theme, mobs, side or top view — as they were; this browser keeps those once for
the whole world. Only where each map was left, which of its points are taken
off, and what is laid over it belong to the one map.

Clicks go straight through your own marker to whatever is under it, so a pin you
are standing on opens as usual. Space, or the coordinates along the top, centres
on you and follows again after the map has been dragged away.

The maps in a world share one position stream, so whatever is reporting where
you are talks to the world and names which map it is on.

## Map API

Every map is reachable over JSON at its own URL — the same endpoints the canvas
uses, so anything created this way appears live on any browser already looking
at that map.

There is no authentication. Anyone who can reach the server can read and change
any map, exactly as they could through the browser.

`:map` below is the map's URL name, the last part of its address — `everhaven`
for `/map/everhaven`.

### Create a point

```sh
curl -X POST http://localhost:2472/map/everhaven/coord_points \
  -H "Content-Type: application/json" \
  -d '{"coords": "410 74 -2558", "name": "Emberfall"}'
```

`coords` takes a whole coordinate in one go, however it is written — separators
are ignored, so `410 74 -2558`, `410, 74, -2558` and `410.0 / 74.0 / -2558.0`
are the same place. Two numbers are read as X and Z (X and Y on a flat X/Y map).

Send `x`, `y` and `z` separately instead if that suits the caller better.

Everything else is optional: colour defaults to blue and shape to a circle.

| Field | |
|---|---|
| `coords` | the whole coordinate as text, instead of `x`/`y`/`z` |
| `x`, `y`, `z` | numbers. `y` is height on an X/Z + Y map |
| `name` | |
| `notes` | free text, anything worth remembering about the place |
| `color` | any CSS colour. Written back as `#rrggbb` once it has been opened in the editor |
| `shape` | `circle`, `triangle`, `square` or `star` |
| `icon` | a character to draw instead of the shape — an emoji, or anything that renders |
| `tags` | a list, or one comma separated string |
| `pinned` | draw it above everything regardless of height |
| `home` | make this the point the list counts outward from |
| `connect_to_id` | draw a line from this point to another |
| `merge` | `false` to keep this a point of its own even on top of another |

A point posted onto exactly the spot of one already on that map — the same x, y and z —
becomes part of it instead of hiding underneath. A name or icon it brings wins, anything it
leaves blank keeps what was there, tags and notes are added together, and any line it asked
for is drawn from the point that was there, which is the one that comes back. The map page's
own saves never merge, so undoing one only ever takes away what it made.

A grave — a point named `Grave`, or drawn with 🪦 — says on its label how long ago it was
added, `Grave · 3h ago`, and its editor gives the exact time.

The whole point comes back, including its new `id`:

```json
{"id": 421, "x": 410.0, "y": 74.0, "z": -2558.0, "name": "Emberfall",
 "notes": null, "color": "#0160FF", "shape": "circle", "tags": [],
 "pinned": false, "line_to_ids": [], "line_from_ids": []}
```

### Where you are

A world can be told where you are standing, which way you are looking, and
which of its maps you are on. Post it as often as you like — every browser
looking at any of that world's maps hears about it at once.

```sh
curl -X PUT http://localhost:2472/map/everhaven/here \
  -H "Content-Type: application/json" \
  -d '{"coords": "410 74 -2558", "yaw": -90, "map": "nether", "at": 1788904113855,
       "level": 29.7, "experience": 1451}'
```

An address under `/map` names a world, or one of its maps. `/map/everhaven` is
the whole of EverHaven with `map` saying which of its maps; `/map/everhaven-nether`
names that one on its own.

`yaw` is the bearing the game shows for **Facing**: 0 south, 90 west, ±180
north, −90 east. It is optional — without one there is a position but nothing
to point. `x`, `y` and `z` work in place of `coords`, and `POST` in place of
`PUT`, so a script can use whichever is easier.

`map` names one of the world's maps, by its name or its address. Leave it out
and you stay on whichever map you were already on.

Another map of the world shows nothing — unless it has the map you are on laid
over it, in which case the marker appears there too, scaled and faded to say
you are not really on that one.

`at` is unix time — milliseconds or seconds, told apart by size — for when the
sender says it was there. Messages are handled concurrently, so this is what
decides which one is newest; anything older than the position already held is
dropped. It is taken as given: a sender whose clock runs ahead of the server's,
or behind it, still knows what order it sent things in.

**Anything beyond the position is kept and shown.** What is worth saying about
a player is the sender's business, so `level`, `experience` or anything else
comes back under `details` and is written along the top of the map beside the
tools, next to where you are. Nothing here knows what any of it means — a
number is a number, `true` reads as "yes". Each push is the whole story, so a
key left out of the next one is gone, the same way the position is.

`DELETE` either address to clear it. It also comes back with the rest of the
map from `/state`.

**Tracking a point** keeps an eye on it from wherever you are. The ◎ on its row
in the points list turns it on and off. A tracked point always keeps its name
on the map, with how far it is from you under it — `340 blocks · 12 down`,
across the ground and up or down, in that map's blocks. Off screen, its arrow
at the edge is drawn larger with the name and distance beside it, even with
edge markers turned off. It is drawn over every other point and never fades
under a search. Like hiding, it is yours alone and kept per map.

**Crowded labels** give way in order. Where two names would land on each
other, the one kept is a tracked point or a mob a watch has found, then whatever
the search found, then the nearer to you, then the higher up.

### Streaming where you are

For anything pushing a position continuously there is a channel of its own, so
a stream does not drag every point and shape along on each tick. Subscribe to
`HereChannel` over `/cable` with the map's URL name, then `push` at it:

```js
const channel = consumer.subscriptions.create(
  { channel: "HereChannel", world: "everhaven" },
  { received: (data) => console.log(data.here) },
)

channel.perform("push", {
  coords: "410 74 -2558", yaw: -90, map: "nether", at: Date.now(),
  level: 29.7, experience: 1451,
})
```

Every push is answered with a broadcast of where the world now says you are,
which is how the sender knows it landed:

```json
{ "here": { "x": 410.0, "y": 74.0, "z": -2558.0, "yaw": -90.0,
            "map": "Nether", "at": 1788904113855,
            "details": { "level": 29.7, "experience": 1451 } } }
```

Anything wrong with a push comes back to whoever sent it and to nobody else, as
`{ "error": "…" }`. A push that is simply older than the position already held
is not an error — it is superseded, and says nothing.

Nothing is queued: each push overwrites the last, so a burst simply leaves you
at the newest one — stamped with `at` and settled under a row lock, so messages
handled out of order still leave you where the newest one said.

### Streaming what is moving around

Entities are the things nobody is placing by hand — players, mobs, a villager
at its post. They are streamed rather than drawn, and never edited: **the list
is everything you can see**, so anything left out of it has gone.

```sh
curl -X PUT http://localhost:2472/map/everhaven/entities \
  -H "Content-Type: application/json" \
  -d '{"map": "nether", "at": 1788904113855, "entities": [
        {"uuid": "6f3b…", "name": "Steve", "type": "player", "coords": "410 74 -2558",
         "yaw": -90, "color": "#ff8800", "health": 18.5, "level": 30},
        {"uuid": "91ac…", "type": "villager", "job": "Librarian", "x": 414, "y": 74,
         "z": -2551, "baby": false}
      ]}'
```

Only `uuid` is required — it is how one list is matched up with the next, so
whatever the sender calls the same thing each tick is what matters. Anything
with no `name` of its own is called by its `type` instead, which is the useful
half of what there is to say about a mob — send it as `type`, `entity_type` or
`entityType`, whichever your client writes. `name`, `type`, `job` and `color`
are all optional, and a position can be pasted as `coords` or given as `x`,
`y` and `z`. `map` names which of the world's maps
they are on, for the whole list or on any single entity; leave it out and they
are taken to be on the same map you are. `kind` says whether it is a `mob`
(players included), a dropped `item` or anything `other`; leave it out and it
is a mob. An item's `count` shows after its name, as in Diamond ×3.

**Which kinds are wanted is the world's to say,** so whatever is streaming
sends only those and nothing travels either way that nobody asked for. Mobs
are wanted until someone says otherwise; items and everything else are not:

```sh
curl -X PATCH http://localhost:2472/map/everhaven/streaming \
  -H "Content-Type: application/json" -d '{"item": true}'
# { "streaming": { "mob": true, "item": true, "other": false } }
```

The answer goes to everything listening on the position stream, as
`{ "streaming": {…} }` on its own, and the same object comes with every
position after that, so a sender that missed the change is put right by the
next position it pushes. `GET` on the same address says where things stand.

**Anything else you send is kept and shown.** What is worth saying about a mob
is the sender's business, so `health`, `level`, `baby` or anything else comes
back under `details` and is written beside the entity on the map and in the
list. Nothing here knows what any of it means — a number is a number, `true`
reads as "yes" — and a key that is dropped from the next list is dropped from
the entity. They come back in the order they were sent.

`at` is the sender's own stamp, carried through untouched so that a browser
can tell which of two lists is the newer however they land — for a couple of
seconds, after which an older stamp reads as a clock that has been put back
rather than a message that overtook another, and is taken anyway. An empty
list is how you say everything has gone; `DELETE` says nothing is reporting at
all.

A list is passed on whole or not at all — one bad entry is refused rather than
half delivered, and a push nobody could read reaches nobody but whoever sent
it, since it is no reason to clear everyone else's screen.

**None of this is stored.** There is no entities table and nothing to read
back: a list is checked and passed straight on. The list is replaced whole
several times a second, nothing ever asks for one by name, and anything half a
minute old is thrown away unread — keeping that in a database would be a great
deal of reading and writing to arrive back at what was already in the message.
The only thing it costs is that a browser opening between two lists sees
nothing until the next one, which is never more than a tick away.

Same channel shape as a position, on a stream of its own:

```js
const channel = consumer.subscriptions.create(
  { channel: "EntityChannel", world: "everhaven" },
  { received: (data) => console.log(data.entities) },
)

channel.perform("push", { at: Date.now(), map: "nether", entities: [...] })
```

Every push goes straight back out to everyone watching, the sender included,
which is how the sender knows it landed:

```json
{ "entities": [{ "uuid": "6f3b…", "name": "Steve", "type": "player", "job": null,
                 "color": "#ff8800", "x": 410.0, "y": 74.0, "z": -2558.0,
                 "yaw": -90.0, "map": "Nether",
                 "details": { "health": 18.5, "level": 30 } }],
  "at": 1788904113855, "stale_after": 30000 }
```

A list is as old as the moment it arrived, which is what a browser measures
against — the stamp on it was written by the sender's clock, and it is the
browser's clock reading it back. Once nothing has sent a list for
`stale_after` — half a minute — what is on screen is a picture of where things
were, so it comes off the map on its own rather than quietly showing things
that have long since wandered off.

On the map mobs are drawn as diamonds in their own colour, so nothing streamed
is ever mistaken for a place somebody put there on purpose, with a nose showing
which way it is looking. Dropped items are small squares and anything else a
small circle, so an item finder reads apart from the mobs walking over it. Beside each one is its name, its height and its
health, and nothing else: a label that would land on top of one already written is dropped,
so a long one costs its neighbours theirs. Everything the sender said is in the
panel, which has a place of its own in the toolbar and a search to go with it.
Commas search for several things at once, and any of them can say how far
from you: `hostile<10` is hostile mobs closer than ten blocks, `<10` alone is
anything that close, and `>`, `<=` and `>=` work too, so `hostile<10, slime`
finds every slime and only the hostile mobs nearby. `y` is height instead, and
`~y` how far above or below you, either way, as `<10` is across the ground:
`~y<10` is within ten blocks of your level. A sign on the number picks a side,
so `~y>+0` is above you and `~y<-20` more than twenty below. One part can
measure as often as it needs: `y<30` is anything below Y 30, `~y>-5 ~y<10`
anything from five blocks below you to ten above, `hostile ~y=0` the hostile
mobs on your level, and `~y>+0 <20` whatever is over your head within twenty
blocks. Whatever is measured from you follows you as
you move, something on another map is never near you, and something with no
height is never at any. A part starting with `!`
leaves out whatever it finds instead: `!zombi` is everything but the zombies,
and `hostile, !creeper` every hostile mob bar the creepers. Two, `!!`, take
what they find off the map altogether rather than fading it, so
`zombie, !!passive, !!neutral` makes the zombies stand out, leaves the other
hostile mobs faded, and hides the passive and neutral ones. Something watched
is never hidden. `player:alchemiblu` is that player, by name. The points search
takes commas, `!` and `!!` the same way, and fades the points it leaves out on
the map just as the tag filter does. The ⓘ beside either search opens all of this
with examples. A space and an underscore are
the same to every search on the map, so `zombie villager` finds `zombie_villager`
and `iron_farm` finds Iron Farm. As well as its name, type and
anything the sender said, every entity answers to what kind of thing it is —
`player`, `mob`, `item` or `other`, `hostile`, `neutral` or `passive`, and groups such as
`undead`, `nether`, `aquatic`, `illager` or `boss`, and `tameable` until the
sender says it is `tamed` — listed under it in the panel. Searching takes nothing off the map: the ones it leaves out are faded, the way
a point nobody is filtering for is faded, so what is being looked for stands
out of everything around it rather than out of an empty map, unless a `!!`
part takes something off.

**Watch this search**, under the search box, keeps that search running in the
background, and says so the moment it finds something it had not found
before — `piglin brute` while you dig toward a bastion, or `hostile <16` on the
way home. The page flashes red, chimes and puts a note in the corner, and with
the browser's permission, asked on the first watch, a notification goes up over
whatever else is on screen. The game hears it too, over the position's channel:
the mod puts it across the middle of the screen with a bell and a line in
chat. A watch speaks up at most once a minute, however many pages are open on
the world: everything one list brought is one alert, about the nearest, with
how many more came with it, and an entity already announced is not again for
ten minutes. Watches belong to the browser and cover the whole
world; the × on one stops it.

**Reminders**, in a panel of their own on the toolbar (`r`), say something once
in game the next time a search finds something in the world: `player:alchemiblu`
with "Run /allowall!", or `slime ~y<10` with "Catch Slimes!". They take the
entity search, where `player:` means that player being on anywhere rather than
close enough to stream. They belong to the world, so the game's `/remind` and
every page share one list, and the game does the looking, so they work with no
page open. Each change goes down the position's channel as the whole list, on
its own, and the game takes one away once it has said it:

```sh
curl http://localhost:2472/map/everhaven/reminders
curl -X POST http://localhost:2472/map/everhaven/reminders -H 'Content-Type: application/json' \
  -d '{"reminder": {"search": "player:alchemiblu", "message": "Run /allowall!"}}'
curl -X DELETE http://localhost:2472/map/everhaven/reminders/1
```

A search of nothing but `!` parts only says what to leave out, which would go
off for anything at once, so it is turned away.

The top of the Entities panel is a small table with a row each for mobs and
players, dropped items, and everything else. **Stream** is the world's, shared by
everyone looking at it: ticked, the game sends that kind; unticked, it sends
none of it, and with nothing ticked the page never opens the socket in the
first place. **Show** is this page's, and only decides what is drawn on the
map. Streamed ones stay in the list either way, since a list you cannot see is
no way to find out what is out there.

### Pushing a point at a world

Handy when a script knows the world and the map's name but not its address:

```sh
curl -X POST http://localhost:2472/map/everhaven/coord_points \
  -H "Content-Type: application/json" \
  -d '{"coords": "410 74 -2558", "name": "Fortress", "map": "nether"}'
```

Leave `map` out and it goes to the world's first map, which is all a
single-map world needs.

### Maps at a different scale

Every world has a **default map**, and every map's **scale** says how many of
that map's blocks one of its own blocks covers — 8 for a map that is a
compressed copy. Both are set on a map's edit page.

Because every scale in a world is measured against the same map, laying maps
over each other needs nothing worked out: any number of the world's other maps
can be shown at once, each converted by the two scales, each following its own
channel so points, lines, colours and names change as they change.

In the browser, Settings has a box to set it by hand, an ordering in the points
list measured from it, and a switch to turn the whole map so the way you are
looking is up.

### Read, change and remove

```sh
curl http://localhost:2472/map/everhaven/coord_points          # every point
curl http://localhost:2472/map/everhaven/coord_points/421      # just this one
curl http://localhost:2472/map/everhaven/state                 # points, shapes and the map itself

curl -X PATCH http://localhost:2472/map/everhaven/coord_points/421 \
  -H "Content-Type: application/json" -d '{"coords": "420 74 -2560"}'

curl -X DELETE http://localhost:2472/map/everhaven/coord_points/421
```

### When something is wrong

Anything rejected comes back as JSON with the reasons, rather than an error
page — `422` for something it could not accept, `404` for a map or point that
is not there.

```json
{"errors": ["X can't be blank", "Z can't be blank"]}
```

## Running it

The map server runs in the background on http://localhost:2472, started at login by a launch
agent and started again if it ever stops, so the game always has somewhere to send to.
`bin/background install` sets that up once; after that:

```sh
bin/background restart      # restart it, waiting until it answers
bin/background status       # whether it is up
bin/background log          # follow its log, in ~/Library/Logs/com.zoro.circuital.log
bin/background stop         # stop it until the next login, or bin/background start
```

Starting a server by hand on 2472 while that one is up says so and stops, rather than
failing on a taken port. Any other port starts as usual.

```sh
bin/rails db:prepare

bin/rails test              # models and the API
bin/rails test:system       # the canvas, in a real browser
```
