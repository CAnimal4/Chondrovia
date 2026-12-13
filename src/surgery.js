import * as T from 'three';
const V=T.Vector3;

// Map a hit back through the deformed triangle, without saving camera coordinates.
export function pickSite(hit) {
  const mesh=hit.object, g=mesh.geometry, {a,b,c}=hit.face;
  const indices=[a,b,c];
  const points=indices.map(i=>new V().fromBufferAttribute(g.attributes.position,i));
  const weights=T.Triangle.getBarycoord(mesh.worldToLocal(hit.point.clone()),...points,new V());
  if(!weights)return null;
  const base=g.userData.source??mesh.userData.rest??g.userData.healthy??g.attributes.position.array;
  const rest=indices.map(i=>new V().fromArray(base,i*3));
  const point=new V();
  rest.forEach((v,i)=>point.addScaledVector(v,weights.getComponent(i)));
  const normal=T.Triangle.getNormal(...rest,new V());
  return {id:mesh.userData.part,layer:mesh.userData.layer,point:point.toArray(),normal:normal.toArray(),indices,weights:weights.toArray()};
}

// Insert a sample at the picked point even on coarse atlas triangles.
// New rings use barycentric interpolation of the original attributes.
function refine(mesh,site){
  const g=mesh.geometry, p=mesh.userData.rest??g.attributes.position.array;
  const v=new V(...site.point), a=new V(),b=new V(),c=new V(),q=new V();
  const tri=new T.Triangle(a,b,c),index=g.index.array;
  let best=Infinity,face=0;
  for(let i=0;i<index.length;i+=3){
    a.fromArray(p,index[i]*3); b.fromArray(p,index[i+1]*3); c.fromArray(p,index[i+2]*3);
    tri.closestPointToPoint(v,q);
    const d=q.distanceToSquared(v);
    if(d<best){face=i;best=d;if(d<1e-16)break}
  }
  const corners=Array.from(index.slice(face,face+3));
  a.fromArray(p,corners[0]*3);b.fromArray(p,corners[1]*3);c.fromArray(p,corners[2]*3);
  tri.closestPointToPoint(v,q);
  const weights=tri.getBarycoord(q,new V())?.toArray();
  if(!weights)return g;
  const out=new T.BufferGeometry(), start=p.length/3;
  const rings=[.55,.22,.07];
  const faces=Array.from(index);
  faces.splice(face,3);
  let outside=corners;
  for(let k=0;k<rings.length;k++){
    const inside=corners.map((_,i)=>start+3*k+i);
    for(let i=0;i<3;i++){
      const j=(i+1)%3;
      faces.push(outside[i],outside[j],inside[j],outside[i],inside[j],inside[i]);
    }
    outside=inside;
  }
  for(let i=0;i<3;i++)faces.push(outside[i],outside[(i+1)%3],start+9);
  out.setIndex(faces);
  for(const key of ['position','color','_wear']){
    const values=key==='position'?p:g.attributes[key]?.array;
    if(!values)continue;
    const next=new Float32Array(values.length+30);
    next.set(values);
    for(let j=0;j<3;j++){
      const value=corners.reduce((sum,id,i)=>sum+values[id*3+j]*weights[i],0);
      for(let k=0;k<rings.length;k++)for(let i=0;i<3;i++)
        next[(start+3*k+i)*3+j]=T.MathUtils.lerp(value,values[corners[i]*3+j],rings[k]);
      next[(start+9)*3+j]=value;
    }
    out.setAttribute(key,new T.BufferAttribute(next,3));
  }
  return out;
}

