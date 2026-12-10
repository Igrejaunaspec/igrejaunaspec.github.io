/* =====================================================================
   PONTO DOS FUNCIONÁRIOS (controle interno) — dentro do app da igreja
   - Funcionário (login ligado ao cadastro pelo e-mail): abrir o app NÃO
     bate nada (é para bater no botão ou conferir as horas); bater sozinho
     só pela automação do iPhone (só a chegada); horas; pedido de ajuste.
   - Quem tem "Ponto funcionários" marcado em Pessoas: quem está agora,
     horas do mês, ficha com as marcações, ajustes, cadastro e local.
   Usa do app: api, escapar, toast, marcarAba, mostrarPagina, perfil,
   cultoAtual, montarNavCelular, agruparMenuLateral, SUPABASE_URL, SUPABASE_KEY.
===================================================================== */
(function(){
'use strict';

const PF = {
  admin: false, funcId: undefined, eu: null, vista: 'eu',
  aba: 'agora', mes: null, ficha: null,
  config: null, funcs: [], marcs: [], pedidos: [], minhas: [], meusPedidos: [], feriados: {}, feriadosOk: false,
  local: undefined, timer: null
};
window.PF_ESTADO = PF;

const $ = id => document.getElementById(id);
const esc = s => escapar(s);
const z = n => String(n).padStart(2, '0');
const hhmm = iso => { const d = new Date(iso); return `${z(d.getHours())}:${z(d.getMinutes())}`; };
const chaveDia = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const SEMANA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const DIA_CURTO = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const ORIGEM = { auto:'ao abrir o app', botao:'pelo botão', atalho:'automação do iPhone', admin:'lançada pela administração', ajuste:'ajuste aprovado' };
async function rpc(nome, body){ return api('rpc/' + nome, { method:'POST', body: body || {} }); }
function fmtH(min, sinal){
  const neg = min < 0; let m = Math.round(Math.abs(min));
  const h = Math.floor(m / 60); m = m % 60;
  const t = m ? `${h}h${z(m)}` : `${h}h`;
  if(!sinal) return (neg ? '-' : '') + t;
  if(Math.round(Math.abs(min)) === 0) return '0h';
  return (neg ? '−' : '+') + t;
}
function fmtDist(m){ return m == null ? '' : (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`); }
const diasDe = f => (f && Array.isArray(f.dias_semana) && f.dias_semana.length) ? f.dias_semana.map(Number) : [1, 2, 3, 4, 5];
const feriadoDe = d => PF.feriados[chaveDia(d)] || null;
/* feriados da semana que caem em dia de trabalho do funcionário */
function feriadosNaSemana(f, ini){
  const dias = diasDe(f), out = [];
  for(let i = 0; i < 7; i++){ const d = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + i); const n = feriadoDe(d); if(n && dias.includes(d.getDay())) out.push({ d, n }); }
  return out;
}
/* minutos de um dia da escala: o que estiver cadastrado para aquele dia, senão a média da semana */
function minutosDoDia(f, dia){
  const hd = f && f.horas_dia;
  if(hd && hd[dia] != null) return +hd[dia];
  return (+f.horas_semana || 0) * 60 / diasDe(f).length;
}
/* carga da semana em minutos: horas por semana menos as horas de cada dia de trabalho que for feriado */
function cargaSemana(f, ini){
  const carga = (+f.horas_semana || 0) * 60;
  return Math.max(0, carga - feriadosNaSemana(f, ini).reduce((t, x) => t + minutosDoDia(f, x.d.getDay()), 0));
}
const hDur = min => { const m = Math.round(min); return `${z(Math.floor(m / 60))}:${z(m % 60)}`; };
/* minutos trabalhados em feriados no intervalo */
function minutosFeriado(marcs, de, ate){
  let t = 0;
  for(let d = new Date(de); d < ate; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)){
    if(feriadoDe(d)) t += minutosEntre(marcs, d, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1));
  }
  return t;
}
const textoFeriados = fs => fs.length ? `<div class="pf-muted" style="margin-top:4px">Feriado: ${fs.map(x => `${esc(x.n)} (${DIA_CURTO[x.d.getDay()]} ${z(x.d.getDate())}/${z(x.d.getMonth() + 1)})`).join(', ')}</div>` : '';
function inicioContagem(f){
  const c = new Date((f && f.criado_em) || Date.now());
  const s = inicioSemana(c);
  return s.getTime() === new Date(c.getFullYear(), c.getMonth(), c.getDate()).getTime() ? s : new Date(s.getTime() + 7 * 864e5);
}
function inicioSemana(d){ const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; }

/* entrada ainda "aberta": é de hoje ou de menos de 8 horas atrás (quem vira a noite).
   Entrada de um dia anterior sem saída conta como esquecida e não soma horas. */
function aindaAberta(ts){
  const d = new Date(ts), h = new Date();
  return (d.getFullYear() === h.getFullYear() && d.getMonth() === h.getMonth() && d.getDate() === h.getDate()) || (h - d) < 8 * 36e5;
}
/* ---------- conta das horas: entrada + próxima saída (até 16h depois) ---------- */
function pares(marcs){
  const ord = marcs.slice().sort((a, b) => new Date(a.ts) - new Date(b.ts));
  const out = []; let aberto = null;
  ord.forEach(m => {
    if(m.tipo === 'entrada'){
      if(aberto) out.push({ ini: aberto, fim: null });
      aberto = m;
    } else if(aberto && (new Date(m.ts) - new Date(aberto.ts)) <= 16 * 36e5){
      out.push({ ini: aberto, fim: m }); aberto = null;
    }
  });
  if(aberto) out.push({ ini: aberto, fim: null });
  return out;
}
function minutosEntre(marcs, de, ate){
  let t = 0; const agora = Date.now();
  pares(marcs).forEach(p => {
    const a = new Date(p.ini.ts);
    if(a < de || a >= ate) return;
    if(p.fim) t += (new Date(p.fim.ts) - a) / 6e4;
    else if(aindaAberta(p.ini.ts)) t += (agora - a) / 6e4;  // ainda trabalhando
  });
  return t;
}
function situacao(marcs){
  const ult = marcs.slice().sort((a, b) => new Date(b.ts) - new Date(a.ts))[0];
  if(ult && ult.tipo === 'entrada' && aindaAberta(ult.ts)) return { trabalhando: true, desde: ult.ts };
  return { trabalhando: false, ult };
}

/* ---------- localização do celular ---------- */
function pegarLocal(){
  return new Promise(ok => {
    if(!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(
      p => { PF.local = { lat: p.coords.latitude, lng: p.coords.longitude, prec: p.coords.accuracy }; ok(PF.local); },
      () => ok(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}

/* ---------- estilos ---------- */
function estilo(){
  if($('pf-estilo')) return;
  const s = document.createElement('style'); s.id = 'pf-estilo';
  s.textContent = `
  .pf-topo{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:14px;}
  .pf-topo h2{margin:0;font-size:30px;font-family:var(--display,inherit);font-weight:800;color:var(--accent);letter-spacing:-.02em;line-height:1;}
  .pf-sub{color:var(--muted);font-size:14px;margin-top:6px;}
  .pf-bater{background:var(--accent);color:#fff;border-radius:18px;padding:20px 18px;text-align:center;margin-bottom:16px;}
  .pf-bater .st{font-size:15px;color:#E4EAF3;margin-bottom:4px;}
  .pf-bater .hora{font-size:40px;font-weight:800;line-height:1.1;margin-bottom:12px;font-family:var(--display,inherit);}
  .pf-bater button.grande{width:100%;max-width:420px;min-height:58px;border:0;border-radius:14px;font:inherit;font-size:18px;font-weight:700;cursor:pointer;background:var(--dourado,#E2A33B);color:#1A2433;}
  .pf-bater button.grande.sair{background:#fff;color:var(--accent);}
  .pf-bater .info{font-size:13px;color:#C9D4E3;margin-top:10px;}
  .pf-abas{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;}
  .pf-abas button{border:1px solid var(--border);background:var(--panel);border-radius:10px;padding:10px 14px;font:inherit;font-size:14px;cursor:pointer;min-height:42px;color:var(--text);}
  .pf-abas button.on{background:var(--accent);color:#fff;border-color:var(--accent);font-weight:700;}
  .pf-num{background:var(--dourado,#E2A33B);color:#1A2433;border-radius:999px;font-size:12px;font-weight:700;padding:1px 7px;margin-left:5px;}
  .pf-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px;}
  .pf-stat{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:14px 16px;}
  .pf-stat .r{font-size:13px;color:var(--muted);} .pf-stat .v{font-weight:800;font-size:26px;line-height:1.15;font-family:var(--display,inherit);}
  .pf-item{padding:12px 14px;margin:0 -14px;border-radius:12px;border-top:1px solid var(--border-soft,var(--border));display:flex;gap:10px;align-items:center;flex-wrap:wrap;}
  .pf-item:first-child{border-top:0;}
  .pf-item .q{flex:1;min-width:180px;}
  .pf-item.clica{cursor:pointer;}
  .pf-tag{font-size:12px;border-radius:999px;padding:3px 10px;white-space:nowrap;}
  .pf-ok{background:#e3f4ea;color:#166534;} .pf-am{background:#FDF6E9;color:#92400e;} .pf-red{background:#fde8e8;color:#991b1b;} .pf-cinza{background:var(--panel2,#eef1f5);color:var(--muted);}
  .pf-pos{color:#15803d;font-weight:700;} .pf-neg{color:#b91c1c;font-weight:700;} .pf-zero{color:var(--muted);}
  .pf-muted{color:var(--muted);font-size:13px;}
  .pf-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;}
  .pf-grade2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start;}
  .pf-passos{margin:0;padding-left:20px;line-height:1.55;font-size:14.5px;} .pf-passos li{margin-bottom:8px;}
  .pf-copia{display:flex;gap:6px;align-items:center;margin:6px 0 10px;} .pf-copia code{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--panel2,#eef1f5);border-radius:8px;padding:8px 10px;font-size:12.5px;}
  .pf-modal-fundo{position:fixed;inset:0;background:rgba(15,25,40,.55);z-index:400;display:flex;align-items:center;justify-content:center;padding:18px;}
  .pf-modal{background:var(--panel);border-radius:18px;padding:22px 20px;max-width:460px;width:100%;box-shadow:0 12px 40px rgba(0,0,0,.25);max-height:90vh;overflow:auto;}
  .pf-modal h3{margin:0 0 10px;font-size:20px;color:var(--accent);} .pf-modal p{margin:0 0 14px;font-size:15px;line-height:1.45;}
  .pf-modal .pf-acoes button{flex:1;min-height:46px;}
  @media (hover:hover) and (pointer:fine){
    .pf-abas button,.pf-stat,.pf-item.clica,.pf-bater button.grande,#paginaPontoFunc .btn{transition:transform .28s cubic-bezier(.2,.8,.2,1), box-shadow .28s cubic-bezier(.2,.8,.2,1), background-color .16s ease;}
    .pf-abas button:hover,.pf-stat:hover,.pf-bater button.grande:hover,#paginaPontoFunc .btn:hover{transform:scale(var(--flutua,1.035));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16);}
    .pf-item.clica:hover{transform:translateY(-2px) scale(var(--flutua,1.006));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16);background:var(--panel);border-top-color:transparent;position:relative;z-index:1;}
  }
  @media (max-width:700px){ .pf-topo h2{font-size:26px;} .pf-bater .hora{font-size:34px;} }`;
  document.head.appendChild(s);
}
document.addEventListener('mouseover', e => {
  const el = e.target && e.target.closest ? e.target.closest('#paginaPontoFunc .pf-abas button,#paginaPontoFunc .pf-stat,#paginaPontoFunc .pf-item.clica,#paginaPontoFunc .pf-bater button.grande,#paginaPontoFunc .btn') : null;
  if(!el || el.dataset.flutuaW == el.offsetWidth) return;
  const w = el.offsetWidth || 1, h = el.offsetHeight || 1;
  el.style.setProperty('--flutua', Math.min(1.035, 1 + 16 / Math.max(w, h)).toFixed(4));
  el.dataset.flutuaW = w;
}, { passive: true });

/* ---------- janelas ---------- */
function perguntar(titulo, texto, sim, nao){
  return new Promise(ok => {
    const f = document.createElement('div'); f.className = 'pf-modal-fundo';
    f.innerHTML = `<div class="pf-modal" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>
      <div class="pf-acoes"><button class="btn" data-r="0">${esc(nao || 'Cancelar')}</button><button class="btn primary" data-r="1">${esc(sim || 'Confirmar')}</button></div></div>`;
    f.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if(b || e.target === f){ f.remove(); ok(!!(b && b.dataset.r === '1')); } });
    document.body.appendChild(f);
  });
}
function formulario(titulo, html, aoSalvar, rotulo){
  const f = document.createElement('div'); f.className = 'pf-modal-fundo';
  f.innerHTML = `<div class="pf-modal" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3><form>${html}
    <div class="pf-acoes"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn primary">${esc(rotulo || 'Salvar')}</button></div></form></div>`;
  const form = f.querySelector('form');
  f.querySelector('[data-fechar]').onclick = () => f.remove();
  form.onsubmit = async e => {
    e.preventDefault();
    const b = form.querySelector('[type=submit]'); b.disabled = true;
    try{ const r = await aoSalvar(new FormData(form), form); if(r !== false) f.remove(); }
    catch(err){ toast(err.message, 'err'); }
    finally{ b.disabled = false; }
  };
  document.body.appendChild(f);
  const p = form.querySelector('input,select,textarea'); if(p) p.focus();
}

/* =====================================================================
   ENTRADA: aba no menu + bater sozinho ao abrir o app
===================================================================== */
async function conferirFunc(){
  if(PF.funcId !== undefined) return PF.funcId;
  try{ PF.funcId = await rpc('pf_vincular'); }catch(e){ PF.funcId = null; }
  return PF.funcId;
}

/* reorganiza o menu lateral e deixa a conta (e-mail e sair) sempre no fim */
function reagruparMenu(){
  try{ if(document.querySelector('#abasTopo .grupo-titulo')) agruparMenuLateral(); }catch(e){}
  try{ const a = $('abasTopo'), c = a && a.querySelector('.conta-lateral'); if(c) a.appendChild(c); }catch(e){}
  try{ montarNavCelular(); }catch(e){}
}
window.pfMontarAba = function(abas){
  PF.admin = !!(perfil && perfil.acesso_ponto_func);
  const por = (chave, rot, tit, vista) => {
    if(document.querySelector(`#abasTopo button[data-culto="${chave}"]`)) return;
    const b = document.createElement('button');
    b.textContent = rot;
    b.title = tit;
    b.onclick = () => abrirPontoFunc(vista);
    b.dataset.culto = chave;
    (abas || $('abasTopo')).appendChild(b);
  };
  if(PF.admin){
    por('pontoAdm', 'Ponto adm', 'Ponto dos funcionários: administração', 'adm');
    reagruparMenu();
  }
  conferirFunc().then(id => {
    if(!id) return;
    por('pontoFunc', 'Ponto', 'Meu ponto', 'eu');
    // o "Ponto" do dia a dia vem antes do "Ponto adm" no menu
    const a = document.querySelector('#abasTopo button[data-culto="pontoAdm"]'), b = document.querySelector('#abasTopo button[data-culto="pontoFunc"]');
    if(a && b) a.parentNode.insertBefore(b, a);
    reagruparMenu();
  });
};

async function abrirPontoFunc(vista){
  estilo();
  PF.admin = !!(perfil && perfil.acesso_ponto_func);
  await conferirFunc();
  PF.vista = vista === 'adm' || (vista !== 'eu' && !PF.funcId) ? 'adm' : 'eu';
  if(PF.vista === 'adm' && !PF.admin) PF.vista = 'eu';
  const chave = PF.vista === 'adm' ? 'pontoAdm' : 'pontoFunc';
  cultoAtual = chave;
  marcarAba(chave);
  mostrarPagina('pontoFunc');
  const el = $('paginaPontoFunc');
  el.innerHTML = '';
  if(!PF.admin && !PF.funcId){ el.innerHTML = '<div class="card"><div class="vazio">Você ainda não tem acesso ao ponto. Peça para a administração cadastrar o seu e-mail.</div></div>'; return; }
  if(!PF.mes){ const h = new Date(); PF.mes = new Date(h.getFullYear(), h.getMonth(), 1); }
  if(!el.innerHTML.trim()) el.innerHTML = '<div class="card"><div class="vazio">Carregando...</div></div>';
  await carregar();
  if(PF.funcId && PF.vista === 'eu') pegarLocal().then(() => { if(cultoAtual === 'pontoFunc') desenhar(); });
  clearInterval(PF.timer);
  PF.timer = setInterval(() => { if((cultoAtual === 'pontoFunc' || cultoAtual === 'pontoAdm') && document.visibilityState === 'visible' && !document.querySelector('.pf-modal-fundo')) carregar(); }, 60e3);
}
window.abrirPontoFunc = abrirPontoFunc;
window.pfSair = function(){ clearInterval(PF.timer); };

/* ---------- dados ---------- */
async function carregar(){
  const el = $('paginaPontoFunc');
  try{
    const desde = new Date(PF.mes.getFullYear(), PF.mes.getMonth(), 1); desde.setDate(desde.getDate() - 7);
    const ate = new Date(PF.mes.getFullYear(), PF.mes.getMonth() + 1, 8);
    const hoje = new Date(); const semIni = inicioSemana(hoje); semIni.setDate(semIni.getDate() - 7);
    const tarefas = [];
    if(PF.funcId && PF.vista === 'eu'){
      tarefas.push(api(`pf_funcionarios?select=*&id=eq.${PF.funcId}`).then(r => PF.eu = r && r[0]));
      tarefas.push(api(`pf_marcacoes?select=*&func_id=eq.${PF.funcId}&ts=gte.${semIni.toISOString()}&order=ts`).then(r => PF.minhas = r || []));
      tarefas.push(api(`pf_pedidos?select=*&func_id=eq.${PF.funcId}&order=criado_em.desc&limit=20`).then(r => PF.meusPedidos = r || []));
    }
    if(PF.admin && PF.vista === 'adm'){
      const ini = new Date(Math.min(desde, semIni));
      tarefas.push(api('pf_config?select=*&id=eq.1').then(r => PF.config = (r && r[0]) || {}));
      tarefas.push(api('pf_funcionarios?select=*&order=nome').then(r => PF.funcs = r || []));
      tarefas.push(api(`pf_marcacoes?select=*&ts=gte.${ini.toISOString()}&ts=lt.${new Date(Math.max(ate, Date.now() + 864e5)).toISOString()}&order=ts`).then(r => PF.marcs = r || []));
      tarefas.push(api('pf_pedidos?select=*&order=criado_em.desc&limit=100').then(r => PF.pedidos = r || []));
    }
    if(!PF.feriadosOk){ PF.feriadosOk = true; try{ await rpc('pf_feriados_garantir'); }catch(e){} }
    tarefas.push(api('pf_feriados?select=*&order=dia').then(r => { PF.feriados = {}; PF.listaFeriados = r || []; (r || []).forEach(x => PF.feriados[x.dia] = x.nome); }).catch(() => {}));
    await Promise.all(tarefas);
    desenhar();
  }catch(e){ el.innerHTML = `<div class="card"><div class="aviso erro">${esc(e.message)}</div></div>`; }
}

/* =====================================================================
   DESENHO
===================================================================== */
function desenhar(){
  const el = $('paginaPontoFunc');
  const adm = PF.vista === 'adm';
  let html = `<div class="pf-topo"><div><h2>${adm ? 'Ponto adm' : 'Ponto'}</h2><div class="pf-sub">${adm ? 'Administração do ponto dos funcionários' : esc((PF.eu && PF.eu.nome) || 'Meu ponto')}</div></div></div>`;
  if(!adm && PF.eu) html += htmlMeuPonto();
  if(adm) html += htmlAdmin();
  el.innerHTML = html;
  ligar(el);
}

/* ---------- funcionário ---------- */
function htmlMeuPonto(){
  const s = situacao(PF.minhas);
  const hoje = new Date(); const h0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const minHoje = minutosEntre(PF.minhas, h0, new Date(h0.getTime() + 864e5));
  const semIni = inicioSemana(hoje);
  const minSem = minutosEntre(PF.minhas, semIni, new Date(semIni.getTime() + 7 * 864e5));
  const carga = cargaSemana(PF.eu, semIni);
  const ferHoje = feriadoDe(h0);
  const deHoje = PF.minhas.filter(m => new Date(m.ts) >= h0);
  let info = 'Procurando sua localização...';
  if(PF.local === null) info = 'Sem localização: ative a localização do navegador para o app saber se você está na igreja.';
  const pend = PF.meusPedidos.filter(p => p.status === 'pendente').length;
  return `<div class="pf-grade2"><div>
    <div class="pf-bater">
      <div class="st">${s.trabalhando ? `Trabalhando desde ${hhmm(s.desde)}` : 'Fora do expediente'}${ferHoje ? ` · hoje é feriado (${esc(ferHoje)})` : ''}</div>
      <div class="hora" id="pfRelogio">${hhmm(new Date().toISOString())}</div>
      <button class="grande ${s.trabalhando ? 'sair' : ''}" data-a="bater">${s.trabalhando ? 'Bater saída' : 'Bater entrada'}</button>
      <div class="info" id="pfInfo">${esc(PF.local ? 'Localização encontrada.' : info)}</div>
    </div>
    <div class="pf-stats">
      <div class="pf-stat"><div class="r">Hoje</div><div class="v">${fmtH(minHoje)}</div></div>
      <div class="pf-stat"><div class="r">Esta semana</div><div class="v">${fmtH(minSem)}</div><div class="r">de ${fmtH(carga)}</div></div>
    </div>
    <div class="card"><h3 style="margin:0 0 6px">Marcações de hoje</h3>
      ${deHoje.length ? deHoje.map(m => itemMarc(m, false)).join('') : '<p class="pf-muted" style="margin:4px 0">Nenhuma marcação hoje.</p>'}
      <div class="pf-acoes"><button class="btn" data-a="pedir">Esqueci de bater</button>${pend ? `<span class="pf-tag pf-am">${pend} pedido${pend > 1 ? 's' : ''} aguardando</span>` : ''}</div>
    </div>
  </div><div>
    ${htmlSemanas(PF.minhas, PF.eu, inicioContagem(PF.eu))}
    ${htmlIphone()}
  </div></div>`;
}
function itemMarc(m, podeApagar){
  const tag = m.fora ? `<span class="pf-tag pf-am">fora da igreja${m.distancia_m != null ? ' · ' + fmtDist(m.distancia_m) : ''}</span>` : '';
  return `<div class="pf-item"><div class="q"><b>${m.tipo === 'entrada' ? 'Entrada' : 'Saída'}</b> às <b>${hhmm(m.ts)}</b>
    <div class="pf-muted">${esc(ORIGEM[m.origem] || m.origem)}${m.obs ? ' · ' + esc(m.obs) : ''}</div></div>${tag}
    ${podeApagar ? `<button class="btn small" data-a="apagar" data-id="${esc(m.id)}" title="Apagar marcação">Apagar</button>` : ''}</div>`;
}
function htmlSemanas(marcs, f, desde){
  const hoje = new Date(); const s0 = inicioSemana(hoje);
  const linhas = [0, 1].map(k => {
    const ini = new Date(s0.getTime() - k * 7 * 864e5); const fim = new Date(ini.getTime() + 7 * 864e5);
    const dias = [];
    for(let d = new Date(ini); d < fim && d <= hoje; d.setDate(d.getDate() + 1)){
      const a = new Date(d); const b = new Date(a.getTime() + 864e5);
      const min = minutosEntre(marcs, a, b);
      if(min > 0) dias.push(`<div class="pf-item"><div class="q">${SEMANA[a.getDay()]}, ${z(a.getDate())}/${z(a.getMonth() + 1)}</div>${feriadoDe(a) ? '<span class="pf-tag pf-am">feriado trabalhado</span>' : ''}<b>${fmtH(min)}</b></div>`);
    }
    const tot = minutosEntre(marcs, ini, fim);
    const carga = cargaSemana(f, ini);
    const saldo = k === 0 || ini < desde ? null : tot - carga;
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;flex-wrap:wrap">
      <h3 style="margin:0">${k === 0 ? 'Esta semana' : 'Semana passada'}</h3>
      <span>${fmtH(tot)} de ${fmtH(carga)}${ini < desde ? ' · <span class="pf-tag pf-cinza">antes do início do controle</span>' : ''}${saldo != null ? ` · <span class="${saldo < -0.5 ? 'pf-neg' : saldo > 0.5 ? 'pf-pos' : 'pf-zero'}">${fmtH(saldo, true)}</span>` : ''}</span></div>
      ${textoFeriados(feriadosNaSemana(f, ini))}
      ${dias.join('') || '<p class="pf-muted" style="margin:6px 0 0">Sem horas registradas.</p>'}</div>`;
  });
  return linhas.join('');
}
function htmlIphone(){
  const url = `${SUPABASE_URL}/rest/v1/rpc/pf_atalho`;
  const copia = (rot, val) => `<div class="pf-muted">${rot}</div><div class="pf-copia"><code>${esc(val)}</code><button class="btn small" data-a="copiar" data-v="${esc(val)}">Copiar</button></div>`;
  return `<details class="card"><summary style="cursor:pointer;font-weight:700;font-size:16px">Bater a entrada sozinho ao chegar (iPhone)</summary>
    <p class="pf-muted" style="margin-top:10px">Configure uma vez no app <b>Atalhos</b> do iPhone. Depois, a entrada bate sozinha quando você chega à igreja, sem abrir nada. A saída é sempre pelo botão <b>Bater saída</b> aqui no app, porque às vezes a gente sai da igreja para outro lugar do campus e continua trabalhando.</p>
    ${copia('1. Endereço', url)}${copia('2. Chave do app (apikey)', SUPABASE_KEY)}${copia('3. Seu código pessoal (não compartilhe)', PF.eu.token_atalho || '')}
    <ol class="pf-passos">
      <li>Abra o app <b>Atalhos</b> → aba <b>Automação</b> → <b>+</b> (Nova automação).</li>
      <li>Em <b>Localização</b>, escolha <b>Ao Chegar</b>. Em <b>Local</b>, procure e escolha a igreja. Marque <b>Executar Imediatamente</b> e toque em <b>Avançar</b>.</li>
      <li>Toque em <b>Nova automação em branco</b> → <b>Adicionar ação</b> → procure <b>Obter conteúdo do URL</b>.</li>
      <li>Toque em <b>URL</b> e cole o <b>Endereço</b> (item 1).</li>
      <li>Toque na setinha <b>›</b> da ação: em <b>Método</b> escolha <b>POST</b>.</li>
      <li>Em <b>Cabeçalhos</b>, toque em <b>Adicionar novo cabeçalho</b>: na Chave escreva <b>apikey</b> e no Texto cole a <b>Chave do app</b> (item 2).</li>
      <li>Em <b>Corpo da solicitação</b> deixe <b>JSON</b> e adicione dois campos de <b>Texto</b>: <b>p_token</b> com o seu <b>código pessoal</b> (item 3), e <b>p_evento</b> com a palavra <b>chegada</b>.</li>
      <li>Toque em <b>OK</b>. Pronto.</li>
    </ol>
    <p class="pf-muted">Se o seu código vazar, gere outro e troque no atalho.</p>
    <div class="pf-acoes"><button class="btn" data-a="novoCodigo">Gerar novo código</button></div>
  </details>`;
}

/* ---------- administração ---------- */
function htmlAdmin(){
  const pend = PF.pedidos.filter(p => p.status === 'pendente').length;
  const abas = [['agora', 'Agora'], ['mes', 'Mês'], ['ajustes', 'Ajustes', pend], ['funcs', 'Funcionários'], ['feriados', 'Feriados'], ['local', 'Local da igreja']];
  let corpo = '';
  if(PF.ficha) corpo = htmlFicha();
  else if(PF.aba === 'agora') corpo = htmlAgora();
  else if(PF.aba === 'mes') corpo = htmlMes();
  else if(PF.aba === 'ajustes') corpo = htmlAjustes();
  else if(PF.aba === 'funcs') corpo = htmlFuncs();
  else if(PF.aba === 'feriados') corpo = htmlFeriados();
  else corpo = htmlLocal();
  const aviso = !PF.config || PF.config.lat == null ? `<div class="aviso" style="margin-bottom:12px">Falta marcar o local da igreja. Sem ele, o app não sabe se quem bateu pelo botão estava na igreja. Abra <b>Local da igreja</b> estando dentro da igreja.</div>` : '';
  return `<div>${aviso}
    <div class="pf-abas">${abas.map(([k, r, n]) => `<button data-aba="${k}" class="${!PF.ficha && PF.aba === k ? 'on' : ''}">${r}${n ? `<span class="pf-num">${n}</span>` : ''}</button>`).join('')}</div>
    ${corpo}</div>`;
}
const ativos = () => PF.funcs.filter(f => f.ativo);
const marcsDe = id => PF.marcs.filter(m => m.func_id === id);
const nomeFunc = id => (PF.funcs.find(f => f.id === id) || {}).nome || '—';

function htmlAgora(){
  const fs = ativos();
  if(!fs.length) return `<div class="card"><div class="vazio">Nenhum funcionário cadastrado ainda. Cadastre em <b>Funcionários</b>.</div></div>`;
  const h0 = new Date(); h0.setHours(0, 0, 0, 0);
  return `<div class="card">${fs.map(f => {
    const ms = marcsDe(f.id); const s = situacao(ms);
    const hoje = minutosEntre(ms, h0, new Date(h0.getTime() + 864e5));
    let tag;
    if(s.trabalhando) tag = `<span class="pf-tag pf-ok">Trabalhando desde ${hhmm(s.desde)}</span>`;
    else if(s.ult && new Date(s.ult.ts) >= h0) tag = `<span class="pf-tag pf-cinza">Saiu às ${hhmm(s.ult.ts)}</span>`;
    else tag = `<span class="pf-tag pf-cinza">Não entrou hoje</span>`;
    return `<div class="pf-item clica" data-ficha="${esc(f.id)}"><div class="q"><b>${esc(f.nome)}</b><div class="pf-muted">${esc(f.cargo || '')}${f.cargo ? ' · ' : ''}hoje ${fmtH(hoje)}</div></div>${tag}</div>`;
  }).join('')}</div>`;
}
function semanasDoMes(mes){
  const out = []; let s = inicioSemana(mes);
  const fimMes = new Date(mes.getFullYear(), mes.getMonth() + 1, 1);
  while(s < fimMes){ out.push(new Date(s)); s = new Date(s.getTime() + 7 * 864e5); }
  return out.filter(x => x >= mes || new Date(x.getTime() + 7 * 864e5) > mes);
}
function resumoMes(f){
  const ms = marcsDe(f.id); const carga = (+f.horas_semana || 0) * 60;
  const ini = PF.mes, fim = new Date(PF.mes.getFullYear(), PF.mes.getMonth() + 1, 1);
  const total = minutosEntre(ms, ini, fim);
  let saldo = 0; const agora = new Date(); const desde = inicioContagem(f);
  const semanas = semanasDoMes(PF.mes).map(s => {
    const e = new Date(s.getTime() + 7 * 864e5); const t = minutosEntre(ms, s, e);
    const fechada = e <= agora, conta = s >= desde, cs = cargaSemana(f, s);
    if(fechada && conta && s >= PF.mes) saldo += t - cs;
    return { s, t, fechada, conta, carga: cs, fer: feriadosNaSemana(f, s), saldo: fechada && conta ? t - cs : null };
  });
  const foras = ms.filter(m => m.fora && new Date(m.ts) >= ini && new Date(m.ts) < fim).length;
  const emFeriado = minutosFeriado(ms, ini, fim);
  return { total, saldo, semanas, carga, foras, emFeriado };
}
function htmlMes(){
  const fs = ativos();
  const nav = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><button class="btn icon" data-a="mes" data-d="-1" title="Mês anterior">‹</button>
    <b style="font-size:18px;min-width:150px;text-align:center">${MESES[PF.mes.getMonth()]} de ${PF.mes.getFullYear()}</b><button class="btn icon" data-a="mes" data-d="1" title="Próximo mês">›</button></div>`;
  if(!fs.length) return nav + `<div class="card"><div class="vazio">Nenhum funcionário cadastrado.</div></div>`;
  return nav + `<div class="card">${fs.map(f => {
    const r = resumoMes(f);
    return `<div class="pf-item clica" data-ficha="${esc(f.id)}"><div class="q"><b>${esc(f.nome)}</b><div class="pf-muted">${fmtH(r.total)} trabalhadas · carga ${fmtH(r.carga)} por semana${r.foras ? ` · ${r.foras} marcação${r.foras > 1 ? 'ões' : ''} fora da igreja` : ''}${r.emFeriado > 0.5 ? ` · <span class="pf-tag pf-am">${fmtH(r.emFeriado)} em feriado</span>` : ''}</div></div>
      <span class="${r.saldo < -0.5 ? 'pf-neg' : r.saldo > 0.5 ? 'pf-pos' : 'pf-zero'}">${fmtH(r.saldo, true)}</span></div>`;
  }).join('')}<p class="pf-muted" style="margin:10px 0 0">O saldo soma só as semanas já fechadas que começam neste mês (segunda a domingo). A semana em que a pessoa foi cadastrada não conta: o saldo começa na segunda-feira seguinte. Feriado num dia de trabalho da pessoa tira um dia da carga da semana. Horas feitas em feriado aparecem destacadas, para decidir entre folga ou pagamento em dobro.</p></div>`;
}
function htmlFicha(){
  const f = PF.funcs.find(x => x.id === PF.ficha); if(!f){ PF.ficha = null; return ''; }
  const r = resumoMes(f);
  const ms = marcsDe(f.id).filter(m => new Date(m.ts) >= PF.mes && new Date(m.ts) < new Date(PF.mes.getFullYear(), PF.mes.getMonth() + 1, 1));
  const porDia = {};
  ms.forEach(m => { const k = chaveDia(new Date(m.ts)); (porDia[k] = porDia[k] || []).push(m); });
  const dias = Object.keys(porDia).sort().reverse().map(k => {
    const [y, mo, d] = k.split('-').map(Number); const a = new Date(y, mo - 1, d);
    const min = minutosEntre(marcsDe(f.id), a, new Date(a.getTime() + 864e5));
    return `<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h3 style="margin:0">${SEMANA[a.getDay()]}, ${z(d)}/${z(mo)}${feriadoDe(a) ? ` <span class="pf-tag pf-am">feriado: ${esc(feriadoDe(a))}</span>` : ''}</h3><b>${fmtH(min)}</b></div>${porDia[k].map(m => itemMarc(m, true)).join('')}</div>`;
  }).join('');
  return `<div class="pf-acoes" style="margin:0 0 12px"><button class="btn" data-a="voltar">‹ Voltar</button><button class="btn primary" data-a="novaMarc">+ Marcação</button>
      <button class="btn icon" data-a="mes" data-d="-1" title="Mês anterior">‹</button><b style="align-self:center">${MESES[PF.mes.getMonth()]} de ${PF.mes.getFullYear()}</b><button class="btn icon" data-a="mes" data-d="1" title="Próximo mês">›</button></div>
    <h3 style="margin:0 0 10px;font-size:22px">${esc(f.nome)}</h3>
    <div class="pf-stats"><div class="pf-stat"><div class="r">Trabalhadas no mês</div><div class="v">${fmtH(r.total)}</div></div>
      <div class="pf-stat"><div class="r">Saldo (semanas fechadas)</div><div class="v ${r.saldo < -0.5 ? 'pf-neg' : r.saldo > 0.5 ? 'pf-pos' : ''}">${fmtH(r.saldo, true)}</div></div>
      ${r.emFeriado > 0.5 ? `<div class="pf-stat"><div class="r">Trabalhadas em feriado</div><div class="v">${fmtH(r.emFeriado)}</div><div class="r">folga ou pagamento em dobro</div></div>` : ''}</div>
    <div class="card"><h3 style="margin:0 0 6px">Semanas</h3>${r.semanas.map(s => `<div class="pf-item"><div class="q">Semana de ${z(s.s.getDate())}/${z(s.s.getMonth() + 1)}${textoFeriados(s.fer)}</div>${fmtH(s.t)} de ${fmtH(s.carga)}
      ${s.saldo != null ? `<span class="${s.saldo < -0.5 ? 'pf-neg' : s.saldo > 0.5 ? 'pf-pos' : 'pf-zero'}">${fmtH(s.saldo, true)}</span>` : (s.conta ? '<span class="pf-tag pf-cinza">em andamento</span>' : '<span class="pf-tag pf-cinza">antes do início do controle</span>')}</div>`).join('')}</div>
    ${dias || '<div class="card"><div class="vazio">Nenhuma marcação neste mês.</div></div>'}`;
}
function htmlAjustes(){
  const ps = PF.pedidos;
  if(!ps.length) return `<div class="card"><div class="vazio">Nenhum pedido de ajuste.</div></div>`;
  return `<div class="card">${ps.map(p => {
    const [y, m, d] = p.dia.split('-');
    const st = p.status === 'pendente' ? '' : `<span class="pf-tag ${p.status === 'aprovado' ? 'pf-ok' : 'pf-red'}">${p.status}</span>`;
    return `<div class="pf-item"><div class="q"><b>${esc(nomeFunc(p.func_id))}</b>: ${p.tipo === 'entrada' ? 'entrada' : 'saída'} em ${d}/${m}/${y} às ${String(p.horario).slice(0, 5)}
      <div class="pf-muted">${esc(p.motivo || 'sem motivo')}</div></div>${st}
      ${p.status === 'pendente' ? `<button class="btn small" data-a="recusar" data-id="${esc(p.id)}">Recusar</button><button class="btn small primary" data-a="aprovar" data-id="${esc(p.id)}">Aprovar</button>` : ''}</div>`;
  }).join('')}</div>`;
}
function htmlFuncs(){
  return `<div class="pf-acoes" style="margin:0 0 12px"><button class="btn primary" data-a="novoFunc">+ Cadastrar funcionário</button></div>
    <div class="card">${PF.funcs.length ? PF.funcs.map(f => `<div class="pf-item clica" data-editar="${esc(f.id)}"><div class="q"><b>${esc(f.nome)}</b>
      <div class="pf-muted">${esc(f.email || 'sem e-mail')} · ${+f.horas_semana}h por semana · ${diasDe(f).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DIA_CURTO[d]).join(', ')}${f.cargo ? ' · ' + esc(f.cargo) : ''}</div></div>
      ${!f.ativo ? '<span class="pf-tag pf-cinza">inativo</span>' : f.user_id ? '<span class="pf-tag pf-ok">login ligado</span>' : '<span class="pf-tag pf-am">ainda não entrou no app</span>'}</div>`).join('')
      : '<div class="vazio">Nenhum funcionário cadastrado.</div>'}
    <p class="pf-muted" style="margin:10px 0 0">O funcionário entra no app com o mesmo e-mail cadastrado aqui. Na primeira vez, o login se liga sozinho ao cadastro.</p></div>`;
}
function htmlFeriados(){
  const hoje = chaveDia(new Date());
  const lista = (PF.listaFeriados || []).filter(x => x.dia >= hoje.slice(0, 4) + '-01-01');
  return `<div class="pf-acoes" style="margin:0 0 12px"><button class="btn primary" data-a="novoFeriado">+ Feriado</button></div>
    <div class="card"><p class="pf-muted" style="margin:0 0 8px">Os nacionais e o de São Paulo (9 de julho) entram sozinhos, deste ano e do próximo. Inclua aqui os feriados de Engenheiro Coelho e os dias em que a igreja der folga.</p>
    ${lista.length ? lista.map(x => { const [y, m, d] = x.dia.split('-').map(Number); const dt = new Date(y, m - 1, d);
      return `<div class="pf-item"><div class="q"><b>${z(d)}/${z(m)}/${y}</b> · ${DIA_CURTO[dt.getDay()]}<div class="pf-muted">${esc(x.nome)}</div></div>${x.dia < hoje ? '<span class="pf-tag pf-cinza">passou</span>' : ''}<button class="btn small" data-a="apagarFeriado" data-dia="${esc(x.dia)}">Tirar</button></div>`; }).join('')
      : '<div class="vazio">Nenhum feriado cadastrado.</div>'}</div>`;
}
function htmlLocal(){
  const c = PF.config || {};
  const tem = c.lat != null;
  return `<div class="card"><h3 style="margin:0 0 6px">Local da igreja</h3>
    <p class="pf-muted" style="margin:0 0 10px">Quem bate pelo botão fora deste círculo recebe um aviso, e a marcação fica como "fora da igreja". A entrada automática usa o local escolhido no próprio iPhone. A saída é sempre pelo botão.</p>
    ${tem ? `<p style="margin:0 0 6px">Marcado em <a href="https://www.google.com/maps?q=${c.lat},${c.lng}" target="_blank" rel="noopener">ver no mapa</a> · raio de <b>${c.raio_m} m</b></p>` : '<p><b>Ainda não marcado.</b></p>'}
    <div class="pf-acoes"><button class="btn primary" data-a="marcarLocal">Usar minha localização agora (estou na igreja)</button><button class="btn" data-a="raio">Mudar o raio</button></div></div>`;
}

/* =====================================================================
   AÇÕES
===================================================================== */
function ligar(el){
  el.querySelectorAll('[data-aba]').forEach(b => b.onclick = () => { PF.aba = b.dataset.aba; PF.ficha = null; desenhar(); });
  el.querySelectorAll('[data-ficha]').forEach(b => b.onclick = () => { PF.ficha = b.dataset.ficha; desenhar(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  el.querySelectorAll('[data-editar]').forEach(b => b.onclick = () => editarFunc(PF.funcs.find(f => f.id === b.dataset.editar)));
  el.querySelectorAll('[data-a]').forEach(b => b.onclick = e => { e.stopPropagation(); acao(b.dataset.a, b); });
}
async function acao(a, b){
  try{
    if(a === 'bater') return bater();
    if(a === 'pedir') return pedirAjuste();
    if(a === 'copiar'){ await navigator.clipboard.writeText(b.dataset.v); return toast('Copiado.', 'ok'); }
    if(a === 'novoCodigo'){
      if(!await perguntar('Gerar novo código?', 'O código antigo para de funcionar. Você vai precisar colar o novo no atalho do iPhone.', 'Gerar')) return;
      PF.eu.token_atalho = await rpc('pf_novo_codigo'); toast('Novo código gerado.', 'ok'); return desenhar();
    }
    if(a === 'voltar'){ PF.ficha = null; return desenhar(); }
    if(a === 'mes'){ PF.mes = new Date(PF.mes.getFullYear(), PF.mes.getMonth() + (+b.dataset.d), 1); return carregar(); }
    if(a === 'novoFunc') return editarFunc(null);
    if(a === 'novaMarc') return novaMarcacao();
    if(a === 'novoFeriado'){
      return formulario('Novo feriado', `<div class="field"><label>Dia</label><input type="date" name="dia" required></div>
        <div class="field"><label>Nome</label><input type="text" name="nome" required placeholder="Aniversário de Engenheiro Coelho"></div>`,
        async fd => { await api('pf_feriados', { method: 'POST', body: { dia: fd.get('dia'), nome: fd.get('nome').trim() }, prefer: 'resolution=merge-duplicates,return=minimal' }); toast('Feriado incluído.', 'ok'); await carregar(); });
    }
    if(a === 'apagarFeriado'){
      if(!await perguntar('Tirar feriado?', 'Esse dia volta a contar como dia normal de trabalho.', 'Tirar')) return;
      await api(`pf_feriados?dia=eq.${encodeURIComponent(b.dataset.dia)}`, { method: 'DELETE', prefer: 'return=minimal' });
      toast('Feriado tirado.', 'ok'); return carregar();
    }
    if(a === 'apagar'){
      if(!await perguntar('Apagar marcação?', 'Ela some da conta de horas. Não dá para desfazer.', 'Apagar')) return;
      await api(`pf_marcacoes?id=eq.${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE', prefer: 'return=minimal' });
      toast('Marcação apagada.', 'ok'); return carregar();
    }
    if(a === 'aprovar' || a === 'recusar'){
      await rpc('pf_resolver_pedido', { p_id: b.dataset.id, p_aprovar: a === 'aprovar' });
      toast(a === 'aprovar' ? 'Ajuste aprovado.' : 'Ajuste recusado.', 'ok'); return carregar();
    }
    if(a === 'marcarLocal'){
      toast('Buscando a localização...', 'ok');
      const loc = await pegarLocal();
      if(!loc) return toast('Não consegui a localização. Libere a localização para este site no navegador.', 'err');
      if(loc.prec > 100 && !await perguntar('Localização imprecisa', `O celular diz que a precisão está em ${Math.round(loc.prec)} m. Salvar assim mesmo? Fica melhor ao ar livre ou perto de uma janela.`, 'Salvar')) return;
      await api('pf_config?id=eq.1', { method: 'PATCH', body: { lat: loc.lat, lng: loc.lng, atualizado_em: new Date().toISOString() }, prefer: 'return=minimal' });
      toast('Local da igreja salvo.', 'ok'); return carregar();
    }
    if(a === 'raio'){
      return formulario('Raio da igreja', `<div class="field"><label>Distância máxima do ponto marcado (em metros)</label><input type="number" name="r" min="50" max="2000" step="10" required value="${(PF.config && PF.config.raio_m) || 150}"></div>`,
        async fd => { await api('pf_config?id=eq.1', { method: 'PATCH', body: { raio_m: +fd.get('r') }, prefer: 'return=minimal' }); toast('Raio salvo.', 'ok'); await carregar(); });
    }
  }catch(e){ toast(e.message, 'err'); }
}

async function bater(confirmar){
  const loc = PF.local || await pegarLocal();
  const corpo = { p_lat: loc ? loc.lat : null, p_lng: loc ? loc.lng : null, p_precisao: loc ? loc.prec : null, p_modo: 'botao', p_confirmar: !!confirmar };
  const r = await rpc('pf_bater', corpo);
  if(r && r.precisa_confirmar){
    const nome = r.tipo === 'entrada' ? 'a entrada' : 'a saída';
    let txt;
    if(r.motivo === 'repetido') txt = `Você bateu o ponto há menos de 1 minuto. Bater ${nome} de novo?`;
    else if(r.motivo === 'sem_local') txt = `Não consegui sua localização. A marcação vai ficar como "fora da igreja". Bater ${nome} mesmo assim?`;
    else txt = `Você está a ${fmtDist(r.distancia)} da igreja. A marcação vai ficar como "fora da igreja". Bater ${nome} mesmo assim?`;
    if(!await perguntar('Confirmar', txt, 'Bater')) return;
    return bater(true);
  }
  if(r && r.ok){ toast(`${r.tipo === 'entrada' ? 'Entrada' : 'Saída'} registrada às ${hhmm(r.ts)}.`, 'ok'); await carregar(); }
}
function pedirAjuste(){
  const hoje = chaveDia(new Date());
  formulario('Esqueci de bater', `<p class="pf-muted" style="margin-top:0">O pedido vai para a administração aprovar.</p>
    <div class="field"><label>O que faltou</label><select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></div>
    <div class="field"><label>Dia</label><input type="date" name="dia" required max="${hoje}" value="${hoje}"></div>
    <div class="field"><label>Horário</label><input type="time" name="hora" required></div>
    <div class="field"><label>Motivo</label><input type="text" name="motivo" required placeholder="Esqueci de bater na volta do almoço"></div>`,
    async fd => {
      await api('pf_pedidos', { method: 'POST', body: { func_id: PF.funcId, dia: fd.get('dia'), horario: fd.get('hora'), tipo: fd.get('tipo'), motivo: (fd.get('motivo') || '').trim() }, prefer: 'return=minimal' });
      toast('Pedido enviado.', 'ok'); await carregar();
    }, 'Enviar');
}
function novaMarcacao(){
  const hoje = chaveDia(new Date());
  formulario('Nova marcação', `<div class="field"><label>Tipo</label><select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></div>
    <div class="field"><label>Dia</label><input type="date" name="dia" required value="${hoje}"></div>
    <div class="field"><label>Horário</label><input type="time" name="hora" required></div>
    <div class="field"><label>Observação</label><input type="text" name="obs" placeholder="Lançado a pedido do funcionário"></div>`,
    async fd => {
      const [y, m, d] = fd.get('dia').split('-').map(Number); const [h, mi] = fd.get('hora').split(':').map(Number);
      await api('pf_marcacoes', { method: 'POST', body: { func_id: PF.ficha, tipo: fd.get('tipo'), ts: new Date(y, m - 1, d, h, mi).toISOString(), origem: 'admin', obs: (fd.get('obs') || '').trim() || null }, prefer: 'return=minimal' });
      toast('Marcação adicionada.', 'ok'); await carregar();
    });
}
function editarFunc(f){
  const novo = !f; f = f || { nome: '', email: '', cargo: '', horas_semana: 44, ativo: true };
  formulario(novo ? 'Cadastrar funcionário' : 'Editar funcionário', `
    <div class="field"><label>Nome</label><input type="text" name="nome" required value="${esc(f.nome)}"></div>
    <div class="field"><label>E-mail do login no app</label><input type="email" name="email" required value="${esc(f.email || '')}" placeholder="nome@adventistas.org"></div>
    <div class="field"><label>Cargo</label><input type="text" name="cargo" value="${esc(f.cargo || '')}" placeholder="Secretaria"></div>
    <div class="field"><label>Horas por semana</label><input type="number" name="horas" min="1" max="60" step="0.01" required value="${+f.horas_semana}"></div>
    <div class="field"><label>Escala (marque os dias e, se quiser, as horas de cada um)</label>
      ${[1, 2, 3, 4, 5, 6, 0].map(d => `<div style="display:flex;gap:10px;align-items:center;margin:4px 0"><label class="chk" style="min-width:70px"><input type="checkbox" name="dia${d}" ${diasDe(f).includes(d) ? 'checked' : ''}> ${DIA_CURTO[d]}</label>
        <input type="time" name="dur${d}" style="max-width:130px" value="${f.horas_dia && f.horas_dia[d] != null ? hDur(f.horas_dia[d]) : ''}" title="Horas trabalhadas nesse dia"></div>`).join('')}
      <div class="pf-muted" style="margin-top:4px">O feriado só desconta da carga quando cai num dia marcado, e desconta as horas daquele dia. Se as horas do dia ficarem em branco, usa a média da semana. Preenchendo as horas, o total da semana é calculado sozinho.</div></div>
    ${novo ? '' : `<label class="chk"><input type="checkbox" name="ativo" ${f.ativo ? 'checked' : ''}> Ativo</label>`}`,
    async fd => {
      const dias = [0, 1, 2, 3, 4, 5, 6].filter(d => fd.get('dia' + d));
      if(!dias.length){ toast('Marque pelo menos um dia de trabalho.', 'err'); return false; }
      const horasDia = {};
      dias.forEach(d => { const v = fd.get('dur' + d); if(v){ const [h, m] = v.split(':').map(Number); horasDia[d] = h * 60 + m; } });
      const todos = dias.every(d => horasDia[d] != null);
      const semana = todos ? Math.round(dias.reduce((t, d) => t + horasDia[d], 0) / 60 * 100) / 100 : +fd.get('horas');
      const corpo = { nome: fd.get('nome').trim(), email: fd.get('email').trim().toLowerCase(), cargo: (fd.get('cargo') || '').trim() || null, horas_semana: semana, dias_semana: dias, horas_dia: Object.keys(horasDia).length ? horasDia : null };
      if(novo) await api('pf_funcionarios', { method: 'POST', body: corpo, prefer: 'return=minimal' });
      else {
        corpo.ativo = !!fd.get('ativo');
        if(corpo.email !== (f.email || '').toLowerCase()) corpo.user_id = null;
        await api(`pf_funcionarios?id=eq.${encodeURIComponent(f.id)}`, { method: 'PATCH', body: corpo, prefer: 'return=minimal' });
      }
      toast(novo ? 'Funcionário cadastrado.' : 'Dados salvos.', 'ok'); await carregar();
    });
}

/* relógio da tela do funcionário */
setInterval(() => { const r = $('pfRelogio'); if(r) r.textContent = hhmm(new Date().toISOString()); }, 10e3);
})();

// Se as abas já foram montadas antes deste arquivo carregar, põe as abas do Ponto agora
(function(){
  try{
    if(typeof perfil !== 'undefined' && perfil && document.querySelector('#abasTopo button') && !document.querySelector('#abasTopo button[data-culto="pontoFunc"],#abasTopo button[data-culto="pontoAdm"]')){
      window.pfMontarAba(document.getElementById('abasTopo'));
    }
  }catch(e){}
})();
