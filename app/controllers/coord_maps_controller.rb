class CoordMapsController < ApplicationController

  def index
    @maps = CoordMap.all
  end

  def show
    @map = CoordMap.find_by!(friendly_url: params[:id])
  end

  # Everything the canvas needs, used to resync after a failed write and to
  # lay one map over another.
  def state
    render json: MapChannel.payload(CoordMap.find_by!(friendly_url: params[:id]))
  end

  def new
    @map = CoordMap.new

    render :form
  end

  def edit
    @map = CoordMap.find_by!(friendly_url: params[:id])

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
    @map = CoordMap.find_by!(friendly_url: params[:id])

    if @map.update(map_params)
      redirect_to coord_map_path(@map)
    else
      render :form
    end
  end

  private

  def map_params
    params.require(:coord_map).permit(:name, :axes, :dimension)
  end
end
