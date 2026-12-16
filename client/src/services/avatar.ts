export async function prepareAvatar(file: File): Promise<string> {
  if(file.type==='image/gif'){
    if(file.size>256*1024) throw new Error('GIF до 256 КБ');
    const bitmap=await createImageBitmap(file);
    const large=Math.max(bitmap.width,bitmap.height)>512;
    bitmap.close();
    if(large) throw new Error('GIF до 512 × 512 пикселей');
    return new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result));
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    throw new Error('Выберите PNG, JPEG или WebP до 8 МБ');
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 144;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Не удалось подготовить аватар');
    const edge = Math.min(image.width, image.height);
    context.drawImage(image, (image.width - edge) / 2, (image.height - edge) / 2, edge, edge, 0, 0, 144, 144);
    return canvas.toDataURL('image/png');
  } finally { image.close(); }
}
