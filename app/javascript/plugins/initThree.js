import * as THREE from 'three';
// import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { initARJS, isMarkerVisible } from './initAR';
import { ChromaKeyMaterial } from '../vendor/chromakey';
import Swal from 'sweetalert2';

let isVideoPlay = false;
let videoElement;

// Tap (or click) on the hologram: play / pause its video.
// A single click listener: a tap also fires touchstart and mousedown, which
// used to start the video and pause it right away. Click also counts as the
// user gesture browsers require to play a video with sound.
const onHologramClick = (event) => {
  if (window.holoDepth || !window.videoPlane) {
    return;
  }
  // taps on the welcome popups are not meant for the hologram behind them
  if (event.target.closest && event.target.closest('.swal2-container')) {
    return;
  }
  // the hologram is only there while the QR code is seen
  if (!isMarkerVisible()) {
    return;
  }
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  mouse.x = ( event.clientX / window.innerWidth ) * 2 - 1;
  mouse.y = - ( event.clientY / window.innerHeight ) * 2 + 1;

  raycaster.setFromCamera( mouse, window.camera );

  const videoIntersects = raycaster.intersectObjects( [window.videoPlane] );

  if ( videoIntersects.length > 0) {
    if (!isVideoPlay) {
      isVideoPlay = true;
      const playing = videoElement.play();
      // refused (no user gesture recognized...): stay paused, next tap retries
      if (playing && playing.catch) {
        playing.catch(() => { isVideoPlay = false; });
      }
    } else {
      isVideoPlay = false;
      videoElement.pause();
    }
  }
}

const welcomeMessage = () => {
  Swal.queue([{
      title: 'Scan successful!',
      type: 'success',
      confirmButtonText: 'OK',
      footer: 'Please, allow the access to your camera',
      showLoaderOnConfirm: true,
      preConfirm: () => {
        Swal.insertQueueStep({
          title: 'Point the marker with you phone!',
          footer: 'Tap the holo to play it',
            type: 'info',
        confirmButtonText: 'OK'
      })
    }
  }])
}

const loadImage = (url) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = (e) => { resolve(img); };
    img.onerror = reject;
    img.src = url;
  });
};

const getImageData = (img) => {  
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.canvas.width = img.width;
  ctx.canvas.height = img.height;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
};

// return the pixel at UV coordinates (0 to 1) in 0 to 1 values
const getPixel = (imageData, u, v) => {
  const x = u * (imageData.width  - 1) | 0;
  const y = v * (imageData.height - 1) | 0;
  if (x < 0 || x >= imageData.width || y < 0 || y >= imageData.height) {
    return [0, 0, 0, 0];
  } else {
    const offset = (y * imageData.width + x) * 4;
    return Array.from(imageData.data.slice(offset, offset + 4)).map(v => v / 255);
  }
};


const addHoloVideo = (subScene, onRenderFcts, holoVideo) => {
  const xsize = 3;
  const ysize = xsize * 0.5625;

  const holoGeometry = new THREE.PlaneGeometry(xsize, ysize);

  const videoMaterial = new ChromaKeyMaterial(holoVideo, 1280, 720, parseInt(window.holoBackground.slice(1),16));
  videoElement = window.video;
  // green: 0xd432
  // white: 0xffff
  const videoPlane = new THREE.Mesh( holoGeometry, videoMaterial );
  videoPlane.scale.multiplyScalar(1);
  videoPlane.position.y = ysize/2;
  subScene.add( videoPlane );
  window.videoPlane = videoPlane;

  onRenderFcts.push(function(delta, now){
    videoMaterial.update();
  })
};

