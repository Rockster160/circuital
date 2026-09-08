# Circuital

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
