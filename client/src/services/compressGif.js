import {parseGIF,decompressFrame} from 'gifuct-js';
import {GIFEncoder,quantize,applyPalette} from 'gifenc';

const limit=256*1024;

async function compress(file){
  const gif=parseGIF(await file.arrayBuffer());
  const {width,height}=gif.lsd;
  const frames=gif.frames.filter(frame=>frame.image);
  if(!frames.length || !width || !height || width*height>16777216) return null;
  const source=new OffscreenCanvas(width,height);
  const ctx=source.getContext('2d',{willReadFrequently:true});
  const patch=new OffscreenCanvas(1,1);
  const patchCtx=patch.getContext('2d');
  const edge=Math.min(width,height);
  const samples=[];
  const stride=Math.ceil(frames.length/120);
  for(const [index,frame] of frames.entries()){
    const descriptor=frame.image.descriptor;
    if(descriptor.width*descriptor.height>16777216)return null;
    const {dims,patch:rgba,disposalType,delay}=decompressFrame(frame,gif.gct,true);
    const previous=disposalType===3?ctx.getImageData(0,0,width,height):null;
    patch.width=dims.width;
    patch.height=dims.height;
    patchCtx.putImageData(new ImageData(rgba,dims.width,dims.height),0,0);
    ctx.drawImage(patch,dims.left,dims.top);
    if(index%stride===0){
      const canvas=new OffscreenCanvas(144,144);
      canvas.getContext('2d').drawImage(source,(width-edge)/2,(height-edge)/2,edge,edge,0,0,144,144);
      samples.push({canvas,delay:0});
    }
    samples[samples.length-1].delay+=delay||100;
    if(previous)ctx.putImageData(previous,0,0);
    if(disposalType===2)ctx.clearRect(dims.left,dims.top,dims.width,dims.height);
  }
  for(const [size,colors,step] of [[144,128,1],[112,96,1],[96,64,2],[72,48,3],[56,32,4]]){
    const encoder=GIFEncoder();
    const out=new OffscreenCanvas(size,size).getContext('2d',{willReadFrequently:true});
    const interval=Math.min(step,Math.max(1,Math.floor(samples.length/2)));
    for(let i=0;i<samples.length;i+=interval){
      out.clearRect(0,0,size,size);
      out.drawImage(samples[i].canvas,0,0,size,size);
      const pixels=out.getImageData(0,0,size,size).data;
      const palette=quantize(pixels,colors,{format:'rgba4444',oneBitAlpha:true});
      const transparentIndex=palette.findIndex(color=>color[3]===0);
      const indexed=applyPalette(pixels,palette,'rgba4444');
      const delay=samples.slice(i,i+interval).reduce((sum,sample)=>sum+sample.delay,0);
      encoder.writeFrame(indexed,size,size,{palette,delay,dispose:2,transparent:transparentIndex>=0,transparentIndex});
      if(encoder.bytesView().length>=limit)break;
    }
    encoder.finish();
    if(encoder.bytesView().length<=limit)return new Blob([encoder.bytes()],{type:'image/gif'});
  }
  return null;
}

self.onmessage=async event=>{
  try {self.postMessage(await compress(event.data));}
  catch {self.postMessage(null);}
};
