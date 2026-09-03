# Migrations usually get run from a second terminal while the server is still
# up. Active Record caches each table's columns on the connection pool the
# first time it touches them, and nothing invalidates that when the schema
# moves underneath it - so the next write fails with "unknown attribute" until
# the server is restarted.
#
# In development, notice the migration version changing and read the schema
# again. Only development: in production the schema does not change under a
# running process, and this would be a query per request for nothing.
if Rails.env.development?
  module SchemaFreshness
    mattr_accessor :version

    def self.refresh!
      current = ActiveRecord::Base.lease_connection.select_value(
        "SELECT max(version) FROM schema_migrations",
      )
      return if current == version

      # Nothing to throw away on the first look, only on a later change
      unless version.nil?
        ActiveRecord::Base.connection_pool.schema_reflection.clear!
        ActiveRecord::Base.descendants.each(&:reset_column_information)
        Rails.logger.info("  Schema reloaded after migrating to #{current}")
      end

      self.version = current
    rescue ActiveRecord::ActiveRecordError
      # No database, or it is not reachable - nothing to keep in step with
    end
  end

  Rails.application.config.to_prepare { SchemaFreshness.refresh! }
end
