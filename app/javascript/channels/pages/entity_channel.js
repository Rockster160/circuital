import consumer from "channels/consumer";
import Entities from "pages/coord_maps/entities";

// A channel of its own for whatever is moving around, so a list arriving
// several times a second does not drag the whole map along with it.
// One stream for the whole world: every map works out for itself which of
// them it can show.
const world_id = document.getElementById("coord-map")?.dataset.world;

let subscription = null;

// Turned off, nothing is listened for at all: the socket is never opened, no
// list is read, and there is nothing on screen that needs explaining away.
function sync() {
  // Only a page with a map on it has a world to listen to
  if (!world_id) {
    return;
  }
  if (Entities.listening && !subscription) {
    subscription = consumer.subscriptions.create(
      { channel: "EntityChannel", world: world_id },
      {
        // Every list replaces the last one whole - anything left out has gone
        received(data) {
          Entities.adopt(data);
        },
      },
    );

    // Every push goes back out to everyone watching, the sender included,
    // which is how whatever sent it knows it landed.
    Entities.connect((list) => subscription.perform("push", list));
    Entities.connectAlerts((alert) => subscription.perform("alert", alert));
    return;
  }

  if (!Entities.listening && subscription) {
    subscription.unsubscribe();
    subscription = null;
    Entities.connect(null);
    Entities.connectAlerts(null);
    Entities.reset();
  }
}

// The world saying which kinds it wants is what turns listening on and off
Entities.onChange(sync);
sync();
