import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
if(Capacitor.isNativePlatform()){
  window.saveNativeImage=async(blob,name='光屿.png')=>{
    const data=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(',')[1]);
      reader.onerror=reject;
      reader.readAsDataURL(blob);
    });
    const path='luma-'+Date.now()+(name.endsWith('.zip')?'.zip':name.endsWith('.json')?'.json':name.endsWith('.jpg')?'.jpg':name.endsWith('.webp')?'.webp':'.png');
    const result=await Filesystem.writeFile({path,data,directory:Directory.Cache});
    await Share.share({title:'导出光屿图片',url:result.uri});
  };
}
