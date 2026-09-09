# Reads a coordinate out of a line of text, however it happens to be written.
#
# Separators are ignored entirely, so all of these are the same place:
#
#   410, 74, -2558
#   410 74 -2558
#   410.0 / 74.0 / -2558.0
#
# Two numbers are the pair the map is built around - x and z for a Minecraft
# map, x and y for a flat one. Anything else reads as nothing.
module Coordinates
  NUMBER = /-?\d+(?:\.\d+)?/

  # Half a turn either way, the way the game writes a bearing
  def self.wrap_degrees(degrees)
    ((degrees.to_f + 180) % 360) - 180
  end

  # The game measures bearings from south, turning towards west: 0 is south,
  # 90 west, 180 north and -90 east.
  def self.heading(degrees)
    return nil if degrees.nil?

    radians = wrap_degrees(degrees) * Math::PI / 180

    [-Math.sin(radians), 0.0, Math.cos(radians)].map { |value| value.round(10) + 0.0 }
  end

  def self.parse(text, axes: "xyz")
    numbers = text.to_s.scan(NUMBER).map(&:to_f)

    case numbers.length
    when 3 then numbers
    when 2 then axes.to_s == "xy" ? [numbers[0], numbers[1], nil] : [numbers[0], nil, numbers[1]]
    end
  end
end
