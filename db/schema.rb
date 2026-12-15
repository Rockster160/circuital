# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.0].define(version: 2026_12_15_090000) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"

  create_table "blogs", force: :cascade do |t|
    t.text "title"
    t.text "content"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "coord_lines", force: :cascade do |t|
    t.bigint "line_from_id", null: false
    t.bigint "line_to_id", null: false
    t.index ["line_from_id"], name: "index_coord_lines_on_line_from_id"
    t.index ["line_to_id"], name: "index_coord_lines_on_line_to_id"
  end

  create_table "coord_maps", force: :cascade do |t|
    t.text "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.text "friendly_url"
    t.text "axes", default: "xyz", null: false
    t.bigint "home_point_id"
    t.bigint "world_id"
    t.float "scale", default: 1.0, null: false
    t.json "settings", default: {}, null: false
    t.index ["friendly_url"], name: "index_coord_maps_on_friendly_url", unique: true
    t.index ["home_point_id"], name: "index_coord_maps_on_home_point_id"
    t.index ["world_id"], name: "index_coord_maps_on_world_id"
  end

  create_table "coord_points", force: :cascade do |t|
    t.float "x"
    t.float "z"
    t.text "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.text "color"
    t.integer "shape", default: 0
    t.bigint "coord_map_id"
    t.float "y"
    t.boolean "pinned", default: false, null: false
    t.text "tags", default: [], array: true
    t.text "notes"
    t.text "icon"
    t.index ["coord_map_id"], name: "index_coord_points_on_coord_map_id"
    t.index ["tags"], name: "index_coord_points_on_tags", using: :gin
  end

  create_table "coord_shapes", force: :cascade do |t|
    t.bigint "coord_map_id"
    t.integer "kind", default: 0, null: false
    t.text "name"
    t.text "color"
    t.integer "opacity", default: 20, null: false
    t.text "definition"
    t.jsonb "geometry"
    t.float "center_x"
    t.float "center_y"
    t.float "center_z"
    t.float "radius"
    t.boolean "extend_start", default: false, null: false
    t.boolean "extend_end", default: false, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "closed", default: true, null: false
    t.boolean "show_coords", default: false, null: false
    t.text "notes"
    t.index ["coord_map_id"], name: "index_coord_shapes_on_coord_map_id"
  end

  create_table "list_items", force: :cascade do |t|
    t.bigint "list_id"
    t.text "name"
    t.integer "position"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.datetime "completed_at"
    t.index ["list_id"], name: "index_list_items_on_list_id"
  end

  create_table "lists", force: :cascade do |t|
    t.text "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "reminders", force: :cascade do |t|
    t.bigint "world_id", null: false
    t.text "search", null: false
    t.text "message", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["world_id"], name: "index_reminders_on_world_id"
  end

  create_table "worlds", force: :cascade do |t|
    t.text "name"
    t.text "friendly_url"
    t.float "here_x"
    t.float "here_y"
    t.float "here_z"
    t.float "here_yaw"
    t.datetime "here_at"
    t.bigint "here_map_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "default_map_id"
    t.json "here_details", default: {}, null: false
    t.json "streaming", default: {}, null: false
    t.index ["default_map_id"], name: "index_worlds_on_default_map_id"
    t.index ["friendly_url"], name: "index_worlds_on_friendly_url", unique: true
  end

  add_foreign_key "coord_lines", "coord_points", column: "line_from_id"
  add_foreign_key "coord_lines", "coord_points", column: "line_to_id"
  add_foreign_key "coord_maps", "coord_points", column: "home_point_id", on_delete: :nullify
  add_foreign_key "coord_maps", "worlds"
  add_foreign_key "coord_points", "coord_maps"
  add_foreign_key "coord_shapes", "coord_maps"
  add_foreign_key "reminders", "worlds", on_delete: :cascade
  add_foreign_key "worlds", "coord_maps", column: "default_map_id", on_delete: :nullify
end
