// Read chapter markers from the original file before audio preparation changes its container.
const utf8 = new TextDecoder();
const ascii = bytes => String.fromCharCode(...bytes);
const u32 = (b, i) => new DataView(b.buffer, b.byteOffset+i, 4).getUint32(0);
const syncSize = (b,i) => (b[i]<<21) + (b[i+1]<<14) + (b[i+2]<<7) + b[i+3];
const slice = async (file,from,to) => new Uint8Array(await file.slice(from,to).arrayBuffer());

function titleText(b) {
  const encoding=b[0];
  const codec = encoding===0 ? "windows-1252" : encoding===1 ? (b[1]===254?"utf-16be":"utf-16le") : encoding===2?"utf-16be":"utf-8";
  return new TextDecoder(codec).decode(b.subarray(1)).split("\0",1)[0].trim();
}

function id3Chapters(b,version,flags) {
  if (![3,4].includes(version) || (flags & 0x80)) return [];
  const size = version===4 ? syncSize : u32;
  let p = 0;
  if (flags & 0x40) p = version===4 ? syncSize(b,0) : 4 + u32(b,0);
  const chapters=[];
  while (p+10<=b.length && b[p] && chapters.length<1000) {
    const id=ascii(b.subarray(p,p+4)), length=size(b,p+4), end=p+10+length;
    if (!length || end>b.length) break;
    if (id==="CHAP") {
      const frame=b.subarray(p+10,end), zero=frame.indexOf(0), times=zero+1;
      if (zero>=0 && times+16<=frame.length) {
        let title="";
        for(let pos=times+16; pos+10<=frame.length;) {
          const n=size(frame,pos+4);
          if (!n || pos+10+n>frame.length) break;
          if (ascii(frame.subarray(pos,pos+4))==="TIT2") {title=titleText(frame.subarray(pos+10,pos+10+n));break;}
          pos+=10+n;
        }
        chapters.push({start:u32(frame,times)/1000,title:title.slice(0,150)});
      }
    }
    p=end;
  }
  return chapters;
}
async function mp4Chapters(file,start,end,depth=0) {
  for(let pos=start, count=0; pos+8<=end && count<512; count++) {
    const header=await slice(file,pos,pos+16);
    const type=ascii(header.subarray(4,8));
    let size=u32(header,0), skip=8;
    if(size===1){size=u32(header,8)*4294967296+u32(header,12);skip=16;}
    else if(!size) size=end-pos;
    if(size<skip || pos+size>end) break;
    if(type==="chpl" && size<1024*1024) {
      const b=await slice(file,pos+skip,pos+size);
      let i=b[0]===1?8:4;
      const count=b[i++], result=[];
      for(let n=0;n<count && i+9<=b.length;n++) {
        const start=(u32(b,i)*4294967296+u32(b,i+4))/10000000, length=b[i+8]; i+=9;
        if(i+length>b.length) break;
        result.push({start,title:utf8.decode(b.subarray(i,i+length)).slice(0,150)});i+=length;
      }
      return result;
    }
    if(depth<3 && ["moov","udta"].includes(type)) {
      const found=await mp4Chapters(file,pos+skip,pos+size,depth+1);
      if(found.length) return found;
    }
    pos+=size;
  }
  return [];
}
export async function audioChapters(file) {
  try {
    const header=await slice(file,0,12);
    if (header.length<10) return [];
    if (ascii(header.subarray(0,3))==="ID3") {
      const n=syncSize(header,6);
      if(n>4*1024*1024 || n+10>file.size) return [];
      return id3Chapters(await slice(file,10,10+n),header[3],header[5]);
    }
    if(ascii(header.subarray(4,8))==="ftyp") return await mp4Chapters(file,0,file.size);
  } catch { /* Missing or unsupported metadata leaves the recording playable. */ }
  return [];
}