const addHoloPhoto = async (subScene) => {

  const holoGeometry = new THREE.BufferGeometry();

  const images = await Promise.all([
    loadImage(window.holoVideo),  // RGB
    loadImage(window.holoDepth),  // Depth
  ]);
  const data = images.map(getImageData);
  
  const rgbData = data[0];
  const depthData = data[1];
  
  const skip = 1;
  const across = Math.ceil(rgbData.width / skip);
  const down = Math.ceil(rgbData.height / skip);
  
  const positions = [];
  const colors = [];
  const spread = 1;
  const depthSpread = 2.5;
  const imageAspect = rgbData.width / rgbData.height;
  // Size of the pixel forming the hologram point cloud
  const holoPixelSize = 0.017;
  // Minimal hologram depth to be displayed
  const minDepth = 0.35;

  // build the poinbt cloud
  for (let y = 0; y < down; ++y) {
    const v = y / (down - 1);
    for (let x = 0; x < across; ++x) {
      const u = x / (across - 1);
      const rgb = getPixel(rgbData, u, v);
      const depth = getPixel(depthData, u, v)[0];
      // console.log(depth);
      // 
      if (depth > minDepth) {
        positions.push( 
           (u *  2 - 1) * spread * imageAspect, 
           (v * -2 + 1) * spread, 
           depth * depthSpread,
        );
        colors.push( ...rgb.slice(0,3) );
      }
    }
  }
  
  holoGeometry.addAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
  holoGeometry.addAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
  holoGeometry.computeBoundingSphere();
  const material = new THREE.PointsMaterial( { size: holoPixelSize, vertexColors: THREE.VertexColors } );
  // holoGeometry.scale(0.5,0.5,0.5);
  holoGeometry.translate(0,holoGeometry.boundingSphere.radius, -2);
  // holoGeometry.rotateY(Math.PI);
	const points = new THREE.Points( holoGeometry, material );
  subScene.add( points );
};

const addHoloMeshPhoto = async (subScene) => {

  const images = await Promise.all([
    loadImage(window.holoVideo),  // RGB
    loadImage(window.holoDepth),  // Depth
  ]);

  const data = images.map(getImageData);
  const rgbData = data[0];
  const depthData = data[1];
  
  const skip = 1;
  const across = Math.ceil(rgbData.width / skip);
  const down = Math.ceil(rgbData.height / skip);
  
  const positions = [];
  const colors = [];
  const indices = [];
  const spread = 1;
  const depthSpread = 2.5;
  const imageAspect = rgbData.width / rgbData.height;
  // Minimal hologram depth to be displayed
  const minDepth = 0.35;
  
  // build the vertice positions and associated colors
  for (let y = 0; y <= down; ++y) {
    const v = y / (down - 1);
    for (let x = 0; x <= across; ++x) {
      const u = x / (across - 1);
      const rgb = getPixel(rgbData, u, v);
      const depth = getPixel(depthData, u, v)[0];
      positions.push(
        (u *  2 - 1) * spread * imageAspect, 
        (v * -2 + 1) * spread, 
        depth * depthSpread
        );
        colors.push( ...rgb.slice(0,3) 
      );
    }
  } 
  // build faces
  for (let y = 0; y <= down; ++y) {
    for (let x = 0; x <= across; ++x) {
      // generate two faces (triangles) per iteration
      //
      // [0]------[1]
      //  | \      |
      //  |   \    | 
      //  |     \  |
      //  |       \|
      // [2]------[3]
      //
      const curVertice = [
        x          + y         * (across + 1),
        ( x + 1 )  + y         * (across + 1),
        x          + ( y + 1)  * (across + 1),
        ( x + 1 )  + ( y + 1)  * (across + 1),
      ];
      
      const pointDepth = (pt) => positions[pt * 3 + 2];
      const depthDist = (pt1, pt2) => Math.abs(pointDepth(pt1) - pointDepth(pt2));
      // check if each face point is below depth threshold, don't show face if yes
      const isOverMinDepth = (vertice) =>  vertice.filter(ver => pointDepth(ver) < minDepth * depthSpread).length == 0;
      // Max depth dist between points to consider it as a valid face
      const maxPtSpread = 0.1;
      const isUnderMaxSpread = (vertice) => {
        return vertice.filter((vertex, index) => {
          const nextVertex = vertice[index + 1] || vertice[0];
          return (depthDist(vertex, nextVertex) > maxPtSpread);
        }).length == 0;
      } 
      if ( isOverMinDepth(curVertice) 
        && isUnderMaxSpread(curVertice)) {
        indices.push( curVertice[0], curVertice[1], curVertice[3] ); // face one
        indices.push( curVertice[0], curVertice[2], curVertice[3] ); // face two
      }
    }
  }
  const holoGeometry = new THREE.BufferGeometry();
  holoGeometry.setIndex( indices );
  holoGeometry.addAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
  holoGeometry.addAttribute( 'color', new THREE.Float32BufferAttribute( colors, 3 ) );
  holoGeometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({ 
    vertexColors: THREE.VertexColors, 
    side: THREE.DoubleSide 
  });
  holoGeometry.translate(0,holoGeometry.boundingSphere.radius, -2);
	const points = new THREE.Mesh( holoGeometry, material );
  subScene.add( points );
};

