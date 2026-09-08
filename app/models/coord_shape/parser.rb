class CoordShape
  # Turns what the author typed into something the canvas can draw.
  #
  # Coordinates, one point per line:
  #
  #   1245, 70, -3278
  #   1173 -3385
  #
  # ...or a formula, one statement per line, where exactly one of them says
  # where the line is and the rest bound how far it runs:
  #
  #   x = 1200
  #   z > -3000
  #   z = 2x + 500
  #
  # ...or a vector, written as a start point, an arrow, and a bearing in
  # degrees - the same number the game shows for Facing, where 0 is south, 90
  # is west, 180 is north and -90 is east. It runs forever unless a second
  # number says how far:
  #
  #   410 74 -2558 -> -90
  #   410 74 -2558 -> -90 500
  class Parser
    NUMBER = /-?\d+(?:\.\d+)?/
    MAGNITUDE = /\d+(?:\.\d+)?/
    # Typed as an arrow, or pasted as one. The ASCII forms come first because
    # they contain a ">" that the formula reader would otherwise claim.
    ARROWS = "\u2192\u21A6\u21D2\u21E2\u2794\u279C\u279E\u27F6\u27F9\u27FC"
    ARROW = /\s*(?:->|=>|[#{ARROWS}])\s*/

    CONSTANT = /\A([xyz])\s*=\s*(#{NUMBER})\z/i
    BOUND = /\A([xyz])\s*(>=|<=|>|<)\s*(#{NUMBER})\z/i
    RELATION = /\A([xyz])\s*=\s*([+-]?\s*#{MAGNITUDE}?)\s*\*?\s*([xyz])\s*(?:([+-])\s*(#{MAGNITUDE}))?\z/i

    attr_reader :errors

    def initialize(definition, axes: "xyz")
      @definition = definition.to_s
      @axes = axes
      @errors = []
    end

    def call
      return nil if statements.empty?

      return parse_vector if vector?
      return parse_formula if formula?

      parse_points
    end

    private

    attr_reader :definition, :axes

    def statements
      @statements ||= definition.split("\n").map(&:strip).reject(&:blank?)
    end

    # An arrow is checked for first, since it contains a ">" of its own
    def vector?
      statements.any? { |line| line.match?(ARROW) }
    end

    def formula?
      statements.any? { |line| line.match?(/[=<>]/) }
    end

    def parse_vector
      if statements.length > 1
        errors << 'a vector is a single line, like "0 70 0 -> 135"'
      end

      start_text, heading_text = statements.first.split(ARROW, 2)
      start = parse_point(start_text, "the start")
      bearing, length = parse_heading(heading_text)

      {
        "type" => "vector",
        "start" => start,
        "bearing" => bearing,
        "length" => length,
        "direction" => direction_for(bearing),
      }
    end

    # A bearing on its own runs forever; a second number is how far it goes
    def parse_heading(text)
      numbers = text.to_s.scan(NUMBER).map(&:to_f)

      case numbers.length
      when 1
        [wrap(numbers[0]), nil]
      when 2
        errors << "how far it runs has to be more than zero" unless numbers[1].positive?
        [wrap(numbers[0]), numbers[1].positive? ? numbers[1] : nil]
      else
        errors << 'needs a bearing in degrees, like "-> 135", and optionally how far it runs'
        [nil, nil]
      end
    end

    # Half a turn either way, so the number reads the way the game writes it
    def wrap(degrees)
      ((degrees + 180) % 360) - 180
    end

    # The game measures its bearings from south, turning towards west
    def direction_for(bearing)
      return nil if bearing.nil?

      unless axes.include?("z")
        errors << "a bearing needs a map that uses Z"
        return nil
      end

      radians = bearing * Math::PI / 180

      # Rounded because a right angle should come out as a clean 1 or 0, and
      # nudged off -0.0 which is only confusing to read
      [-Math.sin(radians), 0.0, Math.cos(radians)].map { |value| value.round(10) + 0.0 }
    end

    def parse_points
      { "type" => "points", "points" => statements.filter_map { |line| parse_point(line) } }
    end

    def parse_point(line, label = nil)
      point = Coordinates.parse(line, axes: axes)
      return point if point

      errors << "#{label || line.to_s.strip.inspect} needs two or three numbers"
      nil
    end

    def parse_formula
      relation = nil
      bounds = []

      statements.each do |line|
        if (parsed = parse_relation(line))
          relation ? errors << "only one line can say where the line is" : relation = parsed
        elsif (bound = parse_bound(line))
          bounds << bound
        else
          errors << "#{line.inspect} is not something I can plot"
        end
      end

      errors << 'needs to say where the line is, like "x = 1200"' if relation.nil?

      { "type" => "formula", "relation" => relation, "bounds" => bounds }
    end

    def parse_relation(line)
      if (match = line.match(CONSTANT))
        return { "axis" => match[1].downcase, "from" => nil, "coef" => 0.0, "offset" => match[2].to_f }
      end

      match = line.match(RELATION)
      return nil unless match

      axis, coef, from, sign, offset = match.captures
      return nil if axis.casecmp?(from)

      {
        "axis" => axis.downcase,
        "from" => from.downcase,
        "coef" => coefficient(coef),
        "offset" => offset.blank? ? 0.0 : "#{sign}#{offset}".to_f,
      }
    end

    # "2x" is two, "x" is one, "-x" is minus one
    def coefficient(captured)
      value = captured.to_s.gsub(/\s+/, "")

      case value
      when "", "+" then 1.0
      when "-" then -1.0
      else value.to_f
      end
    end

    def parse_bound(line)
      match = line.match(BOUND)
      return nil unless match

      { "axis" => match[1].downcase, "op" => match[2], "value" => match[3].to_f }
    end
  end
end
