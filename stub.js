var _mkCtx=function(){return {
  createImageData:function(w,h){return {data:new Uint8ClampedArray(w*h*4),buffer:new ArrayBuffer(w*h*4),width:w,height:h};},
  putImageData:function(){},drawImage:function(){},fillRect:function(){},clearRect:function(){},
  fillText:function(){},strokeRect:function(){},beginPath:function(){},moveTo:function(){},lineTo:function(){},stroke:function(){},fill:function(){},arc:function(){},save:function(){},restore:function(){},setTransform:function(){},translate:function(){},scale:function(){},createLinearGradient:function(){return {addColorStop:function(){}};},createRadialGradient:function(){return {addColorStop:function(){}};},createPattern:function(){return {};},getImageData:function(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};},measureText:function(){return {width:0};},set fillStyle(v){},set strokeStyle(v){},set font(v){},set globalAlpha(v){},set imageSmoothingEnabled(v){},set lineWidth(v){}
};};
var _mkCanvas=function(){var c={width:300,height:150,style:{},addEventListener:function(){},removeEventListener:function(){},getBoundingClientRect:function(){return {left:0,top:0,width:300,height:150};}};c.getContext=function(){if(!c._ctx)c._ctx=_mkCtx();return c._ctx;};return c;};
var document={createElement:function(t){return _mkCanvas();},getElementById:function(){return _mkCanvas();},addEventListener:function(){},body:_mkCanvas(),documentElement:_mkCanvas(),title:''};
var window={addEventListener:function(){},devicePixelRatio:1,innerWidth:1280,innerHeight:720,location:{search:''}};
var navigator={maxTouchPoints:0,userAgent:'x'};
var location={search:''};
var screen={width:1280,height:720};
var addEventListener=function(){};
var innerWidth=1280, innerHeight=720, devicePixelRatio=1;
var requestAnimationFrame=function(f){return 1;};
var localStorage={getItem:function(){return null;},setItem:function(){}};
var performance={now:function(){return 0;}};
