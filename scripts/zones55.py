import numpy as np,base64,json,gzip,hashlib
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
for k in ('grab','sort'):
 s=json.load(open('docs/cad46/sources.json'))[k]
 data=gzip.decompress(b''.join(base64.b64decode(open('docs/cad46/'+p).read()) for p in s['parts']))
 assert hashlib.sha256(data).hexdigest()==s['sha']
 pts=np.frombuffer(data,offset=84,dtype='3f4,(3,3)f4,u2')['f1']
 v,ix=np.unique(pts.reshape(-1,3),axis=0,return_inverse=True)
 a,b,c=ix.reshape(-1,3).T
 graph=coo_matrix((np.ones(len(a)*2),(np.r_[a,b],np.r_[b,c])),shape=(len(v),len(v)))
 n,l=connected_components(graph,directed=False)
 count=np.bincount(l[a]);idx=count.argsort()[::-1]
 # Connected islands are never split across inspection zones.
 low=np.full((n,3),np.inf);high=-low.copy()
 np.minimum.at(low,l,v);np.maximum.at(high,l,v)
 x,y,z=((low+high)/2).T
 if k=='grab':
  names=['Mobile base','Rear carrier deck','Forward housing','Vertical lift frame','Side reach assembly','Upper crosshead']
  shifts=[[0,0,-540],[0,900,0],[0,-900,0],[0,0,380],[-1000,0,0],[0,0,1100]]
  groups=np.select([x<-590,(y>1710)&(z<720),z<460,y<850,z>2520],[4,1,0,2,5],3)
 else:
  names=['West frame bank','East frame bank','West lower lane','East lower lane','West rear bay','East rear bay']
  shifts=[[-3000,0,0],[3000,0,0],[-3000,-4500,0],[3000,-4500,0],[-3000,4500,0],[3000,4500,0]]
  groups=(x>0).astype(int)+np.select([y<-2000,y>1600],[2,4],0)
 ids=groups[l[a]]
 ends=np.r_[np.where(np.diff(ids))[0]+1,len(ids)]
 runs=np.column_stack([ends,ids[ends-1]]).ravel().tolist()
 zones=[]
 for i,name in enumerate(names):
  q=pts[ids==i]
  zones.append(dict(name=name,offset=shifts[i],faces=len(q),lo=q.min((0,1)).astype(float).round(2).tolist(),hi=q.max((0,1)).astype(float).round(2).tolist()))
 assert sum(z['faces'] for z in zones)==len(pts)
 print(k,[(z['name'],z['faces']) for z in zones])
 with open('docs/cad46/'+k+'55.json','w') as out:json.dump(dict(sha=s['sha'],runs=runs,zones=zones),out,separators=(',',':'))
 # Orthographic plan projections, independent of the fleet's illustrative scale.
 from PIL import Image,ImageDraw
 import io
 scale=560/np.ptp(pts[:,:,:2].reshape(-1,2),axis=0).max()
 flat=(pts[:,:,:2]-pts[:,:,:2].min((0,1)))*scale
 w,h=np.ceil(flat.max((0,1))).astype(int)+2
 img=Image.new('RGBA',(w,h))
 draw=ImageDraw.Draw(img)
 maxZ=pts[:,:,2].max()
 for j in np.argsort(pts[:,:,2].mean(1)):
  m=int(90+140*pts[j,:,2].mean()/maxZ)
  draw.polygon([tuple(pt) for pt in flat[j]],fill=(m-22,m,m+12,255))
 img=img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
 buf=io.BytesIO();img.save(buf,format='PNG')
 with open('docs/'+k+'-plan.svg','w') as out:out.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %s %s"><image width="%s" height="%s" href="data:image/png;base64,%s"/></svg>'%(w,h,w,h,base64.b64encode(buf.getvalue()).decode()))
