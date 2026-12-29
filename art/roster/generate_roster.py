import bpy, math, os, sys
from mathutils import Vector, Quaternion
from math import sin,cos,pi
ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'))
OUT=os.path.join(ROOT,'web','public','models')
SOURCES=os.path.join(ROOT,'art','roster','blender-sources')
os.makedirs(SOURCES,exist_ok=True)
os.makedirs(OUT,exist_ok=True)
def mat(name, rgb, rough=.55):
    m=bpy.data.materials.new(name); m.diffuse_color=(*rgb,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*rgb,1);p.inputs['Roughness'].default_value=rough
    return m
def reset():
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode!='OBJECT' else None
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
    for d in [bpy.data.meshes,bpy.data.armatures,bpy.data.materials,bpy.data.actions]:
        for x in list(d): d.remove(x)
    bpy.context.scene.render.fps=30
def mesh(name,verts,faces,material,weights):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces); data.update()
    ob=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(ob);data.materials.append(material)
    for p in data.polygons:p.use_smooth=True
    # fix orientation consistently
    bpy.context.view_layer.objects.active=ob;ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT');ob.select_set(False)
    groups={}
    for i,p in enumerate(verts):
        w=weights(Vector(p)) if callable(weights) else {weights:1}
        for g,v in w.items():
            if v<=0.00001: continue
            if g not in groups:groups[g]=ob.vertex_groups.new(name=g)
            groups[g].add([i],v,'REPLACE')
    return ob
def loft(name,sections,material,weights,n=32):
    # sections: center xyz, rx ry, optional local axes
    n=min(n,32)
    vs=[];fs=[]
    for section in sections:
        c=Vector(section[0]); rx,ry=section[1:3]; u,v=(Vector(section[3]),Vector(section[4])) if len(section)>3 else (Vector((1,0,0)),Vector((0,1,0)))
        for j in range(n):
            a=2*pi*j/n; vs.append(tuple(c+u*(rx*cos(a))+v*(ry*sin(a))))
    for i in range(len(sections)-1):
        for j in range(n):fs.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    fs.extend([tuple(range(n-1,-1,-1)),tuple((len(sections)-1)*n+j for j in range(n))])
    return mesh(name,vs,fs,material,weights)
def zloft(name,rows,material,w,n=32):
    # z,x,y,rx,ry
    return loft(name,[((x,y,z),rx,ry) for z,x,y,rx,ry in rows],material,w,n)
def ell(name,c,scale,material,w,segments=24,rings=16,rot=None):
    segments=min(segments,24);rings=min(rings,14)
    center=Vector(c); vs=[];fs=[]
    for k in range(1,rings):
        t=pi*k/rings
        for j in range(segments):
            p=2*pi*j/segments;v=Vector((scale[0]*sin(t)*cos(p),scale[1]*sin(t)*sin(p),scale[2]*cos(t)))
            vs.append(tuple(center+(rot@v if rot else v)))
    for k in range(rings-2):
        for j in range(segments):fs.append((k*segments+j,k*segments+(j+1)%segments,(k+1)*segments+(j+1)%segments,(k+1)*segments+j))
    for top,base in [(True,0),(False,(rings-2)*segments)]:
        v=Vector((0,0,scale[2]*(1 if top else -1)));i=len(vs);vs.append(tuple(center+(rot@v if rot else v)))
        for j in range(segments):fs.append((i,base+j,base+(j+1)%segments))
    return mesh(name,vs,fs,material,w)
def tube(name,points,radii,material,w,n=20,flatten=1.0):
    sections=[]
    for i,p in enumerate(points):
        d=Vector(points[min(i+1,len(points)-1)])-Vector(points[max(i-1,0)]); d.normalize()
        # use a consistent cross-section frame
        v=Vector((0,1,0));u=v.cross(d)
        if u.length<.1:u=Vector((1,0,0)).cross(d)
        u.normalize();v=d.cross(u).normalized()
        r=radii[i];rx,ry=(r,r*flatten) if isinstance(r,(int,float)) else r
        sections.append((p,rx,ry,u,v))
    return loft(name,sections,material,w,n)
def blend_weights(a,b,axis,center,width):
    def w(p):
        t=max(0,min(1,(center-p[axis])/width+.5)); t=t*t*(3-2*t)
        return {a:1-t,b:t}
    return w
