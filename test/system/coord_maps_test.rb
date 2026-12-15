require "application_system_test_case"

class CoordMapsTest < ApplicationSystemTestCase
  setup do
    @map = CoordMap.create!(name: "Test World", axes: "xyz")
    @home = @map.coord_points.create!(x: 100, y: 70, z: -200, name: "Home", color: "#ff0000", shape: :circle, tags: "base, portal")
    @mine = @map.coord_points.create!(x: 400, y: 12, z: -600, name: "Deep Mine", color: "#00ff00", shape: :square, tags: "mine")
    @home.lines_from.create!(line_to: @mine)

    @nether = @map.world.coord_maps.create!(name: "Test Deep", axes: "xyz", scale: 8)
    @nether_hub = @nether.coord_points.create!(x: 100, y: 64, z: -200, name: "Hub", color: "#0000ff", shape: :star)

    # The browser is shared between tests, so clear anything an earlier test
    # deliberately logged before this one starts watching
    console_errors
  end

  # Points arrive over the cable a moment after the page loads, and the first
  # delivery also fits the view, so anything measuring the map has to wait.
  def wait_for_points(count = 2)
    wait_until { page.evaluate_script("window.Point.points.length") >= count }
    assert_equal count, page.evaluate_script("window.Point.points.length")
  end

  # Cmd held down, swept from one spot on the canvas to another
  def turn_map(from:, to:)
    page.execute_script(<<~JS, from[0], from[1], to[0], to[1])
      const [canvas] = [window.map.canvas];
      const [x1, y1, x2, y2] = arguments;
      const event = (type, x, y) => canvas.dispatchEvent(new MouseEvent(type, {
        bubbles: true, button: 0, metaKey: true, clientX: x, clientY: y,
      }));
      event("mousedown", x1, y1);
      event("mousemove", (x1 + x2) / 2, (y1 + y2) / 2);
      event("mousemove", x2, y2);
      event("mouseup", x2, y2);
    JS
  end

  # A whole list, as something streaming them would send it, waiting until the
  # server has said it back
  def push_entities(entities, at: "Date.now()")
    taken = page.evaluate_script("window.Entities.received")

    # Sent until the socket is actually open, then waited on: every list goes
    # back out to everyone watching, which is how the sender knows it landed
    wait_until { page.evaluate_script("!!window.Entities.push(#{entities.to_json}, { at: #{at} })") }
    wait_until { page.evaluate_script("window.Entities.received") > taken }
  end

  # New Shape lives in the Points panel, which has to be open to reach it
  def open_new_shape
    find(".map-tool[data-panel='#map-index']").click unless page.has_css?("#map-index.open", wait: 0)
    find("#new-shape").click
  end

  def listed_names
    all("#point-list .point-row .point-name").map { |row| row.text.delete("⌂◎").strip }
  end

  # Generous, because it is not measuring anything: the whole suite runs a
  # browser per core at once, and a page waiting its turn behind thirteen
  # others can take a while to hear back over the socket. Nothing waits the
  # full time unless it is about to fail anyway.
  def wait_until(timeout: 20)
    deadline = Time.now + timeout
    sleep 0.05 until yield || Time.now > deadline
    yield
  end

  # /map/everhaven is a world address, and the map it shows is called something
  # else entirely - the points still have to arrive
  test "a world's address shows its map, points and all" do
    world = @map.world
    world.coord_maps.create!(name: "Downstairs", axes: "xyz")
    @map.update!(name: "Renamed Away")

    visit "/map/#{world.friendly_url}"
    wait_for_points

    assert_equal @map.id, page.evaluate_script("window.map.id")
    assert_selector "canvas#coord-map"
    find(".map-tool[data-panel='#map-index']").click
    assert_selector "#point-list .point-row", count: 2
    assert_empty console_errors
  end

  test "the map boots without console errors" do
    visit coord_map_path(@map)

    assert_selector "canvas#coord-map"
    assert page.evaluate_script("!!window.map"), "the map never initialised"
    assert_equal "z", page.evaluate_script("window.map.verticalAxis")
    assert page.evaluate_script("window.map.hasElevation")


    assert_empty console_errors
  end

  test "the list can be walked outward from a start point" do
    # Two clusters: one round Home, one a long way east
    near = @map.coord_points.create!(x: 140, y: 70, z: -220, name: "Shed", color: "#fff", shape: :circle)
    far = @map.coord_points.create!(x: 9000, y: 70, z: -200, name: "Outpost", color: "#fff", shape: :circle)
    farther = @map.coord_points.create!(x: 9050, y: 70, z: -240, name: "Quarry", color: "#fff", shape: :circle)

    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points(5)

    # By name to begin with
    assert_equal ["Deep Mine", "Home", "Outpost", "Quarry", "Shed"], listed_names

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    check "home"
    find("input[type=submit]").click
    wait_until { @map.reload.home_point_id == @home.id }

    select "Nearest first", from: "point-order"
    assert_text "Counting outward from Home"

    names = listed_names
    assert_equal "Home", names.first, names.inspect
    assert_equal ["Home", "Shed", "Deep Mine"], names.first(3), "its own cluster before the far one"
    assert_equal ["Outpost", "Quarry"].sort, names.last(2).sort, names.inspect

    # The start point is marked in the list
    assert find(".point-row", text: "Home").has_css?(".home-marker")
    assert_no_selector ".point-row .home-marker", count: 2

    # And the choice is remembered
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points(5)
    assert_equal "Home", listed_names.first
    assert_empty console_errors

    assert_equal [near.id, far.id, farther.id].sort, @map.coord_points.where.not(id: [@home.id, @mine.id]).ids.sort
  end

  test "setting home moves the marker off whichever point had it" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_selector "label.check", text: "Set as Home"
    check "home"
    find("input[type=submit]").click
    wait_until { @map.reload.home_point_id == @home.id }
    assert_selector ".point-row .home-marker", count: 1
    assert find(".point-row", text: "Home").has_css?(".home-marker")

    # Ticking it on another point hands it over
    page.execute_script("window.Point.edit(window.Point.find(#{@mine.id}))")
    assert_not find("input#home").checked?, "it is not ticked on a point that does not hold it"
    check "home"
    find("input[type=submit]").click

    wait_until { @map.reload.home_point_id == @mine.id }
    assert_selector ".point-row .home-marker", count: 1
    assert find(".point-row", text: "Deep Mine").has_css?(".home-marker")
    assert_not find(".point-row", text: "Home").has_css?(".home-marker"), "the old one lets go"
    assert_empty console_errors
  end

  test "a colour can be carried from one thing to another" do
    visit coord_map_path(@map)
    wait_for_points

    # Home is red to begin with, the mine green
    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_equal "#ff0000", find("input#color").value
    find("#point-form [data-copy-color]").click
    assert_selector ".toast", text: "Copied #ff0000"

    page.execute_script("window.Point.edit(window.Point.find(#{@mine.id}))")
    assert_equal "#00ff00", find("input#color").value
    find("#point-form [data-paste-color]").click
    assert_equal "#ff0000", find("input#color").value
    find("input[type=submit]").click

    wait_until { @mine.reload.color == "#ff0000" }
    assert_equal "#ff0000", @mine.reload.color

    # The same colour carries over to a shape, which has its own form. Making
    # one is in the Points panel, not the toolbar.
    assert_no_selector ".map-toolbar #new-shape"
    open_new_shape
    assert_equal "#4488ff", find("#shape_color").value
    find("#shape-form [data-paste-color]").click
    assert_equal "#ff0000", find("#shape_color").value
  end

  test "pasting a colour before copying one says so" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.Point.new({ h: 1, v: 1 })")
    find("#point-form [data-paste-color]").click

    assert_selector ".toast-error", text: "copy one first"
  end

  test "the start point can be cleared and deleting it does no harm" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@mine.id}))")
    check "home"
    find("input[type=submit]").click
    wait_until { @map.reload.home_point_id == @mine.id }

    # Saving a different point must not steal or clear it
    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    find("input[type=submit]").click
    sleep 0.4
    assert_equal @mine.id, @map.reload.home_point_id

    # Unticking it clears it
    page.execute_script("window.Point.edit(window.Point.find(#{@mine.id}))")
    assert find("input#home").checked?, "it comes back ticked on the point that holds it"
    uncheck "home"
    find("input[type=submit]").click
    wait_until { @map.reload.home_point_id.nil? }
    assert_nil @map.reload.home_point_id

    # And deleting the start point simply leaves the map without one
    @map.update!(home_point: @mine)
    page.execute_script("window.Point.find(#{@mine.id}).destroy()")
    wait_until { !CoordPoint.exists?(@mine.id) }
    assert_nil @map.reload.home_point_id
  end

  test "a point can be taken off the map and put back" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    assert_equal 2, page.evaluate_script("window.Point.shown.length")

    row = find(".point-row", text: "Deep Mine")
    row.hover
    row.find("button[title='Hide from the map']").click

    assert_selector ".point-row.off", text: "Deep Mine"
    assert_equal 1, page.evaluate_script("window.Point.shown.length")
    assert_equal "Home", page.evaluate_script("window.Point.shown[0].name")
    assert_equal 2, page.evaluate_script("window.Point.points.length"), "still there, just not drawn"
    assert_equal 2, @map.coord_points.count, "and certainly not deleted"

    # It is still listed, so it can be brought back. The way back sits in the
    # panel header, holding its place, so hiding a row never shifts the list
    # out from under the cursor.
    assert_selector ".point-row", text: "Deep Mine"
    assert_selector "#show-hidden", text: "show 1 hidden"

    # Remembered across a reload
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points
    assert_equal 1, page.evaluate_script("window.Point.shown.length")

    find("#show-hidden").click
    assert_no_selector ".point-row.off"
    assert_equal 2, page.evaluate_script("window.Point.shown.length")
    assert_empty console_errors
  end

  test "a shape can be taken off the map too" do
    @map.coord_shapes.create!(kind: :polygon, name: "Zone", color: "#4488ff",
                              definition: "0 0\n100 0\n100 100")

    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points
    wait_until { page.evaluate_script("window.Shape.shapes.length") == 1 }

    row = find("#shape-list .point-row", text: "Zone")
    row.hover
    row.find("button[title='Hide from the map']").click

    assert_selector "#shape-list .point-row.off", text: "Zone"
    assert_equal 1, page.evaluate_script("window.Shape.shapes.length"), "still known"
    assert_equal 1, @map.coord_shapes.count

    row = find("#shape-list .point-row", text: "Zone")
    row.hover
    row.find("button[title='Show on the map']").click
    assert_no_selector "#shape-list .point-row.off"
  end

  test "the zoom level counts in chunks, and clicking it goes back to 1x" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    select "Chunks — 16, 32, 64, 512…", from: "setting-grid-step"

    find("#zoom-level").click
    assert_selector "#zoom-level", text: "1×"
    assert_equal 16, page.evaluate_script("window.map.gridSpacing")

    page.execute_script("window.map.setZoom(window.map.zoom / 4)")
    assert_selector "#zoom-level", text: "1/4×"
    assert_equal 64, page.evaluate_script("window.map.gridSpacing")
    assert_match(/3 between are ticked/, find("#zoom-level")["title"])
    assert_empty console_errors
  end

  test "the points index lists, filters and jumps" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    assert_selector "#point-list .point-row", count: 2
    assert_text "Home"
    assert_text "100 70 -200"

    fill_in "point-search", with: "mine"
    assert_selector "#point-list .point-row", count: 1
    assert_text "Deep Mine"

    # A space and an underscore are the same thing to look for
    fill_in "point-search", with: "deep_mine"
    assert_selector "#point-list .point-row", count: 1

    # A "!" leaves out what it finds
    fill_in "point-search", with: "!mine"
    assert_selector "#point-list .point-row", count: 1
    within("#point-list") { assert_no_text "Deep Mine" }

    fill_in "point-search", with: ""
    assert_selector "#point-list .point-row", count: 2

    # Tag filtering fades rather than hides
    find("#tag-filter .tag-chip", text: "mine").click
    assert_selector "#point-list .point-row", count: 2
    assert_selector "#point-list .point-row.dimmed", count: 1

    find("#tag-filter .tag-chip", text: "show all").click
    assert_no_selector "#point-list .point-row.dimmed"

    find(".point-row", text: "Deep Mine").find(".point-label").click
    assert_in_delta 400, page.evaluate_script("window.map.absX(window.map.width / 2)"), 5
    assert_in_delta(-600, page.evaluate_script("window.map.absV(window.map.height / 2)"), 5)
  end

  test "a grave says how long ago it was dug" do
    @map.coord_points.create!(x: 0, y: 64, z: 0, name: "Grave", icon: "🪦", created_at: 3.hours.ago)
    @map.coord_points.create!(x: 20, y: 64, z: 0, name: "Graveyard", created_at: 3.hours.ago)
    visit coord_map_path(@map)
    wait_for_points(4)

    titles = page.evaluate_script("window.Point.points.map((point) => point.title)")
    assert_includes titles, "Grave · 3h ago"
    assert_includes titles, "Graveyard", "only a grave carries its age"
    assert_includes titles, "Home"
  end

  test "zooming holds the spot under the cursor" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.map.setZoom(1); window.map.x = -100; window.map.y = -100")
    before = page.evaluate_script("window.map.absX(300)")
    page.execute_script("window.map.zoomAt(300, 200, 2.5)")
    after = page.evaluate_script("window.map.absX(300)")

    assert_in_delta before, after, 0.001
    assert_operator page.evaluate_script("window.map.zoom"), :>, 1
  end

  test "renaming a map keeps everything it was set up with" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    select "Paper", from: "setting-theme"
    check "setting-compass"
    assert_selector "body[data-map-contrast='light']"

    # Renamed, so its address changes - and with it, the old key
    was = @map.friendly_url
    @map.update!(name: "Renamed Entirely")
    assert_not_equal was, @map.reload.friendly_url

    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    assert_equal "paper", page.evaluate_script("document.querySelector('#setting-theme').value"),
                 "a rename should not dump the settings"
    assert_selector "body[data-map-contrast='light']"
  end

  test "settings change the theme and stick across a reload" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-settings']").click

    select "Light", from: "setting-theme"
    assert_selector "body[data-map-contrast='light']"

    visit coord_map_path(@map)
    assert_selector "body[data-map-contrast='light']"
    assert_equal "light", page.evaluate_script("document.querySelector('#setting-theme').value")
  end

  test "going to another of the world's maps keeps the settings and the zoom" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    select "Light", from: "setting-theme"
    uncheck "setting-compass"
    page.execute_script("window.map.setZoom(3.5)")
    find(".panel-close").click

    find("#map-switch .switch-map", text: @nether.name).find(".switch-name").click
    wait_until { page.evaluate_script("window.map.name") == @nether.name }

    assert_selector "body[data-map-contrast='light']"
    assert_in_delta 3.5, page.evaluate_script("window.map.zoom"), 0.001
    find(".map-tool[data-panel='#map-settings']").click
    assert_not find("#setting-compass").checked?

    # What is laid over a map is still that map's own
    assert_not_includes page.evaluate_script("window.Overlay.entries.map((entry) => entry.slug)"),
                        @nether.friendly_url
  end

  test "the legend reports the scale of the view" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-legend']").click

    assert_text "blocks per square"
    assert_text(/View covers [\d,]+ × [\d,]+ blocks/)
    assert_text "Alt + click line"
  end

  test "a new point is created once, with its height and tags" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    page.execute_script("window.Point.new({ x: 42, v: -84 })")
    assert_selector ".modal-wrapper.show"

    # Coordinates sit on one row, and the map uses all three
    assert_equal "42", find("input#x").value
    assert_selector ".field-y:not(.hidden)"
    assert_selector ".field-z:not(.hidden)"

    fill_in "y", with: 64
    fill_in "name", with: "Outpost"
    fill_in "tags", with: "base"
    find("input#pinned").click
    find("input[type=submit]").click

    assert_no_selector ".modal-wrapper.show"
    assert_selector ".point-row", text: "Outpost"

    point = @map.coord_points.find_by(name: "Outpost")
    assert_equal [42, 64, -84], [point.x, point.y, point.z].map(&:to_i)
    assert_equal ["base"], point.tags
    assert point.pinned
    assert_equal 1, @map.coord_points.where(name: "Outpost").count, "the point was created twice"
    assert_empty console_errors
  end

  test "enter in the form saves exactly one point" do
    visit coord_map_path(@map)

    page.execute_script("window.Point.new({ x: 7, v: -7 })")
    fill_in "name", with: "Once"
    find("input#name").send_keys(:enter)

    assert_no_selector ".modal-wrapper.show"
    wait_until { @map.coord_points.exists?(name: "Once") }
    sleep 0.5 # a second submit would land in this window
    assert_equal 1, @map.coord_points.where(name: "Once").count
  end

  test "dragging out a new point makes two points and a line, not four" do
    visit coord_map_path(@map)
    wait_for_points

    canvas = find("canvas#coord-map")
    page.driver.browser.action
        .move_to(canvas.native, -200, -100)
        .pointer_down(:right)
        .move_by(60, 40)
        .move_by(60, 40)
        .pointer_up(:right)
        .perform

    wait_until { @map.coord_points.count == 4 }
    assert_equal 4, @map.coord_points.count, "a right drag should leave exactly two new points"

    from, to = @map.coord_points.order(:id).last(2)
    assert_equal [to.id], from.reload.line_to_ids
    assert_empty console_errors
  end

  test "undo reverses a delete and redo puts it back" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    find(".point-row", text: "Deep Mine").hover
    find(".point-row", text: "Deep Mine").find("button[title='Delete']").click
    wait_until { @map.coord_points.count == 1 }
    assert_equal 1, @map.coord_points.count

    assert_equal "delete Deep Mine", page.evaluate_script("window.History.nextUndo.label")
    page.execute_script("window.History.undo()")
    wait_until { @map.coord_points.count == 2 }
    assert_equal 2, @map.coord_points.count
    assert @map.coord_points.exists?(name: "Deep Mine")

    # The point came back with a new id, so redo has to chase it - once the
    # page has heard what that id is
    back = @map.coord_points.find_by!(name: "Deep Mine").id
    wait_until { page.evaluate_script("!!window.Point.find(#{back})") }
    page.execute_script("window.History.redo()")
    wait_until { @map.coord_points.count == 1 }
    assert_equal 1, @map.coord_points.count
    assert_not @map.coord_points.exists?(name: "Deep Mine")
  end

  test "a rejected write is reported and the canvas is put back" do
    visit coord_map_path(@map)
    wait_for_points

    # Drag a point somewhere the server will refuse, the way a failed save used
    # to leave the canvas showing a change that never happened
    page.execute_script(<<~JS)
      const point = window.Point.find(#{@home.id});
      point.x = 999;
      point.save({ x: null });
    JS

    assert_selector ".toast-error"
    wait_until { page.evaluate_script("window.Point.find(#{@home.id}).x") == 100 }
    assert_equal 100, page.evaluate_script("window.Point.find(#{@home.id}).x")
    assert_equal 100, @home.reload.x
  end

  test "a point can be marked with an icon of its own" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    fill_in "icon", with: "\u{1FAA6}"
    find("input[type=submit]").click

    wait_until { @home.reload.icon.present? }
    assert_equal "\u{1FAA6}", @home.reload.icon

    # It stands in for the shape in the list as well as on the map
    row = find(".point-row", text: "Home")
    assert row.has_css?(".point-icon", text: "\u{1FAA6}")
    assert_not row.has_css?("svg.shape-icon"), "no shape it is not using"

    # And it comes back when the point is opened again
    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_equal "\u{1FAA6}", find("input#icon").value
    assert_equal "circle", find("select#shape").value, "the shape is still underneath it"
    assert_empty console_errors
  end

  test "an icon that is really a sentence is refused" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    fill_in "icon", with: "not actually an icon"
    find("input[type=submit]").click

    assert_selector ".toast-error", text: "a character or two"
    assert_nil @home.reload.icon

    # The form comes back with what was typed rather than losing it
    assert_selector ".modal-wrapper.show #point-form"
    assert_equal "not actually an icon", find("input#icon").value
    assert_equal "Home", find("input#name").value
  end

  test "the index draws each point's own shape" do
    star = @map.coord_points.create!(x: 1, y: 2, z: 3, name: "Starred", color: "#ffcc00", shape: :star, pinned: true)

    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points(3)

    circle = find(".point-row", text: "Home")
    assert_selector ".point-row svg.shape-icon", count: 3
    assert circle.has_css?("svg.shape-icon circle", count: 1), "an unpinned circle should draw one circle"

    square = find(".point-row", text: "Deep Mine")
    assert square.has_css?("svg.shape-icon rect"), "a square point should draw a rect"

    starred = find(".point-row", text: "Starred")
    assert starred.has_css?("svg.shape-icon polygon"), "a star point should draw a polygon"
    # The ring the canvas draws around a pinned point shows up here too
    assert starred.has_css?("svg.shape-icon circle"), "a pinned point should draw its ring"
    assert_equal star.id, @map.coord_points.find_by(name: "Starred").id
  end

  test "notes can be left on a point and are worth scanning in the list" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_equal "", find("textarea#notes").value

    fill_in "notes", with: "bed and enderchest\nnether portal out the back"
    find("input[type=submit]").click

    wait_until { @home.reload.notes.present? }
    assert_equal "bed and enderchest\nnether portal out the back", @home.reload.notes

    # The first line shows in the list, with the rest on a hover
    row = find(".point-row", text: "Home")
    assert row.has_css?(".point-notes", text: "bed and enderchest")
    assert_equal @home.notes, row.find(".point-notes")["title"]

    # ...and searching covers them
    fill_in "point-search", with: "enderchest"
    assert_selector "#point-list .point-row", count: 1
    assert_text "Home"

    # It comes back when the point is opened again
    fill_in "point-search", with: ""
    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_equal @home.notes, find("textarea#notes").value
    assert_empty console_errors
  end

  test "notes can be left on a shape too" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    open_new_shape

    select "Area or path", from: "shape_kind"
    fill_in "shape_name", with: "Quarry"
    fill_in "shape_definition", with: "0 0\n100 0\n100 100"
    fill_in "shape_notes", with: "dug to bedrock already"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    assert_equal "dug to bedrock already", @map.coord_shapes.sole.notes
    assert_selector "#shape-list .point-notes", text: "dug to bedrock already"

    row = find("#shape-list .point-row", text: "Quarry")
    row.hover
    row.find("button[title='Edit']").click
    assert_equal "dug to bedrock already", find("#shape_notes").value
  end

  test "connections are managed from the point form" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_selector ".modal-wrapper.show"
    assert_selector ".connection", text: "Deep Mine"

    find(".connection", text: "Deep Mine").find("button", text: "remove").click
    wait_until { @home.reload.line_to_ids.empty? }
    assert_empty @home.reload.line_to_ids

    select "Deep Mine (400 12 -600)", from: "connect-target"
    click_button "Connect"
    wait_until { @home.reload.line_to_ids.any? }
    assert_equal [@mine.id], @home.reload.line_to_ids
  end

  test "cmd dragging turns the map and cmd clicking the rose straightens it" do
    visit coord_map_path(@map)
    wait_for_points

    assert_equal 0, page.evaluate_script("window.map.rotation")

    # Grab the map to the right of centre and sweep downward
    turn_map(from: [900, 500], to: [500, 900])
    assert_operator page.evaluate_script("window.map.rotation").abs, :>, 0.5

    # Points, and the arrows for the ones off screen, follow the turn
    assert_empty console_errors

    # It survives a reload, since it is kept with the pan and zoom. That write
    # is held back until the drag settles, so give it that moment.
    turned = page.evaluate_script("window.map.rotation")
    sleep 0.5
    visit coord_map_path(@map)
    wait_for_points
    assert_in_delta turned, page.evaluate_script("window.map.rotation"), 0.001

    # Cmd clicking the rose puts north back up
    page.execute_script(<<~'JS')
      const [cx, cy] = window.compass.centre();
      window.map.canvas.dispatchEvent(new MouseEvent("mousedown", {
        bubbles: true, button: 0, metaKey: true, clientX: cx, clientY: cy,
      }));
    JS
    assert_equal 0, page.evaluate_script("window.map.rotation")
    assert_selector ".toast", text: "North is up again"
  end

  test "a plain drag still pans while the map is turned" do
    visit coord_map_path(@map)
    wait_for_points
    page.execute_script("window.map.setRotation(Math.PI / 2)")

    before = page.evaluate_script("[window.map.x, window.map.y]")
    canvas = find("canvas#coord-map")
    page.driver.browser.action
        .move_to(canvas.native, 0, 0)
        .pointer_down(:left)
        .move_by(80, 0)
        .move_by(80, 0)
        .pointer_up(:left)
        .perform

    after = page.evaluate_script("[window.map.x, window.map.y]")
    assert_operator (after[1] - before[1]).abs, :>, 10, "a sideways drag moves the turned map up or down"
    assert_in_delta before[0], after[0], 5, "and barely at all across"
    assert_empty console_errors
  end

  test "the grid can step in chunks instead of tens" do
    visit coord_map_path(@map)
    wait_for_points
    page.execute_script("window.map.setZoom(1); window.map.x = 0; window.map.y = 0")

    find(".map-tool[data-panel='#map-settings']").click
    assert_equal "decimal", page.evaluate_script("document.querySelector('#setting-grid-step').value")
    decimal = page.evaluate_script("window.map.spacing()")
    assert_equal 0, decimal % 10, "decimal steps are round tens"

    select "Chunks — 16, 32, 64, 512…", from: "setting-grid-step"
    chunks = page.evaluate_script("window.map.spacing()")
    assert_equal 0, Math.log2(chunks) % 1, "chunk steps are powers of two"
    assert_equal 0, chunks % 16, "so they land on chunk boundaries"

    # Remembered for this map. The view is refitted on the way back in, so the
    # step itself will differ - what has to survive is the choice.
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    assert_equal "chunks", page.evaluate_script("document.querySelector('#setting-grid-step').value")
    assert_equal 0, Math.log2(page.evaluate_script("window.map.spacing()")) % 1
  end

  test "where you are can be set, drawn, and cleared" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    assert_text "Nothing has said where you are yet"

    fill_in "here-coords", with: "410 74 -2558"
    fill_in "here-yaw", with: "-90"
    click_button "Set"

    wait_until { page.evaluate_script("!!window.Here.state") }
    assert_equal 410, page.evaluate_script("window.Here.state.x")
    assert_equal(-90, page.evaluate_script("window.Here.state.yaw"))
    # -90 is east, which points right across the screen
    assert_in_delta 0, page.evaluate_script("window.Here.flatAngle()"), 0.0001
    assert_text "410 74 -2558, facing -90°, just now"

    # It sits at the top of the points list, and centres the map when clicked
    find(".map-tool[data-panel='#map-index']").click
    within("#here-row") do
      assert_selector ".point-name", text: "Here"
      assert_selector ".point-coords", text: "410 74 -2558 · facing -90°"
      find(".point-label").click
    end
    assert_in_delta 410, page.evaluate_script("window.map.absX(window.map.width / 2)"), 5
    assert_in_delta(-2558, page.evaluate_script("window.map.absV(window.map.height / 2)"), 5)

    find(".map-tool[data-panel='#map-settings']").click

    # It reaches a browser that was not the one that set it
    assert_equal 410.0, @map.world.reload.here_x

    click_button "Clear"
    wait_until { !page.evaluate_script("!!window.Here.state") }
    assert_text "Nothing has said where you are yet"
    assert_nil @map.world.reload.here

    find(".map-tool[data-panel='#map-index']").click
    assert_no_selector "#here-row .point-row", visible: :all
    assert_empty console_errors
  end

  # What is worth saying about a player is the sender's business, so it is
  # shown as it came - up beside the tools, since it is about you rather than
  # about any one place on the map
  test "where you are, and whatever else is said about you, reads off the top bar" do
    visit coord_map_path(@map)
    wait_for_points

    assert_no_selector "#here-readout", visible: true

    page.execute_script(
      %{window.Here.push({ coords: "410 74 -2558", yaw: -90, level: 29.7, experience: 1451 })},
    )
    wait_until { page.evaluate_script("window.Here.known") }

    within("#here-readout") do
      assert_selector "#readout-coords", text: "410 74 -2558"
      assert_selector ".entity-detail", text: /level\s+29.7/
      assert_selector ".entity-detail", text: /experience\s+1451/
      assert_no_selector "#readout-elsewhere", text: /\S/
    end

    # Clicking the coordinates centres on you, the way the points list does
    find("#readout-coords").click
    assert_in_delta 410, page.evaluate_script("window.map.absX(window.map.width / 2)"), 5

    # A push that says nothing about you clears what the last one said
    page.execute_script(%{window.Here.push({ coords: "1 2 3" })})
    wait_until { page.evaluate_script("window.Here.state.x") == 1 }
    within("#here-readout") { assert_no_selector ".entity-detail" }

    page.execute_script("window.Here.adopt(null)")
    assert_no_selector "#here-readout", visible: true
    assert_empty console_errors
  end

  test "the top bar says when the position it is showing is on another map" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script(%{window.Here.push({ coords: "100 64 -200", map: "#{@nether.name}" })})
    wait_until { page.evaluate_script("window.Here.known") }

    within("#here-readout") do
      assert_selector "#readout-coords", text: "100 64 -200"
      assert_selector "#readout-elsewhere", text: "on #{@nether.name}"
    end
    assert_empty console_errors
  end

  test "a position on an overlaid map shows through onto this one" do
    visit coord_map_path(@map)
    wait_for_points

    # On the other map of this world, which is not being shown
    page.execute_script(%{window.Here.push({ coords: "100 64 -200", yaw: -90, map: "#{@nether.name}" })})
    wait_until { page.evaluate_script("window.Here.known") }

    assert_not page.evaluate_script("window.Here.onThisMap")
    assert_not page.evaluate_script("window.Here.active"), "nowhere to draw it yet"
    assert_nil page.evaluate_script("window.Here.plane()")

    find(".map-tool[data-panel='#map-settings']").click
    assert_text "on #{@nether.name} — lay that map over this one to see it"

    # Laying that map over this one brings it into view, scaled the same way
    # that map's points are
    find("#map-switch .switch-show[title*='Test Deep'][title*='×8']").click
    wait_until { page.evaluate_script("window.Here.active") }

    assert_equal 800, page.evaluate_script("window.Here.plane()[0]")
    assert_equal(-1600, page.evaluate_script("window.Here.plane()[1]"))
    assert_text "shown here scaled"

    # And it is listed, saying where it really is
    find(".map-tool[data-panel='#map-index']").click
    within("#here-row") do
      assert_selector ".point-name", text: "Here"
      assert_selector ".point-coords", text: "100 64 -200"
      assert_selector ".point-notes", text: "on #{@nether.name}"
    end

    # Taking that map away takes the marker with it
    find(".map-tool[data-panel='#map-settings']").click
    find("#map-switch .switch-show[title*='Test Deep'][title*='×8']").click
    assert_not page.evaluate_script("window.Here.active")
    assert page.evaluate_script("window.Here.known"), "still known, just nowhere to show it"
    assert_empty console_errors
  end

  test "the list can be ordered by what is closest to you" do
    @map.coord_points.create!(x: 9000, y: 70, z: -200, name: "Far", color: "#fff", shape: :circle)

    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points(3)

    find(".map-tool[data-panel='#map-settings']").click
    fill_in "here-coords", with: "420 12 -600"
    click_button "Set"
    wait_until { page.evaluate_script("!!window.Here.state") }

    find(".map-tool[data-panel='#map-index']").click
    select "Nearest to Here", from: "point-order"

    assert_text "Measured from where you are"
    assert_equal ["Deep Mine", "Home", "Far"], listed_names

    # With nothing to measure from it says so rather than pretending
    find(".map-tool[data-panel='#map-settings']").click
    click_button "Clear"
    wait_until { !page.evaluate_script("!!window.Here.state") }
    find(".map-tool[data-panel='#map-index']").click
    assert_text "Nowhere to measure from, so this is by name for now"
  end

  test "a position streamed over the socket comes straight back" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script(<<~'JS')
      window.Here.push({ coords: "410 74 -2558", yaw: -90 });
    JS

    wait_until { page.evaluate_script("!!window.Here.state") }
    assert_equal 410, page.evaluate_script("window.Here.state.x")
    assert_equal(-90, page.evaluate_script("window.Here.state.yaw"))
    assert_equal @map.name, page.evaluate_script("window.Here.state.map")
    assert page.evaluate_script("!!window.Here.state.at"), "and when it was set"
    assert_equal 410.0, @map.world.reload.here_x

    # A burst is handled concurrently, so the pushes are stamped on the way out
    # and the newest wins however they land.
    #
    # What is checked here is what a browser ends up showing. Where the server
    # ends up is settled by a row lock, and a system test cannot see that
    # working: it pins one database connection and lends it to the server, so
    # the lock has nothing to block against and two messages interleave on the
    # one connection. WorldConcurrencyTest does that part, on real ones.
    page.execute_script(<<~'JS')
      const start = Date.now();
      [1, 2, 3, 4, 5].forEach((n) =>
        window.Here.push({ x: n * 100, y: 64, z: 0, at: start + n * 1000 }),
      );
    JS
    wait_until { page.evaluate_script("window.Here.state.x") == 500 }
    sleep 0.4
    assert_equal 500, page.evaluate_script("window.Here.state.x")
    assert_empty console_errors
  end

  test "moving to another map in the world takes you off this one" do
    other = @map.world.coord_maps.create!(name: "Downstairs", axes: "xyz")

    visit coord_map_path(@map)
    wait_for_points

    page.execute_script('window.Here.push({ x: 1, y: 2, z: 3 })')
    wait_until { page.evaluate_script("!!window.Here.state") }

    page.execute_script(%{window.Here.push({ x: 9, y: 9, z: 9, map: "#{other.name}" })})
    wait_until { !page.evaluate_script("!!window.Here.state") }

    # It is still known, just not here
    assert_equal other.id, @map.world.reload.here_map_id
  end

  test "the map keeps you in view until it is dragged, then you can pick it up again" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    check "setting-follow-here-pan"

    page.execute_script('window.Here.push({ x: 4000, y: 64, z: -4000 })')
    wait_until { page.evaluate_script("!!window.Here.state") }
    wait_until { (page.evaluate_script("window.map.absX(window.map.width / 2)") - 4000).abs < 5 }
    assert_in_delta(-4000, page.evaluate_script("window.map.absV(window.map.height / 2)"), 5)

    # Taking the map somewhere yourself stops it
    find(".panel-close").click
    canvas = find("canvas#coord-map")
    page.driver.browser.action
        .move_to(canvas.native, -300, -200)
        .pointer_down(:left)
        .move_by(90, 60)
        .move_by(90, 60)
        .pointer_up(:left)
        .perform

    assert_selector ".toast", text: "No longer following where you are"
    assert_not page.evaluate_script("JSON.parse(localStorage.getItem('coord-map-world:#{@map.world_id}')).followHerePan")

    # Space picks it back up
    find("body").send_keys(:space)
    wait_until { (page.evaluate_script("window.map.absX(window.map.width / 2)") - 4000).abs < 5 }
    assert page.evaluate_script("JSON.parse(localStorage.getItem('coord-map-world:#{@map.world_id}')).followHerePan")
    assert_empty console_errors
  end

  test "a pin you are standing on opens when clicked, rather than the marker taking the click" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script('window.Here.push({ x: 100, y: 70, z: -200 })')
    wait_until { page.evaluate_script("!!window.Here.state") }
    page.execute_script(<<~'JS')
      const [x, y] = window.map.screen(100, -200);
      const rect = window.map.canvas.getBoundingClientRect();
      ["mousedown", "mouseup"].forEach((type) => window.map.canvas.dispatchEvent(new MouseEvent(type, {
        bubbles: true, button: 0, clientX: rect.left + x, clientY: rect.top + y,
      })));
    JS

    assert_equal "Home", find("input#name").value
    assert_no_selector ".toast", text: "Following where you are again"
  end

  test "space centres on where you are" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script('window.Here.push({ x: -2500, y: 64, z: 800 })')
    wait_until { page.evaluate_script("!!window.Here.state") }

    find("canvas#coord-map").click
    find("body").send_keys(:space)

    wait_until { (page.evaluate_script("window.map.absX(window.map.width / 2)") + 2500).abs < 5 }
    assert_in_delta 800, page.evaluate_script("window.map.absV(window.map.height / 2)"), 5
  end

  test "the map can turn to follow the way you are facing" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    fill_in "here-coords", with: "0 64 0"
    fill_in "here-yaw", with: "0"
    click_button "Set"
    wait_until { page.evaluate_script("!!window.Here.state") }
    assert_equal 0, page.evaluate_script("window.map.rotation"), "not following yet"

    check "setting-follow-here"
    # Facing south, so the map turns right round to put south at the top
    assert_in_delta Math::PI, page.evaluate_script("window.map.rotation").abs, 0.0001

    # Moving turns it again
    page.execute_script(<<~'JS')
      fetch(window.map.hereUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ coords: "0 64 0", yaw: -90, map: window.map.name, at: Date.now() }),
      });
    JS
    wait_until { (page.evaluate_script("window.map.rotation") + Math::PI / 2).abs < 0.0001 }
    assert_in_delta(-Math::PI / 2, page.evaluate_script("window.map.rotation"), 0.0001)

    # Turning it by hand takes the wheel back
    turn_map(from: [900, 500], to: [500, 900])
    assert_selector ".toast", text: "No longer following"
    # The settings panel is still open from earlier in the test
    assert_not find("#setting-follow-here").checked?
    assert_empty console_errors
  end

  test "the compass says which way the map is facing" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    assert find("#setting-compass").checked?
    assert_equal({ "top" => "N", "bottom" => "S", "left" => "W", "right" => "E" },
                 page.evaluate_script("window.map.bearings()"))

    # Each side also says which coordinate grows that way
    assert_equal({ "top" => "-Z", "bottom" => "+Z", "left" => "-X", "right" => "+X" },
                 page.evaluate_script("window.map.axisMarks()"))

    # From the side the vertical axis is height, which is not a compass point
    select "Height, looking north (X / Y)", from: "setting-plane"
    assert_equal "up", page.evaluate_script("window.map.bearings().top")
    assert_equal "down", page.evaluate_script("window.map.bearings().bottom")
    assert_equal "E", page.evaluate_script("window.map.bearings().right")
    assert_equal "+Y", page.evaluate_script("window.map.axisMarks().top"), "height grows upward"
    assert_equal "-Y", page.evaluate_script("window.map.axisMarks().bottom")

    # Looking along x instead, the horizontal axis is z and +z is south
    select "Height, looking east (Z / Y)", from: "setting-plane"
    assert_equal "S", page.evaluate_script("window.map.bearings().right")
    assert_equal "N", page.evaluate_script("window.map.bearings().left")
    assert_equal "+Z", page.evaluate_script("window.map.axisMarks().right")

    uncheck "setting-compass"
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-settings']").click
    assert_not find("#setting-compass").checked?, "the choice is remembered"

    check "setting-compass"
    select "Top down (X / Z)", from: "setting-plane"
    assert_empty console_errors
  end

  test "the same map can be looked at from the side" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    assert_equal "z", page.evaluate_script("window.map.verticalAxis")

    select "Height, looking north (X / Y)", from: "setting-plane"
    assert_equal "y", page.evaluate_script("window.map.verticalAxis")
    assert_equal "x", page.evaluate_script("window.map.horizontalAxis")
    assert_equal "z", page.evaluate_script("window.map.depthAxis")

    # Height reads upward, so the deep mine sits below the surface home
    assert_operator page.evaluate_script("window.map.fv(#{@mine.y})"), :>,
                    page.evaluate_script("window.map.fv(#{@home.y})")

    # And the view refits, rather than leaving everything off screen
    assert_in_delta 41, page.evaluate_script("window.map.absV(window.map.height / 2)"), 20
    assert_empty console_errors
  end

  test "a shape is drawn under everything and listed with the points" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    wait_for_points

    open_new_shape
    assert_selector ".modal-wrapper.show #shape-form"

    select "Area or path", from: "shape_kind"
    fill_in "shape_name", with: "Spawn zone"
    fill_in "shape_definition", with: "0, 0
