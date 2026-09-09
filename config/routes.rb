Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  root "challenges#welcome"

  get "space-game" => "challenges#space_game"
  get :maze, to: "challenges#maze"

  resources :blogs

  resources :coord_maps, path: :map do
    get :state, on: :member
    resource :here, only: [:create, :update, :destroy]
    resources :coord_points
    resources :coord_shapes
  end

  resources :lists do
    post :items, to: "lists#add_item"
    delete :items, to: "lists#remove_item"
    put :items, to: "lists#order_items"
    resources :list_items, only: [:create, :update, :destroy]
  end
end
