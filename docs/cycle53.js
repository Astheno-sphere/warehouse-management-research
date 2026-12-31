(()=>{
const grab=document.getElementById('arm53'),sort=document.getElementById('sort53');
const frame=(label,content)=>'<svg role="img" aria-label="'+label+'" viewBox="0 -40 400 204" style="display:block;width:100%;background:#10202c;border-radius:8px;font:12px system-ui;fill:#d8e7ee">'+content+'</svg>';
grab.innerHTML=frame('Conceptual side view of shelf transfer',`
<path d="M12 133H388M16 36V133M16 86H92M292 119H384" stroke="#70889a" stroke-width="4"/>
<rect x="150" y="112" width="115" height="19" rx="5" fill="#506c80"/>
<path d="M201 120V86" stroke="#809caf" stroke-width="14"/>
<path d="M57 60V33H337V93" fill="none" stroke="#496775" stroke-dasharray="3 5"/>
<path id="links53" fill="none" stroke="#7ad7cb" stroke-width="10" stroke-linejoin="round"/>
<circle id="elbow53" r="7" stroke="#9bede0" stroke-width="3" fill="#173242"/>
<g id="cup53"><path d="M-19 0H19" stroke="#e8eff1" stroke-width="5"/></g>
<rect id="case53" width="40" height="23" rx="2" fill="#efb86b"/>
<text x="16" y="154">Shelf</text><text x="158" y="154">Arm concept</text><text x="294" y="154">Rear carrier</text>`);
sort.innerHTML=frame('Conceptual plan view of pallet inspection and routing',`
<path d="M16 77H228L320 26H380M228 77H380M228 77L320 127H380" fill="none" stroke="#324b60" stroke-width="32"/>
<circle cx="170" cy="77" r="43" fill="#10202c" stroke="#59869b" stroke-dasharray="3 3"/>
<g id="load53" stroke="#152736" fill="#efb86b"><rect x="-20" y="-16" width="40" height="32" rx="2"/><path d="M-12 -16V16M-4 -16V16M4 -16V16M12 -16V16"/></g>
<path id="scan53" d="M170 77L154 37A43 43 0 0 1 186 37Z" fill="#6df7dc" opacity=".75"/>
<text x="16" y="154">Infeed</text><text x="126" y="154">3D inspection</text><text x="362" y="30">A</text><text x="362" y="81">B</text><text x="351" y="131">Out</text>`);
const get=id=>document.getElementById(id+'53');
const ease=t=>{t=Math.max(0,Math.min(t,1));return t*t*(3-2*t)};
const move=(id,x,y)=>get(id).setAttribute('transform','translate('+x+' '+y+')');
window.paint53=(g,s,grade)=>{
 const knots=[[0,180,36],[1.4,57,60],[1.8,57,60],[2.6,57,33],[4.6,337,33],[5.5,337,93],[6,337,93],[6.7,337,33],[8,180,36]];
 const i=knots.findIndex(k=>k[0]>g),a=knots[i-1],b=knots[i],u=ease((g-a[0])/(b[0]-a[0]));
 const x=a[1]+u*(b[1]-a[1]),y=a[2]+u*(b[2]-a[2]);
 // Two fixed lengths. Stylised planar study in drawing units.
 const dx=x-201,dy=y-86,r=Math.hypot(dx,dy),h=Math.sqrt(82**2-r*r/4)/r;
 const ex=201+dx/2+dy*h,ey=86+dy/2-dx*h;
 get('links').setAttribute('d','M201 86L'+ex+' '+ey+'L'+x+' '+y);
 move('elbow',ex,ey);move('cup',x,y);
 move('case',(g<1.8?57:g>5.5?337:x)-20,(g<1.8?60:g>5.5?93:y)+3);
 get('case').style.opacity=Math.min(ease(g/.35),ease((8-g)/.5));
 const q=ease((s-4)/2);
 move('load',34+136*ease(s/2)+163*q,(grade==='A'?-51:grade==='B'?0:50)*ease((q-.35)/.6)+77);
 get('load').style.opacity=Math.min(ease(s/.25),ease((6-s)/.25));
 get('scan').style.visibility=s>=2&&s<4?'visible':'hidden';
 get('scan').setAttribute('transform','rotate('+(s-2)*180+' 170 77)');
};
})();
