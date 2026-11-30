class AddHereDetailsToWorlds < ActiveRecord::Migration[8.0]
  # Whatever else a sender says about where you are - what level you are, how
  # much experience you have, anything it thinks worth mentioning. Shown as it
  # came and never read by anything here, so it is stored as written rather
  # than as jsonb, which would reorder the keys.
  def change
    add_column :worlds, :here_details, :json, default: {}, null: false
  end
end