def curve(name,pts,r,material,w,n=12):
    return tube(name,pts,[r]*len(pts),material,w,n)
def haircap(female,m,w):
    # rounded cap with variable hairline (front high, nape low)
    n=64;kmax=19;verts=[];faces=[];cz=1.45
    for k in range(kmax+1):
        t0=.018+(k/kmax)*1.0
        for j in range(n):
            a=2*pi*j/n
            front=max(0,-sin(a)); back=max(0,sin(a))
            end=1.45 + .54*back - .36*front + .07*cos(3*a)
            t=t0*end
            x=.254*sin(t)*cos(a);y=.224*sin(t)*sin(a)+.012
            z=cz+.287*cos(t)
            verts.append((x,y,z))
    for i in range(kmax):
        for j in range(n):faces.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    faces.append(tuple(range(n-1,-1,-1)));faces.append(tuple(kmax*n+j for j in range(n)))
    mesh('Sculpted hair cap',verts,faces,m,w)
# Each original sculpt shares the exact John/Mary animation rig and dimensions.
ROSTER = {
 'Kai':   dict(female=False, style='coils',     skin='8b5439',hair='231b1c',shirt='158c8d',pants='1d3046',shoes='1c7278',trim='c8f0e7',accent='59e0cc',eye='51362b',face=(1.07,1.01)),
 'Nova':  dict(female=True,  style='buns',      skin='b67b50',hair='2c2029',shirt='7956d8',pants='33264d',shoes='6251b5',trim='e7caff',accent='b8a3ff',eye='65492c',face=(.95,1.01)),
 'Riley': dict(female=True,  style='bob',       skin='edbfa0',hair='a64826',shirt='319452',pants='263f34',shoes='28643d',trim='e9f5cc',accent='9ee66b',eye='476d72',face=(.94,.98)),
 'Jules': dict(female=False, style='undercut',  skin='c18c60',hair='282938',shirt='dd3b43',pants='303141',shoes='a52b42',trim='ffdbd0',accent='ff8b6c',eye='3f3230',face=(1.03,1.05)),
 'Mika':  dict(female=False, style='topknot',   skin='e3ae78',hair='ce9b43',shirt='3279ce',pants='283b5c',shoes='345a99',trim='d6e8ff',accent='70c3ff',eye='466249',face=(.96,1.04)),
 'Sam':   dict(female=True,  style='braid',     skin='75462e',hair='211820',shirt='e9ac2c',pants='463021',shoes='b87d1e',trim='fff1c1',accent='ffd75c',eye='4b2a24',face=(1.04,.98)),
}
def rgb(h):
    a=tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in a)
