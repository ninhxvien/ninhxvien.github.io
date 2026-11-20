// The CSS perch is 100 units wide. Leave room above it for the authored stand and hop.
import {spine, draw, measure} from './meow-spine.js';

export const frameWidth = 272, frameHeight = 266, footLine = 241;
export const flightCell = {columns:8, fps:30};
export const idleCell = {x:frameWidth/2-58, y:footLine-111, width:116, height:118, columns:10, fps:60};

export function createPoseSurface(slots=1) {
  const canvas = document.createElement('canvas');
  canvas.width = frameWidth*slots;
  canvas.height = frameHeight;
  const gl = canvas.getContext('webgl', {alpha:true, antialias:false, depth:false});
  const paint = gl ? meshPainter(gl) : null;
  const ctx = paint ? null : canvas.getContext('2d');
  const render=(actor,dt,slot=0) => {
    const left=slot*frameWidth;
    const b = actor.asset.bounds;
    const span = Math.max(b.width,b.height);
    const scale = 94 / span;
    const center = (b.minX+b.maxX)/2;
    // The clips include a large world-space leap. The moving perch sprite already
    // supplies the flight path. Preserve breathing and the first few units of lift.
    const bounds=measure(actor);
    const lift = bounds.supportY - b.minY;
    let floor = b.minY + Math.max(0,lift-.07*span) + Math.min(0,lift+.08*span);
    // Standing, flight and landing swap entire sets of drawings in a few
    // authored frames. Ease their visual center without rescaling the artwork.
    if (dt!==undefined) {
      const centerAboveFeet=bounds.centerY-floor;
      const previous=actor.displayCenter ?? centerAboveFeet;
      actor.displayCenter=previous+(centerAboveFeet-previous)*(-Math.expm1(-dt/.055));
      floor+=Math.max(-span*.2,Math.min(span*.2,centerAboveFeet-actor.displayCenter));
    }
    if (paint) {
      if (slots>1) {
        gl.enable(gl.SCISSOR_TEST);
        gl.viewport(left,0,frameWidth,frameHeight);
        gl.scissor(left,0,frameWidth,frameHeight);
      }
      paint(actor,scale,center,floor);
    }
    else {
      ctx.save();
      ctx.translate(left,0);
      ctx.beginPath();ctx.rect(0,0,frameWidth,frameHeight);ctx.clip();
      ctx.clearRect(0,0,frameWidth,frameHeight);
      draw(ctx,actor,frameWidth/2-b.width*scale/2,footLine+(floor-b.minY)*scale-b.height*scale,b.width*scale,b.height*scale);
      ctx.restore();
    }
    return canvas;
  };
  render.prepare=paint?.prepare;
  return render;
}

function meshPainter(gl) {
  const program = gl.createProgram();
  function shader(type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program, sh);
    gl.deleteShader(sh);
  }
  shader(gl.VERTEX_SHADER, 'attribute vec2 pos,uv;attribute vec4 tint;varying vec2 tex;varying vec4 color;void main(){gl_Position=vec4(pos,0.,1.);tex=uv;color=tint;}');
  shader(gl.FRAGMENT_SHADER, 'precision mediump float;uniform sampler2D atlas;varying vec2 tex;varying vec4 color;void main(){gl_FragColor=texture2D(atlas,tex)*color;}');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [name, count, offset] of [['pos',2,0],['uv',2,8],['tint',4,16]]) {
    const index = gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,count,gl.FLOAT,false,32,offset);
  }
  gl.enable(gl.BLEND);
  const textures = new WeakMap(), quad = [0,1,2,2,3,0];
  let vertices = new Float32Array(512), packed = new Float32Array(32768);
  function bindAtlas(image) {
    let texture = textures.get(image);
    if (!texture) {
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      for (const arg of [gl.TEXTURE_MAG_FILTER,gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D,arg,gl.LINEAR);
      for (const arg of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,arg,gl.CLAMP_TO_EDGE);
      textures.set(image,texture);
    } else gl.bindTexture(gl.TEXTURE_2D,texture);
  }
  const render=(actor,scale,center,floor) => {
    bindAtlas(actor.asset.image);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let i=0, blend=-1;
    function flush() {
      if (!i) return;
      gl.blendFuncSeparate(gl.SRC_ALPHA,blend===1?gl.ONE:gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.bufferData(gl.ARRAY_BUFFER,packed.subarray(0,i),gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,i/8);
      i=0;
    }
    for (const slot of actor.skeleton.drawOrder) {
      const a = slot.getAttachment();
      if (!a || !slot.bone.active || !a.uvs || slot.color.a*a.color.a < .01) continue;
      const region = a instanceof spine.RegionAttachment;
      const count = region ? 8 : a.worldVerticesLength;
      if (vertices.length < count) vertices = new Float32Array(count);
      if (region) a.computeWorldVertices(slot.bone,vertices,0,2);
      else a.computeWorldVertices(slot,0,count,vertices,0,2);
      const indices = region ? quad : a.triangles;
      if (slot.data.blendMode!==blend || i+indices.length*8>packed.length) flush();
      blend=slot.data.blendMode;
      if (packed.length<indices.length*8) packed=new Float32Array(indices.length*8);
      const c=slot.color,d=a.color;
      for (const index of indices) {
        const k=index*2;
        packed[i++]=(vertices[k]-center)*scale*2/frameWidth;
        packed[i++]=1-2*(footLine-(vertices[k+1]-floor)*scale)/frameHeight;
        packed[i++]=a.uvs[k]; packed[i++]=a.uvs[k+1];
        packed[i++]=c.r*d.r; packed[i++]=c.g*d.g; packed[i++]=c.b*d.b; packed[i++]=c.a*d.a;
      }
    }
    flush();
  };
  render.prepare=bindAtlas;
  return render;
}