500, 0
500, 500
0, 500"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    shape = @map.coord_shapes.sole
    assert_equal "polygon", shape.kind
    assert_equal 4, shape.geometry["points"].length

    assert_selector "#shape-list .point-row", text: "Spawn zone"
    assert_selector "#shape-list .point-row", text: "area · 4 points"
    assert_empty console_errors
  end

  test "a circle and a formula line are accepted too" do
    visit coord_map_path(@map)

    page.execute_script(<<~JS)
      window.Shape.post({ kind: "circle", name: "Range", color: "#ff8800",
                          center_x: 100, center_z: -200, radius: 800 });
    JS
    wait_until { @map.coord_shapes.exists?(name: "Range") }
    assert_equal 800, @map.coord_shapes.find_by(name: "Range").geometry["radius"]

    page.execute_script(<<~'JS')
      window.Shape.post({ kind: "vector", name: "Border", color: "#ff0000",
                          definition: "x = 1200\nz > -3000" });
    JS
    wait_until { @map.coord_shapes.exists?(name: "Border") }
    border = @map.coord_shapes.find_by(name: "Border")
    assert border.formula?
    assert_equal 1200, border.geometry["relation"]["offset"]
  end

  test "the shading slider says what it is set to" do
    visit coord_map_path(@map)
    open_new_shape

    assert_selector "#shape_opacity_value", text: "— 20%"

    # The left hand end is none at all, which is a legitimate setting for an
    # outline but looks like any other step on the track
    page.execute_script(<<~'JS')
      const slider = document.querySelector("#shape_opacity");
      slider.value = 0;
      slider.dispatchEvent(new Event("input"));
    JS
    assert_selector "#shape_opacity_value", text: "outline only, no fill"

    fill_in "shape_name", with: "Slime chunk"
    fill_in "shape_definition", with: "464 -2896\n464 -2881\n479 -2881\n479 -2896"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    assert_equal 0, @map.coord_shapes.sole.opacity
    assert_empty console_errors
  end

  test "a polygon can be told to label its corners" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    open_new_shape

    select "Area or path", from: "shape_kind"
    assert_selector "#shape_show_coords"
    assert_not find("#shape_show_coords").checked?, "off unless asked for"

    fill_in "shape_name", with: "Slime chunk"
    fill_in "shape_definition", with: "464 -2896\n464 -2881\n479 -2881\n479 -2896"
    check "shape_show_coords"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    assert @map.coord_shapes.sole.show_coords

    # And it comes back set when the shape is opened again
    row = find("#shape-list .point-row", text: "Slime chunk")
    row.hover
    row.find("button[title='Edit']").click
    assert find("#shape_show_coords").checked?
    assert find("#shape_closed").checked?

    # It only applies to a run of points, so the vector form does not offer it
    select "Vector or line", from: "shape_kind"
    assert_selector ".shape-polygon-options.hidden", visible: :all
    assert_empty console_errors
  end

  test "a vector is written as a start and a direction" do
    visit coord_map_path(@map)
    open_new_shape

    select "Vector or line", from: "shape_kind"
    # The form only asks for what this kind needs
    assert_selector ".shape-extends:not(.hidden)"
    assert_selector ".shape-polygon-options.hidden", visible: :all
    assert_selector ".shape-centre.hidden", visible: :all
    assert_selector "[data-hint='vector']", text: "410 74 -2558 -> -90"
    assert_no_selector "[data-hint='polygon']"

    fill_in "shape_name", with: "Rail east"
    fill_in "shape_definition", with: "410 74 -2558 -> -90 500"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    shape = @map.coord_shapes.sole
    assert_equal "vector", shape.kind
    assert_equal [410, 74, -2558], shape.geometry["start"]
    assert_equal(-90, shape.geometry["bearing"], "the bearing the game would show")
    assert_equal 500, shape.geometry["length"]
    assert_in_delta 1, shape.geometry["direction"][0], 0.0001, "-90 faces east, which is +x"
    assert_empty console_errors
  end

  test "a vector with no length runs off the edge of the map" do
    visit coord_map_path(@map)
    open_new_shape

    select "Vector or line", from: "shape_kind"
    fill_in "shape_name", with: "Due north"
    fill_in "shape_definition", with: "0 70 0 -> 180"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    shape = @map.coord_shapes.sole
    assert_nil shape.geometry["length"]
    assert_equal(-180, shape.geometry["bearing"])
    assert_in_delta(-1, shape.geometry["direction"][2], 0.0001, "north is -z")

    # It reaches beyond the view rather than stopping at a point
    page.execute_script("window.Shape.setShapes([#{shape.to_json}])")
    span = page.evaluate_script(<<~'JS')
      (() => {
        const [from, to] = window.Shape.shapes[0].vectorSegment();
        return Math.hypot(to[0] - from[0], to[1] - from[1]);
      })()
    JS
    assert_operator span, :>, page.evaluate_script("window.map.widthFx")
  end

  test "a bearing that cannot be read says so" do
    visit coord_map_path(@map)
    open_new_shape

    select "Vector or line", from: "shape_kind"
    fill_in "shape_definition", with: "0 70 0 -> east"
    find("#shape-form button[type=submit]").click

    assert_selector ".toast-error", text: "bearing in degrees"
    assert_empty @map.coord_shapes
  end

  test "an area can be left open as a path instead" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    open_new_shape

    select "Area or path", from: "shape_kind"
    assert_selector ".shape-polygon-options:not(.hidden)"

    fill_in "shape_name", with: "Old road"
    # Space separated, straight out of the game
    fill_in "shape_definition", with: "0 70 0\n500 70 -200"
    uncheck "shape_closed"
    find("#shape-form button[type=submit]").click

    wait_until { @map.coord_shapes.any? }
    shape = @map.coord_shapes.sole
    assert_equal "polygon", shape.kind
    assert_not shape.closed, "two points only make a path, not an area"
    assert_equal [[0, 70, 0], [500, 70, -200]], shape.geometry["points"]
    assert_selector "#shape-list .point-row", text: "path · 2 points"
  end

  test "the coordinates readout follows what is typed" do
    visit coord_map_path(@map)
    wait_for_points

    page.execute_script("window.Point.edit(window.Point.find(#{@home.id}))")
    assert_selector "#coord-readout", text: "100 70 -200"

    fill_in "x", with: "1234"
    assert_selector "#coord-readout", text: "1234 70 -200"

    fill_in "y", with: ""
    assert_selector "#coord-readout", text: "1234 ~ -200"

    # And it is there for a point that has not been saved yet
    page.execute_script("window.Point.new({ h: 42, v: -84 })")
    assert_selector "#coord-readout", text: "42 ~ -84"
  end

  test "a shape the server cannot read says why" do
    visit coord_map_path(@map)

    open_new_shape
    select "Area or path", from: "shape_kind"
    fill_in "shape_definition", with: "0,0
