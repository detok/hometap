"""Build small multi-resolution Windows icons from the dashboard's house mark."""
from PIL import Image, ImageDraw

for name, tone in [("home","#74f2c0"),("alert","#ffb859")]:
    im=Image.new("RGBA",(256,256))
    pen=ImageDraw.Draw(im)
    pen.rounded_rectangle((0,0,255,255),64,fill=tone)
    pen.polygon([(28,117),(128,32),(228,117),(211,137),(202,130),(202,215),(55,215),(55,130),(45,139)],fill="#0a2421")
    pen.rectangle((105,139,151,216),fill=tone)
    im.save("web/"+name+".ico",sizes=[(x,x) for x in (16,20,24,32,48,64,128,256)])
