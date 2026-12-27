// Standalone combat and chapter transitions. No access to the host application.
function campaign(cards,story,random=Math.random){
  const deck=cards.map(c=>c.id), find=id=>cards.find(c=>c.id===id);
  const s={mode:'home',act:0,hp:16,ink:0,turn:1,hand:[],clues:[],asked:false,detail:'',draws:0,used:[],last:null};
  const scene=()=>story.scenes[s.act];
  function draw(){
    const pool=deck.slice();
    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];
    }
    // A hand always contains an offensive card and a way to mitigate damage.
    const force=(at,condition)=>{
      if(!pool.slice(0,3).some(x=>condition(find(x)))){
        const other=pool.findIndex(x=>condition(find(x)));
        [pool[at],pool[other]]=[pool[other],pool[at]];
      }
    };
    force(0,c=>c.d>=5);
    if(!pool.slice(0,3).some(x=>find(x).g+find(x).h>=3)){
      const index=pool.slice(0,3).findIndex(x=>find(x).d<5);
      force(index<0?1:index,c=>c.g+c.h>=3);
    }
    s.hand=pool.slice(0,3);s.draws++;
  }
  function startAct(){
    Object.assign(s,{mode:'fight',ink:scene().ink,turn:1,asked:false,last:null});
    draw()
  }
  function start(){Object.assign(s,{hp:16,act:0,clues:[],draws:0,used:[]});startAct()}
  const attack=()=>scene().attack+Math.floor((s.turn-1)/3);
  function play(id){
    if(s.mode!=='fight'||!s.hand.includes(id))return;
    const card=find(id), heal=Math.min(16-s.hp,card.h),damage=Math.min(s.ink,card.d);
    s.hp+=heal;s.ink-=damage;s.used.push(id);
    const hurt=s.ink?Math.max(0,attack()-card.g):0;
    s.hp=Math.max(0,s.hp-hurt);
    s.last={name:card.name,damage,heal,hurt};
    if(!s.hp)s.mode='lost';
    else if(!s.ink){s.clues.push(scene().id);s.mode='clue'}
    else{s.turn++;draw()}
    return s.last;
  }
  function next(){
    if(s.mode!=='clue')return;
    if(s.act+1===story.scenes.length)s.mode='quiz';
    else{s.act++;s.hp=Math.min(16,s.hp+3);startAct()}
  }
  function answer(n){
    if(s.mode!=='quiz'||!Number.isInteger(n)||!story.options[n])return;
    s.mode=n===story.answer?'win':'wrong'
  }
  return {s,scene,find,attack,start,play,next,answer};
}
