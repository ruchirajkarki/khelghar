"""Packs what was baked for the game: colour with glow, and normal with shade, two pictures each."""
from PIL import Image
import sys
O='out/';R=__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'/../../art/real/'
def save(im,name,q=86): im.save(R+name+'.webp',quality=q,method=6,exact=True)
def lines(name,size):
    n=Image.open(O+name+'_normal.png').convert('RGB').resize((size,size),Image.LANCZOS);a=Image.open(O+name+'_ao.png').convert('L').resize((size,size),Image.LANCZOS)
    r,g,_=n.split();save(Image.merge('RGB',(r,g,a)),name+'-lines',92)
for w in sys.argv[1:]:
    if w=='nova':
        c=Image.open(O+'nova_albedo.png').convert('RGB');c.putalpha(Image.open(O+'nova_glow.png').convert('L'));save(c,'nova-skin');lines('nova',1024)
    if w=='stone':
        save(Image.open(O+'stone_albedo.png').convert('RGB').resize((1024,1024),Image.LANCZOS),'stone-skin');lines('stone',1024)
    if w=='king':
        c=Image.open(O+'king_albedo.png').convert('RGB');c.putalpha(Image.open(O+'king_metal.png').convert('L'));save(c,'king-skin');lines('king',1024)
    if w=='canyon':
        import numpy as np
        a=np.asarray(Image.open(O+'canyon.png').convert('RGB')).astype(float)/255
        # Graded for the game here, so the phone has nothing left to work out.
        lin=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)**1.25*np.array([.33,.37,.41])
        g=np.where(lin<=.0031308,lin*12.92,1.055*lin**(1/2.4)-.055)
        g=g+(np.random.default_rng(1).random(g.shape)-.5)/255
        save(Image.fromarray((np.clip(g,0,1)*255+.5).astype('uint8')),'canyon',98)
    if w=='around':
        save(Image.open(O+'around.png').convert('RGB'),'around',88)