// Wood grain for the coaster top: concentric rings around its center
const createWoodTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#a8743f';
  context.fillRect(0, 0, 256, 256);
  for (let radius = 128; radius > 0; radius -= 4 + Math.random() * 6) {
    context.beginPath();
    context.arc(128 + Math.random() * 3, 128 + Math.random() * 3, radius, 0, 2 * Math.PI);
    context.strokeStyle = `rgba(90, 52, 20, ${0.15 + Math.random() * 0.25})`;
    context.lineWidth = 1 + Math.random() * 2;
    context.stroke();
  }
  return new THREE.CanvasTexture(canvas);
};

// Scene for a QR code scanned on a vertical screen: a wooden coaster floats in
// front of the screen, with the printed QR code on it and the hologram on top.
// Returns the group the hologram must be added to.
const addScreenStage = (arWorldRoot, printedMarker) => {
  // The marker lies in its XZ plane, Y pointing out of it (towards the viewer
  // when on a screen) and -Z pointing to the top of the QR code. Turning the
  // stage by -90° around X makes its Y axis point up the screen and its Z axis
  // point out of the screen: the hologram then stands up and faces the viewer.
  const stage = new THREE.Group();
  stage.rotation.x = - Math.PI / 2;
  // Keep the whole thing smaller than the printed version: it comes towards the phone
  stage.scale.multiplyScalar(0.6);
  arWorldRoot.add(stage);

  // Coaster (in marker width units), just under the screen QR code: wide
  // enough for the printed QR code (diagonal 1.41) to fit on it
  const radius = 0.8;
  const thickness = 0.06;
  const topY = -0.6;
  // photos (depth mesh) are built 2 units behind their QR code, leave them room
  const distance = window.holoDepth ? 2.2 : 1.2;

  // Light so that the coaster edge gets some shading (on top of the ambient light)
  const sun = new THREE.DirectionalLight(0xffffff, 0.5);
  sun.position.set(1, topY + 3, distance + 2);
  sun.target.position.set(0, topY, distance);
  stage.add(sun);
  stage.add(sun.target);

  // Where the hologram stands: the printed QR code on the coaster
  const holoSpot = new THREE.Group();
  holoSpot.position.set(0, topY, distance);
  stage.add(holoSpot);

  const coaster = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, thickness, 48),
    [
      new THREE.MeshLambertMaterial({ color: 0x6e4826 }),              // edge
      new THREE.MeshLambertMaterial({ map: createWoodTexture() }),    // top
      new THREE.MeshLambertMaterial({ color: 0x553820 }),              // bottom
    ]
  );
  coaster.position.y = - thickness / 2;
  holoSpot.add(coaster);

  const coasterQR = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.TextureLoader().load(printedMarker) })
  );
  coasterQR.rotation.x = - Math.PI / 2;
  coasterQR.position.y = 0.005; // avoid z-fighting with the coaster top
  holoSpot.add(coasterQR);

  return holoSpot;
};

