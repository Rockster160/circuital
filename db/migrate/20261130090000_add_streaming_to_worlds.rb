class AddStreamingToWorlds < ActiveRecord::Migration[8.0]
  # Which kinds of entity the map wants sent to it. Only what someone has
  # changed is written down; World::STREAMING says what everything starts as.
  def change
    add_column :worlds, :streaming, :json, default: {}, null: false
  end
end
