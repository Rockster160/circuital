# Circuital

## Worlds and maps

A world holds however many maps you like — a surface, a cave layer, a second
copy at a different depth. Each map is named by you and
addressed as `/map/<world>-<map>`. The world's own address shows whichever map
it counts as its default, so `/map/everhaven` reaches EverHaven's Overworld.

Nothing has to be set up first. Make a map without naming a world and it gets
one of its own.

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
  -d '{"coords": "410 74 -2558", "yaw": -90, "map": "nether", "at": 1788904113855}'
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

`DELETE` either address to clear it. It also comes back with the rest of the
map from `/state`.

### Streaming where you are

For anything pushing a position continuously there is a channel of its own, so
a stream does not drag every point and shape along on each tick. Subscribe to
`HereChannel` over `/cable` with the map's URL name, then `push` at it:

```js
const channel = consumer.subscriptions.create(
  { channel: "HereChannel", world: "everhaven" },
  { received: (data) => console.log(data.here) },
)

channel.perform("push", { coords: "410 74 -2558", yaw: -90, map: "nether", at: Date.now() })
```

Every push is answered with a broadcast of where the world now says you are,
which is how the sender knows it landed:

```json
{ "here": { "x": 410.0, "y": 74.0, "z": -2558.0, "yaw": -90.0,
            "map": "Nether", "at": 1788904113855 } }
```

Anything wrong with a push comes back to whoever sent it and to nobody else, as
`{ "error": "…" }`. A push that is simply older than the position already held
is not an error — it is superseded, and says nothing.

Nothing is queued: each push overwrites the last, so a burst simply leaves you
at the newest one — stamped with `at` and settled under a row lock, so messages
handled out of order still leave you where the newest one said.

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

```sh
bin/rails db:prepare
bin/rails server

bin/rails test              # models and the API
bin/rails test:system       # the canvas, in a real browser
```
