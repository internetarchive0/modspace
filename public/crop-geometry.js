// Source rectangle for an image that completely fills a crop frame.
export function cropRect(width,height,aspect,zoom=1,offsetX=0,offsetY=0){
 if(![width,height,aspect,zoom,offsetX,offsetY].every(Number.isFinite)||width<=0||height<=0||aspect<=0||zoom<1)throw new RangeError('Invalid crop geometry');
 const cropWidth=Math.min(width,height*aspect)/zoom;
 const cropHeight=cropWidth/aspect;
 return {x:Math.max(0,Math.min(width-cropWidth,(width-cropWidth)/2+offsetX)),y:Math.max(0,Math.min(height-cropHeight,(height-cropHeight)/2+offsetY)),width:cropWidth,height:cropHeight};
}
