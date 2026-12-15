require "net/http"
require "fileutils"

# The map server runs in the background, started at login by a launch agent and
# started again if it ever stops, so the game always has somewhere to send to.
# bin/background looks after it; bin/rails asks here first, so starting one by
# hand on its port says where it already is rather than failing on a taken port.
module BackgroundServer
  LABEL = "com.zoro.circuital".freeze
  PORT = 2472
  URL = "http://localhost:#{PORT}".freeze
  ROOT = File.expand_path("..", __dir__).freeze
  PLIST = File.expand_path("~/Library/LaunchAgents/#{LABEL}.plist").freeze
  LOG = File.expand_path("~/Library/Logs/#{LABEL}.log").freeze
  # Its own, so a second server started by hand on another port is not turned
  # away by Rails for finding the background one's pidfile
  PIDFILE = File.join(ROOT, "tmp/pids/background.pid").freeze
  # Set by the launch agent, which is how the background server knows it is the
  # background server
  FLAG = "CIRCUITAL_BACKGROUND".freeze
  SERVER_COMMANDS = ["s", "server"].freeze
  DEFAULT_PORT = 3000

  module_function

  def target
    "gui/#{Process.uid}/#{LABEL}"
  end

  def loaded?
    system("launchctl", "print", target, out: File::NULL, err: File::NULL)
  end

  def pid
    output = `launchctl print #{target} 2>/dev/null`
    output[/^\s*pid = (\d+)/, 1]&.to_i
  end

  def running?
    !pid.nil?
  end

  def answering?
    Net::HTTP.get_response(URI("#{URL}/up")).is_a?(Net::HTTPSuccess)
  rescue StandardError
    false
  end

  # bin/rails, before Rails loads: a server asked for by hand on this port,
  # while the background one is up, is told where that one is and goes no further
  def explain_if_running!(argv)
    return if ENV[FLAG]
    return unless SERVER_COMMANDS.include?(argv.first)
    return unless requested_port(argv) == PORT
    return unless running?

    puts(message)
    exit(0)
  end

  def message
    <<~TEXT
      Circuital is already running in the background at #{URL}
      It starts by itself when you log in, and starts again if it ever stops.

        circuital restart   restart it, to pick up a change that needs one
        circuital status    whether it is up
        circuital log       follow what it is doing
        circuital stop      stop it until you next log in, or `circuital start`
    TEXT
  end

  def requested_port(argv)
    argv.each_with_index { |arg, index|
      return argv[index + 1].to_i if ["-p", "--port"].include?(arg)
      return arg.delete_prefix("--port=").to_i if arg.start_with?("--port=")
      return arg.delete_prefix("-p").to_i if arg.match?(/\A-p\d+\z/)
    }

    ENV.fetch("PORT", DEFAULT_PORT).to_i
  end

  # The launch agent's file, as it should be
  def plist
    <<~XML
      <?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
      <plist version="1.0">
      <dict>
        <key>Label</key>
        <string>#{LABEL}</string>
        <key>ProgramArguments</key>
        <array>
          <string>#{RbConfig.ruby}</string>
          <string>#{File.join(ROOT, "bin/background")}</string>
          <string>run</string>
        </array>
        <key>WorkingDirectory</key>
        <string>#{ROOT}</string>
        <key>EnvironmentVariables</key>
        <dict>
          <key>#{FLAG}</key>
          <string>1</string>
          <key>LANG</key>
          <string>en_US.UTF-8</string>
          <key>PATH</key>
          <string>#{File.dirname(RbConfig.ruby)}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
        </dict>
        <key>RunAtLoad</key>
        <true/>
        <key>KeepAlive</key>
        <true/>
        <key>StandardOutPath</key>
        <string>#{LOG}</string>
        <key>StandardErrorPath</key>
        <string>#{LOG}</string>
      </dict>
      </plist>
    XML
  end

  # A pidfile left by a server that died with the computer would make Rails
  # refuse to start, and the launch agent retry it forever
  def clear_stale_pidfile
    return unless File.exist?(PIDFILE)

    owner = File.read(PIDFILE).to_i
    return FileUtils.rm_f(PIDFILE) unless owner.positive?

    Process.kill(0, owner)
  rescue Errno::ESRCH
    FileUtils.rm_f(PIDFILE)
  end
end
