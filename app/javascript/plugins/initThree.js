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

const HOLO_CYAN = 0x5fd8ff;

// Top of the holo-projector: dark machined metal, grooves, panel lines and
// small glowing lights around a cyan emitter ring
const createProjectorTexture = () => {
  const size = 512;
  const center = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const ring = (fraction) => fraction * center;

  const metal = context.createRadialGradient(center, center, 0, center, center, center);
  metal.addColorStop(0, '#4a525c');
  metal.addColorStop(0.7, '#2b3138');
  metal.addColorStop(1, '#15181c');
  context.fillStyle = metal;
  context.fillRect(0, 0, size, size);

  // machined grooves: dark line with a faint highlight next to it
  [0.98, 0.9, 0.8, 0.62].forEach((fraction) => {
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    context.beginPath();
    context.arc(center, center, ring(fraction), 0, 2 * Math.PI);
    context.stroke();
    context.lineWidth = 1.5;
    context.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    context.beginPath();
    context.arc(center, center, ring(fraction) + 2.5, 0, 2 * Math.PI);
    context.stroke();
  });

  // panel lines between the two outer grooves, and a light in every other panel
  const panels = 12;
  for (let i = 0; i < panels; i++) {
    const angle = (i / panels) * 2 * Math.PI;
    context.lineWidth = 2;
    context.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    context.beginPath();
    context.moveTo(center + Math.cos(angle) * ring(0.8), center + Math.sin(angle) * ring(0.8));
    context.lineTo(center + Math.cos(angle) * ring(0.9), center + Math.sin(angle) * ring(0.9));
    context.stroke();
    if (i % 2 === 0) {
      const lightAngle = angle + Math.PI / panels;
      context.save();
      context.shadowColor = '#5fd8ff';
      context.shadowBlur = 10;
      context.fillStyle = '#bff0ff';
      context.beginPath();
      context.arc(center + Math.cos(lightAngle) * ring(0.85), center + Math.sin(lightAngle) * ring(0.85), 5, 0, 2 * Math.PI);
      context.fill();
      context.restore();
    }
  }

  // emitter ring
  context.save();
  context.shadowColor = '#5fd8ff';
  context.shadowBlur = 14;
  context.lineWidth = 5;
  context.strokeStyle = '#5fd8ff';
  context.beginPath();
  context.arc(center, center, ring(0.94), 0, 2 * Math.PI);
  context.stroke();
  context.restore();

  return new THREE.CanvasTexture(canvas);
};

// Projection beam fading out upwards (alpha map: white = opaque)
const createBeamAlphaTexture = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const fade = context.createLinearGradient(0, 0, 0, 128);
  fade.addColorStop(0, 'black');   // top of the beam
  fade.addColorStop(1, 'white');   // at the projector
  context.fillStyle = fade;
  context.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(canvas);
};

// Scene for a QR code scanned on a vertical screen: a small sci-fi
// holo-projector floats in front of the screen, with the printed QR code on
// it and the hologram projected on top. Returns the group the hologram must
// be added to.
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

  // Projector (in marker width units), just under the screen QR code: wide
  // enough for the printed QR code (diagonal 1.41) to leave its lights visible
  const radius = 0.9;
  const thickness = 0.1;
  const topY = -0.6;
  // photos (depth mesh) are built 2 units behind their QR code, leave them room
  const distance = window.holoDepth ? 2.2 : 1.2;

  // Light giving the metal edge some sheen (on top of the ambient light)
  const sun = new THREE.DirectionalLight(0xffffff, 0.5);
  sun.position.set(1, topY + 3, distance + 2);
  sun.target.position.set(0, topY, distance);
  stage.add(sun);
  stage.add(sun.target);

  // Where the hologram stands: the printed QR code on the projector
  const holoSpot = new THREE.Group();
  holoSpot.position.set(0, topY, distance);
  stage.add(holoSpot);

  const projector = new THREE.Mesh(
    // slightly tapered body
    new THREE.CylinderGeometry(radius, radius * 0.88, thickness, 64),
    [
      new THREE.MeshPhongMaterial({ color: 0x2c323a, specular: 0x8899aa, shininess: 40 }), // edge
      new THREE.MeshBasicMaterial({ map: createProjectorTexture() }),                       // top
      new THREE.MeshBasicMaterial({ color: 0x15181c }),                                      // bottom
    ]
  );
  projector.position.y = - thickness / 2;
  holoSpot.add(projector);

  // glowing rim and projection beam, softly pulsing
  const rimMaterial = new THREE.MeshBasicMaterial({
    color: HOLO_CYAN, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.97, 0.018, 8, 96), rimMaterial);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = - thickness * 0.35;
  holoSpot.add(rim);

  const beamHeight = 1.9;
  const beamMaterial = new THREE.MeshBasicMaterial({
    color: HOLO_CYAN, alphaMap: createBeamAlphaTexture(), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.5, radius * 0.75, beamHeight, 48, 1, true),
    beamMaterial
  );
  beam.position.y = beamHeight / 2;
  holoSpot.add(beam);

  rim.onBeforeRender = () => {
    const pulse = Math.sin(performance.now() / 1000 * 3);
    rimMaterial.opacity = 0.75 + 0.25 * pulse;
    beamMaterial.opacity = 0.16 + 0.04 * pulse;
  };

  const projectorQR = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: new THREE.TextureLoader().load(printedMarker),
      // drawn in front of the projector top even where the depth buffer can't
      // tell them apart (phones often have a coarse one)
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    })
  );
  projectorQR.rotation.x = - Math.PI / 2;
  // slightly above the projector top, so the two textures don't interfere
  projectorQR.position.y = 0.02;
  holoSpot.add(projectorQR);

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
  const arWorldRoot = initARJS(scene, camera, onRenderFcts, renderer, qrcodePatt, isSimulation, { screen: options.screen })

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
