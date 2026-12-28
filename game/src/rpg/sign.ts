// Shallow relief, local coordinates at the foot of the sign. Rotation about the horizontal spindle.
export function drawSign(c:CanvasRenderingContext2D,x:number,y:number,t:number,age:number,loan:boolean){
  c.save()
  c.translate(x,y)
  function panel(x:number,y:number,w:number,h:number,r:number,fill:string|CanvasGradient){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill()
  }
  function enamel(y:number,h:number,colors:string[]){
    const g=c.createLinearGradient(0,y,0,y+h)
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color))
    return g
  }
  c.fillStyle='#26122a69';c.beginPath();c.ellipse(1,-1,83,13,0,0,2*Math.PI);c.fill()
  const gold=enamel(-137,131,['#ffe8a3','#97572c','#e6ae54','#fff5bd','#744123'])
  const wood=enamel(-127,126,['#a35730','#542c24','#663b28'])
  for(const a of [-1,1]){
    c.save();c.translate(55*a,0)
    panel(-16,-10,32,12,5,'#36222d')
    panel(-13,-13,26,9,3,gold)
    panel(-5,-124,10,114,3,wood)
    panel(-4,-116,2,97,1,'#cb9156')
    panel(-8,-130,16,14,4,gold)
    panel(-8,-80,16,9,3,gold)
    c.restore()
  }
  panel(-68,-123,136,9,4,'#512b27')
  panel(-66,-124,132,5,2,gold)
  for(const x of [-37,37])for(let j=0;j<6;j++){
    const d=j%2?1.5:3
    c.beginPath();c.ellipse(x,-116+j*4,d,4,0,0,Math.PI*2);c.strokeStyle='#ffd284';c.lineWidth=1.6;c.stroke()
  }
  const phi=age<0?Math.sin(t*2)*.035:Math.PI*(1-Math.exp(-4.9*age)*(Math.cos(6*age)+.82*Math.sin(6*age)))
  const face=Math.cos(phi),size=Math.max(.012,Math.abs(face))
  c.translate(0,-73)
  panel(-51,-25*size-4,102,50*size+9,6,enamel(-28,57,['#f3ca77','#a06236','#361d1c']))
  c.scale(1,size)
  const closed=face<0
  panel(-50,-26,100,51,5,enamel(-26,51,closed?['#ac4a2e','#5e2121']:['#287473','#0b323b']))
  c.strokeStyle='#efc279';c.lineWidth=1;c.beginPath();c.roundRect(-46,-22,92,43,4);c.stroke()
  c.fillStyle='#fff1c2';c.font='bold 21px "Songti SC",serif';c.textAlign='center';c.textBaseline='middle'
  c.fillText(closed?'已打烊':'营业中',0,0)
  if(closed){
    c.strokeStyle='#ffde8c';c.lineWidth=2;c.beginPath()
    if(loan){c.arc(0,16,2.5,0,Math.PI*2)}else{c.moveTo(-8,14);c.lineTo(-4,18);c.lineTo(4,18);c.lineTo(8,14)}
    c.stroke()
  }
  c.restore()
}
