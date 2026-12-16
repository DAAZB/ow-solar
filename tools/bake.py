"""Build site/js/proxies.js from user-supplied proxy FBXs and Nomai_Probe.glb.

Place the source assets under ref/Proxies/Proxy_<key>.fbx and
ref/**/Nomai_Probe.glb, then run `python tools/bake.py` with NumPy and Pillow
installed (see tools/requirements.txt). Raw model files stay local and are
gitignored. No FBX is modified. Model data rights belong to the original
authors (see README.md).
"""
import base64
import json
import pathlib
import struct
import numpy as np
from io import BytesIO
from PIL import Image
from fbx import Scene
from collections import defaultdict

ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = ROOT / 'ref'

# Display radius in the coordinate system of each FBX.
targets = dict(BH=('brittle',320), TH=('timber',262), THM=('rock',81),
               VM=('lantern',107), DB=('dark',760), CO=('comet',84),
               GD=('giant',949), QM=('quantum',1), OPC=('probe',206),
               IP=('stranger',587), SS=('sunstation',190), WHS=('white',94),
               HGT=('ember',173))
pack=defaultdict(list)
def sample(uv,name):
    if name not in textures:
        textures[name]=np.asarray(Image.open(BytesIO(files[name])))
    im=textures[name]
    return im[((1-uv[:,1])*len(im)).astype(int)%len(im), (uv[:,0]*im.shape[1]).astype(int)%im.shape[1],:3].astype(float)

def simplify(v,col,f,step):
    # Merge spatially adjacent vertices, then remap the surviving triangles.
    if step:
        grid=np.rint(v/step).astype(np.int64)+4096
        _,inv,count=np.unique(grid[:,0]*2**26+grid[:,1]*8192+grid[:,2],return_inverse=True,return_counts=True)
        inv=inv.ravel()
        merged=np.stack([np.bincount(inv,weights=c)/count for c in np.hstack((v,col)).T],axis=1)
        v,col=merged[:,:3],merged[:,3:]
        f=inv[f]
        f=f[np.all(f!=np.roll(f,1,axis=1),axis=1)]
    keep,idx=np.unique(f.ravel(),return_inverse=True)
    return v[keep],col[keep],idx.ravel()

def store(name,v,col,f,kind=0,motion=0,step=0):
    v,col,idx=simplify(v,col,f,step)
    if not len(idx):return
    assert len(v)<65536 and np.max(abs(v))<3.25 and np.isfinite(v).all()
    payload=np.rint(v*10000).astype('<i2').tobytes()+np.clip(col,0,255).astype('u1').tobytes()
    payload+=idx.astype('<u2').tobytes()
    pack[name].append([len(v),kind,motion,base64.b64encode(payload).decode()])

def material(m):
    for test,color in [('Glass',[50,114,78]),('LightBulb',[255,205,133]),
        ('DarkPaint',[51,53,50]),('LightPaint',[140,123,91]),('Copper',[130,90,61]),
        ('Iron',[109,96,75]),('GravityCrystal',[100,200,240]),('Spiral_Red',[145,67,50]),
        ('Spiral_Green',[60,137,115]),('Wood',[116,78,51])]:
        if test in m:return color
    return [192,161,108]

