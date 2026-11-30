class WorldsController < ApplicationController
  # The mod makes worlds as well as the form, and has no page to take a token from
  skip_before_action :verify_authenticity_token, if: -> { request.format.json? }

  def new
    @world = World.new
  end

  # Asking for a world that is already here gets that one, with whichever of its
  # dimensions were missing filled in
  def create
    @world = World.named(world_params[:name]) || World.new(world_params)
    return refuse unless @world.save

    @world.add_minecraft_maps!

    respond_to do |format|
      format.html { redirect_to coord_map_path(@world) }
      format.json { render json: world_json }
    end
  end

  private

  def refuse
    respond_to do |format|
      format.html { render :new, status: :unprocessable_entity }
      format.json {
        render json: { errors: @world.errors.full_messages }, status: :unprocessable_entity
      }
    end
  end

  def world_json
    {
      name:         @world.name,
      friendly_url: @world.friendly_url,
      url:          coord_map_url(@world),
      maps:         @world.coord_maps.order(:id).map { |map| { name: map.name, scale: map.scale } },
    }
  end

  def world_params
    params.require(:world).permit(:name)
  end
end