const initThree = (holoVideo, qrcodePatt, isSimulation = false, options = {}) => {
  //Error if not WebGL compatible
  // if ( WEBGL.isWebGLAvailable() === false ) {
  //     document.body.appendChild( WEBGL.getWebGLErrorMessage() );
  // }

  // WElcome popup message
  welcomeMessage();

  // init renderer
  const renderer  = new THREE.WebGLRenderer({
    antialias : true,
    autoResize : true,
    alpha: true
  });
  renderer.setClearColor(new THREE.Color('lightgrey'), 0);
  renderer.setPixelRatio( window.devicePixelRatio );
  renderer.setSize( window.innerWidth, window.innerHeight );
  renderer.domElement.style.position = 'absolute'
  renderer.domElement.style.top = '0px'
  renderer.domElement.style.left = '0px'
  document.querySelector(".live-hologram").appendChild( renderer.domElement );

  // array of functions for the rendering loop
  const onRenderFcts= [];

  // init scene
  const scene = new THREE.Scene();

  // Create a camera and light
  const camera = new THREE.PerspectiveCamera( 50, window.innerWidth / window.innerHeight, 1, 1500 );
  scene.add(camera);
  window.camera = camera;

  const light = new THREE.AmbientLight( 0xffffff ); // soft white light
  scene.add( light );

  // init AR World
  const arWorldRoot = initARJS(scene, camera, onRenderFcts, renderer, qrcodePatt, isSimulation)

  // Add the objects in the scene

  // var geometry = new THREE.BoxGeometry( 1, 1, 1 );
  // var material = new THREE.MeshBasicMaterial( {color: 0x00ff00} );
  // var cube = new THREE.Mesh( geometry, material );
  // arWorldRoot.add( cube );

  // add the video
  const all = new THREE.Group();

  if (window.holoDepth) {
    // the asset is a iPhone portrait image
    addHoloMeshPhoto(all)
  } else {
    // the asset is a video
    addHoloVideo(all, onRenderFcts, window.holoVideo);
  }

  // add logo floor
  // var geometry = new THREE.PlaneGeometry(2,2);
  // var loader = new THREE.TextureLoader().load('logo.png', (imgLoader) => {
  // });
  // //Load the image into a custom material
  // var material = new THREE.MeshLambertMaterial({
  //   map: loader,
  //   transparent: true,
  // });

  // var logo = new THREE.Mesh(geometry, material);
  // logo.rotation.x = - Math.PI / 2;
  // all.add(logo);

  if (options.screen) {
    addScreenStage(arWorldRoot, options.printedMarker).add(all);
  } else {
    arWorldRoot.add(all);
  }

  //////////////////////////////////////////////////////////////////////////////////
  //    render the whole thing on the page
  //////////////////////////////////////////////////////////////////////////////////

  // render the scene
  onRenderFcts.push(function(){
    renderer.render( scene, camera );
    if (!window.holoDepth) {
      if(isMarkerVisible() == false){
        videoElement.pause();
      }
      else if(isMarkerVisible() && videoElement.paused == true && isVideoPlay == true){
        videoElement.play();
      }
    }
  })

  // run the rendering loop
  var lastTimeMsec= null
  requestAnimationFrame(function animate(nowMsec){
    // keep looping
    requestAnimationFrame( animate );
    // measure time
    lastTimeMsec  = lastTimeMsec || nowMsec-1000/60
    var deltaMsec = Math.min(200, nowMsec - lastTimeMsec)
    lastTimeMsec  = nowMsec
    // call each update function
    onRenderFcts.forEach(function(onRenderFct){
      onRenderFct(deltaMsec/1000, nowMsec/1000)
    })
  })

  document.addEventListener( 'click', onHologramClick, false );
}

export { initThree };
