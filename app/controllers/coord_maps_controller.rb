class CoordMapsController < ApplicationController
  include WorldScoped


  def index
    @worlds = World.includes(:coord_maps).order(:name)
    @point_counts = CoordPoint.group(:coord_map_id).count
  end

  def show
    @map = shown_map
  end

  # Everything the canvas needs, used to resync after a failed write and to
  # lay one map over another.
  def state
    render json: MapChannel.payload(shown_map)
  end

  def new
    @map = CoordMap.new

    render :form
  end

  def edit
    @map = shown_map

    render :form
  end

  def create
    @map = CoordMap.new(map_params)

    if @map.save
      redirect_to coord_map_path(@map)
    else
      render :form
    end
  end

  def update
    @map = shown_map

    if @map.update(map_params)
      redirect_to coord_map_path(@map)
    else
      render :form
    end
  end

  private

  # An address under /map names a map, or a world - and a world shows the map
  # it counts as its default
  def shown_map
    addressed_map || world.default_map ||
      raise(ActiveRecord::RecordNotFound, "#{slug} has no maps yet")
  end

  def map_params
    params.require(:coord_map).permit(:name, :axes, :scale, :world_id, :default)
  end
end
