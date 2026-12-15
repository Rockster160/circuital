class CreateReminders < ActiveRecord::Migration[8.0]
  # Something to be told once in game, the next time a search finds something
  # in the world: someone coming on, or something coming near
  def change
    create_table :reminders do |t|
      t.references :world, null: false, foreign_key: { on_delete: :cascade }
      t.text :search, null: false
      t.text :message, null: false
      t.timestamps
    end
  end
end
