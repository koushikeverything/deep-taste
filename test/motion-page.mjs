// loop 5: a page that moves in every way the recorder should tell, each with a known value. reduced: what it does when asked to calm down.
export const TRUE = { line: { ms: 700, y: 40, step: 80, delay: 200, ease: [0.16, 1, 0.3, 1] }, script: { ms: 800, y: 30 }, card: { ms: 600, y: 24, step: 100 }, words: { ms: 900, y: 60, step: 60 }, parallax: -0.2, marquee: -60, jsMarquee: 90, pin: 900, slides: 1500 }
export const movingPage = ({ calm = true } = {}) => `<!doctype html><html><head><title>moves</title><style>
*{box-sizing:border-box}body{margin:0;font:16px/1.5 sans-serif;background:#fff}section{position:relative;padding:100px 60px;overflow:clip}
header{position:fixed;top:0;left:0;right:0;height:72px;background:transparent;z-index:5;transition:transform 300ms ease}header.up{transform:translateY(-100%)}header.down{background:#fff}
h1 span{display:block}@keyframes rise{from{opacity:0;transform:translateY(40px)}to{opacity:1;transform:none}}
h1 span{animation:rise 700ms cubic-bezier(.16,1,.3,1) both}h1 span:nth-child(1){animation-delay:200ms}h1 span:nth-child(2){animation-delay:280ms}h1 span:nth-child(3){animation-delay:360ms}
.cards{display:flex;gap:20px}.cards article{flex:1;height:320px;background:#eef;opacity:0;transform:translateY(24px);transition:opacity 600ms ease-out,transform 600ms ease-out}.cards.in article{opacity:1;transform:none}
.cards article:nth-child(2){transition-delay:100ms}.cards article:nth-child(3){transition-delay:200ms}
.mq{display:flex;width:2400px;animation:mq 20s linear infinite}@keyframes mq{to{transform:translateX(-50%)}}.mq b,.js b{flex:0 0 200px}
.js{display:flex;width:3000px}.dot{width:12px;height:12px;border-radius:9px;background:#0a0;animation:p 2s ease-in-out infinite alternate}@keyframes p{from{opacity:.3}to{opacity:1}}
.tall{height:1800px;padding:0}.stick{position:sticky;top:0;height:900px;background:#123;color:#fff}
#cur{position:fixed;left:0;top:0;width:20px;height:20px;border-radius:20px;background:#f00;pointer-events:none;z-index:9}
path{stroke-dasharray:400;stroke-dashoffset:400;transition:stroke-dashoffset 1200ms ease-in-out}.in path{stroke-dashoffset:0}
${calm ? '@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}' : ''}
</style></head><body><header><nav>Menu words</nav></header><div id="cur"></div>
<section style="height:900px"><h1><span>First line of it</span><span>Second line of it</span><span>Third line of it</span></h1><button id="go">Press</button><div class="dot"></div>
<div id="slides" style="width:300px;height:80px;background:#fde">slide</div></section>
<section style="height:700px"><h2>Cards</h2><div class="cards watch"><article>One card</article><article>Two card</article><article>Three card</article></div></section>
<section style="height:800px"><h2 id="words">${['Words', 'that', 'arrive', 'slowly'].map((w) => `<span class="m" style="display:inline-block;overflow:hidden"><span class="w" style="display:inline-block">${w}</span></span>`).join(' ')}</h2><div id="para" style="width:400px;height:300px;background:#cdf"></div></section>
<section style="height:400px"><div class="mq">${'<b>logo</b>'.repeat(12)}</div><div class="js">${'<b>name</b>'.repeat(15)}</div></section>
<section class="tall"><div class="stick"><h2>Pinned</h2></div></section>
<section style="height:900px"><h2>End</h2><p><span id="num">0</span></p><svg class="watch" width="400" height="60"><path d="M0 30H400" stroke="#000"/></svg><div id="scrub" style="width:200px;height:80px;background:#dfd"></div></section>
<footer style="height:500px;background:#eee">Foot</footer>
<script>
const calm=${calm}&&matchMedia('(prefers-reduced-motion:reduce)').matches
window.sawRecorder=0;try{sawRecorder=typeof __motion!=='undefined'?1:0}catch{};setInterval(()=>{if('__motion' in window)sawRecorder++},100)
const p3=t=>1-(1-t)**3
function run(el,ms,delay,set){if(calm){set(1);return}set(0);const go=t0=>{const f=t=>{const k=Math.min(1,Math.max(0,(t-t0-delay)/ms));set(p3(k));if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)};requestAnimationFrame(go)}
const move=(el,y)=>k=>{el.style.opacity=k;el.style.transform='translateY('+(y*(1-k)).toFixed(3)+'px)'}
const go=document.querySelector('#go');run(go,800,600,move(go,30))
const ws=[...document.querySelectorAll('.w')];if(!calm)ws.forEach(w=>{w.style.opacity=0;w.style.transform='translateY(60px)'})
const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){io.unobserve(e.target);if(e.target.id==='words')ws.forEach((w,i)=>run(w,900,i*60,move(w,60)));else if(e.target.id==='num'){let n=0;const t=setInterval(()=>{n+=5;e.target.textContent=n;if(n>=200)clearInterval(t)},25)}else e.target.classList.add('in')}},{threshold:.2})
document.querySelectorAll('.watch,#words,#num').forEach(e=>io.observe(e))
const para=document.querySelector('#para'),scrub=document.querySelector('#scrub'),head=document.querySelector('header');let was=0,sm=0
addEventListener('scroll',()=>{if(!calm)para.style.transform='translateY('+(-0.2*scrollY)+'px)';head.classList.toggle('up',scrollY>was&&scrollY>200);head.classList.toggle('down',scrollY>50);was=scrollY})
const js=document.querySelector('.js'),t0=performance.now(),cur=document.querySelector('#cur'),sl=document.querySelector('#slides');let mx=0,my=0
if(!calm)(function f(t){js.style.transform='translateX('+(((t-t0)*.09)%1500-1500).toFixed(2)+'px)';sm+=(scrollY-sm)*.12;if(Math.abs(scrollY-sm)>.3)scrub.style.transform='translateX('+(sm*.1).toFixed(2)+'px)';requestAnimationFrame(f)})(t0)
addEventListener('mousemove',e=>{cur.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)'})
let side=0;if(!calm)setInterval(()=>{side^=1;const a=side?0:120,b=side?120:0;run(sl,400,0,k=>{sl.style.transform='translateX('+(a+(b-a)*k).toFixed(2)+'px)'})},1500)
</script></body></html>`
export const SECTIONS_AT = [[0, 900], [900, 700], [1600, 800], [2400, 400], [2800, 1800], [4600, 900], [5500, 500]]
