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
  # ...or a vector, written as a start point, an arrow, and a direction whose
  # own length is how far it runs:
  #
  #   410 74 -2558 -> 300 0 -400
  class Parser
    NUMBER = /-?\d+(?:\.\d+)?/
    MAGNITUDE = /\d+(?:\.\d+)?/
    ARROW = /\s*(?:->|=>|→)\s*/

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
        errors << "a vector is a single line, like \"0 70 0 -> 300 0 -400\""
      end

      start_text, direction_text = statements.first.split(ARROW, 2)
      start = parse_point(start_text, "the start")
      direction = parse_direction(direction_text)

      { "type" => "vector", "start" => start, "direction" => direction }
    end

    # A direction says nothing about the axes it leaves out, which for a
    # direction means "no movement" rather than "unknown"
    def parse_direction(text)
      point = parse_point(text, "the direction")
      return nil if point.nil?

      if point.all? { |value| value.nil? || value.zero? }
        errors << "the direction has to point somewhere"
      end

      point.map { |value| value || 0.0 }
    end

    def parse_points
      { "type" => "points", "points" => statements.filter_map { |line| parse_point(line) } }
    end

    # Separators are ignored entirely, so a line copied straight out of the
    # game - "1245 70 -3278", or even "-1510.0 / 70.0 / -7777.0" - works
    def parse_point(line, label = nil)
      numbers = line.to_s.scan(NUMBER).map(&:to_f)

      case numbers.length
      when 3 then numbers
      # Two numbers are the pair the map is built around - x and z for a
      # Minecraft map, x and y for a flat one
      when 2 then axes == "xy" ? [numbers[0], numbers[1], nil] : [numbers[0], nil, numbers[1]]
      else
        errors << "#{label || line.to_s.strip.inspect} needs two or three numbers"
        nil
      end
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
