import * as THREE from 'three';
import {THREEx, WebAR } from '../vendor/ar.js';
//Initialisation of AR JS
let artoolkitMarker;

const initARJS = (scene, camera, onRenderFcts, renderer, qrcodePatt, isSimulation, options = {}) => {

  ////////////////////////////////////////////////////////////////////////////////
  //          handle arToolkitSource
  ////////////////////////////////////////////////////////////////////////////////
  // var arToolkitSource = new THREEx.ArToolkitSource({
  //   // to read from the webcam
  //   sourceType : 'webcam'
  // });

  const sourceType = {};
  if (isSimulation) {
    sourceType.sourceType = 'video';
    sourceType.sourceUrl = '/hiro.mov';
  } else {
    sourceType.sourceType = 'webcam';
  }

  var arToolkitSource = new THREEx.ArToolkitSource(sourceType);

  arToolkitSource.init(function onReady(){
    onResize();
  });

  // handle resize
  window.addEventListener('resize', function(){
    onResize();
  });
  function onResize(){
    arToolkitSource.onResizeElement()
    arToolkitSource.copyElementSizeTo(renderer.domElement)
    if( arToolkitContext.arController !== null ){
      arToolkitSource.copyElementSizeTo(arToolkitContext.arController.canvas)
    }
  };
  ////////////////////////////////////////////////////////////////////////////////
  //          initialize arToolkitContext
  ////////////////////////////////////////////////////////////////////////////////


  // create atToolkitContext
  var arToolkitContext = new THREEx.ArToolkitContext({
    cameraParametersUrl: THREEx.ArToolkitContext.baseURL + '../data/data/camera_para.dat',
    detectionMode: 'mono',
    maxDetectionRate: 30,
    // A screen QR code is seen head-on, where small errors on its corners turn
    // into big tilt errors: find the corners in a finer image there
    canvasWidth: options.screen ? 640 : 80*3,
    canvasHeight: options.screen ? 480 : 60*3,
  });
  // initialize it
  arToolkitContext.init(function onCompleted(){
    // copy projection matrix to camera
    camera.projectionMatrix.copy( arToolkitContext.getProjectionMatrix() );
  });

  // update artoolkit on every frame
  onRenderFcts.push(function(){
    if( arToolkitSource.ready === false ) return
    arToolkitContext.update( arToolkitSource.domElement )
  });

  ////////////////////////////////////////////////////////////////////////////////
  //          Create a ArMarkerControls
  ////////////////////////////////////////////////////////////////////////////////
  var markerRoot = new THREE.Group;
  scene.add(markerRoot);
  artoolkitMarker = new THREEx.ArMarkerControls(arToolkitContext, markerRoot, {
    //type: 'barcode',
    //barcodeValue: 'https://magicstickr.github.io/video-base/index.html',
    type : 'pattern',
    patternUrl: isSimulation ? '/patt.hiro' : qrcodePatt
  });

  // build a smoothedControls
  var smoothedRoot = new THREE.Group();
  scene.add(smoothedRoot);
  var smoothedControls = new THREEx.ArSmoothedControls(smoothedRoot, {
    lerpPosition: 0.4,
    lerpQuaternion: 0.3,
    lerpScale: 1,
  });
  onRenderFcts.push(function(delta){
    if (options.screen) {
      adaptSmoothing(smoothedControls, smoothedRoot, markerRoot);
    }
    smoothedControls.update(markerRoot);
    // console.log(artoolkitMarker.object3d.visible);
    let elements = document.querySelectorAll(".manual-display");
    elements.forEach( (element) => {
      if (element){
        if (artoolkitMarker.object3d.visible) {
          element.style.display = "";
        } else {
          element.style.display = "none";
        }
      }
    });
  });

  return smoothedRoot;
}

// Screen mode: the hologram floats away from the QR code, which magnifies the
// tracking noise into shaking. Smooth hard while the detected pose only
// jitters around, and follow quickly when it really moves (the phone moved).
const adaptSmoothing = (smoothedControls, smoothedRoot, markerRoot) => {
  if (!smoothedRoot.visible) {
    return;
  }
  const distance = markerRoot.position.length() || 1;
  // moves relative to the distance to the QR code: depth noise grows with it
  const move = smoothedRoot.position.distanceTo(markerRoot.position) / distance;
  const turn = smoothedRoot.quaternion.angleTo(markerRoot.quaternion);
  const clamp = (value) => Math.min(1, value);
  smoothedControls.parameters.lerpPosition = clamp(0.04 + move * 4);
  smoothedControls.parameters.lerpQuaternion = clamp(0.03 + turn * 1.5);
};

const isMarkerVisible = () => artoolkitMarker.object3d.visible;

export { initARJS, isMarkerVisible };
