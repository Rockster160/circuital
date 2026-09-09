# Two things can share a name, but not an address.
module FriendlyUrl
  def self.unique(base, scope, ignoring = nil)
    base = base.presence || "untitled"
    candidate = base
    suffix = 2

    while scope.where.not(id: ignoring).exists?(friendly_url: candidate)
      candidate = "#{base}-#{suffix}"
      suffix += 1
    end

    candidate
  end
end
