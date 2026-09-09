import consumer from "channels/consumer"
import Here from "pages/coord_maps/here";

// A channel of its own for the position, so streaming it does not drag the
// whole map along on every tick.
// One stream for the whole world: every map on it works out for itself
// whether the reported position means them
const world_id = document.getElementById("coord-map").dataset.world;

const subscription = consumer.subscriptions.create(
  { channel: "HereChannel", world: world_id },
  {
    received(data) {
      // Nothing is kept but the newest: anything before it is already stale
      Here.adopt(data.here)
    },
  }
);

// Every push is answered with the position the server ended up holding, which
// is how whatever sent it knows it landed.
Here.connect((position) => subscription.perform("push", position));
