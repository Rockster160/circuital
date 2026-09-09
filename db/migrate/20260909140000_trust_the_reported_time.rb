class TrustTheReportedTime < ActiveRecord::Migration[8.0]
  def up
    # The sender's own stamp is the time, whatever our clock thinks. One
    # timestamp is enough once we are not second-guessing it.
    execute "UPDATE worlds SET here_at = here_reported_at WHERE here_reported_at IS NOT NULL"
    remove_column :worlds, :here_reported_at
  end

  def down
    add_column :worlds, :here_reported_at, :datetime
  end
end
