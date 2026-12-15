require "test_helper"
require "capybara/selenium/driver"
require "capybara/selenium/driver_specializations/chrome_driver"

# Between tests Capybara clears cookies and local storage for the origin "*",
# which Chrome now refuses as not a URL. Every test then errors in teardown and
# one test's settings leak into the next, so clear the app's own origin instead.
module ClearStorageForTheAppOrigin
  def execute_cdp(command, **params)
    if command == "Storage.clearDataForOrigin" && params[:origin] == "*"
      params[:origin] = Capybara.current_session.server.base_url
    end
    super
  end
end
Capybara::Selenium::Driver::ChromeDriver.prepend(ClearStorageForTheAppOrigin)

class ApplicationSystemTestCase < ActionDispatch::SystemTestCase
  # A browser per core starves anything else running on the machine, a game
  # most of all. A few at a time is slower but leaves the rest of it usable.
  parallelize(workers: ENV.fetch("PARALLEL_WORKERS", 3).to_i)

  # Nothing a test does should reach the person at the computer: alerts chime
  # and post notifications, so the browser is muted and notifications are
  # refused outright, and it stays off the graphics card a game is using.
  driven_by(:selenium, using: :headless_chrome, screen_size: [ 1400, 1400 ]) { |options|
    options.add_argument("--mute-audio")
    options.add_argument("--disable-notifications")
    options.add_argument("--disable-gpu")
    options.add_preference("profile.default_content_setting_values.notifications", 2)
  }
end
