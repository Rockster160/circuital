require "test_helper"

# Real threads on real connections, which is the only way to find out whether
# the row lock does what it is there for.
#
# Everywhere else this is untestable: a system test pins one database
# connection and shares it between the server's threads, so `SELECT FOR
# UPDATE` has nothing to block against and statements from two messages
# interleave on the one connection. Channel tests run one message at a time.
class WorldConcurrencyTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  setup do
    @world = World.create!(name: "Burst #{SecureRandom.hex(4)}")
    @world.coord_maps.create!(name: "Surface", axes: "xyz")
  end

  teardown { @world.destroy }

  # Messages on one connection are handled at the same time, so the order they
  # are dealt with is not the order they were sent in
  test "a burst handled all at once still leaves you where the newest one said" do
    # A handful of goes rather than one: whether two threads collide is a
    # matter of timing, and one round could get lucky
    5.times do
      start = Time.current
      stamps = 5.times.map { |n| start + n.seconds }

      # Shuffled, since which one a thread picks up first is the whole problem
      threads = (0..4).to_a.shuffle.map do |n|
        Thread.new do
          ActiveRecord::Base.connection_pool.with_connection do
            World.find(@world.id).move_here(x: (n + 1) * 100.0, z: 0, at: stamps[n])
          end
        end
      end
      threads.each(&:join)

      assert_equal 500.0, @world.reload.here_x, "the one sent last is where you are"
      assert_equal stamps[4].to_i, @world.here_at.to_i
    end
  end

  test "what each push said about you travels with the position it was on" do
    start = Time.current

    threads = [0, 1].shuffle.map do |n|
      Thread.new do
        ActiveRecord::Base.connection_pool.with_connection do
          World.find(@world.id).move_here(
            x: n.to_f, z: 0, at: start + n.seconds, details: { "level" => n },
          )
        end
      end
    end
    threads.each(&:join)

    assert_equal({ "level" => 1 }, @world.reload.here_details, "and not the older one's")
  end
end
