// function to encode image

const encodeImageURL = (imageURL, onComplete) => {
  var image = new Image;
  image.crossOrigin = "Anonymous";
  image.onload = function(){
    onComplete(image);
  }
  image.src = imageURL;
}

// Build the ARToolkit pattern file content (16x16, 4 orientations) of an image,
// each pattern cell being the average of the image area it covers. That is what
// ARToolkit measures through the camera (it averages several samples per cell),
// whereas one big drawImage downscale only picks a few pixels per cell.
const PATT_SIZE = 16;
const CELL_PX = 16; // image drawn at 16 x 16 px per pattern cell before averaging

const createPatternString = (image) => {
  const size = PATT_SIZE * CELL_PX;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  // keep the QR code modules crisp when scaling it to the canvas
  context.imageSmoothingEnabled = false;

  const orientations = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    // orientations 0, -90°, -180°, -270°
    context.save();
    context.fillStyle = 'white';
    context.fillRect(0, 0, size, size);
    context.translate(size / 2, size / 2);
    context.rotate(-quarter * Math.PI / 2);
    context.drawImage(image, -size / 2, -size / 2, size, size);
    context.restore();
    const data = context.getImageData(0, 0, size, size).data;

    const lines = [];
    // NOTE bgr order and not rgb, so from 2 to 0
    for (let channel = 2; channel >= 0; channel--) {
      for (let cellY = 0; cellY < PATT_SIZE; cellY++) {
        const row = [];
        for (let cellX = 0; cellX < PATT_SIZE; cellX++) {
          let sum = 0;
          for (let y = cellY * CELL_PX; y < (cellY + 1) * CELL_PX; y++) {
            for (let x = cellX * CELL_PX; x < (cellX + 1) * CELL_PX; x++) {
              sum += data[(y * size + x) * 4 + channel];
            }
          }
          row.push(String(Math.round(sum / (CELL_PX * CELL_PX))).padStart(3));
        }
        lines.push(row.join(' ') + '\n');
      }
    }
    orientations.push(lines.join(''));
  }
  return orientations.join('\n');
};

const initMarkerPatternCreator = (imageURL) => {
  encodeImageURL(imageURL, (image) => {
    document.querySelector("#hologram_marker_pattern").value = createPatternString(image);
  });
};

// Pattern of a QR code built in the browser, served as a local file URL for ARToolkit
const createPatternURL = (imageURL) => {
  return new Promise((resolve) => {
    encodeImageURL(imageURL, (image) => {
      const blob = new Blob([createPatternString(image)], { type: 'text/plain' });
      resolve(URL.createObjectURL(blob));
    });
  });
};

export { initMarkerPatternCreator, createPatternURL };