export function editSurface(mesh,edit) {
  const {kind,pattern,site,size}=edit, g=refine(mesh,site);
  const rest=g.attributes.position.array;
  const center=new V(...site.point), normal=new V(...site.normal);
  const split=kind==='fracture'||kind==='tear';
  if(!split){
    const geo=g===mesh.geometry?g.clone():g, {position:p,color,_wear}=geo.attributes;
    geo.userData.source=rest.slice();
    const v=new V(), delta=new V();
    const radius=kind==='defect'?size*.0005:.003+size*.001;
    for(let i=0;i<p.count;i++){
      v.fromArray(rest,i*3);
      const d=v.distanceTo(center);
      const mask=1-T.MathUtils.smoothstep(d,radius*.24,radius);
      if(!mask)continue;
      if(_wear){
        delta.fromBufferAttribute(_wear,i);
        v.addScaledVector(delta,.89*mask);
        color.setXYZ(i,color.getX(i)*(1-.34*mask),color.getY(i)*(1-.77*mask),color.getZ(i)*(1-.84*mask));
      }else{
        v.addScaledVector(normal,-mask*Math.min(.0016,size*.00025));
        color.setXYZ(i,.94-.44*mask,.92-.67*mask,.86-.61*mask);
      }
      p.setXYZ(i,v.x,v.y,v.z);
    }
    geo.computeVertexNormals();geo.computeBoundingSphere();
    return geo;
  }
  const bone=kind==='fracture', partial=!bone&&pattern==='partial';
  const axis=new V(0,1,0);
  if(site.layer==='menisci')axis.set(center.z+.004,0,-(center.x-(site.id.startsWith('medial')?-.022:.03))).normalize();
  if(Math.abs(axis.dot(normal))>.94)axis.set(1,0,0);
  if(site.id==='acl'||site.id==='pcl')axis.set(0,1,site.id==='acl'?-.76:.68).normalize();
  const rib=new V().crossVectors(normal,axis);
  if(rib.lengthSq()<.02)rib.set(1,0,0);
  rib.normalize();
  const gap=size*.0005, radius=partial?.004+size*.0017:Infinity;
  const pos=[],rgb=[],src=[],idx=[],edges=new Map(), rim=[];
  const count=rest.length/3, signed=new Float64Array(count);
  const tmp=new V(), p=new V();
  // Estimate the shaft axis at the selected height, including off-centre fibula.
  let n=0,cx=0,cz=0;
  if(pattern==='spiral') for(let i=0;i<count;i++){
    if(Math.abs(rest[i*3+1]-center.y)<.004){cx+=rest[i*3];cz+=rest[i*3+2];n++}
  }
  cx/=n||1;cz/=n||1;
  const phase=Math.atan2(center.z-cz,center.x-cx);
  function field(v){
    tmp.subVectors(v,center);
    let f=tmp.dot(axis);
    if(pattern==='spiral'){
      const a=Math.atan2(v.z-cz,v.x-cx)-phase;
      f-=.022*Math.atan2(Math.sin(a),1.025+Math.cos(a));
    } else if(pattern==='oblique') f+=tmp.dot(rib)*.55;
    const r=tmp.length();
    return f+Math.min(1,r*650)*(bone?.00125:.00045)*(Math.sin(tmp.x*672+tmp.z*388)+.48*Math.sin(tmp.z*1527-tmp.x*1384));
  }
  const amount=v=>partial?1-T.MathUtils.smoothstep(v.distanceTo(center),radius*.25,radius):1;
  function vertex(v,side,c,cut=false){
    const w=amount(v), h=side*gap*w;
    src.push(v.x,v.y,v.z);
    pos.push(v.x+h*axis.x,v.y+h*axis.y,v.z+h*axis.z);
    const tone=cut?1-w*.66:1;
    rgb.push(c[0]*tone,c[1]*tone,c[2]*tone);
    return pos.length/3-1;
  }
  for(let i=0;i<count;i++){
    p.fromArray(rest,3*i);
    const s=field(p);
    signed[i]=Math.abs(s)<1e-9?1e-9:s;
    vertex(p,Math.sign(signed[i]),g.attributes.color.array.subarray(i*3,i*3+3));
  }
  function intersect(a,b){
    const key=Math.min(a,b)*count+Math.max(a,b);
    if(edges.has(key))return edges.get(key);
    const t=signed[a]/(signed[a]-signed[b]);
    const v=new V().fromArray(rest,a*3).lerp(p.fromArray(rest,b*3),t);
    const col=[0,1,2].map(k=>T.MathUtils.lerp(rgb[3*a+k],rgb[3*b+k],t));
    const edge={v,lo:vertex(v,-1,col,true),hi:vertex(v,1,col,true),neighbors:[]};
    edges.set(key,edge);
    return edge;
  }
  const faces=g.index.array;
  for(let i=0;i<faces.length;i+=3){
    let a=faces[i],b=faces[i+1],c=faces[i+2];
    if((signed[a]>0)===(signed[b]>0)&&(signed[a]>0)===(signed[c]>0)){idx.push(a,b,c);continue}
    if(signed[a]*signed[b]>0)[a,b,c]=[c,a,b];
    else if(signed[a]*signed[c]>0)[a,b,c]=[b,c,a];
    const u=intersect(a,b),v=intersect(a,c), A=signed[a]>0?'hi':'lo',B=A==='hi'?'lo':'hi';
    idx.push(a,u[A],v[A],u[B],b,c,u[B],c,v[B]);
    u.neighbors.push(v);v.neighbors.push(u);
    rim.push([u,v]);
  }
  // Separate the cut faces from the smooth outer surface so edges stay sharp.
  if(bone){
    const visited=new Set();
    for(const first of edges.values()){
      if(visited.has(first))continue;
      const loop=[];let e=first;
      while(e&&!visited.has(e)){loop.push(e);visited.add(e);e=e.neighbors.find(x=>!visited.has(x))}
      if(loop.length<3)continue;
      const triangles=T.ShapeUtils.triangulateShape(loop.map(e=>new T.Vector2(e.v.x,e.v.z)),[]);
      for(const side of [-1,1]){
        const base=pos.length/3;
        for(const e of loop)vertex(e.v,side,[.55,.26,.17]);
        for(const [a,b,c] of triangles)idx.push(base+a,base+(side>0?b:c),base+(side>0?c:b));
      }
    }
  }else{
    for(const [a,b] of rim){
      if(!amount(a.v)&&!amount(b.v))continue;
      const inner=e=>vertex(e.v.clone().addScaledVector(normal,-amount(e.v)*Math.min(.002,gap*1.5)),0,[.31,.075,.06]);
      const i=inner(a),j=inner(b);
      for(const k of ['hi','lo'])idx.push(a[k],b[k],j,a[k],j,i);
    }
  }
  const result=new T.BufferGeometry();
  result.setIndex(idx);
  result.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  result.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  result.userData.source=new Float32Array(src);
  result.computeVertexNormals();result.computeBoundingSphere();
  return result;
}
