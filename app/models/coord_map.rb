# == Schema Information
#
# Table name: coord_maps
#
#  id           :bigint           not null, primary key
#  friendly_url :text
#  name         :text
#  created_at   :datetime         not null
#  updated_at   :datetime         not null
#
# Indexes
#
#  index_coord_maps_on_friendly_url  (friendly_url) UNIQUE
#
class CoordMap < ApplicationRecord
  has_many :coord_points, dependent: :destroy

  before_save :update_friendly_url, if: :will_save_change_to_name?

  def to_param
    friendly_url || id.to_s
  end

  private

  def update_friendly_url
    self.friendly_url = name.parameterize if name.present?
  end
end
