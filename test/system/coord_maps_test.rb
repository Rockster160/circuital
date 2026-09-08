require "application_system_test_case"

class CoordMapsTest < ApplicationSystemTestCase
  setup do
    @map = CoordMap.create!(name: "Test World", dimension: "overworld", axes: "xyz")
    @home = @map.coord_points.create!(x: 100, y: 70, z: -200, name: "Home", color: "#ff0000", shape: :circle, tags: "base, portal")
    @mine = @map.coord_points.create!(x: 400, y: 12, z: -600, name: "Deep Mine", color: "#00ff00", shape: :square, tags: "mine")
    @home.lines_from.create!(line_to: @mine)

    @nether = CoordMap.create!(name: "Test Nether", dimension: "nether", axes: "xyz")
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

  def listed_names
    all("#point-list .point-row .point-name").map { |row| row.text.delete("⌂").strip }
  end

  def wait_until(timeout: 5)
    deadline = Time.now + timeout
    sleep 0.05 until yield || Time.now > deadline
    yield
  end

  test "the map boots without console errors" do
    visit coord_map_path(@map)

    assert_selector "canvas#coord-map"
    assert page.evaluate_script("!!window.map"), "the map never initialised"
    assert_equal "z", page.evaluate_script("window.map.verticalAxis")
    assert page.evaluate_script("window.map.hasElevation")
    assert_equal "nether", page.evaluate_script("window.map.pairedDimension")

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

    # The same colour carries over to a shape, which has its own form
    find("#new-shape").click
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

  test "settings change the theme and stick across a reload" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-settings']").click

    select "Light", from: "setting-theme"
    assert_selector "body[data-map-contrast='light']"

    visit coord_map_path(@map)
    assert_selector "body[data-map-contrast='light']"
    assert_equal "light", page.evaluate_script("document.querySelector('#setting-theme').value")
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

    # The point came back with a new id, so redo has to chase it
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
    find("#new-shape").click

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

    find("#new-shape").click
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
    find("#new-shape").click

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
    find("#new-shape").click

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
    find("#new-shape").click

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
    find("#new-shape").click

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
    find("#new-shape").click

    select "Vector or line", from: "shape_kind"
    fill_in "shape_definition", with: "0 70 0 -> east"
    find("#shape-form button[type=submit]").click

    assert_selector ".toast-error", text: "bearing in degrees"
    assert_empty @map.coord_shapes
  end

  test "an area can be left open as a path instead" do
    visit coord_map_path(@map)
    find(".map-tool[data-panel='#map-index']").click
    find("#new-shape").click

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

    find("#new-shape").click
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

  test "the nether can be laid over the overworld at eight to one" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    select "Test Nether (nether)", from: "setting-overlay"
    wait_until { page.evaluate_script("window.Overlay.points.length") == 1 }

    assert_equal 8, page.evaluate_script("window.Overlay.factor")
    assert_equal 800, page.evaluate_script("window.Overlay.points[0].x")
    assert_equal(-1600, page.evaluate_script("window.Overlay.points[0].z"))
    assert_equal 64, page.evaluate_script("window.Overlay.points[0].y"), "height does not scale"
    assert_text "1 point from Test Nether, at ×8, worked out from the dimensions — nether into overworld"

    # It is only shown, never mixed in with this map's own points
    assert_equal 2, page.evaluate_script("window.Point.points.length")

    # And it survives a reload
    visit coord_map_path(@map)
    wait_until { page.evaluate_script("window.Overlay.points.length") == 1 }
    assert_equal 800, page.evaluate_script("window.Overlay.points[0].x")

    find(".map-tool[data-panel='#map-settings']").click
    select "None", from: "setting-overlay"
    assert_equal 0, page.evaluate_script("window.Overlay.points.length")
    assert_empty console_errors
  end

  test "the overlay scale can be set by hand when the dimensions are wrong" do
    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    # No overlay, nothing to scale
    assert_selector "#overlay-scale-field.hidden", visible: :all

    select "Test Nether (nether)", from: "setting-overlay"
    wait_until { page.evaluate_script("window.Overlay.points.length") == 1 }
    assert_selector "#overlay-scale-field:not(.hidden)"
    assert_equal 8, page.evaluate_script("window.Overlay.factor")

    select "×1 — use the coordinates as they are", from: "setting-overlay-scale"
    assert_equal 1, page.evaluate_script("window.Overlay.factor")
    assert_equal 100, page.evaluate_script("window.Overlay.points[0].x"), "shown where it says it is"
    assert_text "at the same coordinates, chosen by hand"
    # The suggestion is still there to go back to
    assert_equal 8, page.evaluate_script("window.Overlay.autoFactor")

    # And the choice survives a reload
    visit coord_map_path(@map)
    wait_until { page.evaluate_script("window.Overlay.points.length") == 1 }
    assert_equal 1, page.evaluate_script("window.Overlay.factor")

    # Going back to automatic restores the dimensions' answer
    find(".map-tool[data-panel='#map-settings']").click
    select "Work it out from the dimensions", from: "setting-overlay-scale"
    assert_equal 8, page.evaluate_script("window.Overlay.factor")
    assert_empty console_errors
  end

  test "picking a different map forgets the scale chosen for the last one" do
    other = CoordMap.create!(name: "Test Other", dimension: "nether", axes: "xyz")
    other.coord_points.create!(x: 10, y: 64, z: -20, name: "Elsewhere", color: "#0f0", shape: :circle)

    visit coord_map_path(@map)
    wait_for_points
    find(".map-tool[data-panel='#map-settings']").click

    select "Test Nether (nether)", from: "setting-overlay"
    wait_until { page.evaluate_script("window.Overlay.points.length") == 1 }
    select "×1 — use the coordinates as they are", from: "setting-overlay-scale"
    assert_equal 1, page.evaluate_script("window.Overlay.factor")

    select "Test Other (nether)", from: "setting-overlay"
    wait_until { page.evaluate_script("window.Overlay.source.friendly_url") == other.friendly_url }
    assert_equal 8, page.evaluate_script("window.Overlay.factor"), "a scale set for one map is not carried to the next"
    assert_equal "", page.evaluate_script("document.querySelector('#setting-overlay-scale').value")
  end

  private

  def console_errors
    page.driver.browser.logs.get(:browser).select { |entry| entry.level == "SEVERE" }.map(&:message)
  rescue StandardError
    []
  end
end
