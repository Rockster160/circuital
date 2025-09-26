class AddFriendlyUrlToCoordMap < ActiveRecord::Migration[8.0]
  def change
    add_column :coord_maps, :friendly_url, :text

    reversible do |dir|
      dir.up do
        CoordMap.find_each do |map|
          map.update!(friendly_url: map.name.parameterize)
        end
      end
    end

    add_index :coord_maps, :friendly_url, unique: true
  end
end
