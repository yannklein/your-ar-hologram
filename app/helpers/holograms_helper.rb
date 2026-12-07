module HologramsHelper
  # Thumbnail of a hologram styled as a sci-fi hologram (see components/_holo_thumb.scss).
  # Videos are shot on a green screen: Cloudinary removes that background so the
  # figure floats in the projector light. It removes the hologram's own key color,
  # the one the live AR view removes too: letting Cloudinary guess the color from
  # the edges made it pick skin or clothes when the figure touches them.
  def hologram_thumbnail_tag(hologram)
    steps = [
      { width: 1200, height: 800, gravity: :face, crop: :crop, start_offset: 1 },
      { width: 600, crop: :scale }
    ]
    # Photos have no green screen to remove
    steps << { effect: "make_transparent:15", color: hologram_key_color(hologram) } unless hologram.photo?
    # webp/png with transparency, never a jpg (which would turn it white)
    steps << { fetch_format: :auto, flags: :preserve_transparency }

    content_tag :div, class: "holo-thumb" do
      cl_image_tag hologram.video, format: "png", transformation: steps, alt: hologram.title
    end
  end

  # Green screen color of a hologram (same default as the live view)
  def hologram_key_color(hologram)
    hologram.background.blank? ? "#00B050" : hologram.background
  end
end
