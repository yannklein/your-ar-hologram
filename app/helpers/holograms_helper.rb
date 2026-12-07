module HologramsHelper
  # Thumbnail of a hologram styled as a sci-fi hologram (see components/_holo_thumb.scss).
  # Videos are shot on a green screen: Cloudinary removes that background so the
  # figure floats in the projector light. It removes the hologram's own key color,
  # the one the live AR view removes too: letting Cloudinary guess the color from
  # the edges made it pick skin or clothes when the figure touches them.
  # animated: a short looping animation of the video instead of a still frame.
  def hologram_thumbnail_tag(hologram, animated: false, html_class: nil)
    image = if hologram.photo?
              # Photos have no green screen to remove
              holo_still_tag(hologram, nil)
            elsif animated
              holo_animation_tag(hologram, key_step(hologram))
            else
              holo_still_tag(hologram, key_step(hologram))
            end

    content_tag(:div, image, class: ["holo-thumb", html_class].compact)
  end

  # Green screen color of a hologram (same default as the live view)
  def hologram_key_color(hologram)
    hologram.background.blank? ? "#00B050" : hologram.background
  end

  private

  def key_step(hologram)
    { effect: "make_transparent:15", color: hologram_key_color(hologram) }
  end

  def holo_still_tag(hologram, key)
    steps = [
      { width: 1200, height: 800, gravity: :face, crop: :crop, start_offset: 1 },
      { width: 600, crop: :scale },
      key,
      # webp/png with transparency, never a jpg (which would turn it white)
      { fetch_format: :auto, flags: :preserve_transparency }
    ].compact
    cl_image_tag hologram.video, format: "png", transformation: steps, alt: hologram.title
  end

  # Animated webp: a gif cannot keep the transparency (Cloudinary flattens it),
  # and the webp is also several times lighter. Cloudinary can't crop videos on
  # faces: the CSS keeps the top of the frame, where the face is.
  def holo_animation_tag(hologram, key)
    steps = [
      { width: 720, crop: :scale },
      key,
      { video_sampling: "1.1s", delay: 100, effect: "loop" },
      { flags: %w[animated awebp] }
    ]
    cl_image_tag hologram.video, format: "webp", resource_type: "video", transformation: steps, alt: hologram.title
  end
end