def export(s,key,i,n):
    g=s.under(n,'Geometry')[0]
    v=g.val('Vertices').reshape(-1,3)
    mat=s.world(n)
    p=v@mat[:3,:3].T+mat[:3,3]
    raw=g.val('PolygonVertexIndex').reshape(-1,3)
    assert (raw[:,2]<0).all() and (raw[:,:2]>=0).all()
    f=np.where(raw<0,~raw,raw)
    uv=g.child('LayerElementUV')
    if uv:
        assert uv.val('MappingInformationType')=='ByVertice'
        uv=uv.val('UV').reshape(-1,2)
    cols=g.child('LayerElementColor')
    c=cols.val('Colors').reshape(-1,4) if cols else np.ones((len(v),4))
    name,r=targets[key]
    materials=[m.title() for m in s.under(n,'Material')]
    m=materials[0] if materials else ''
    label=n.title()
    if 'ShadowCaster' in label:return
    kind=motion=0
    step=.007
    col=np.full_like(v,[160,145,130])
    if key=='TH':
        col=sample(uv,'LOD_TH_Proxy_d')
        if i==1:
            col=col*.68+[9,36,21]
        elif i==2:
            # RGBA blend weights on the terrain's dirt and grass overlay.
            grass=np.clip(c[:,0]+c[:,1]+c[:,2],0,1)[:,None]
            col=col*(1-grass)+[92,119,62]*grass
            kind=14
        elif i==3:col=col*1.14
        step=.005
    elif key=='BH':
        # Begin with an opening between the Crossroads and the Hanging City.
        if not m or i in (149,151,153,155):return
        d=np.linalg.norm(p,axis=1)
        if 'RockGeode' in m:
            outer=np.clip((d-261)/35,0,1)[:,None]
            rock=([55,68,95]+c[:,2,None]*[13,13,16])*(.73+c[:,3,None]*.29)
            col=outer*rock+(1-outer)*[90,46,56]
            kind=11
            step=.018
        elif 'Glacier' in m or 'Far' in m:
            col=sample(uv,'Proxy_BH_Far_Mat_d') if 'Far' in m else np.full_like(p,[148,163,177])
            step=.016
        else:
            col=sample(uv,'Proxy_Structure_BH_mat_d') if 'Proxy_Structure' in m else col
            step=.012
        if ('Dest' in label or 'Frag_' in label or 'QPolePath' in label) and 'Core' not in label:
            motion=100+i  # Segment IDs, animation is seeded separately each loop.
        if 257<=i<=264:motion=999  # Quantum tower, rock and elevator travel together.
    elif key=='HGT':
        if i>=52 or i in (3,47):return
        if i<45:
            p[:,2]-=250
        else:
            p[:,2]+=250;name='ash';r=159
        if i in (18,50):
            which=g.child('LayerElementMaterial').val('Materials')
            textures_by_part=('TT_Proxy_d','Proxy_NOM_Architecture_d') if i==50 else ('Structure_NOM_SandStone_d','Structure_NOM_StarHexagon_d')
            for mi,texture in enumerate(textures_by_part):
                store(name,p/r,sample(uv,texture)*1.14,f[which==mi],step=.008)
            return
        if 'CT_Proxy' in m:col=sample(uv,'Terrain_CT_Proxy_d')*[1.15,.86,.7]
        elif 'TT_Proxy' in m:col=sample(uv,'TT_Proxy_d')*1.23
        elif 'NOM_Architecture' in m:col=sample(uv,'Proxy_NOM_Architecture_d')
        else:col[:]=[151,74,48]
        step=.009
    elif key=='DB':
        if i==2:return
        col=sample(uv,'DB_Proxy_mat_d')
        ao=sample(uv,'DB_Proxy_mat_AO')[:,0:1]/255
        col=col*(.58+.66*ao)
        ice=(col[:,2]>col[:,0]*1.04)&(col[:,2]>48)
        col[ice]=col[ice]*[.84,1.21,1.35]+[6,12,18]
        col[~ice]*=[1.02,.88,.76]
        kind=13
        step=.005
    elif key=='VM':
        if i==2:
            kind=7;motion=-5;col[:]=[255,99,22];r=94
        else:
            col=[73,48,47]+c[:,0,None]*[73,36,19]
            kind=12
        step=.011
    elif key=='CO':
        p[:,0]*=-1
        ice=np.clip((p[:,0]+18)/94,0,1)[:,None]
        col=[80,91,93]+ice*[59,103,129]+c[:,0,None]*[41,42,46]
        if i==2:col[:]=[141,195,217];motion=-19
    elif key=='THM':
        if i==2:col=sample(uv,'Terrain_THM_Proxy_diffuse')
        else:col=sample(uv,'Terrain_THM_Moon_d')*.8+[39,41,44]
    elif key in ('GD','QM'):
        col=sample(uv,'Clouds_'+key+'_Top_d')
        kind=3 if key=='GD' else 4
        step=0
    elif key=='SS':
        p-=(p.min(0)+p.max(0))/2
        col=sample(uv,'SunStation_Proxy_mat_diffuse')
    elif key=='WHS':
        col=sample(uv,'Structure_NOM_WH_Proxy_mat_diffuse')
        step=.004
    elif key in ('IP','OPC'):
        if key=='IP':
            # Express the rotating hull, docking bays and guide lights in
            # the coordinate system of the fixed solar sail assembly.
            inverse=np.linalg.inv(s.world(s.nodes[5]))
            p=p@inverse[:3,:3].T+inverse[:3,3]
            motion={3:-6,4:-7,5:0}.get(i,-8)
        else:
            p[:,0]+=147
            motion=-10-i
        which=g.child('LayerElementMaterial').val('Materials')
        for mi,m in enumerate(materials):
            selected=f[which==mi] if len(which)>1 else f
            if not len(selected):continue
            col[:]=material(m)
            kind=1 if 'LightBulb' in m or 'GravityCrystal' in m else 0
            if 'GlowingGlass' in m:kind=16
            store(name,p/r,col,selected,kind,motion,.005)
        return
    store(name,p/r,col,f,kind,motion,step)

