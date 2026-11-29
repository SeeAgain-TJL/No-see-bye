/** Material and a conservative lower-edge contour, sampled from the decoded thumbnail only. */
export const sampleWidth = 64, sampleHeight = 48;
type Finish = 'ash' | 'maple' | 'pewter' | 'walnut';
type Cut = { left: number; right: number };
export type PrintTreatment = { finish: Finish; relief?: [Cut, Cut, Cut] };
const fallback: PrintTreatment = { finish: 'ash' };
type RGB = [number, number, number];
const distance = (a: RGB, b: RGB) => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
export function readPrint(pixels: Uint8ClampedArray): PrintTreatment {
  const w = sampleWidth, h = sampleHeight;
  if (pixels.length !== w*h*4) return fallback;
  const get = (x: number, y: number): RGB => { const i=(y*w+x)*4; return [pixels[i],pixels[i+1],pixels[i+2]]; };
  let lum=0, warm=0, chroma=0, n=0;
  for(let y=0; y<h; y+=2) for(let x=0; x<w; x+=2) {
    if(pixels[(y*w+x)*4+3]<245) return fallback;
    const [r,g,b]=get(x,y); lum+=.25*r+.62*g+.13*b; warm+=r-b; chroma+=Math.max(r,g,b)-Math.min(r,g,b); n++;
  }
  const finish: Finish = lum/n<72 ? 'walnut' : chroma/n<18 ? 'pewter' : warm/n>15 ? 'maple' : 'ash';
  const plain = { finish };
  if (chroma/n<18 || lum/n<45) return plain;
  // Find a single compact form with matching surroundings on BOTH sides. Repeat the
  // measurement three times going inward: a stripe, horizon, or busy edge is left alone.
  const scan = (y: number): Cut | undefined => {
    const row = Array.from({length:w}, (_,x) => get(x,y));
    const zones: Cut[]=[];
    for (let l=4; l<w-11; l++) {
      if(distance(row[l-1],row[l])<33) continue;
      for(let r=l+5; r<=Math.min(l+18,w-6); r++) {
        const bg=row[l-2], subject=row[(l+r)>>1];
        if(distance(row[r-1],row[r])<33 || distance(bg,row[r+1])>41 || distance(bg,row[l-3])>32 || distance(bg,subject)<65) continue;
        // Skin-coloured edge regions stay inside their frame.
        if(subject[0]>subject[1]+12 && subject[1]>subject[2]+6 && subject[0]>95 && subject[0]-subject[2]<105) continue;
        if(!row.slice(l,r).every(p=>distance(p,bg)>48) || distance(row[r+2],bg)>41) continue;
        zones.push({left:l/w*100,right:r/w*100}); break;
      }
    }
    return zones.length===1 ? zones[0] : undefined;
  };
  const inner=scan(h-4), mid=scan(h-2), outer=scan(h-1);
  if (!inner || !mid || !outer || [inner.left-mid.left,mid.left-outer.left,inner.right-mid.right,mid.right-outer.right].some(d=>Math.abs(d)>5)) return plain;
  return {finish,relief:[inner,mid,outer]};
}
const cache = new Map<string, PrintTreatment>();
let sampler: CanvasRenderingContext2D | null = null;
export function treatmentFor(image: HTMLImageElement): PrintTreatment {
  const key=image.currentSrc || image.src, existing=cache.get(key);
  if(existing) return existing;
  try {
    if(!sampler) { const c=document.createElement('canvas'); c.width=sampleWidth; c.height=sampleHeight; sampler=c.getContext('2d',{willReadFrequently:true}); }
    if(!sampler) return fallback;
    sampler.clearRect(0,0,sampleWidth,sampleHeight);
    sampler.drawImage(image,0,0,sampleWidth,sampleHeight);
    const treatment=readPrint(sampler.getImageData(0,0,sampleWidth,sampleHeight).data);
    if (image.naturalWidth/image.naturalHeight>3 || image.naturalHeight/image.naturalWidth>3) delete treatment.relief;
    if(cache.size>=96) cache.delete(cache.keys().next().value!);
    cache.set(key,treatment); return treatment;
  } catch { sampler=null; return fallback; } // CORS, privacy protections, canvas unavailable.
}
