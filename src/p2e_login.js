/* =====================================================================
   Sign in. Each institution has its own page (/?c=npcte, /?c=bhms);
   the plain address lists the institutions for the trust office.
   ===================================================================== */
const DEMO_PASSWORD='demo1234';

/* the sample logins shown under the form, for the page that is open */
function demoAccounts(instId){
  return db.users
    .filter(u=>u.active&&u.password===DEMO_PASSWORD&&(isTrustUser(u)||u.inst===instId))
    .map(u=>({username:u.username,role:u.role,note:isTrustUser(u)?(u.role==='Trust Viewer'?'All institutions · read only':'All institutions'):institution(u.inst).short}));
}

function renderLogin(msg){
  const linked=linkedInstId();
  const inst=institution(linked||db.institutions[0].id);
  if(document.documentElement&&document.documentElement.dataset)document.documentElement.dataset.inst=linked||'TRUST';
  document.body.classList.remove('rail-lock');
  document.title='Sign in · '+(linked?inst.short:TRUST.name)+' ERP';

  const art=linked
    ?`<div class="brandline">${LOGO(inst)}<span>${E(TRUST.name)}</span></div>
      <h1>${E(inst.name)}</h1>
      <p>${E(inst.tagline)} · fee office: students, semester fees, invoices and audit.</p>`
    :`<div class="brandline">${LOGO()}<span>${E(TRUST.place)}</span></div>
      <h1>${E(TRUST.name)}</h1>
      <p>One fee office for every institution of the trust.</p>`;

  const cards=`<div class="inst-cards">${db.institutions.map(i=>`
      <a class="inst-card" data-inst="${E(i.id)}" href="?c=${E(i.id.toLowerCase())}">
        ${LOGO(i)}<span><b>${E(i.short)}</b><small>${E(i.tagline)}</small></span><i aria-hidden="true">→</i>
      </a>`).join('')}</div>`;

  $('#root').innerHTML=`<div class="login">
    <section class="login-art"><div>${art}</div><small class="artfoot">Demo · sample data only</small></section>
    <section class="login-form">
      ${linked?'':cards}
      <div><h2>${linked?'Sign in':'Trust office sign in'}</h2><p class="muted" style="margin:4px 0 0">Use your staff username.</p></div>
      <div id="loginInstall" class="install-holder"></div>
      <form data-form="login" class="grid" style="gap:12px">${msg?`<div class="err" role="alert">${E(msg)}</div>`:''}
        <div class="field"><label class="label" for="lu">Username or email</label><input id="lu" name="u" autocomplete="username" required autocapitalize="off" spellcheck="false"></div>
        <div class="field"><label class="label" for="lp">Password</label><input id="lp" name="p" type="password" autocomplete="current-password" required></div>
        <button class="btn primary big">Sign in</button>
      </form>
      <div><span class="label">Demo accounts (tap to fill)</span><div class="demo-accts" style="margin-top:8px">
        ${demoAccounts(linked).map(a=>`<button class="acct" type="button" data-act="fillLogin" data-u="${E(a.username)}" data-p="${E(DEMO_PASSWORD)}"><b>${E(a.role)}</b><small>${E(a.username)}</small><small>${E(a.note)}</small></button>`).join('')}
      </div></div>
      <div class="actions">${linked?'<a class="btn sm" href="./">All institutions</a>':''}<button class="btn sm" data-act="theme" type="button">Dark mode</button><button class="btn sm danger" data-act="resetDemo" type="button">Reset demo data</button></div>
    </section></div>`;
  if(typeof renderInstallUI==='function')renderInstallUI();
  toTop();
}
ACT.fillLogin=el=>{$('#lu').value=el.dataset.u;$('#lp').value=el.dataset.p;$('#lp').focus()};

/* demo rate limit: 5 wrong passwords in 10 minutes locks that username for 10 minutes */
const LOCK={};
FORM.login=(f,d)=>{
  const id=d.u.trim().toLowerCase(),now=Date.now();
  const tries=LOCK[id]=(LOCK[id]||[]).filter(t=>now-t<6e5);
  if(tries.length>=5){renderLogin('Too many wrong attempts. Try again in 10 minutes.');return}

  const byName=x=>x.username.toLowerCase()===id||(x.email||'').toLowerCase()===id;
  const u=db.users.find(x=>x.active&&x.password===d.p&&byName(x));
  if(!u){
    const known=db.users.find(byName);
    tries.push(now);ntFailed(id,!!known);
    if(known)log('Sign-in failed','User',known.username,null,null,'Wrong password');
    ev('Auth','Sign-in failed',id,{status:'fail',who:id});save();
    renderLogin(known&&!known.active?'This account is switched off. Ask the office.':'Wrong login or password.');return;
  }

  const linked=linkedInstId();
  if(linked&&!isTrustUser(u)&&u.inst!==linked){
    renderLogin(`This login belongs to ${institution(u.inst).short}. Open that institution's own link.`);return;
  }

  delete LOCK[id];sesSet(u.id);u.lastLoginAt=now;
  useInstitution(isTrustUser(u)?(linked||instForUser(u)):u.inst);
  ui.route='dashboard';ui.tab={};
  log('Signed in','User',u.username,null,null,u.role);ev('Auth','Signed in',u.username+' · '+device());save();
  if(u.mustChange){renderForceChange();return}
  setTimeout(()=>{if(typeof askNotifyGently==='function'&&cur())askNotifyGently()},1200);
  try{document.activeElement&&document.activeElement.blur()}catch(e){}
  renderApp();toTop();setTimeout(toTop,350);
};
