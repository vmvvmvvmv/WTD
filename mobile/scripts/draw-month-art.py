# 4×4 달력 위젯의 장면별 꾸밈 그림(assets/widget/month-art-*.png)을 그린다. 아래 구름은 month-deco-*.png를 쓴다.
# 실행: python scripts/draw-month-art.py assets/widget
import random, math, sys
from PIL import Image, ImageDraw
A=sys.argv[1]  # mobile/assets/widget
W,H=736,960; K=2
def canvas(): return Image.new('RGBA',(W*K,H*K),(0,0,0,0))
def finish(im,name): im.resize((W,H),Image.LANCZOS).save(f'{A}/month-art-{name}.png',optimize=True)
def bottom(im,scene):
    d=Image.open(f'{A}/month-deco-{scene}.png').convert('RGBA'); h=int(d.size[1]*W*K/d.size[0]); d=d.resize((W*K,h),Image.LANCZOS)
    im.alpha_composite(d,(0,H*K-h))
def rgba(hx,a): hx=hx.lstrip('#'); return tuple(int(hx[i:i+2],16) for i in (0,2,4))+(int(a*255),)
def layer(): return Image.new('RGBA',(W*K,H*K),(0,0,0,0))
R=random.Random(7)
# clear: 해 + 햇살, 겹친 언덕
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
cx,cy,r=W*K*0.82,H*K*0.885,62*K
for i in range(12):
    a=i*math.pi/6+0.13; d.line([(cx+math.cos(a)*(r+12*K),cy+math.sin(a)*(r+12*K)),(cx+math.cos(a)*(r+34*K),cy+math.sin(a)*(r+34*K))],fill=rgba('#FFD25E',0.75),width=7*K)
d.ellipse([cx-r,cy-r,cx+r,cy+r],fill=rgba('#FFD25E',1))
im.alpha_composite(L); L=layer(); d=ImageDraw.Draw(L)
def hill(c,base,amp,phase,freq):
    pts=[(x,base-amp*math.sin(x/(W*K)*math.pi*freq+phase)) for x in range(0,W*K+1,8)]
    d.polygon(pts+[(W*K,H*K),(0,H*K)],fill=c)
def cloud0(x,y,sz,a):
    for dx,dy,rr in [(0,0,1),(0.9,-0.35,1.25),(1.9,0,0.95),(0.95,0.25,1.0)]:
        rr*=sz; d.ellipse([x+dx*sz-rr,y+dy*sz-rr,x+dx*sz+rr,y+dy*sz+rr],fill=rgba('#FFFFFF',a))
cloud0(W*K*0.10,H*K*0.42,20*K,0.55); cloud0(W*K*0.55,H*K*0.58,15*K,0.5)
hill(rgba('#D6EBCB',1),H*K*0.86,38*K,0.4,1.6); hill(rgba('#E6F3DF',1),H*K*0.93,30*K,2.2,2.2)
im.alpha_composite(L); finish(im,'clear')
# cloudy: 아래 구름 + 위쪽에 작은 구름 몇 개
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
def cloud(x,y,s,a):
    for dx,dy,rr in [(0,0,1),(0.9,-0.35,1.25),(1.9,0,0.95),(0.95,0.25,1.0)]:
        rr*=s; d.ellipse([x+dx*s-rr,y+dy*s-rr,x+dx*s+rr,y+dy*s+rr],fill=rgba('#FFFFFF',a))
cloud(W*K*0.62,H*K*0.33,26*K,0.35); cloud(W*K*0.12,H*K*0.55,20*K,0.3); cloud(W*K*0.70,H*K*0.62,17*K,0.3)
im.alpha_composite(L); bottom(im,'cloudy'); finish(im,'cloudy')
# rain: 비스듬한 빗줄기 + 아래 구름
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
for _ in range(90):
    x=R.uniform(0,W*K); y=R.uniform(H*K*0.12,H*K*0.85); l=R.uniform(16,30)*K
    d.line([(x,y),(x-l*0.35,y+l)],fill=rgba('#CFE6FF',R.uniform(0.18,0.32)),width=3*K)
im.alpha_composite(L); bottom(im,'rain'); finish(im,'rain')
# snow: 눈송이 + 아래 눈 구름
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
for _ in range(70):
    x=R.uniform(0,W*K); y=R.uniform(H*K*0.1,H*K*0.85); rr=R.uniform(3,7)*K
    d.ellipse([x-rr,y-rr,x+rr,y+rr],fill=rgba('#FFFFFF',R.uniform(0.5,0.85)))
for _ in range(9):
    x=R.uniform(0.05,0.95)*W*K; y=R.uniform(0.15,0.8)*H*K; rr=R.uniform(9,14)*K
    for i in range(3):
        a=i*math.pi/3; d.line([(x-math.cos(a)*rr,y-math.sin(a)*rr),(x+math.cos(a)*rr,y+math.sin(a)*rr)],fill=rgba('#FFFFFF',0.75),width=3*K)
im.alpha_composite(L); bottom(im,'snow'); finish(im,'snow')
# night: 별 + 초승달 + 아래 구름
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
for _ in range(60):
    x=R.uniform(0,W*K); y=R.uniform(H*K*0.1,H*K*0.8); rr=R.uniform(1.5,3.5)*K
    d.ellipse([x-rr,y-rr,x+rr,y+rr],fill=rgba('#FFFFFF',R.uniform(0.35,0.8)))
cx,cy,r=W*K*0.87,H*K*0.775,30*K
M=layer(); md=ImageDraw.Draw(M); md.ellipse([cx-r,cy-r,cx+r,cy+r],fill=rgba('#FFE7A3',1)); md.ellipse([cx-r+16*K,cy-r-7*K,cx+r+16*K,cy+r-7*K],fill=(0,0,0,0))
L.alpha_composite(M); im.alpha_composite(L); bottom(im,'night'); finish(im,'night')
print('done')
# nightCloudy: 흐린 밤은 별·달 없이 짙은 구름만
im=canvas(); L=layer(); d=ImageDraw.Draw(L)
for (fx,fy,fs) in [(0.05,0.30,24),(0.55,0.45,20),(0.20,0.62,17),(0.68,0.20,15)]:
    x,y,sz=W*K*fx,H*K*fy,fs*K
    for dx,dy,rr in [(0,0,1),(0.9,-0.35,1.25),(1.9,0,0.95),(0.95,0.25,1.0)]:
        rr*=sz; d.ellipse([x+dx*sz-rr,y+dy*sz-rr,x+dx*sz+rr,y+dy*sz+rr],fill=rgba('#3A5585',0.55))
im.alpha_composite(L); bottom(im,'night'); finish(im,'night-cloudy')
