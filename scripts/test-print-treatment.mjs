import assert from 'node:assert/strict';
import { readPrint, sampleWidth as w, sampleHeight as h } from '../src/lib/print-treatment.ts';
const flat = rgb=>() => rgb;
function scan(pixel) {
  const data = new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) { const rgb=pixel(x,y); data.set([...rgb.slice(0,3), rgb[3]??255],(y*w+x)*4); }
  return readPrint(data);
}
const sea=[14,139,162], rock=[68,76,62];
assert.deepEqual(scan(flat(sea)),{finish:'ash'});
assert.deepEqual(scan(flat([200,180,130])),{finish:'maple'});
assert.deepEqual(scan(flat([163,161,161])),{finish:'pewter'});
assert.deepEqual(scan(flat([38,42,50])),{finish:'walnut'});
assert.deepEqual(scan(flat([80,60,40,0])),{finish:'ash'});
const cape=scan((x,y)=>y>h-6 && x>=20 && x<32+(y%2)?rock:sea);
assert.equal(cape.relief?.length,3); assert(cape.relief.every(({left,right})=>left===31.25 && right>=50 && right<53));
for(const pixel of [(x,y)=>y>h-4?rock:sea, (x,y)=>y===h-1 && x>20 && x<32?rock:sea, (x)=>x>20 && x<32?[170,120,100]:sea, x=>(x>=20&&x<29)||(x>=39&&x<48)?rock:sea]) assert.equal(scan(pixel).relief,undefined);
console.log('PASS: four photo finishes, real edge continuity, skin-tone, transparent and ambiguous-edge fallbacks');