1,1"
    find("#shape-form button[type=submit]").click

    assert_selector ".toast-error", text: "at least three points"
    # The form comes back rather than losing what was typed
    assert_selector ".modal-wrapper.show #shape-form"
    assert_equal "0,0
1,1", find("#shape_definition").value
    assert_empty @map.coord_shapes
  end

  test "other maps of the world can be laid over this one, and follow along" do
    visit coord_map_path(@map)
    wait_for_points

    # This world's maps, side by side, with a toggle on every one but this
    assert_selector "#map-switch .switch-map", count: 2
    assert_selector "#map-switch .switch-show", count: 1

    find("#map-switch .switch-show[title*='Test Deep'][title*='×8']").click
    # The entry appears at once; its scale and points arrive with the first
    # message on that map's own channel
    wait_until { page.evaluate_script("window.Overlay.entries[0]?.points.length") == 1 }
    assert_equal 8, page.evaluate_script("window.Overlay.entries[0].factor")
    assert_equal 800, page.evaluate_script("window.Overlay.entries[0].points[0].x")
    assert_equal(-1600, page.evaluate_script("window.Overlay.entries[0].points[0].z"))
    assert_equal 64, page.evaluate_script("window.Overlay.entries[0].points[0].y"), "height does not scale"
    assert_selector "#map-switch .switch-show[aria-pressed='true']"

    # It is only shown, never mixed in with this map's own points
    assert_equal 2, page.evaluate_script("window.Point.points.length")

    # A change on the overlaid map arrives without a reload. Changes are
    # announced when they are made through the app, so the test does both.
    @nether_hub.update!(name: "Renamed Hub", color: "#123456")
    MapChannel.broadcast(@nether.friendly_url)

    wait_until { page.evaluate_script("window.Overlay.entries[0].points[0].name") == "Renamed Hub" }
    assert_equal "Renamed Hub", page.evaluate_script("window.Overlay.entries[0].points[0].name")
    assert_equal "#123456", page.evaluate_script("window.Overlay.entries[0].points[0].color")

    # ...including a point appearing on it, and a line drawn to it
    other = @nether.coord_points.create!(x: 20, y: 64, z: -30, name: "New Over There", color: "#fff", shape: :circle)
    @nether_hub.lines_from.create!(line_to: other)
    MapChannel.broadcast(@nether.friendly_url)

    wait_until { page.evaluate_script("window.Overlay.entries[0].points.length") == 2 }
    assert_equal [other.id],
                 page.evaluate_script("window.Overlay.entries[0].points[0].line_to_ids")

    # And it survives a reload
    visit coord_map_path(@map)
    wait_until { page.evaluate_script("window.Overlay.entries[0]?.points.length") == 2 }
    assert_equal 8, page.evaluate_script("window.Overlay.entries[0].factor")

    find("#map-switch .switch-show[title*='Test Deep']").click
    assert_equal 0, page.evaluate_script("window.Overlay.entries.length")
    assert_empty console_errors
  end

  test "going through a portal lays the map you left underneath, unless you said otherwise there" do
    visit coord_map_path(@map)
    wait_for_points

    # The Nether has been looked at before, so it has a view saved, but nobody
    # switched anything over it
    page.execute_script(<<~JS)
      localStorage.setItem("coord-map:#{@map.id}", JSON.stringify({ overlays: ["#{@nether.friendly_url}"] }));
      localStorage.setItem("coord-map:#{@nether.id}", JSON.stringify({ overlays: [], view: [0, 0, 1] }));
    JS
    visit coord_map_path(@map)
    wait_until { page.evaluate_script("window.Overlay.entries.length") == 1 }
    page.execute_script(%{window.Here.push({ x: 0, y: 64, z: 0, map: "#{@map.name}" })})
    wait_until { page.evaluate_script("!!window.Here.state") }

    page.execute_script(%{window.Here.push({ x: 0, y: 64, z: 0, map: "#{@nether.name}" })})
    wait_until { page.evaluate_script("window.map.name") == @nether.name }
    wait_until { page.evaluate_script("window.Overlay.entries.map((entry) => entry.slug)") == [@map.friendly_url] }

    # Taken away by hand there, it stays away on every trip after
    find("#map-switch .switch-show[title*='#{@map.name}']").click
    page.execute_script(%{window.Here.push({ x: 0, y: 64, z: 0, map: "#{@map.name}" })})
    wait_until { page.evaluate_script("window.map.name") == @map.name }
    page.execute_script(%{window.Here.push({ x: 0, y: 64, z: 0, map: "#{@nether.name}" })})
    wait_until { page.evaluate_script("window.map.name") == @nether.name }

    assert_equal [], page.evaluate_script("window.Overlay.entries.map((entry) => entry.slug)")
    assert_empty console_errors
  end

  test "several maps can be laid over at once" do
    third = @map.world.coord_maps.create!(name: "Test Third", axes: "xyz", scale: 2)
    third.coord_points.create!(x: 50, y: 64, z: -50, name: "Third Thing", color: "#fff", shape: :circle)

    visit coord_map_path(@map)
    wait_for_points

    find("#map-switch .switch-show[title*='Test Deep'][title*='×8']").click
    find("#map-switch .switch-show[title*='Test Third'][title*='×2']").click
    wait_until { page.evaluate_script("window.Overlay.entries.every((e) => e.points.length > 0)") &&
                 page.evaluate_script("window.Overlay.entries.length") == 2 }

    assert_selector "#map-switch .switch-show[aria-pressed='true']", count: 2
    assert_equal [2, 8], page.evaluate_script("window.Overlay.entries.map((e) => e.factor)").sort
    assert_equal 100, page.evaluate_script(
      "window.Overlay.entries.find((e) => e.factor === 2).points[0].x",
    )
    assert_empty console_errors
  end

  test "streamed entities show up, and are listed with what they are" do
    visit coord_map_path(@map)
    wait_for_points

    push_entities([
      { uuid: "aaa", name: "Steve", type: "player", x: 120, y: 70, z: -220, yaw: -90,
        color: "#ff8800", health: 18.5, level: 30 },
      { uuid: "bbb", type: "villager", job: "Librarian", x: 140, y: 70, z: -240, baby: false },
    ])

    assert_equal 2, page.evaluate_script("window.Entities.shown.length")
    assert page.evaluate_script("window.Entities.fresh")

    find(".map-tool[data-panel='#map-entities']").click
    within("#map-entities") do
      assert_text "2 being streamed, just now"
      assert_selector ".point-name", text: "Steve"
      assert_selector ".point-coords", text: "120 70 -220"
      # Nothing named it, so it is called what it is - and not called that
      # twice, since the name has already said it
      assert_selector ".point-name", text: "villager"
      assert_selector ".point-notes", text: "Librarian"
      assert_no_selector ".point-notes", text: "villager"

      # Nobody here knows what any of these mean, so they are shown as they came
      within(first(".point-row")) do
        assert_selector ".entity-detail", text: /health\s+18.5/
        assert_selector ".entity-detail", text: /level\s+30/
      end
      assert_selector ".entity-detail", text: /baby\s+no/, count: 1
    end

    # On the map it is the name and the health, and nothing else - a long
    # label costs its neighbours theirs
    assert_equal "18.5", page.evaluate_script("window.Entities.health(window.Entities.list[0])")
    assert_nil page.evaluate_script("window.Entities.health(window.Entities.list[1])")

    # Clicking one centres the map on it, the way clicking a point does
    within("#map-entities") { first(".point-label").click }
    assert_in_delta 120, page.evaluate_script("window.map.absX(window.map.width / 2)"), 5
    assert_in_delta(-220, page.evaluate_script("window.map.absV(window.map.height / 2)"), 5)
    assert_empty console_errors
  end

  # The whole list every time, so there is no such thing as removing one
  test "anything left out of the next list has gone" do
    visit coord_map_path(@map)
    wait_for_points
    push_entities([{ uuid: "aaa", name: "Steve", x: 1, z: 2 }, { uuid: "bbb", name: "Alex", x: 3, z: 4 }])

    push_entities([{ uuid: "bbb", name: "Alex", x: 30, z: 40 }])

    assert_equal ["Alex"], page.evaluate_script("window.Entities.list.map((e) => e.name)")
    find(".map-tool[data-panel='#map-entities']").click
    within("#map-entities") do
      assert_no_selector ".point-name", text: "Steve"
      assert_selector ".point-name", text: "Alex"
    end

    # And an empty list says everything has gone, without going stale
    push_entities([])
    assert page.evaluate_script("window.Entities.fresh"), "something is still reporting, it just sees nothing"
    within("#map-entities") { assert_text "0 being streamed" }
    assert_empty console_errors
  end

  # A list nobody is keeping up to date is a picture of where things were
  test "a list nothing has refreshed for half a minute comes off the map" do
    visit coord_map_path(@map)
    wait_for_points
    push_entities([{ uuid: "aaa", name: "Steve", x: 120, z: -220 }])

    # Half a minute is a long time to sit in a test, so the same countdown is
    # set to run out in a moment instead
    page.execute_script("window.Entities.staleAfter = 300")
    wait_until { !page.evaluate_script("window.Entities.fresh") }
    assert_equal 0, page.evaluate_script("window.Entities.shown.length"), "nothing is drawn"
    assert page.evaluate_script("window.Entities.known"), "we did hear about them once"

    find(".map-tool[data-panel='#map-entities']").click
    within("#map-entities") do
      assert_text "out of date, so they are off the map"
      assert_no_selector ".point-name", text: "Steve"
    end

    # A fresh list puts them straight back
    push_entities([{ uuid: "aaa", name: "Steve", x: 120, z: -220 }])
    within("#map-entities") { assert_selector ".point-name", text: "Steve" }
    assert_empty console_errors
  end

  test "an entity on an overlaid map shows through onto this one" do
    visit coord_map_path(@map)
    wait_for_points

    push_entities([{ uuid: "aaa", name: "Pigman", x: 100, y: 64, z: -200, map: @nether.name }])

    assert page.evaluate_script("window.Entities.known")
    assert_equal 0, page.evaluate_script("window.Entities.shown.length"), "nowhere to draw it yet"

    find(".map-tool[data-panel='#map-settings']").click
    find("#map-switch .switch-show[title*='Test Deep'][title*='×8']").click
    wait_until { page.evaluate_script("window.Entities.shown.length") == 1 }

    # Scaled the same way that map's own points are
    assert_equal 800, page.evaluate_script("window.Entities.place(window.Entities.list[0])[0]")
    assert_equal(-1600, page.evaluate_script("window.Entities.place(window.Entities.list[0])[1]"))

    find(".map-tool[data-panel='#map-entities']").click
    within("#map-entities") do
      assert_selector ".point-coords", text: "100 64 -200"
      assert_selector ".point-notes", text: "on Test Deep"
    end
    assert_empty console_errors
  end

  # Nothing is kept on the server, so which of two lists is the newer one is
  # settled by whoever is looking at them
  test "a list from before the one already showing is ignored" do
    visit coord_map_path(@map)
    wait_for_points
    push_entities([{ uuid: "aaa", name: "Now", x: 1, z: 2 }])
    stamp = page.evaluate_script("window.Entities.at")

    assert_not page.evaluate_script(
      "window.Entities.adopt({ entities: [{ uuid: 'bbb', name: 'Before' }], " \
      "at: #{stamp} - 5000, stale_after: 30000 })",
    )

    assert_equal ["Now"], page.evaluate_script("window.Entities.list.map((e) => e.name)")

    # But a sender whose clock has been put back is still the only news there
    # is, so it is not refused forever - only for as long as one message
    # overtaking another is the likely explanation
    page.execute_script("window.Entities.reorderWindow = 1")
    assert page.evaluate_script(
      "window.Entities.adopt({ entities: [{ uuid: 'bbb', name: 'Behind' }], " \
      "at: #{stamp} - 5000, stale_after: 30000 })",
    )
    assert_equal ["Behind"], page.evaluate_script("window.Entities.list.map((e) => e.name)")
    assert_empty console_errors
  end

  test "streaming nothing stops listening, and tells the world" do
    visit coord_map_path(@map)
    wait_for_points
    push_entities([{ uuid: "aaa", name: "Steve", x: 1, z: 2 }])

    find(".map-tool[data-panel='#map-entities']").click
    find("#stream-mob").uncheck

    # Nothing listened for and nothing kept, but the panel stays to switch it
    # back on from
    assert_selector ".map-tool.off[data-panel='#map-entities']"
    assert_equal 0, page.evaluate_script("window.Entities.list.length")
    assert_not page.evaluate_script("window.Entities.known")
    wait_until { !@map.world.reload.streaming[:mob] }

    find("#stream-mob").check
    assert_no_selector ".map-tool.off[data-panel='#map-entities']"
    wait_until { @map.world.reload.streaming[:mob] }

    push_entities([{ uuid: "aaa", name: "Steve", x: 1, z: 2 }])
    within("#map-entities") { assert_selector ".point-name", text: "Steve" }
    assert_empty console_errors
  end

  test "entities can be taken off the map while still being listed" do
    visit coord_map_path(@map)
    wait_for_points
    push_entities([{ uuid: "aaa", name: "Steve", x: 1, z: 2 }])

    find(".map-tool[data-panel='#map-entities']").click
    find("#show-mob").uncheck

    # The switch is about the map. A list you cannot see is no way to find out
    # what is out there, so they stay listed and say they are hidden.
    within("#map-entities") do
      assert_text "1 hidden on the map"
      assert_selector ".point-name", text: "Steve"
    end

    find("#show-mob").check
    within("#map-entities") { assert_no_text "hidden on the map" }
    assert_empty console_errors
  end

  test "dropped items only come through once they are streamed" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-entities']").click
    assert_not find("#stream-item").checked?

    push_entities([
      { uuid: "aaa", name: "Steve", x: 1, z: 2 },
      { uuid: "bbb", kind: "item", type: "item", name: "Diamond", x: 3, z: 4, count: 3 },
    ])
    within("#entity-list") { assert_no_text "Diamond" }

    find("#stream-item").check
    wait_until { @map.world.reload.streaming[:item] }
    push_entities([{ uuid: "bbb", kind: "item", type: "item", name: "Diamond", x: 3, z: 4, count: 3 }])
    within("#entity-list") { assert_selector ".point-name", text: "Diamond ×3" }

    fill_in "entity-search", with: "item"
    within("#entity-list") { assert_selector ".point-name", text: "Diamond ×3" }
    assert_empty console_errors
  end

  test "the entity search can measure height from yours, and follows you up and down" do
    visit coord_map_path(@map)
    wait_for_points
    page.execute_script("window.Here.adopt({ x: 0, y: 64, z: 0, map: 'Test World' })")
    push_entities([
      { uuid: "aaa", name: "Deep", x: 1, y: 20, z: 1 },
      { uuid: "bbb", name: "Level", x: 2, y: 64, z: 2 },
      { uuid: "ccc", name: "Over", x: 3, y: 70, z: 3 },
    ])

    find(".map-tool[data-panel='#map-entities']").click
    # Their own height...
    fill_in "entity-search", with: "y<30"
    within("#entity-list") do
      assert_selector ".point-name", text: "Deep"
      assert_no_selector ".point-name", text: "Level"
    end

    # ...or how far they are above or below you, however deep or high...
    fill_in "entity-search", with: "~y<10"
    within("#entity-list") do
      assert_selector ".point-name", text: "Level"
      assert_selector ".point-name", text: "Over"
      assert_no_selector ".point-name", text: "Deep"
    end

    # ...or, with a sign, on one side of you
    fill_in "entity-search", with: "~y>=+0 ~y<5"
    within("#entity-list") do
      assert_selector ".point-name", text: "Level"
      assert_no_selector ".point-name", text: "Over"
      assert_no_selector ".point-name", text: "Deep"
    end
    assert_no_selector "#entity-height"
    assert_no_selector "#entity-range"

    page.execute_script("window.Here.adopt({ x: 0, y: 68, z: 0, map: 'Test World' })")
    within("#entity-list") do
      assert_selector ".point-name", text: "Over"
      assert_no_selector ".point-name", text: "Level"
    end
    assert_empty console_errors
  end

  test "two !! take what a search finds off the map, rather than fading it" do
    visit coord_map_path(@map)
    wait_for_points
    page.execute_script("window.Here.adopt({ x: 0, y: 64, z: 0, map: 'Test World' })")
    push_entities([
      { uuid: "aaa", type: "zombie", x: 1, y: 64, z: 1 },
      { uuid: "bbb", type: "skeleton", x: 2, y: 64, z: 2 },
      { uuid: "ccc", type: "cow", x: 3, y: 64, z: 3 },
    ])

    find(".map-tool[data-panel='#map-entities']").click
    fill_in "entity-search", with: "zombie, !!passive"
    within("#entity-list") do
      assert_selector ".point-name", text: "zombie"
      assert_no_selector ".point-name", text: "skeleton"
      assert_no_selector ".point-name", text: "cow"
    end

    hidden = page.evaluate_script(
      "window.Entities.list.map((entity) => [entity.type, window.Entities.hidden(entity)])",
    ).to_h
    assert_equal({ "zombie" => false, "skeleton" => false, "cow" => true }, hidden)
    assert_equal [false, true, true], faded_entities, "the skeleton is faded, not hidden"

    # The points search hides the same way
    find(".map-tool[data-panel='#map-index']").click
    fill_in "point-search", with: "!!mine"
    wait_until { page.evaluate_script("window.Point.shown.map((point) => point.name)") == ["Home"] }
    assert_empty console_errors
  end

  test "reminders are set and cancelled from the map, and the game hears about each" do
    world = @map.world
    visit coord_map_path(@map)
    wait_for_points

    find(".map-tool[data-panel='#map-reminders']").click
    within("#map-reminders") do
      assert_text "No reminders waiting."

      fill_in "reminder-search", with: "!zombie"
      fill_in "reminder-message", with: "Never mind"
      click_on "Remind me"
      assert_text "what to look for"
      # The browser logs the refusal itself, which is the answer working
      console_errors

      fill_in "reminder-search", with: "player:alchemiblu"
      fill_in "reminder-message", with: "Run /allowall!"
      click_on "Remind me"
      assert_selector ".reminder-row", text: "Run /allowall!"
      assert_selector ".reminder-row code", text: "player:alchemiblu"
    end
    assert_equal [["player:alchemiblu", "Run /allowall!"]], world.reminders.pluck(:search, :message)

    # Said in game, the game takes it away, and the page hears
    world.reminders.first.destroy!
    HereChannel.broadcast_reminders(world)
    within("#map-reminders") { assert_text "No reminders waiting." }

    world.reminders.create!(search: "slime ~y<10", message: "Catch Slimes!")
    HereChannel.broadcast_reminders(world)
    within("#map-reminders") do
      find(".reminder-row", text: "Catch Slimes!").find(".reminder-remove").click
      assert_text "No reminders waiting."
    end
    assert_empty world.reminders.reload
    assert_empty console_errors
  end

  test "a tracked point keeps its name and its distance from you, at the edge when off screen" do
    visit coord_map_path(@map)
    wait_for_points
    page.execute_script("window.Here.adopt({ x: 100, y: 80, z: -200, map: 'Test World' })")
    find(".map-tool[data-panel='#map-index']").click

    find("#point-list .point-row", text: "Deep Mine").hover
    find("#point-list .point-row", text: "Deep Mine").find("button[title^='Track']").click
    assert_selector "#point-list .point-row.tracked", text: "Deep Mine"

    mine = "window.Point.points.find((point) => point.name === 'Deep Mine')"
    assert page.evaluate_script("#{mine}.tracked")
    # 300 across and 400 along the ground is 500, and the mine is 68 below
    assert_equal "500 blocks · 68 down", page.evaluate_script("#{mine}.distanceText()")
    assert_includes page.evaluate_script("#{mine}.labelLines().map((line) => line.text)"),
                    "500 blocks · 68 down"

    # Off screen it is pinned to the edge, pointing the way
    page.execute_script("window.map.setZoom(window.map.zoom * 50)")
    assert page.evaluate_script("!!window.Point.edgeMarker(#{mine})")

    # And it stays tracked across a reload, until it is turned off again
    visit coord_map_path(@map)
    wait_for_points
    assert page.evaluate_script("#{mine}.tracked")
    find(".map-tool[data-panel='#map-index']").click
    find("#point-list .point-row", text: "Deep Mine").hover
    find("#point-list .point-row", text: "Deep Mine").find("button[title='Stop tracking']").click
    assert_no_selector "#point-list .point-row.tracked"

    # The point's own form tracks it too, and says whether it is
    find("#point-list .point-row", text: "Deep Mine").hover
    find("#point-list .point-row", text: "Deep Mine").find("button[title='Edit']").click
    within("#new_point.show") do
      assert_no_checked_field "track_point"
      check "track_point"
      click_on "Save"
    end
    assert_selector "#point-list .point-row.tracked", text: "Deep Mine"
    assert page.evaluate_script("#{mine}.tracked")
    assert_equal 1, CoordPoint.where(name: "Deep Mine").count
    assert_empty console_errors
  end

  test "the (i) beside either search opens how searching works" do
    visit coord_map_path(@map)
    wait_for_points
    assert_no_selector "#search_help.show"

    find(".map-tool[data-panel='#map-index']").click
    find("#map-index .search-help").click
    within("#search_help.show") do
      assert_text "Searching"
      assert_selector "code", text: "hostile<16"
      find(".close").click
    end
    assert_no_selector "#search_help.show"

    find(".map-tool[data-panel='#map-entities']").click
    find("#map-entities .search-help").click
    assert_selector "#search_help.show", text: "Watch this search"
    assert_empty console_errors
  end

  test "where labels crowd, the one kept is the tracked, then the found, the nearest, the highest" do
    # Three blocks apart, so at this zoom their names all land on each other
    @map.coord_points.create!(x: 5000, y: 200, z: 0, name: "Peak")
    @map.coord_points.create!(x: 5000, y: 40,  z: 3, name: "Middle")
    @map.coord_points.create!(x: 5000, y: 5,   z: 6, name: "Low")
    visit coord_map_path(@map)
    wait_for_points(5)
    page.execute_script(
      <<~JS,
        window.map.constructor.recenter(5000, 3, 1);
        window.labelled = new Set();
        const drawLabel = window.Point.prototype.drawLabel;
        window.Point.prototype.drawLabel = function (alpha) {
          window.labelled.add(this.name);
          return drawLabel.call(this, alpha);
        };
      JS
    )
    labelled = -> {
      page.execute_script("window.labelled.clear()")
      sleep 0.2
      page.evaluate_script("[...window.labelled]") & ["Peak", "Middle", "Low"]
    }
    keeps_name = ->(name) {
      seen = nil
      wait_until { (seen = labelled.()) == [name] }
      assert_equal [name], seen
    }

    # With nowhere to measure from, the highest
    keeps_name.("Peak")

    # Then the nearest to you
    page.execute_script("window.Here.adopt({ x: 5000, y: 64, z: 1000, map: 'Test World' })")
    keeps_name.("Low")

    # Then whatever the search found, however far
    find(".map-tool[data-panel='#map-index']").click
    fill_in "point-search", with: "middle"
    keeps_name.("Middle")

    # And a tracked point over everything
    fill_in "point-search", with: ""
    find("#point-list .point-row", text: "Peak").hover
    find("#point-list .point-row", text: "Peak").find("button[title^='Track']").click
    fill_in "point-search", with: "middle"
    keeps_name.("Peak")
    assert_empty console_errors
  end

  test "a watched search raises an alert for each newcomer it finds" do
    EntityChannel::ALERTED.clear
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-entities']").click
    push_entities([{ uuid: "aaa", type: "zombie", x: 1, z: 1 }])

    assert find("#entity-watch-add").disabled?, "nothing typed, nothing to watch"
    fill_in "entity-search", with: "piglin brute"
    click_button "Watch this search"
    within("#entity-watches") { assert_text "piglin brute" }
    assert find("#entity-watch-add").disabled?, "already watched"
    assert_no_selector ".toast-alert"

    push_entities([
      { uuid: "aaa", type: "zombie", x: 1, z: 1 },
      { uuid: "bbb", type: "piglin_brute", x: 5, y: 40, z: 5 },
    ])
    assert_selector ".toast-alert", text: "piglin_brute spotted"
    assert_selector "body.alerting"

    # Still there in the next list is not news
    page.execute_script("document.querySelectorAll('.toast-alert').forEach((toast) => toast.remove())")
    push_entities([{ uuid: "bbb", type: "piglin_brute", x: 6, y: 40, z: 5 }])
    sleep 0.5
    assert_no_selector ".toast-alert"

    within("#entity-watches") { find("button[title='Stop watching']").click }
    assert_no_text "🔔 piglin brute"
    assert_empty console_errors
  end

  test "the entity list has a search of its own, and says when nothing is streaming" do
    visit coord_map_path(@map)
    wait_for_points

    find(".map-tool[data-panel='#map-entities']").click
    assert_text "Nothing is streaming entities."

    push_entities([
      { uuid: "aaa", name: "Steve", type: "player", x: 1, z: 2, level: 30 },
      { uuid: "bbb", type: "villager", job: "Librarian", x: 3, z: 4 },
    ])

    fill_in "entity-search", with: "level 30"
    within("#map-entities") do
      assert_selector ".point-name", text: "Steve"
      assert_no_selector ".point-name", text: "villager"
    end

    fill_in "entity-search", with: "librarian"
    within("#map-entities") do
      assert_selector ".point-name", text: "villager"
      assert_no_selector ".point-name", text: "Steve"
    end

    # What kind of thing it is counts as well as what it is called
    fill_in "entity-search", with: "passive"
    within("#map-entities") do
      assert_selector ".point-name", text: "villager"
      assert_no_selector ".point-name", text: "Steve"
    end

    # Commas look for several things at once
    fill_in "entity-search", with: "player, librarian,"
    within("#map-entities") do
      assert_selector ".point-name", text: "Steve"
      assert_selector ".point-name", text: "villager"
    end

    # A "!" leaves out what it finds, alone or beside things looked for
    fill_in "entity-search", with: "!librarian"
    within("#map-entities") do
      assert_selector ".point-name", text: "Steve"
      assert_no_selector ".point-name", text: "villager"
    end
    fill_in "entity-search", with: "player, librarian, !steve"
    within("#map-entities") do
      assert_selector ".point-name", text: "villager"
      assert_no_selector ".point-name", text: "Steve"
    end

    fill_in "entity-search", with: "enderman"
    within("#map-entities") { assert_text "Nothing matches that." }

    push_entities([{ uuid: "eee", type: "minecraft:zombie_villager", x: 9, z: 9 }])
    fill_in "entity-search", with: "zombie villager"
    within("#map-entities") { assert_selector ".point-name", text: "zombie_villager" }

    # One somebody has already tamed is no longer up for taming
    push_entities([
      { uuid: "ccc", name: "Rex", type: "wolf", x: 5, z: 6, tamed: true, owner: "Alex" },
      { uuid: "ddd", name: "Stray", type: "wolf", x: 7, z: 8 },
    ])
    fill_in "entity-search", with: "tameable"
    within("#map-entities") do
      assert_selector ".point-name", text: "Stray"
      assert_no_selector ".point-name", text: "Rex"
    end
    fill_in "entity-search", with: "tamed"
    within("#map-entities") do
      assert_selector ".point-name", text: "Rex"
      assert_no_selector ".point-name", text: "Stray"
    end

    # And it is a panel of its own, not something tucked under the points
    find(".map-tool[data-panel='#map-index']").click
    assert_no_selector "#map-entities.open"
    within("#map-index") { assert_no_selector ".point-name", text: "villager" }
    assert_empty console_errors
  end

  test "each thing searched for can say how far from you it is" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click
    fill_in "here-coords", with: "0 64 0"
    click_button "Set"
    wait_until { page.evaluate_script("!!window.Here.state") }

    find(".map-tool[data-panel='#map-entities']").click
    push_entities([
      { uuid: "near", name: "Close Zombie", type: "zombie", x: 5, z: 0 },
      { uuid: "far", name: "Far Zombie", type: "zombie", x: 50, z: 0 },
      { uuid: "slime", name: "Far Slime", type: "slime", x: 80, z: 0 },
    ])

    fill_in "entity-search", with: "hostile<10, slime"
    within("#map-entities") do
      assert_selector ".point-name", text: "Close Zombie"
      assert_selector ".point-name", text: "Far Slime"
      assert_no_selector ".point-name", text: "Far Zombie"
    end

    fill_in "entity-search", with: ">60"
    within("#map-entities") do
      assert_selector ".point-name", text: "Far Slime"
      assert_no_selector ".point-name", text: "Zombie"
    end
    assert_empty console_errors
  end

  test "searching the entity list fades the rest of them on the map" do
    visit coord_map_path(@map)
    wait_for_points

    find(".map-tool[data-panel='#map-entities']").click
    push_entities([
      { uuid: "aaa", name: "Steve", type: "player", x: 1, z: 2 },
      { uuid: "bbb", type: "villager", job: "Librarian", x: 3, z: 4 },
    ])

    assert_equal [false, false], faded_entities, "nothing searched for, nothing faded"

    fill_in "entity-search", with: "steve"
    assert_equal [false, true], faded_entities

    fill_in "entity-search", with: "librarian"
    assert_equal [true, false], faded_entities

    # Still on the map, faded, rather than a map with nothing left on it
    fill_in "entity-search", with: "enderman"
    assert_equal [true, true], faded_entities
    assert_equal 2, page.evaluate_script("window.Entities.shown.length")
    assert_empty console_errors
  end

  private

  def faded_entities
    page.evaluate_script("window.Entities.list.map((entity) => window.Entities.faded(entity))")
  end

  def console_errors
    page.driver.browser.logs.get(:browser).select { |entry| entry.level == "SEVERE" }.map(&:message)
  rescue StandardError
    []
  end
end
