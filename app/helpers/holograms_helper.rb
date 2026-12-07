module HologramsHelper
  # Thumbnail of a hologram styled as a sci-fi hologram (see components/_holo_thumb.scss).
  # Videos are shot on a green screen: Cloudinary removes that uniform background
  # (it detects its color) so the figure floats in the projector light.
  def hologram_thumbnail_tag(hologram)
    steps = [
      { width: 1200, height: 800, gravity: :face, crop: :crop, start_offset: 1 },
      { width: 600, crop: :scale }
    ]
    # Photos have no green screen to remove
    steps << { effect: "make_transparent:25" } unless hologram.photo?
    # webp/png with transparency, never a jpg (which would turn it white)
    steps << { fetch_format: :auto, flags: :preserve_transparency }

    content_tag :div, class: "holo-thumb" do
      cl_image_tag hologram.video, format: "png", transformation: steps, alt: hologram.title
    end
  end
end
