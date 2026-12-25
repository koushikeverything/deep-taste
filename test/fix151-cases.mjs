// 1.5.1: pages from the independent review: each made an earlier build of the recorder say something false. Used by fix151-review.test.mjs.
const S=(n)=>'<section><h2>t</h2></section>'.repeat(n)
const io=`const o=new IntersectionObserver(l=>l.forEach(e=>e.isIntersecting&&e.target.classList.add('in')));document.querySelectorAll('.v').forEach(e=>o.observe(e))`
export const cases={
 inherit:{css:`.b{display:inline-block;padding:10px 20px;margin:200px;color:#111;background:#eee;transition:color .2s,background-color .2s}.b:hover{color:#c00;background:#222}`,body:`<section><a class="b" href="#x"><span>Read</span> <svg width=10 height=10><path d="M0 0h9v9z" fill=currentColor /></svg></a></section>`+S(2)},
 leftcard:{css:`.g{display:flex;height:auto;padding:0}.c{width:50%;height:500px;background:#eee;transition:background-color .3s}.c:hover{background:#c00}`,body:S(1)+`<section class=g><a class=c href=#a><img width=100 height=100>A</a><a class=c href=#b><img width=100 height=100>B</a></section>`+S(3)},
 shortstatic:{body:`<header style="height:60px;background:#eee"><a href=#a>Name</a></header><div style="height:1200px">x</div>`,phone:true},
 pulse:{css:`@keyframes p{50%{opacity:.1}}.d{display:inline-block;width:12px;height:12px;background:red;animation:p 1.7s infinite}.b{display:inline-block;padding:10px 20px;margin:200px;background:#eee}`,body:`<section><a class="b" href="#x">Live <i class=d></i></a></section>`+S(2)},
 blink:{css:`.b{display:inline-block;padding:10px 20px;margin:200px;background:#eee}`,body:`<section><a class="b" href="#x">Live <i id=k>|</i></a></section>`+S(2),js:`setInterval(()=>{k.style.visibility=k.style.visibility?'':'hidden'},730)`},
 herohdr:{css:`.hero{overflow:hidden;position:relative}header{position:fixed;top:0;left:0;right:0;height:60px;background:#fff}`,body:`<section class=hero><header><a href=#a>Name</a> <a href=#b>Work</a></header><h1>Hi</h1></section>`+S(5)},
 subnav:{css:`.s{position:sticky;top:0;height:50px;background:#eee;text-align:center}`,body:`<section style="height:820px">hero</section><div class=s><a href=#a>One</a> <a href=#b>Two</a></div>`+S(5)},
 curtain:{css:`main{position:relative;z-index:1;background:#fff;margin-bottom:200px}footer{position:fixed;left:0;right:0;bottom:0;height:200px;background:#222;color:#fff}`,body:`<main>${S(5)}</main><footer><a href=#a>Imprint</a><br><br><br><br><br><br><br><a href=#b>Contact</a></footer>`},
 chat:{css:`.c{position:fixed;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%}`,body:S(5)+`<button class=c>?</button>`},
 rail:{css:`.r{position:fixed;left:0;top:0;bottom:0;width:120px;background:#eee}.r a{display:block;height:60px}`,body:`<nav class=r>${'<a href=#a>Item</a>'.repeat(14)}</nav><main style="margin-left:120px">${S(5)}</main>`},
 smoother:{css:`#w{position:fixed;inset:0;overflow:hidden}.v{opacity:0;transform:translateY(30px);transition:opacity .5s,transform .5s;height:120px;background:#eee}.v.in{opacity:1;transform:none}`,body:`<div id=w><div id=c><header style="height:60px"><a href=#a>Name</a></header><section style="padding-top:750px">Scroll down</section>${`<section><div class=v><p>Text</p></div><div style="height:380px"></div><div class=v><p>Text</p></div></section>`.repeat(5)}</div></div>`,js:`document.body.style.height=c.scrollHeight+'px';let y=0;(function f(){y+=(scrollY-y)*.12;c.style.transform='translate3d(0,'+(-y)+'px,0)';requestAnimationFrame(f)})();`+io},
 stickyh:{css:`h2.v{position:sticky;top:0;background:#fff;height:60px;margin:0;opacity:0;transform:translateX(-60px);transition:opacity .6s,transform .6s}h2.in{opacity:1;transform:none}`,body:S(1)+`<section><h2 class=v>One</h2>x</section><section><h2 class=v>Two</h2></section><section><h2 class=v>Three</h2></section>`+S(1),js:io},
 fontswap:{css:`h1{font-size:40px;margin:0}`,body:`<header style="height:60px">N</header><h1 id=h>Headline of the page</h1><p>para</p>`+S(3),js:`setTimeout(()=>h.style.lineHeight='90px',900)`},
 lazy:{body:`<div id=l>${S(3)}</div>`,js:`let n=0,b=0;addEventListener('scroll',()=>{if(!b&&n<3&&scrollY+innerHeight>document.documentElement.scrollHeight-50){b=1;setTimeout(()=>{l.insertAdjacentHTML('beforeend','${S(2)}');n++;b=0},900)}})`},
 lenis:{body:S(15),js:`let t=0,y=0;addEventListener('wheel',e=>{e.preventDefault();t=Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,t+e.deltaY))},{passive:false});(function f(){if(Math.abs(t-y)>.3){y+=(t-y)*.1;scrollTo(0,y)}requestAnimationFrame(f)})()`},
 jsspin:{body:`<section><div id=s style="width:80px;height:80px;background:red;margin:100px"></div></section>`+S(3),js:`(function f(t){s.style.transform='rotate('+t*.09+'deg)';requestAnimationFrame(f)})(0)`},
 rotator:{css:`.t{display:flex;width:2000px;transition:transform .5s}.t div{width:400px;height:200px;background:#eee}`,body:`<section><button>Plain</button><a href=#q>text link</a><div class=t id=t><div>a</div><div>b</div><div>c</div></div></section><div style="height:300px"></div>`,js:`let i=0;setInterval(()=>{i=(i+1)%3;t.style.transform='translateX('+(-400*i)+'px)'},1300)`},
 clobber:{body:`<form style="position:fixed;top:0;left:0"><input name=parentElement value=x><button type=button>Go</button></form>`+S(3)},
}
Object.assign(cases,{
 slowrot:{css:cases.rotator.css,body:cases.rotator.body,js:cases.rotator.js.replace('1300','4000')},
 lenis8:{body:S(9),js:cases.lenis.js},
 pins:{css:`.w{height:1700px;padding:0}.w>div{position:sticky;top:0;height:900px;background:#ddd}`,body:S(1)+'<section class=w><div>A</div></section>'.repeat(3)+S(1)},
 covered:{css:`.o{position:absolute;inset:0;z-index:5}section{position:relative}`,body:`<section><a href=#a style="display:inline-block;padding:20px;background:#eee">Go</a><div class=o></div></section>`+S(2)},
 big:{css:`i{display:block;height:2px}`,body:`<header style="position:fixed;top:0;height:50px;width:100%"><a href=#a>Name</a></header><div id=l></div>`,js:`l.innerHTML='<div><i><b></b></i></div>'.repeat(14000)`},
})
Object.assign(cases,{
 remount:{css:`header{position:fixed;top:0;left:0;right:0;height:60px;background:#fff}`,body:`<div id=h></div>`+S(5),js:`let k=-1;const r=()=>{const n=scrollY>100?1:0;if(n!==k){k=n;h.innerHTML='<header><a href=#a>Name</a> <a href=#b>Work</a></header>'}};r();addEventListener('scroll',r)`},
 again:{css:`.v{opacity:0;transition:opacity 1.2s;height:300px;width:400px;margin:0 200px;background:#eee}.v.in{opacity:1}`,body:S(2)+`<section><article class=v><h3>Card</h3></article></section>`+S(3),js:`const o=new IntersectionObserver(l=>l.forEach(e=>e.target.classList.toggle('in',e.isIntersecting)));document.querySelectorAll('.v').forEach(e=>o.observe(e))`},
 mid:{css:`.v{height:300px;color:#aaa;transition:color .4s}.v.in{color:#111}`,body:S(1)+'<div class=v>Statement</div>'.repeat(6)+S(2),js:`const o=new IntersectionObserver(l=>l.forEach(e=>e.target.classList.toggle('in',e.isIntersecting)),{rootMargin:'-50% 0px -50% 0px'});document.querySelectorAll('.v').forEach(e=>o.observe(e))`},
})
Object.assign(cases,{
 // a bar taken into a held header; a foot strip that sticks from the start and fades; a page that glides a link away while it is looked at
 notice:{css:`header{position:sticky;top:0;background:#fff}nav{height:60px}`,body:`<header id=h><nav><a href=#a>Name</a></nav></header>`+S(4),js:`setTimeout(()=>h.insertAdjacentHTML('afterbegin','<div style="height:50px;background:#eee">Notice</div>'),900)`},
 footstick:{css:`.f{position:sticky;top:calc(100vh - 24px);height:24px;margin-bottom:-24px;z-index:2}.f a{display:inline-block;transition:opacity .3s,transform .3s}.off .f a{opacity:0;transform:translateY(22px)}`,body:`<div class=f><a href=#a>One</a> <a href=#b>Two</a></div>`+S(5),js:`let w=0;addEventListener('scroll',()=>{document.body.classList.toggle('off',scrollY>w&&scrollY>50);w=scrollY})`},
 glided:{css:`.b{display:inline-block;padding:10px 30px;margin:30px;background:#eee}.b:hover{background:#c00}`,body:S(2)+`<section><a class=b href=#x>Go on</a></section>`+S(3),js:`let y=0,hold=0;addEventListener('scroll',()=>{if(Math.abs(scrollY-y)>400&&!hold){hold=1;setTimeout(()=>{scrollBy(0,90);hold=0},350)}y=scrollY})`},
})
// the second round: what the first round's fixes said wrongly
Object.assign(cases,{
 announce:{css:`.a{height:40px;background:#222;color:#fff}header{position:sticky;top:0;height:60px;background:#fff;z-index:2}`,body:`<div class=a>Free shipping</div><header><nav><a href=#a>Name</a> <a href=#b>Work</a></nav></header>`+S(5)},
 chattop:{css:`.c,.u{position:fixed;right:20px;width:50px;height:50px}.c{bottom:20px}.u{bottom:80px;opacity:0}.off .u{opacity:1}`,body:S(5)+`<button class=c>?</button><button class=u>^</button>`,js:`addEventListener('scroll',()=>document.body.classList.toggle('off',scrollY>300))`},
 rowsmix:{css:`.r{height:80px}.r span{display:inline-block;transition:transform .2s}.r:hover span{transform:translateX(18px)}.v{opacity:0;transform:translateY(30px);transition:opacity .5s,transform .5s;height:100px}.v.in{opacity:1;transform:none}`,body:S(1)+`<section>${'<div class=v>Text</div>'.repeat(6)}</section><section>${'<div class=v>Text</div>'.repeat(6)}</section><section>${'<div class=r><span>Row</span></div>'.repeat(6)}</section>`+S(2),js:io},
 once:{body:`<section><div id=s style="width:80px;height:80px;background:red;margin:100px"></div></section>`+S(3),js:`const t0=performance.now()+400;(function f(t){const p=Math.max(0,Math.min(1,(t-t0)/1500));s.style.transform='rotate('+p*360+'deg)';if(p<1)requestAnimationFrame(f)})(performance.now())`},
})
cases.rowsmix.body = cases.rowsmix.body.replace('<section><div class=r', '<section style="padding:0"><div class=r')