for key in targets:
    scene=Scene(key)
    textures={}
    files={o.title():o.val('Content') for o in scene.objects.values() if o.name=='Video'}
    for i,node in enumerate(scene.nodes):
        if scene.under(node,'Geometry'):export(scene,key,i,node)
def export_scout(path):
    """Decode the supplied Blender GLB, without embedding its full texture set."""
    raw=path.read_bytes()
    magic,version,size,n,kind=struct.unpack_from('<4s4I',raw)
    assert (magic,version,size,kind)==(b'glTF',2,len(raw),0x4e4f534a)
    doc=json.loads(raw[20:20+n])
    binary=memoryview(raw)[28+n:]
    def view(index):
        meta=doc['bufferViews'][index]
        assert 'byteStride' not in meta and meta['buffer']==0
        start=meta.get('byteOffset',0)
        return binary[start:start+meta['byteLength']]
    def accessor(index):
        acc=doc['accessors'][index]
        dtype={5123:'<u2',5125:'<u4',5126:'<f4'}[acc['componentType']]
        width={'SCALAR':1,'VEC2':2,'VEC3':3}[acc['type']]
        return np.frombuffer(view(acc['bufferView']),dtype,acc['count']*width,
                             acc.get('byteOffset',0)).reshape(-1,width)
    root=doc['nodes'][doc['scenes'][doc['scene']]['nodes'][0]]
    node=next(doc['nodes'][i] for i in root['children'] if 'mesh' in doc['nodes'][i])
    parts=doc['meshes'][node['mesh']]['primitives']
    points=[accessor(p['attributes']['POSITION'])*root['scale'] for p in parts]
    xyz=np.vstack(points)
    center=(xyz.min(0)+xyz.max(0))/2
    assert 39<np.ptp(xyz,axis=0)[1]<41
    for p,v in zip(parts,points):
        assert p.get('mode',4)==4
        material=doc['materials'][p['material']]
        texture=material['pbrMetallicRoughness'].get('baseColorTexture')
        if texture:
            image=doc['images'][doc['textures'][texture['index']]['source']]
            im=np.asarray(Image.open(BytesIO(view(image['bufferView']))).convert('RGB'))
            tr=texture['extensions']['KHR_texture_transform']
            uv=(accessor(p['attributes']['TEXCOORD_0'])*tr['scale']+tr['offset'])%1
            color=im[(uv[:,1]*len(im)).astype(int),(uv[:,0]*im.shape[1]).astype(int)]
        else:
            color=np.broadcast_to(np.sqrt(material['emissiveFactor'])*255,v.shape)
        # The long axis of this asset is -Y. In the flight renderer it is +X.
        pos=(v-center)[:,[1,0,2]]*[-1,1,1]/20
        store('scout',pos,color,accessor(p['indices']).reshape(-1,3),
              kind=int('emissiveFactor' in material))

export_scout(next(REF.rglob('Nomai_Probe.glb')))
for name,chunks in pack.items():
    print(name,sum(n for n,*_ in chunks),'vertices',sum((len(base64.b64decode(d))-9*n)//6 for n,_,_,d in chunks),'faces')
dest=ROOT/'site'/'js'/'proxies.js'
dest.write_text('/* Generated by tools/bake.py from local ref/ assets. Model data rights belong to the original authors; see README.md. */\nconst proxyData='+json.dumps(pack,separators=(',',':'))+';\n',encoding='ascii')
