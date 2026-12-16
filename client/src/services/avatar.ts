function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function prepareGif(file: File) {
  const header = new DataView(await file.slice(0,10).arrayBuffer());
  if (file.size<=256*1024 && header.getUint16(6,true)<=512 && header.getUint16(8,true)<=512) {
    return readDataUrl(file);
  }
  const worker = new Worker(new URL('./compressGif.js', import.meta.url), {type:'module'});
  try {
    const blob = await new Promise<Blob>((resolve,reject)=>{
      const fail=()=>reject(new Error('Не удалось сжать GIF. Попробуйте более короткую анимацию.'));
      worker.onmessage=event=>event.data instanceof Blob ? resolve(event.data) : fail();
      worker.onerror=fail;
      worker.postMessage(file);
    });
    return readDataUrl(blob);
  } finally { worker.terminate(); }
}

export async function prepareAvatar(file: File): Promise<string> {
  if(file.type==='image/gif') return prepareGif(file);
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Выберите PNG, JPEG, GIF или WebP');
  }
  return resizeProfileImage(file,false);
}

export async function resizeProfileImage(file:File,banner:boolean) {
  const image=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d');
    if(!context) throw new Error('Не удалось подготовить изображение');
    const ratio=banner?3:1;
    const height=Math.min(image.height,image.width/ratio);
    const width=height*ratio;
    for(const size of banner?[300,240,180]:[180,160,144]){
      canvas.width=size*ratio;
      canvas.height=size;
      context.imageSmoothingQuality='high';
      context.drawImage(image,(image.width-width)/2,(image.height-height)/2,width,height,0,0,canvas.width,size);
      if(!banner){
        const png=canvas.toDataURL('image/png');
        if(png.length<=180000)return png;
      } else {
        for(const quality of [0.92,0.84,0.74,0.62]){
          const jpeg=canvas.toDataURL('image/jpeg',quality);
          if(jpeg.length<450000)return jpeg;
        }
      }
    }
    throw new Error('Не удалось сжать изображение');
  } finally {image.close();}
}
