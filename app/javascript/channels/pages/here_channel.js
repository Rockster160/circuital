import consumer from "channels/consumer"
import Here from "pages/coord_maps/here";
import Entities from "pages/coord_maps/entities";
import Alerts from "pages/coord_maps/alerts";
import Reminders from "pages/coord_maps/reminders";

// A channel of its own for the position, so streaming it does not drag the
// whole map along on every tick.
// One stream for the whole world: every map on it works out for itself
// whether the reported position means them
// Only a page with a map on it has a world to listen to
const canvas = document.getElementById("coord-map");

if (canvas) {
  const subscription = consumer.subscriptions.create(
    { channel: "HereChannel", world: canvas.dataset.world },
    {
      received(data) {
        // Nothing is kept but the newest: anything before it is already stale.
        // Which kinds of entity are wanted can also come on its own, with no
        // position in it to adopt.
        if ("here" in data) {
          Here.adopt(data.here);
        }
        Entities.adoptStreaming(data.streaming);
        // Something a page watching this world was waiting for has turned up
        if (data.alert) {
          Alerts.show(data.alert);
        }
        // The world's reminders, whole, whenever one is added or said
        if ("reminders" in data) {
          Reminders.adopt(data.reminders);
        }
      },
    }
  );

  // Every push is answered with the position the server ended up holding,
  // which is how whatever sent it knows it landed.
  Here.connect((position) => subscription.perform("push", position));
}
