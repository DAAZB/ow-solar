"""Read binary FBX 7400 exported proxy geometry and scene hierarchy."""
import struct, sys, zlib, pathlib, numpy as np
from collections import defaultdict
from io import BytesIO

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = ROOT / 'ref'

class Node:
    def __init__(self, name, args, nodes):
        self.name,self.args,self.children=name,args,nodes
    def all(self,name): return [n for n in self.children if n.name==name]
    def child(self,name): return next((n for n in self.children if n.name==name),None)
    def val(self,name,default=None):
        n=self.child(name)
        return n.args[0] if n and n.args else default
    def props(self):
        obj=self.child('Properties70')
        return {p.args[0]:p.args[4:] for p in obj.children} if obj else {}
    def title(self): return self.args[1].split('\0')[0]

def load(path):
    f=BytesIO(path.read_bytes())
    assert f.read(27)[23:]==struct.pack('<I',7400)
    def read(fmt): return struct.unpack(fmt,f.read(struct.calcsize(fmt)))
    def prop():
        k=f.read(1).decode()
        if k in 'RS':
            b=f.read(read('<I')[0])
            return b.decode('utf8','replace') if k=='S' else b
        if k.islower():
            count,z,size=read('<III')
            data=f.read(size)
            if z:data=zlib.decompress(data)
            return np.frombuffer(data,{'i':'<i4','l':'<i8','f':'<f4','d':'<f8','b':'?','c':'b'}[k],count)
        return read('<'+{'C':'?','Y':'h','D':'d','F':'f','I':'i','L':'q'}[k])[0]
    def nodes(end):
        result=[]
        while f.tell()<end:
            last,num,total,n=read('<IIIB')
            if not last:break
            tag=f.read(n).decode()
            values=[prop() for i in range(num)]
            result.append(Node(tag,values,nodes(last)))
            assert f.tell()==last
        return result
    return Node('',[],nodes(len(f.getbuffer())))

class Scene:
    def __init__(self,key):
        self.key=key
        root=load(REF / 'Proxies' / ('Proxy_' + key + '.fbx'))
        self.objects={o.args[0]:o for o in root.child('Objects').children}
        self.children=defaultdict(list)
        self.parent={}
        for c in root.child('Connections').children:
            _,a,b,*_=c.args
            if a in self.objects:
                self.children[b].append(self.objects[a])
                self.parent[a]=b
        self.nodes=[o for o in self.objects.values() if o.name=='Model']
    def under(self,node,kind):
        return [o for o in self.children[node.args[0]] if o.name==kind]
    def world(self,node):
        tr=node.props()
        trans=np.eye(4)
        trans[:3,3]=tr.get('Lcl Translation',[0]*3)
        x,y,z=np.radians(tr.get('Lcl Rotation',[0]*3))
        a,b,c=np.cos([x,y,z]); d,e,f=np.sin([x,y,z])
        trans[:3,:3]=np.array([[c,-f,0],[f,c,0],[0,0,1]])@np.array([[b,0,e],[0,1,0],[-e,0,b]])@np.array([[1,0,0],[0,a,-d],[0,d,a]])@np.diag(tr.get('Lcl Scaling',[1]*3))
        par=self.objects.get(self.parent.get(node.args[0]))
        return self.world(par)@trans if par and par.name=='Model' else trans
    def report(self):
        print(self.key,len(self.nodes),'nodes')
        for i,n in enumerate(self.nodes):
            print(i,n.title(),str(self.world(n)[:3,3].round(2)),end=' ')
            geo=self.under(n,'Geometry')
            if geo:
                g=geo[0];v=g.val('Vertices').reshape(-1,3);t=self.world(n)
                p=v@t[:3,:3].T+t[:3,3]
                print(len(v),len(g.val('PolygonVertexIndex'))//3,p.min(0).round(1),p.max(0).round(1),[o.title() for o in self.under(n,'Material')],end='')
            print()
        for o in self.objects.values():
            if o.name=='Video':
                data=o.val('Content',b'')
                print(o.title(),len(data),data[:8])
        for geo in [o for o in self.objects.values() if o.name=='Geometry'][:2]:
            for sub in geo.children:
                if sub.name.startswith('LayerElement'):
                    print(sub.name,sub.val('MappingInformationType'),sub.val('ReferenceInformationType'),[(p.name,len(p.args[0])) for p in sub.children if p.args and isinstance(p.args[0],np.ndarray)])
if __name__=='__main__':
    for key in sys.argv[1:]:Scene(key).report()
