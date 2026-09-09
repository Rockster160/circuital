class AddHereReportedAtToWorlds < ActiveRecord::Migration[8.0]
  def change
    # When the sender said it was there, as opposed to when we heard about it.
    # Messages on one connection are handled concurrently, so they can arrive
    # out of order - this is what says which one is actually the newest.
    add_column :worlds, :here_reported_at, :datetime
  end
end
