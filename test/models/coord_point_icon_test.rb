require "test_helper"

class CoordPointIconTest < ActiveSupport::TestCase
  setup { @map = CoordMap.create!(name: "Icons", axes: "xyz") }

  test "a point can be marked with a character of its own" do
    point = build(icon: "\u{1FAA6}")

    assert point.valid?, point.errors.full_messages.inspect
    point.save!
    assert_equal "\u{1FAA6}", point.reload.icon
    assert_equal "circle", point.shape, "the shape is still there to fall back on"
  end

  test "an emoji built from several code points counts as one character" do
    assert build(icon: "\u{1F468}‍\u{1F469}‍\u{1F467}").valid?, "a family is one thing"
    assert build(icon: "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}").valid?, "so is a flag"
  end

  test "a sentence is refused rather than quietly cut down" do
    point = build(icon: "this is not an icon")

    assert_not point.valid?
    assert_match(/a character or two/, point.errors.full_messages.join)
  end

  test "no icon is perfectly normal" do
    assert build(icon: nil).valid?
    assert_nil build(icon: "   ").tap(&:valid?).icon, "whitespace is nothing"
  end

  private

  def build(attrs)
    @map.coord_points.new({ coords: "1 2 3", color: "#ffffff", shape: :circle }.merge(attrs))
  end
end