def scale_color(c,f): return tuple(min(1,x*f) for x in c)
def create_character(name,female):
    cfg=ROSTER[name];style=cfg['style']
    reset()
    # distinct, original palettes
    sk=rgb(cfg['skin']);hc=rgb(cfg['hair']);pc=rgb(cfg['pants'])
    skin=mat('Skin | '+name,sk)
    blush=mat('Ear and lips',scale_color(sk,.67))
    hair=mat('Hair | '+name,hc)
    hilite=mat('Hair highlight',scale_color(hc,1.35))
    shadow=mat('Hair detail',scale_color(hc,.65))
    eye=mat('Eye white',(.95,.9,.83),.38);iris=mat('Iris',rgb(cfg['eye']),.32)
    pupil=mat('Pupils',(.009,.008,.01),.25); shine=mat('Catchlight',(1,1,1),.15)
    main=mat('Training top | '+name,rgb(cfg['shirt']))
    trim=mat('Top trim | '+name,rgb(cfg['trim']))
    pants=mat('Legwear | '+name,pc)
    seam=mat('Legwear seam',scale_color(pc,1.55))
    shoe=mat('Shoe upper',rgb(cfg['shoes']))
    sole=mat('Shoe outsole',(.85,.87,.84))
    accent=mat('Athletic accent',rgb(cfg['accent']))
    # skeleton
    arm=bpy.data.armatures.new(name+' Skeleton');rig=bpy.data.objects.new(name+' Rig',arm);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    def bone(n,h,t,p=None):
        b=arm.edit_bones.new(n);b.head=h;b.tail=t
        if p:b.parent=arm.edit_bones[p]
        return b
    bone('Root',(0,0,0),(0,0,.22))
    bone('Pelvis',(0,0,.70),(0,0,.83),'Root')
    bone('Spine',(0,0,.83),(0,0,1.18),'Pelvis')
    bone('Head',(0,0,1.18),(0,0,1.53),'Spine')
    for side,s in [('L',1),('R',-1)]:
        bone('UpperArm.'+side,(s*.175,0,1.14),(s*.265,0,.925),'Spine')
        bone('Forearm.'+side,(s*.265,0,.925),(s*.30,-.008,.748),'UpperArm.'+side)
        bone('Hand.'+side,(s*.30,-.008,.748),(s*.315,-.012,.66),'Forearm.'+side)
        bone('Thigh.'+side,(s*.095,0,.77),(s*.115,0,.455),'Pelvis')
        bone('Shin.'+side,(s*.115,0,.455),(s*.122,0,.165),'Thigh.'+side)
        bone('Foot.'+side,(s*.122,0,.165),(s*.122,-.105,.08),'Shin.'+side)
    if female:bone('Ponytail',(0,.16,1.62),(0,.29,1.34),'Head')
    bpy.ops.object.mode_set(mode='OBJECT'); rig.select_set(False)
    # head/face custom profile
    zloft('Face sculpt',[(1.205,0,-.005,.036,.043),(1.22,0,-.018,.092,.072),(1.25,0,-.021,.146,.109),(1.30,0,-.020,.191,.145),(1.36,0,-.018,.219,.174),(1.43,0,-.003,.235,.194),(1.50,0,.004,.231,.199),(1.57,0,.012,.203,.177),(1.63,0,.017,.158,.145),(1.68,0,.016,.072,.067),(1.696,0,.016,.009,.01)],skin,'Head',48)
    zloft('Neck',[(1.12,0,0,.053,.052),(1.17,0,0,.056,.052),(1.23,0,0,.06,.057),(1.27,0,0,.060,.06)],skin,'Head',24)
    for s in [-1,1]:
        ell('Ear', (s*.225,.001,1.395),(.042,.047,.069),skin,'Head')
        ell('Ear inset',(s*.243,-.028,1.393),(.018,.011,.036),blush,'Head',20,12)
        # expressive almond-ish eyes slightly turned outwards
        cx=s*.094
        q=Quaternion((0,0,1),s*-.12)
        ell('Eye', (cx,-.184,1.44),(.071,.024,.051),eye,'Head',32,18,q)
        ell('Iris',(cx,-.207,1.438),(.029,.007,.032),iris,'Head',24,16,q)
        ell('Pupil',(cx,-.213,1.438),(.015,.004,.020),pupil,'Head',24,16,q)
        ell('Eye glint',(cx-.008,-.218,1.449),(.007,.003,.007),shine,'Head',16,12)
        curve('Eyebrow',[(cx-s*.057,-.171,1.504),(cx-s*.026,-.192,1.521),(cx+s*.012,-.194,1.523),(cx+s*.054,-.174,1.506)],.010,hair,'Head')
        if female:
            curve('Eyelash',[(cx-s*.055,-.202,1.459),(cx,-.212,1.487),(cx+s*.052,-.192,1.463)],.0045,shadow,'Head')
    ell('Nose bridge',(0,-.195,1.393),(.028,.027,.043),skin,'Head')
    ell('Nose tip',(0,-.216,1.369),(.039,.028,.025),skin,'Head')
    curve('Smile',[(-.045,-.158,1.31),(-.023,-.178,1.301),(0,-.185,1.298),(.024,-.178,1.301),(.046,-.158,1.31)],.006,blush,'Head')
    # Small individual differences in jaw and facial proportions, retaining the same rig.
    for obj in [o for o in bpy.context.scene.objects if o.type=='MESH']:
        if obj.name.startswith('Neck'):continue
        for v in obj.data.vertices:
            x,y,z=v.co
            v.co.x=x*cfg['face'][0]
            v.co.z=1.42+(z-1.42)*cfg['face'][1]
    haircap(female,hair,'Head')
    if style=='coils':
        # Sculpted close curls across the crown, not recolored John hair.
        for k in range(4):
            z=1.60+k*.046
            r=.205*math.sqrt(max(.01,1-((z-1.49)/.27)**2))
            count=12-k*2
            for j in range(count):
                a=2*pi*j/count+k*.42
                ell('Custom hair coil',(r*cos(a),.006+r*.88*sin(a),z),(.061,.055,.049),hair,'Head',18,12)
        ell('Custom hair crown',(0,.01,1.75),(.095,.088,.042),hair,'Head')
    elif style=='buns':
        # Twin spherical puffs with sculpted ridges and short sweeping fringe.
        for sign in (-1,1):
            ell('Custom hair bun',(sign*.185,.075,1.737),(.105,.101,.112),hair,'Head')
            for j in range(5):
                a=j*2*pi/5
                ell('Custom hair bun texture',(sign*.185+.063*cos(a),.075+.061*sin(a),1.793),(.051,.047,.045),hair,'Head',18,12)
            ell('Bun band',(sign*.148,.063,1.655),(.058,.063,.034),accent,'Head')
        tube('Custom hair fringe',[(-.16,-.10,1.66),(-.08,-.19,1.64),(.015,-.212,1.60),(.14,-.143,1.55)],[.035,.066,.053,.008],hair,'Head',24,.66)
    elif style=='bob':
        # Asymmetric curved bob, longer at the left cheek with tucked rear ends.
        for sign in (-1,1):
            end=1.27 if sign==1 else 1.34
            tube('Custom hair bob',[(sign*.14,.02,1.66),(sign*.212,.015,1.56),(sign*.237,.02,1.44),(sign*.214,.043,end+.05),(sign*.15,.094,end)],[.064,.072,.067,.059,.023],hair,'Head',24,.85)
            tube('Custom hair back bob',[(sign*.12,.16,1.65),(sign*.171,.191,1.54),(sign*.167,.206,1.40),(sign*.10,.18,1.285)],[.059,.07,.084,.04],hair,'Head',24,.92)
        tube('Custom hair side fringe',[(-.13,-.10,1.665),(-.095,-.19,1.637),(.024,-.214,1.59),(.17,-.152,1.50)],[.025,.075,.06,.008],hair,'Head',24,.7)
    elif style=='undercut':
        # Tall angular brushed-up wedge and close-cut sides.
        for j in range(5):
            x=-.15+j*.071
            tube('Custom hair swept spike',[(x,-.08,1.61),(x-.018,-.105,1.69),(x-.006,-.06,1.76),(x+.045,.024,1.79-.013*j)],[.062,.068,.052,.004],hair,'Head',22,.75)
        tube('Custom hair back crest',[(0,.12,1.62),(.015,.088,1.71),(.055,.022,1.78)],[.085,.087,.022],hair,'Head',24,.85)
        # subtle sculpted stubble/side profile
        for sign in (-1,1):
            curve('Sideburn',[(sign*.225,-.036,1.49),(sign*.228,-.029,1.44),(sign*.221,-.025,1.41)],.012,hair,'Head')
    elif style=='topknot':
        # Slick sides, tied crown and an unmistakable small bun silhouette.
        ell('Custom hair knot',(0,.045,1.80),(.092,.102,.093),hair,'Head')
        ell('Knot band',(0,.035,1.745),(.075,.079,.022),accent,'Head')
        for sign in (-1,1):
            tube('Custom hair slick sweep',[(sign*.191,-.091,1.59),(sign*.15,-.067,1.68),(sign*.077,-.02,1.735),(0,.038,1.77)],[.025,.044,.044,.018],hair,'Head',24,.7)
    elif style=='braid':
        # Close crown braids and a separate articulated rope-braid ponytail.
        for j in range(5):
            x=(j-2)*.067
            pts=[(x,-.166,1.60),(x*.96,-.095,1.693),(x*.88,.012,1.737),(x*.66,.131,1.678),(x*.4,.217,1.60)]
            tube('Custom hair crown braid',pts,[.021,.026,.024,.025,.017],hair,'Head',18,.82)
        ell('Braid tie',(0,.217,1.61),(.050,.037,.036),accent,'Head')
        for j in range(9):
            t=j/8
            z=1.60-.31*t;y=.25+.075*sin(pi*t)
            for sign in (-1,1):
                ell('Articulated braid',(sign*.023*cos(j*1.6),y+sign*.021*sin(j*1.6),z),(.039*(1-.36*t),.046*(1-.35*t),.042),hair,'Ponytail',16,10)
        ell('Braid end',(0,.251,1.267),(.023,.024,.032),accent,'Ponytail',16,12)
    # Fuse the head hair into a smooth sculpt with natural overlapping locks.
    hairparts=[o for o in bpy.context.scene.objects if o.type=='MESH' and (o.name.startswith(('Sculpted hair cap','Quiff mass','Sculpted sweep','Tapered sideburn','Face-framing lock','Side sweep','Custom hair')))]
    bpy.ops.object.select_all(action='DESELECT')
    for o in hairparts:o.select_set(True)
    bpy.context.view_layer.objects.active=hairparts[0];bpy.ops.object.join()
    h=bpy.context.object;h.name='Unified sculpted hairstyle'
    rm=h.modifiers.new('Sculpt weld','REMESH');rm.mode='VOXEL';rm.voxel_size=.0048;rm.use_smooth_shade=True
    bpy.ops.object.modifier_apply(modifier=rm.name)
    sm=h.modifiers.new('Organic surface smoothing','SMOOTH');sm.factor=.75;sm.iterations=5;bpy.ops.object.modifier_apply(modifier=sm.name)
    dec=h.modifiers.new('Game mesh reduction','DECIMATE');dec.ratio=.12;bpy.ops.object.modifier_apply(modifier=dec.name)
    h.data.materials.clear();h.data.materials.append(hair)
    for poly in h.data.polygons:poly.material_index=0;poly.use_smooth=True
    h.vertex_groups.clear();h.vertex_groups.new(name='Head').add(list(range(len(h.data.vertices))),1,'REPLACE')
    h.select_set(False)
    # torso: tailored waist, shoulder width and hip skimming athletic top
    female_waist=.112 if female else .126
    torso=[(.745,0,0,.127,.089),(.77,0,0,.145,.091),(.82,0,0,.146,.096),(.89,0,-.008,female_waist,.083),(.98,0,-.003,.139,.101),(1.07,0,-.003,.162,.112),(1.12,0,0,.181,.094),(1.16,0,0,.147,.075),(1.19,0,0,.079,.06)]
    zloft('Fitted running jersey',torso,main,blend_weights('Spine','Pelvis',2,.825,.15),40)
    zloft('Jersey collar',[(1.167,0,0,.081,.064),(1.179,0,0,.076,.061),(1.192,0,0,.066,.057)],trim,'Spine',32)
    zloft('Jersey hem',[(.753,0,0,.130,.091),(.764,0,0,.146,.094),(.778,0,0,.148,.096)],trim,'Pelvis',40)
    # narrow curved back seam and original athletic chevron; no brand
    for s in [-1,1]:
        curve('Back shoulder accent',[(s*.067,.062,1.172),(s*.103,.08,1.144),(s*.143,.052,1.115)],.009,trim,'Spine')
        # very slim contour stripe on side torso
        curve('Jersey side piping',[(s*.159,0,1.07),(s*.139,0,.98),(s*female_waist,0,.89),(s*.146,0,.82)],.006,accent,blend_weights('Spine','Pelvis',2,.825,.15))
    # pelvis and leg shape
    zloft('Athletic hip panel',[(.686,0,0,.115,.073),(.72,0,0,.152,.096),(.78,0,0,.147,.096),(.806,0,0,.145,.091)],pants,'Pelvis',40)
    for side,s in [('L',1),('R',-1)]:
        up='UpperArm.'+side; fore='Forearm.'+side; hand='Hand.'+side
        armw=blend_weights(up,fore,2,.925,.13)
        # shoulders and sleeve taper; actual fitted exposed arm
        tube('Upper arm sleeve',[(s*.164,0,1.14),(s*.19,0,1.12),(s*.213,0,1.074),(s*.23,0,1.037)],[.061,.067,.058,.049],trim if not female else main,up,28)
        tube('Sleeve binding',[(s*.225,0,1.046),(s*.231,0,1.033)],[.050,.048],accent if female else trim,up,24)
        tube('Sculpted arm',[(s*.216,0,1.064),(s*.231,0,1.032),(s*.247,0,.99),(s*.265,0,.925),(s*.278,-.002,.88),(s*.288,-.005,.83),(s*.3,-.008,.748)],[.047,.048,.042,.034,.039,.033,.022],skin,armw,28,.88)
        # compact anatomically readable mitten hand and thumb
        ell('Hand palm',(s*.309,-.01,.709),(.029,.025,.051),skin,hand,24,16)
        for i in range(4):
            ell('Finger %d'%i,(s*(.295+i*.011),-.018,.673+(.005 if i in [0,3] else 0)),(.0085,.011,.021),skin,hand,12,10)
        tube('Thumb',[(s*.292,-.012,.722),(s*.281,-.028,.703),(s*.286,-.037,.687)],[.014,.012,.009],skin,hand,16)
        thigh='Thigh.'+side;shin='Shin.'+side;foot='Foot.'+side
        legw=blend_weights(thigh,shin,2,.455,.14)
        tube('Tapered running leg',[(s*.088,0,.77),(s*.095,0,.724),(s*.105,0,.65),(s*.111,0,.55),(s*.115,0,.455),(s*.118,0,.391),(s*.12,0,.30),(s*.122,0,.19)],[.081,.082,.071,.057,.044,.051,.043,.027],pants,legw,32,.89)
        curve('Leg seam',[(s*.167,0,.71),(s*.170,0,.65),(s*.161,0,.55),(s*.159,0,.455),(s*.165,0,.39),(s*.149,0,.25)],.005,seam,legw)
        zloft('Sock',[(.15,s*.122,0,.033,.034),(.189,s*.122,0,.032,.033),(.204,s*.122,0,.029,.03)],trim,shin,24)
        # athletic shoe with sculpted heel, toe and layered sole
        x=s*.122
        zloft('Rubber outsole',[(.025,x,-.047,.067,.124),(.039,x,-.051,.073,.133),(.054,x,-.052,.071,.13)],sole,foot,48)
        zloft('Running shoe upper',[(.052,x,-.052,.068,.126),(.073,x,-.052,.067,.121),(.099,x,-.047,.061,.108),(.121,x,-.013,.05,.074),(.151,x,.003,.039,.045),(.164,x,.003,.034,.038)],shoe,foot,40)
        zloft('Heel tab',[(.071,x,.056,.038,.019),(.124,x,.047,.033,.015),(.147,x,.04,.026,.012)],accent,foot,24)
        # laces & side panels using curved strokes
        for j in range(3):
            y=-.08-j*.021;z=.112-j*.009
            curve('Laces',[(x-.033,y,z-.004),(x,y-.003,z+.007),(x+.033,y,z-.004)],.005,sole,foot,12)
        for q in [-1,1]:
            curve('Shoe side flash',[(x+q*.053,.017,.083),(x+q*.065,-.025,.081),(x+q*.053,-.082,.068)],.006,accent,foot,12)
    # join visual objects into single skinned mesh; remains editable by loose part/material
    bpy.ops.object.select_all(action='DESELECT')
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    for o in meshes:o.select_set(True)
    bpy.context.view_layer.objects.active=meshes[0];bpy.ops.object.join()
    ob=bpy.context.object;ob.name=name+' | Skinned character';ob.parent=rig
    mod=ob.modifiers.new('Character skin','ARMATURE');mod.object=rig
    # actions: independent names and rig-local rotations. All are in-place.
    bpy.context.view_layer.objects.active=rig;bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
    bones=rig.pose.bones
    for b in bones:b.rotation_mode='XYZ'
    def key_action(label,duration,samples,fn):
        action=bpy.data.actions.new(label); action.use_fake_user=True
        rig.animation_data_create();rig.animation_data.action=action
        for f in samples:
            t=f/duration
            for b in bones:b.rotation_euler=(0,0,0);b.location=(0,0,0);b.scale=(1,1,1)
            rotations,root_z=fn(t)
            for k,rot in rotations.items():
                if k in bones:bones[k].rotation_euler=tuple(math.radians(x) for x in rot)
            bones['Root'].location.y=root_z
            if label not in ('Jump','Roll','Victory'):
                bpy.context.view_layer.update()
                sole_points=[]
                for side,sgn in [('L',1),('R',-1)]:
                    b=bones['Foot.'+side]
                    transform=b.matrix @ b.bone.matrix_local.inverted()
                    for y in (-.176,.076):
                        for x in (sgn*.122-.06,sgn*.122+.06):
                            sole_points.append((transform @ Vector((x,y,.025))).z)
                if label in ('Fall','Getup'):
                    for bn,point in [('Head',(0,-.17,1.39)),('Head',(0,0,1.72)),('Spine',(0,-.11,1.04)),('Hand.L',(.31,0,.66)),('Hand.R',(-.31,0,.66))]:
                        b=bones[bn]
                        sole_points.append((b.matrix @ b.bone.matrix_local.inverted() @ Vector(point)).z)
                floor=min(sole_points)
                air=.012+.022*max(0,cos(4*pi*t)) if label=='Run' else .012
                bones['Root'].location.y+=air-floor
            for b in bones:
                b.keyframe_insert('rotation_euler',frame=f+1,group=b.name)
                b.keyframe_insert('location',frame=f+1,group=b.name)
        for fc in action.fcurves:
            for kp in fc.keyframe_points:kp.interpolation='BEZIER'
        return action,duration+1
    def idle(t):
        v=sin(2*pi*t);return {'Spine':(1.5*v,0,0),'Head':(-1.5*v,0,0),'UpperArm.L':(2*v,0,0),'UpperArm.R':(-2*v,0,0),'Forearm.L':(-8,0,0),'Forearm.R':(-8,0,0),'Ponytail':(3*v,0,0)},.005*v
    def run(t):
        # alternating stride with knee recovery and arm counter-swing
        a=sin(2*pi*t); b=cos(2*pi*t);r={'Spine':(9,0,5*a),'Head':(-7,0,-3*a),'Pelvis':(1,0,-5*a),'Ponytail':(8+9*b,0,5*a)}
        for side,sgn in [('L',1),('R',-1)]:
            v=sgn*a; c=sgn*b
            r['Thigh.'+side]=(-43*v,0,0)
            r['Shin.'+side]=(8+64*max(0,-c),0,0)
            r['Foot.'+side]=(-9+23*max(0,c),0,0)
            r['UpperArm.'+side]=(37*v+2,0,0)
            r['Forearm.'+side]=(-75-9*v,0,0)
        return r,0
    def crouch(t):
        b=sin(t*2*pi)
        return {'Spine':(37,0,0),'Head':(-27,0,0),'Thigh.L':(-48,0,0),'Shin.L':(72,0,0),'Thigh.R':(26,0,0),'Shin.R':(48,0,0),'UpperArm.L':(24,0,0),'Forearm.L':(-75,0,0),'UpperArm.R':(-28,0,0),'Forearm.R':(-80,0,0)},.004*b
    def jump(t):
        # leave elevation to the race physics. Lead leg extends and trail leg folds.
        a=sin(pi*t)
        return {'Spine':(16*a,0,0),'Head':(-8*a,0,0),'Thigh.L':(-78*a,0,0),'Shin.L':(18*a,0,0),'Thigh.R':(21*a,0,0),'Shin.R':(109*a,0,0),'UpperArm.L':(46*a,0,0),'Forearm.L':(-65*a,0,0),'UpperArm.R':(-52*a,0,0),'Forearm.R':(-70*a,0,0),'Ponytail':(-10*a,0,0)},-.025
    def land(t):
        a=sin(pi*t)
        return {'Spine':(18*a,0,0),'Head':(-8*a,0,0),'Thigh.L':(-26*a,0,0),'Shin.L':(44*a,0,0),'Thigh.R':(-16*a,0,0),'Shin.R':(38*a,0,0),'UpperArm.L':(20*a,0,0),'Forearm.L':(-60*a,0,0),'UpperArm.R':(-20*a,0,0),'Forearm.R':(-60*a,0,0)},0
    def fallpose(a):
        return {'Root':(76*a,0,0),'Spine':(16*a,0,0),'Head':(-22*a,0,0),'UpperArm.L':(-50*a,0,-12*a),'UpperArm.R':(-54*a,0,12*a),'Forearm.L':(-36*a,0,0),'Forearm.R':(-36*a,0,0),'Thigh.L':(-12*a,0,0),'Shin.L':(36*a,0,0),'Thigh.R':(11*a,0,0),'Shin.R':(45*a,0,0)}
    def fall(t):return fallpose(min(1,t*1.7)),0
    def getup(t):return fallpose(max(0,1-t)),0
    def defeat(t):
        a=.89+.11*sin(t*2*pi)
        return {'Spine':(22*a,0,0),'Head':(17*a,0,0),'Forearm.L':(-14,0,0),'Forearm.R':(-14,0,0),'Thigh.L':(-8*a,0,0),'Shin.L':(15*a,0,0),'Thigh.R':(-8*a,0,0),'Shin.R':(15*a,0,0)},0
    def roll(t):
        a=sin(pi*t);r={'Root':(-360*t,0,0),'Spine':(-38*a,0,0),'Head':(-22*a,0,0)}
        for side in ['L','R']:r['Thigh.'+side]=(-80*a,0,0);r['Shin.'+side]=(118*a,0,0);r['UpperArm.'+side]=(-48*a,0,0);r['Forearm.'+side]=(-63*a,0,0)
        # roll about waist instead of ground, corrected with root height by offset
        return r,.72*(1-cos(2*pi*t))+.06*a
    def push(t,side='L'):
        a=sin(pi*t); arm='R' if side=='R' else 'L'; other='L' if side=='R' else 'R';sgn=1 if arm=='L' else -1
        return {'Spine':(12*a,0,sgn*14*a),'Head':(-8*a,0,-sgn*14*a),'UpperArm.'+arm:(-16*a,0,-sgn*83*a),'Forearm.'+arm:(-16*a,0,0),'UpperArm.'+other:(23*a,0,0),'Forearm.'+other:(-64*a,0,0),'Thigh.L':(-14*a,0,0),'Shin.L':(26*a,0,0)},0
    def stumble(t):
        a=sin(pi*t);v=sin(4*pi*t);return {'Root':(20*a,0,0),'Spine':(-30*a,0,10*v*a),'Head':(13*a,0,-10*v*a),'UpperArm.L':(-55*a,0,25*a),'UpperArm.R':(-50*a,0,-25*a),'Forearm.L':(-30*a,0,0),'Forearm.R':(-35*a,0,0),'Thigh.L':(-28*a,0,0),'Thigh.R':(16*a,0,0),'Shin.L':(45*a,0,0)},.06*a
    def victory(t):
        a=sin(pi*t);return {'Spine':(5*a,0,0),'UpperArm.L':(-150*a,0,0),'UpperArm.R':(-150*a,0,0),'Forearm.L':(-35*a,0,0),'Forearm.R':(-35*a,0,0),'Thigh.L':(-18*a,0,0),'Thigh.R':(-18*a,0,0),'Shin.L':(25*a,0,0),'Shin.R':(25*a,0,0)},.22*a
    acts=[]
    for label,dur,step,fn in [('Idle',60,6,idle),('Crouch',60,6,crouch),('Run',24,2,run),('Jump',30,2,jump),('Land',12,2,land),('Roll',30,2,roll),('PushLeft',20,2,lambda t:push(t,'L')),('PushRight',20,2,lambda t:push(t,'R')),('Stumble',28,2,stumble),('Fall',18,2,fall),('Getup',18,2,getup),('Victory',50,5,victory),('Defeat',60,6,defeat)]:
        acts.append(key_action(label,dur,list(range(0,dur+1,step)),fn))
    rig.animation_data.action=None
    for action,end in acts:
        track=rig.animation_data.nla_tracks.new();track.name=action.name;strip=track.strips.new(action.name,1,action); track.mute=True
    # Default bind pose. Source has all animation tracks individually accessible.
    for b in bones:b.rotation_euler=(0,0,0);b.location=(0,0,0)
    bpy.context.scene.frame_set(1)
    # Blender source default: armature selected and material preview colors in viewport
    bpy.context.scene.frame_end=61
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_distance=3.5
            area.spaces.active.region_3d.view_location=(0,0,.9)
            area.spaces.active.shading.color_type='MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SOURCES,name+'.blend'))
    # NLA_TRACKS exports muted tracks only when unmuted; isolate tracks during export internally.
    for track in rig.animation_data.nla_tracks:track.mute=False
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,name+'.glb'),export_format='GLB',export_animations=True,export_animation_mode='NLA_TRACKS',export_force_sampling=True,export_skins=True,export_def_bones=True,export_yup=True,export_cameras=False,export_lights=False)
    print('MODEL',name,len(ob.data.vertices),len(ob.data.polygons),len(arm.bones),flush=True)
for name,cfg in ROSTER.items():
    create_character(name,cfg['female'])
