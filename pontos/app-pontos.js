/* =====================================================================
   PONTOS — Trabalho Educativo (dentro do app da igreja)
   - Admin (perfil.acesso_pontos): painel, ficha do aluno, calendário,
     pedidos de ajuste, dias para revisar, férias/feriados e relatório.
   - Aluno (login ligado a um cadastro pelo e-mail): bater ponto ou turno,
     banco de horas, calendário e pedido de ajuste.
   Só busca dados com a aba aberta; a atualização ao vivo liga ao abrir a
   aba e desliga ao sair (pontosSair).
   Usa do app: api, tokenValido, carregarRealtime, escapar, toast,
   marcarAba, mostrarPagina, montarNavCelular, perfil, cultoAtual.
===================================================================== */
(function(){
'use strict';

const DIAS = ['dom','seg','ter','qua','qui','sex','sab'];
const DIAS_NOME = { dom:'Dom', seg:'Seg', ter:'Ter', qua:'Qua', qui:'Qui', sex:'Sex', sab:'Sáb' };
const SEMANA_LONGA = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const ORIGEM = { self:'pelo aluno', lider:'pelo líder', 'manual-admin':'lançado pela administração', 'ajuste-aprovado':'ajuste aprovado' };

const PT = {
  modo: null,            // 'admin' | 'aluno'
  alunoId: undefined,    // cadastro ligado ao login (undefined = ainda não conferido)
  aba: 'alunos',
  config: null, alunos: [], banco: {}, mesAtual: {}, revisar: [], pedidos: [], hoje: [], pausas: [],
  busca: '', setor: '', inativos: false,
  ficha: null,           // { id, novo, mes:Date, regs:[], revisados:Set, diaSel, hist:[] }
  canal: null, recarregarT: null, carregando: false
};
window.PT_ESTADO = PT;

/* tamanho do "flutuar": itens largos crescem no máximo ~8px de cada lado (mesma conta do app) */
document.addEventListener('mouseover', e => {
  const el = e.target && e.target.closest ? e.target.closest('#paginaPontos .pt-cal button,#paginaPontos .pt-stat,#paginaPontos .pt-abas button,#paginaPontos .pt-dias button,#paginaPontos .pt-bater button.grande,#paginaPontos .pt-item,#paginaPontos .pt-batida,#paginaPontos tr.pt-linha') : null;
  if(!el || el.dataset.flutuaW == el.offsetWidth) return;
  const w = el.offsetWidth || 1, h = el.offsetHeight || 1;
  const max = el.matches('.pt-cal button') ? 1.08 : 1.035;
  el.style.setProperty('--flutua', Math.min(max, 1 + 16 / Math.max(w, h)).toFixed(4));
  el.dataset.flutuaW = w;
}, { passive:true });

/* ---------- utilidades ---------- */
const $ = id => document.getElementById(id);
const esc = s => escapar(s);
const z = n => String(n).padStart(2, '0');
const chaveDia = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const diaDe = iso => { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const hhmm = iso => { const d = new Date(iso); return `${z(d.getHours())}:${z(d.getMinutes())}`; };
const hojeD = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const somaDias = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const inicioMes = d => new Date(d.getFullYear(), d.getMonth(), 1);
const isoMeiaNoite = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString();
const novoId = p => p + '_' + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(36) + Math.random().toString(36).slice(2)));
function fmtH(min, sinal){
  const neg = min < 0; let m = Math.round(Math.abs(min));
  const h = Math.floor(m / 60); m = m % 60;
  const t = m ? `${h}h${z(m)}` : `${h}h`;
  if(!sinal) return (neg ? '-' : '') + t;
  if(Math.round(Math.abs(min)) === 0) return '0h';
  return (neg ? '-' : '+') + t;
}
const corSaldo = min => min < -0.5 ? 'pt-neg' : (min > 0.5 ? 'pt-pos' : 'pt-zero');
async function rpc(nome, body){ return api('rpc/' + nome, { method:'POST', body: body || {} }); }
const ehConservacao = a => /conserv/i.test((a && a.setor) || '') || /conserv/i.test(nomeSetor(a && a.setor));
function nomeSetor(id){
  const s = ((PT.config && PT.config.setores) || []).find(x => x.id === id);
  return s ? s.nome : (id || '—');
}
function escalaTexto(a){
  if(!a) return '';
  const hs = a.horas_semana ? `${+a.horas_semana}h por semana` : 'carga não cadastrada';
  if(a.por_demanda) return `${hs} · de acordo com a demanda`;
  if(!a.dias_semana || !a.dias_semana.length) return `${hs} · dias não cadastrados`;
  const lista = a.dias_semana.map(d => DIAS_NOME[d]).join(', ');
  const hsD = a.setor === 'conservacao' && +a.horas_semana === 30 ? 20 : +a.horas_semana;
  const por = a.horas_semana ? ` (${fmtH(hsD * 60 / a.dias_semana.length)} por dia${hsD !== +a.horas_semana ? ' + 10h de presente no domingo' : ''})` : '';
  return `${hs} · ${lista}${por}${a.dias_semana_b && a.dias_semana_b.length ? ' · escala alternada' : ''}`;
}

/* ---------- regras (as mesmas do banco) ---------- */
function segundaDa(d){ const x = new Date(d); const k = (x.getDay() + 6) % 7; return new Date(x.getFullYear(), x.getMonth(), x.getDate() - k); }
function emPausa(a, d){
  return (PT.pausas || []).find(p => (!p.aluno_id || p.aluno_id === a.id) && chaveDia(d) >= p.inicio && chaveDia(d) <= p.fim);
}
function metaDia(a, d){
  if(!a || !a.horas_semana) return 0;
  if(a.inicio_banco && chaveDia(d) < a.inicio_banco) return 0;
  if(emPausa(a, d)) return 0;
  const hs = +a.horas_semana;
  if(a.por_demanda || !a.dias_semana || !a.dias_semana.length) return hs * 60 / 7;
  // Limpeza com 30h: o domingo vale 10h (coberto pelo presente) e os dias da semana valem o resto (4h); falta = dia inteiro
  const presente = a.setor === 'conservacao' && hs === 30 && chaveDia(d) >= '2026-09-01';
  if(presente && d.getDay() === 0) return 600;
  const hsDias = presente ? hs - 10 : hs;
  let dias = a.dias_semana;
  if(a.dias_semana_b && a.dias_semana_b.length && a.semana_a_ref){
    const p = a.semana_a_ref.split('-');
    const ref = segundaDa(new Date(+p[0], +p[1] - 1, +p[2]));
    const semanas = Math.round((segundaDa(d) - ref) / (7 * 864e5));
    if(Math.abs(semanas) % 2 === 1) dias = a.dias_semana_b;
  }
  return dias.includes(DIAS[d.getDay()]) ? hsDias * 60 / dias.length : 0;
}
// Agrupa batidas por dia: turno amarrado (par_id) fica no dia da entrada
function agruparPorDia(regs){
  const porPar = {}, dias = {};
  regs.forEach(r => { if(r.par_id){ (porPar[r.par_id] = porPar[r.par_id] || []).push(r); } });
  regs.forEach(r => {
    let k = chaveDia(diaDe(r.ts));
    if(r.par_id){ const e = porPar[r.par_id].find(x => x.tipo === 'entrada'); if(e) k = chaveDia(diaDe(e.ts)); }
    (dias[k] = dias[k] || []).push(r);
  });
  Object.values(dias).forEach(l => l.sort((a, b) => new Date(a.ts) - new Date(b.ts) || (a.id < b.id ? -1 : 1)));
  return dias;
}
function calcDia(regs, ehPassado){
  const pares = {}, soltas = [];
  let mins = 0, turnos = 0, aberto = null; const ign = {}; const mot = [];
  (regs || []).forEach(r => r.par_id ? (pares[r.par_id] = pares[r.par_id] || []).push(r) : soltas.push(r));
  Object.values(pares).forEach(p => {
    const e = p.find(x => x.tipo === 'entrada'), s = p.find(x => x.tipo === 'saida');
    if(e && s && new Date(s.ts) > new Date(e.ts)){ mins += (new Date(s.ts) - new Date(e.ts)) / 6e4; turnos++; }
  });
  soltas.forEach(r => {
    if(hhmm(r.ts) === '00:00') mot.push('batida à meia-noite');
    if(r.tipo === 'entrada'){
      if(aberto){ ign[r.id] = 'ignorada: entrada repetida'; mot.push('entrada repetida'); } else aberto = r;
    }else{
      if(!aberto){ ign[r.id] = 'ignorada: saída sem entrada'; mot.push('saída sem entrada'); }
      else { mins += (new Date(r.ts) - new Date(aberto.ts)) / 6e4; aberto = null; }
    }
  });
  if(aberto && ehPassado) mot.push('ficou sem saída');
  return { mins, ign, aberto, mot: Array.from(new Set(mot)), turnos };
}

/* ---------- estilos da aba ---------- */
function injetarEstilo(){
  if($('pt-estilo')) return;
  const s = document.createElement('style'); s.id = 'pt-estilo';
  s.textContent = `
  #paginaPontos{--pt-ok:#e3f4ea;--pt-okb:#b6e0c4;--pt-am:#FDF6E9;--pt-amb:#f3d9a6;--pt-red:#fde8e8;--pt-redb:#f3b8b8;--pt-ex:#e8eefc;--pt-exb:#bccbf0;}
  .pt-topo{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:14px;}
  .pt-topo h2{margin:0;font-size:30px;font-family:var(--display,inherit);font-weight:800;color:var(--accent);letter-spacing:-.02em;line-height:1;}
  .pt-sub{color:var(--muted);font-size:14px;margin-top:6px;}
  .pt-vivo{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#15803d;background:#e8f5ec;border-radius:999px;padding:3px 10px;margin-left:6px;vertical-align:middle;}
  .pt-vivo i{width:7px;height:7px;border-radius:50%;background:#15803d;}
  .pt-abas{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px;}
  .pt-abas button{border:1px solid var(--border);background:var(--panel);border-radius:10px;padding:10px 14px;font:inherit;font-size:14px;cursor:pointer;min-height:42px;color:var(--text);}
  .pt-abas button.on{background:var(--accent);color:#fff;border-color:var(--accent);font-weight:700;}
  .pt-abas .pt-num{background:var(--dourado,#E2A33B);color:#1A2433;border-radius:999px;font-size:12px;font-weight:700;padding:1px 7px;margin-left:5px;}
  .pt-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;}
  .pt-stat{background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:14px 16px;}
  .pt-stat.escuro{background:var(--accent);border-color:var(--accent);color:#fff;}
  .pt-stat .r{font-size:13px;color:var(--muted);} .pt-stat.escuro .r{color:#C9D4E3;}
  .pt-stat .v{font-family:var(--display,inherit);font-weight:800;font-size:30px;line-height:1.15;}
  .pt-filtros{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;}
  .pt-filtros input[type=text]{flex:1 1 200px;width:auto;}
  .pt-filtros select{flex:0 1 200px;width:auto;}
  .pt-filtros .pt-chk{display:flex;align-items:center;gap:6px;font-size:13px;text-transform:none;letter-spacing:0;font-weight:500;margin:0;color:var(--muted);}
  .pt-chk{display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-weight:500;font-size:14px;color:var(--text);margin:0;}
  .pt-chk input{width:20px;height:20px;}
  .pt-tabela{width:100%;border-collapse:collapse;font-size:14px;}
  .pt-tabela th{text-align:left;font-weight:500;color:var(--muted);font-size:12.5px;padding:8px 10px;border-bottom:1px solid var(--border-soft);}
  .pt-tabela td{padding:10px;border-bottom:1px solid var(--border-soft);vertical-align:middle;}
  .pt-tabela tr.pt-linha{cursor:pointer;} .pt-tabela tr.pt-linha:hover td{background:var(--panel2);}
  .pt-tabela .num{text-align:right;white-space:nowrap;}
  .pt-nome{display:flex;align-items:center;gap:10px;font-weight:700;}
  .pt-ini{width:34px;height:34px;border-radius:50%;background:var(--panel2);color:var(--accent);font-size:12.5px;display:flex;align-items:center;justify-content:center;flex:none;font-weight:700;}
  .pt-tag{display:inline-block;font-size:11.5px;font-weight:700;border-radius:999px;padding:2px 8px;margin-left:6px;}
  .pt-tag.trab{color:#15803d;background:#e8f5ec;} .pt-tag.in{color:var(--muted);background:var(--panel2);} .pt-tag.am{color:#7a4a00;background:var(--pt-am);border:1px solid var(--pt-amb);}
  .pt-pos{color:#15803d;font-weight:700;} .pt-neg{color:#b91c1c;font-weight:700;} .pt-zero{color:var(--muted);font-weight:700;}
  .pt-muted{color:var(--muted);font-size:13px;}
  .pt-grade2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;align-items:start;}
  .pt-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px 12px;}
  .pt-form .field{margin:0;}
  .pt-dias{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;}
  .pt-dias button{min-height:44px;border:1px solid var(--border);border-radius:10px;background:var(--panel);font:inherit;font-size:13px;cursor:pointer;color:var(--text);padding:0;}
  .pt-dias button.on{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:700;}
  .pt-banco{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}
  .pt-banco b{font-family:var(--display,inherit);font-size:40px;line-height:1;font-weight:800;}
  .pt-faixa{display:flex;align-items:center;gap:8px;border-radius:10px;padding:10px 12px;font-size:13.5px;margin-top:10px;}
  .pt-faixa.ok{background:#e8f5ec;color:#14532d;} .pt-faixa.am{background:var(--pt-am);color:#7a4a00;border:1px solid var(--pt-amb);} .pt-faixa.info{background:var(--panel2);color:var(--text);}
  .pt-cal-topo{display:flex;align-items:center;gap:8px;margin-bottom:10px;}
  .pt-cal-topo h3{margin:0;flex:1;font-size:19px;color:var(--accent);text-transform:capitalize;}
  .pt-cal-sem,.pt-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;}
  .pt-cal-sem span{text-align:center;font-size:11.5px;color:var(--muted);}
  .pt-cal button{min-height:52px;border-radius:9px;border:1px solid #eef0f3;background:var(--panel);font:inherit;cursor:pointer;padding:4px 0;color:#9aa3b0;}
  .pt-cal button b{display:block;font-size:14px;} .pt-cal button small{display:block;font-size:10.5px;font-family:var(--mono);}
  .pt-cal .ok{background:var(--pt-ok);border-color:var(--pt-okb);color:#14532d;}
  .pt-cal .falta{background:var(--pt-red);border-color:var(--pt-redb);color:#991b1b;}
  .pt-cal .inc{background:var(--pt-am);border-color:var(--pt-amb);color:#7a4a00;}
  .pt-cal .extra{background:var(--pt-ex);border-color:var(--pt-exb);color:#1e3a8a;}
  .pt-cal .fer{background:var(--panel2);border-color:var(--border);color:var(--muted);}
  .pt-cal .abono{background:#f1eafd;border-color:#d6c6f5;color:#5b21b6;}
  .pt-faixa.ab{background:#f1eafd;color:#4c1d95;border:1px solid #d6c6f5;}
  .pt-cal .dever{color:var(--text);border-color:var(--border);}
  .pt-cal .hoje{box-shadow:inset 0 0 0 2px var(--dourado,#E2A33B);}
  .pt-cal .sel{outline:3px solid var(--accent);outline-offset:1px;}
  .pt-legenda{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12.5px;color:var(--muted);margin-top:10px;}
  .pt-legenda span{display:inline-flex;align-items:center;gap:6px;} .pt-legenda i{width:12px;height:12px;border-radius:3px;display:inline-block;border:1px solid;}
  .pt-batida{display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;background:var(--panel2);font-size:14.5px;margin-bottom:6px;flex-wrap:wrap;}
  .pt-batida.ign{opacity:.65;} .pt-batida.ign .t{text-decoration:line-through;}
  .pt-batida .h{font-family:var(--mono);color:var(--muted);min-width:46px;} .pt-batida .t{font-weight:700;flex:1;}
  .pt-batida .o{font-size:12px;color:var(--muted);}
  .pt-acoes{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;}
  .pt-item{padding:12px 14px;margin:0 -14px;border-radius:12px;border-top:1px solid var(--border-soft);display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap;}
  .pt-item:first-child{border-top:0;}
  .pt-item .q{flex:1;min-width:200px;}
  .pt-bater{background:var(--accent);color:#fff;border-radius:18px;padding:20px 18px;text-align:center;margin-bottom:16px;}
  .pt-bater .st{font-size:14px;color:#C9D4E3;margin-bottom:10px;}
  .pt-bater button.grande{width:100%;max-width:420px;min-height:58px;border:0;border-radius:14px;font:inherit;font-size:18px;font-weight:700;cursor:pointer;background:var(--dourado,#E2A33B);color:#1A2433;}
  .pt-bater button.grande.sair{background:#fff;color:var(--accent);}
  .pt-bater .info{font-size:12.5px;color:#C9D4E3;margin-top:10px;}
  .pt-turnos{display:flex;flex-direction:column;gap:6px;max-width:420px;margin:0 auto 12px;}
  .pt-turnos div{display:flex;justify-content:space-between;background:rgba(255,255,255,.1);border-radius:10px;padding:9px 12px;font-size:14px;}
  .pt-modal-fundo{position:fixed;inset:0;background:rgba(15,25,40,.55);z-index:400;display:flex;align-items:center;justify-content:center;padding:18px;}
  .pt-modal{background:var(--panel);border-radius:18px;padding:22px 20px;max-width:440px;width:100%;box-shadow:0 12px 40px rgba(0,0,0,.25);max-height:90vh;overflow:auto;}
  .pt-modal h3{margin:0 0 10px;font-size:20px;color:var(--accent);}
  .pt-modal p{margin:0 0 14px;font-size:15px;line-height:1.45;color:var(--text);}
  .pt-modal .pt-acoes button{flex:1;min-height:46px;}
  /* "flutuar" ao passar o mouse, igual ao resto do app (só em computador com mouse) */
  @media (hover:hover) and (pointer:fine){
    .pt-cal button,.pt-stat,.pt-abas button,.pt-tabela tr.pt-linha,.pt-item,.pt-dias button,.pt-batida,.pt-bater button.grande,#ptCalSug button{
      transition:transform .28s cubic-bezier(.2,.8,.2,1), box-shadow .28s cubic-bezier(.2,.8,.2,1), background-color .16s ease, border-color .16s ease;}
    .pt-cal button:hover{transform:scale(var(--flutua,1.06));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 4px 14px rgba(20,32,52,.10),0 14px 40px rgba(20,32,52,.16);position:relative;z-index:2;}
    .pt-stat:hover,.pt-abas button:hover,.pt-dias button:hover,.pt-bater button.grande:hover{transform:scale(var(--flutua,1.035));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16);}
    .pt-tabela tr.pt-linha:hover,.pt-item:hover,.pt-batida:hover{transform:translateY(-2px) scale(var(--flutua,1.006));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16);position:relative;z-index:1;}
    .pt-item:hover{background:var(--panel);border-top-color:transparent;}
    .pt-tabela tr.pt-linha:hover td{background:var(--panel);}
    #ptCalSug button:hover{background:var(--panel2) !important;}
    .pt-cal button:active,.pt-stat:active,.pt-abas button:active,.pt-tabela tr.pt-linha:active,.pt-item:active{transform:scale(.985);transition-duration:.08s;}
  }
  @media (max-width:700px){
    .pt-topo h2{font-size:26px;}
    .pt-tabela .so-pc{display:none;}
    .pt-tabela td,.pt-tabela th{padding:9px 6px;}
    .pt-stat .v{font-size:26px;}
  }`;
  document.head.appendChild(s);
}

/* ---------- janela de confirmação (sem alert/confirm do navegador) ---------- */
function ptPerguntar(titulo, texto, sim, nao){
  return new Promise(ok => {
    const f = document.createElement('div'); f.className = 'pt-modal-fundo';
    f.innerHTML = `<div class="pt-modal" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>
      <div class="pt-acoes"><button class="btn" data-r="0">${esc(nao || 'Cancelar')}</button><button class="btn primary" data-r="1">${esc(sim || 'Confirmar')}</button></div></div>`;
    f.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if(b || e.target === f){ f.remove(); ok(!!(b && b.dataset.r === '1')); } });
    document.body.appendChild(f);
  });
}
function ptFormulario(titulo, html, aoSalvar){
  const f = document.createElement('div'); f.className = 'pt-modal-fundo';
  f.innerHTML = `<div class="pt-modal" role="dialog" aria-modal="true"><h3>${esc(titulo)}</h3><form>${html}
    <div class="pt-acoes"><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn primary">Salvar</button></div></form></div>`;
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
  const primeiro = form.querySelector('input,select,textarea'); if(primeiro) primeiro.focus();
  return f;
}

/* =====================================================================
   ENTRADA DA ABA
===================================================================== */
async function pontosConferirAluno(){
  if(PT.alunoId !== undefined) return PT.alunoId;
  try{ PT.alunoId = await rpc('pontos_vincular'); }catch(e){ PT.alunoId = null; }
  return PT.alunoId;
}
window.pontosConferirAluno = pontosConferirAluno;

// chamado pelo montarAbas: põe a aba para quem tem acesso ou é aluno ligado
window.pontosMontarAba = function(abas){
  const temAcesso = perfil && perfil.acesso_pontos;
  const por = () => {
    if(document.querySelector('#abasTopo button[data-culto="pontos"]')) return;
    const b = document.createElement('button');
    b.textContent = 'Pontos';
    b.title = 'Trabalho Educativo: ponto, calendário e banco de horas';
    b.onclick = () => abrirPontos();
    b.dataset.culto = 'pontos';
    (abas || $('abasTopo')).appendChild(b);
  };
  if(temAcesso){ por(); return; }
  pontosConferirAluno().then(id => {
    if(!id) return;
    por();
    // quem é só aluno (sem nenhuma outra permissão no app) vê só a aba Pontos
    const temOutroAcesso = perfil && Object.keys(perfil).some(k => (k === 'admin' || /^acesso_/.test(k) || k === 'ver_homiletico_calendario') && perfil[k] === true);
    if(!temOutroAcesso){
      ['inicio', 'ajustes', 'teleprompter'].forEach(k => { const b = document.querySelector(`#abasTopo button[data-culto="${k}"]`); if(b) b.remove(); });
    }
    try{ agruparMenuLateral(); }catch(e){}
    try{ montarNavCelular(); }catch(e){}
    // aluno sem nenhuma outra aba: já abre direto o ponto
    const outras = Array.from(document.querySelectorAll('#abasTopo button')).filter(b => b.dataset.culto !== 'pontos' && b.dataset.culto !== 'teleprompter');
    if(!outras.length || (typeof cultoAtual === 'undefined' || !cultoAtual)) abrirPontos();
  });
};

async function abrirPontos(){
  injetarEstilo();
  cultoAtual = 'pontos';
  marcarAba('pontos');
  mostrarPagina('pontos');
  const el = $('paginaPontos');
  if(perfil && perfil.acesso_pontos) PT.modo = 'admin';
  else { await pontosConferirAluno(); PT.modo = PT.alunoId ? 'aluno' : null; }
  if(!PT.modo){ el.innerHTML = '<div class="card"><div class="vazio">Você ainda não tem acesso aos pontos. Peça para a administração cadastrar o seu e-mail.</div></div>'; return; }
  if(!el.innerHTML.trim()) el.innerHTML = '<div class="card"><div class="vazio">Carregando...</div></div>';
  await carregarTudo();
  ligarAoVivo();
}
window.abrirPontos = abrirPontos;

window.pontosSair = function(){
  if(PT.canal){ try{ PT.canal.unsubscribe(); }catch(e){} try{ clienteRealtime && clienteRealtime.removeChannel(PT.canal); }catch(e){} PT.canal = null; }
  clearTimeout(PT.recarregarT);
};

/* ---------- carregar dados ---------- */
async function carregarTudo(){
  const el = $('paginaPontos');
  try{
    if(PT.modo === 'admin') await carregarAdmin();
    else await carregarAluno();
    desenhar();
  }catch(e){ el.innerHTML = `<div class="aviso erro">${esc(e.message)}</div>`; }
}
async function carregarComum(){
  const [cfg, pausas] = await Promise.all([
    api('pontos_config?select=*&id=eq.1'),
    api('pontos_pausas?select=*&order=inicio.desc')
  ]);
  PT.config = (cfg && cfg[0]) || { setores: [], bolsa_horas: {} };
  PT.pausas = pausas || [];
}
async function carregarAdmin(){
  if(!PT.feriadosOk){ PT.feriadosOk = true; try{ await rpc('pontos_feriados_garantir', {}); }catch(e){} try{ await rpc('pontos_beneficio_domingo_garantir', { p_aluno: null }); }catch(e){} }
  const hoje = hojeD();
  const ini = inicioMes(hoje), fim = somaDias(hoje, 1);
  const revIni = somaDias(hoje, -120);
  const [, alunos, banco, mes, revisar, pedidos, regsHoje] = await Promise.all([
    carregarComum(),
    api('pontos_alunos?select=*&order=nome'),
    rpc('pontos_banco_horas', {}),
    rpc('pontos_minutos_por_mes', { p_inicio: chaveDia(ini), p_fim: chaveDia(fim) }),
    rpc('pontos_dias_revisar', { p_inicio: chaveDia(revIni), p_fim: chaveDia(fim) }),
    api('pontos_pedidos?select=*&order=criado_em.desc&limit=200'),
    api(`pontos_registros?select=aluno_id,tipo,ts,par_id,id&ts=gte.${encodeURIComponent(isoMeiaNoite(somaDias(hoje, -1)))}&order=ts`)
  ]);
  PT.alunos = alunos || [];
  PT.banco = {}; (banco || []).forEach(b => PT.banco[b.aluno_id] = b);
  PT.mesAtual = {}; (mes || []).forEach(m => PT.mesAtual[m.aluno_id] = (PT.mesAtual[m.aluno_id] || 0) + +m.minutos);
  PT.revisar = (revisar || []).sort((a, b) => a.dia < b.dia ? 1 : -1);
  PT.pedidos = pedidos || [];
  PT.hoje = regsHoje || [];
  if(PT.ficha && !PT.ficha.novo) await carregarFicha(PT.ficha.id, true);
  if(PT.cal && PT.aba === 'calendario' && !PT.ficha) await ptCalRecarregarSilencioso();
}
function trabalhandoAgora(alunoId){
  const agora = new Date();
  const regs = PT.hoje.filter(r => r.aluno_id === alunoId);
  if(regs.some(r => r.par_id && r.tipo === 'saida' && new Date(r.ts) > agora)) return true;
  const dias = agruparPorDia(regs);
  const c = calcDia(dias[chaveDia(hojeD())] || [], false);
  return !!c.aberto;
}

/* ---------- ao vivo (só com a aba aberta) ---------- */
async function ligarAoVivo(){
  if(PT.canal || typeof carregarRealtime !== 'function') return;
  try{
    const cli = await carregarRealtime();
    try{ cli.realtime.setAuth(await tokenValido()); }catch(e){}
    if(cultoAtual !== 'pontos') return;
    const filtro = PT.modo === 'aluno' ? { filter: 'aluno_id=eq.' + PT.alunoId } : {};
    const aoMudar = () => { clearTimeout(PT.recarregarT); PT.recarregarT = setTimeout(() => { if(cultoAtual === 'pontos') carregarTudo(); }, 1500); };
    PT.canal = cli.channel('pontos-' + Math.random().toString(36).slice(2, 8))
      .on('postgres_changes', Object.assign({ event: '*', schema: 'public', table: 'pontos_registros' }, filtro), aoMudar)
      .on('postgres_changes', Object.assign({ event: '*', schema: 'public', table: 'pontos_pedidos' }, filtro), aoMudar)
      .subscribe(st => { PT.aoVivo = st === 'SUBSCRIBED'; const p = $('ptVivo'); if(p) p.classList.toggle('hidden', !PT.aoVivo); });
  }catch(e){ /* sem ao vivo: a tela continua funcionando, só não atualiza sozinha */ }
}

function desenhar(){
  if(cultoAtual !== 'pontos') return;
  if(PT.modo === 'aluno') return desenharAluno();
  if(PT.ficha) return desenharFicha();
  desenharAdmin();
}

/* =====================================================================
   ADMIN — painel
===================================================================== */
function desenharAdmin(){
  const el = $('paginaPontos');
  const hoje = hojeD();
  const ativos = PT.alunos.filter(a => a.ativo);
  const totalMes = ativos.reduce((s, a) => s + (PT.mesAtual[a.id] || 0), 0);
  const agora = ativos.filter(a => trabalhandoAgora(a.id)).length;
  const devendo = ativos.filter(a => PT.banco[a.id] && +PT.banco[a.id].saldo_min < -0.5).length;
  const pend = PT.pedidos.filter(p => p.status === 'pendente').length;
  const abas = [['alunos', 'Alunos'], ['calendario', 'Calendário'], ['pedidos', 'Pedidos', pend], ['revisar', 'Para revisar', PT.revisar.length], ['pausas', 'Férias e feriados'], ['relatorio', 'Relatório']];
  let corpo = '';
  if(PT.aba === 'alunos') corpo = htmlAlunos();
  else if(PT.aba === 'calendario') corpo = htmlCalGeral();
  else if(PT.aba === 'pedidos') corpo = htmlPedidos();
  else if(PT.aba === 'revisar') corpo = htmlRevisar();
  else if(PT.aba === 'pausas') corpo = htmlPausas();
  else corpo = htmlRelatorio();
  el.innerHTML = `
    <div class="pt-topo"><div style="flex:1;min-width:220px">
      <h2>Pontos</h2>
      <div class="pt-sub">Trabalho Educativo · ${MESES[hoje.getMonth()]} de ${hoje.getFullYear()}
        <span id="ptVivo" class="pt-vivo ${PT.aoVivo ? '' : 'hidden'}"><i></i>ao vivo</span></div>
    </div>
    <button class="btn primary" onclick="ptNovoAluno()">+ Cadastrar aluno</button></div>
    <div class="pt-stats">
      <div class="pt-stat escuro"><div class="r">Horas no mês</div><div class="v">${fmtH(totalMes)}</div><div class="r">${ativos.length} alunos ativos</div></div>
      <div class="pt-stat"><div class="r">Trabalhando agora</div><div class="v" style="color:var(--accent)">${agora}</div><div class="r">com turno ou entrada aberta</div></div>
      <div class="pt-stat"><div class="r">Devendo horas</div><div class="v pt-neg">${devendo}</div><div class="r">banco de horas negativo</div></div>
      <div class="pt-stat"><div class="r">Para revisar</div><div class="v" style="color:#9a5b00">${PT.revisar.length}</div><div class="r">dias com batida estranha</div></div>
    </div>
    <div class="pt-abas" role="tablist">${abas.map(([k, t, n]) => `<button class="${PT.aba === k ? 'on' : ''}" onclick="ptAba('${k}')">${t}${n ? `<span class="pt-num">${n}</span>` : ''}</button>`).join('')}</div>
    ${corpo}`;
  const busca = $('ptBusca');
  if(busca){ busca.oninput = () => { PT.busca = busca.value; const pos = busca.selectionStart; desenharAdmin(); const b2 = $('ptBusca'); b2.focus(); try{ b2.setSelectionRange(pos, pos); }catch(e){} }; }
}
async function ptCalRecarregarSilencioso(){
  const c = PT.cal; const ini = somaDias(c.mes, -1), fim = new Date(c.mes.getFullYear(), c.mes.getMonth() + 1, 2);
  const filtro = c.aluno ? `&aluno_id=eq.${encodeURIComponent(c.aluno)}` : '';
  try{ c.regs = await buscarTodos(`pontos_registros?select=id,aluno_id,tipo,ts,origem,par_id${filtro}&ts=gte.${encodeURIComponent(ini.toISOString())}&ts=lt.${encodeURIComponent(fim.toISOString())}&order=ts`); }catch(e){}
}
window.ptAba = k => { PT.aba = k; if(k === 'calendario' && !PT.cal) return ptCalCarregar(); desenharAdmin(); };

function htmlAlunos(){
  const termo = PT.busca.trim().toLowerCase();
  const lista = PT.alunos.filter(a => (PT.inativos || a.ativo)
    && (!PT.setor || a.setor === PT.setor)
    && (!termo || (a.nome || '').toLowerCase().includes(termo) || (a.ra || '').toLowerCase().includes(termo)));
  const setores = (PT.config.setores || []);
  const linhas = lista.map(a => {
    const b = PT.banco[a.id];
    const saldo = b ? +b.saldo_min : null;
    const ini = (a.nome || '?').split(' ').filter(Boolean); const sigla = (ini[0] ? ini[0][0] : '') + (ini.length > 1 ? ini[ini.length - 1][0] : '');
    const alerta = !a.horas_semana ? 'sem carga' : ((!a.dias_semana || !a.dias_semana.length) && !a.por_demanda ? 'sem dias' : '');
    return `<tr class="pt-linha" onclick="ptAbrirFicha('${esc(a.id)}')">
      <td><div class="pt-nome"><span class="pt-ini">${esc(sigla.toUpperCase())}</span><span>${esc(a.nome)}
        ${trabalhandoAgora(a.id) ? '<span class="pt-tag trab">trabalhando</span>' : ''}${!a.ativo ? '<span class="pt-tag in">inativo</span>' : ''}${alerta ? `<span class="pt-tag am">${alerta}</span>` : ''}
        ${a.user_id ? '' : '<span class="pt-tag in so-pc">sem login</span>'}</span></div></td>
      <td class="so-pc">${esc(nomeSetor(a.setor))}</td>
      <td class="so-pc">${a.horas_semana ? +a.horas_semana + 'h/sem' : '—'}</td>
      <td class="num">${fmtH(PT.mesAtual[a.id] || 0)}</td>
      <td class="num">${saldo === null ? '<span class="pt-muted">—</span>' : `<span class="${corSaldo(saldo)}">${fmtH(saldo, true)}</span>`}</td>
    </tr>`;
  }).join('');
  return `<div class="card">
    <div class="pt-filtros">
      <input type="text" id="ptBusca" placeholder="Buscar aluno ou RA" value="${esc(PT.busca)}">
      <select onchange="PT_ESTADO.setor=this.value;ptAba('alunos')"><option value="">Todos os setores</option>${setores.map(s => `<option value="${esc(s.id)}" ${PT.setor === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
      <label class="pt-chk"><input type="checkbox" ${PT.inativos ? 'checked' : ''} onchange="PT_ESTADO.inativos=this.checked;ptAba('alunos')"> Mostrar inativos</label>
    </div>
    <div style="overflow-x:auto"><table class="pt-tabela">
      <thead><tr><th>Aluno</th><th class="so-pc">Setor</th><th class="so-pc">Carga</th><th class="num">Mês</th><th class="num">Banco de horas</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="5"><div class="vazio">Nenhum aluno encontrado.</div></td></tr>'}</tbody>
    </table></div></div>`;
}

/* ---------- calendário geral ---------- */
async function buscarTodos(caminho){
  const tudo = []; let off = 0;
  while(true){ const pag = await api(`${caminho}&limit=1000&offset=${off}`); tudo.push(...(pag || [])); if(!pag || pag.length < 1000) break; off += 1000; }
  return tudo;
}
window.ptCalCarregar = async () => {
  const c = PT.cal || (PT.cal = { mes: inicioMes(hojeD()), aluno: '', diaSel: chaveDia(hojeD()), regs: [], revisados: new Set() });
  PT.aba = 'calendario';
  const ini = somaDias(c.mes, -1), fim = new Date(c.mes.getFullYear(), c.mes.getMonth() + 1, 2);
  const filtro = c.aluno ? `&aluno_id=eq.${encodeURIComponent(c.aluno)}` : '';
  try{
    const [regs, rev] = await Promise.all([
      buscarTodos(`pontos_registros?select=id,aluno_id,tipo,ts,origem,par_id${filtro}&ts=gte.${encodeURIComponent(ini.toISOString())}&ts=lt.${encodeURIComponent(fim.toISOString())}&order=ts`),
      api(`pontos_dias_revisados?select=aluno_id,dia&dia=gte.${chaveDia(ini)}&dia=lt.${chaveDia(fim)}${filtro}`)
    ]);
    c.regs = regs; c.revisadosTodos = new Set((rev || []).map(r => r.aluno_id + '|' + r.dia));
    c.revisados = new Set((rev || []).filter(r => r.aluno_id === c.aluno).map(r => r.dia));
  }catch(e){ toast(e.message, 'err'); }
  desenharAdmin();
};
window.ptCalAluno = id => { PT.cal.aluno = id; PT.cal.busca = ''; ptCalCarregar(); };
window.ptCalSetor = v => { PT.cal.setor = v; if(PT.cal.aluno){ const a = PT.alunos.find(x => x.id === PT.cal.aluno); if(v && a && a.setor !== v) PT.cal.aluno = ''; } ptCalCarregar(); };
// Lista suspensa de alunos (filtrada pelo setor e pelo que for digitado)
function ptCalSugestoes(){
  const c = PT.cal; const el = $('ptCalSug'); if(!el) return;
  const t = (c.busca || '').trim();
  const sem = x => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lista = PT.alunos.filter(a => a.ativo && (!c.setor || a.setor === c.setor) && (!t || sem(a.nome || '').includes(sem(t))));
  const item = (id, nome, extra, on) => `<button type="button" role="option" aria-selected="${on}" onmousedown="event.preventDefault()" onclick="ptCalAluno('${esc(id)}')" style="display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;text-align:left;border:0;border-bottom:1px solid var(--border-soft);background:${on ? 'var(--panel2)' : 'none'};padding:10px 12px;font:inherit;font-size:15px;cursor:pointer;min-height:44px;color:var(--text)">
      <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${on ? '✓ ' : ''}${nome}</span>${extra}</button>`;
  el.innerHTML = (t ? '' : item('', '<b>Todos os alunos</b>', '<span class="pt-muted">resumo do dia</span>', !c.aluno))
    + (lista.length ? lista.map(a => { const b = PT.banco[a.id];
        return item(a.id, esc(a.nome), b ? `<span class="${corSaldo(+b.saldo_min)}" style="font-size:12.5px;white-space:nowrap">${fmtH(+b.saldo_min, true)}</span>` : '', c.aluno === a.id); }).join('')
      : '<div class="pt-muted" style="padding:12px">Nenhum aluno com esse nome.</div>');
}
function ptCalAbrirLista(abrir){
  const el = $('ptCalSug'), inp = $('ptCalBusca'); if(!el || !inp) return;
  if(abrir) ptCalSugestoes();
  el.classList.toggle('hidden', !abrir); inp.setAttribute('aria-expanded', abrir ? 'true' : 'false');
}
document.addEventListener('focusin', e => { if(e.target && e.target.id === 'ptCalBusca') ptCalAbrirLista(true); });
document.addEventListener('click', e => { if(e.target && e.target.id === 'ptCalBusca') ptCalAbrirLista(true); else if(!e.target.closest || !e.target.closest('#ptCalCaixa')) ptCalAbrirLista(false); });
document.addEventListener('keydown', e => { if(e.target && e.target.id === 'ptCalBusca' && e.key === 'Escape') ptCalAbrirLista(false); });
document.addEventListener('input', e => { if(e.target && e.target.id === 'ptCalBusca'){ PT.cal.busca = e.target.value; ptCalAbrirLista(true); } });
document.addEventListener('keydown', e => { if(e.target && e.target.id === 'ptCalBusca' && e.key === 'Enter'){ const bs = document.querySelectorAll('#ptCalSug button'); const b = (PT.cal.busca || '').trim() ? bs[0] : null; if(b){ e.preventDefault(); b.click(); } } });
window.ptCalSel = k => { PT.cal.diaSel = k; desenharAdmin(); };
window.ptCalMes = n => {
  const c = PT.cal; c.mes = new Date(c.mes.getFullYear(), c.mes.getMonth() + n, 1);
  const h = hojeD(); c.diaSel = (c.mes.getMonth() === h.getMonth() && c.mes.getFullYear() === h.getFullYear()) ? chaveDia(h) : chaveDia(c.mes);
  ptCalCarregar();
};
function htmlCalGeral(){
  const c = PT.cal; if(!c) return '<div class="card"><div class="vazio">Carregando...</div></div>';
  const ativos = PT.alunos.filter(a => a.ativo && (!c.setor || a.setor === c.setor));
  const atual = c.aluno ? PT.alunos.find(x => x.id === c.aluno) : null;
  const seletor = `<div class="card" style="margin-bottom:16px">
    <div class="pt-filtros" style="margin:0">
      <div class="field" style="flex:2 1 260px;margin:0;position:relative" id="ptCalCaixa"><label for="ptCalBusca">Aluno</label>
        <div style="position:relative">
          <input type="text" id="ptCalBusca" role="combobox" aria-expanded="false" aria-controls="ptCalSug" placeholder="${atual ? esc(atual.nome) : 'Todos os alunos — toque para escolher'}" autocomplete="off" value="${esc(c.busca || '')}" style="width:100%;flex:none;padding-right:38px">
          <span aria-hidden="true" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);pointer-events:none;color:var(--muted)">▾</span>
        </div>
        <div id="ptCalSug" role="listbox" class="hidden" style="position:absolute;left:0;right:0;top:100%;margin-top:4px;z-index:60;background:var(--panel);border:1px solid var(--border);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.15);max-height:340px;overflow:auto"></div></div>
      <div class="field" style="flex:1 1 180px;margin:0"><label>Setor</label>
        <select onchange="ptCalSetor(this.value)"><option value="">Todos os setores</option>${(PT.config.setores || []).map(x => `<option value="${esc(x.id)}" ${c.setor === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">
      <span class="pt-muted">Mostrando:</span><b>${atual ? esc(atual.nome) : (c.setor ? 'Todos os alunos de ' + esc(nomeSetor(c.setor)) : 'Todos os alunos (resumo do dia)')}</b>
      ${atual ? `<button class="btn small" onclick="ptCalAluno('')">Ver todos</button>` : ''}
    </div></div>`;
  if(c.aluno){
    const a = PT.alunos.find(x => x.id === c.aluno);
    if(!a) return seletor;
    return seletor + `<div class="pt-grade2"><div>${htmlCalendario(a, c, false, { sel:'ptCalSel', mes:'ptCalMes', modo:'cal' })}</div>
      <div class="card"><h2>${esc(a.nome)}</h2><div class="pt-muted">${esc(nomeSetor(a.setor))} · ${esc(escalaTexto(a))}</div>
      ${PT.banco[a.id] ? `<div class="pt-banco" style="margin-top:12px"><b class="${corSaldo(+PT.banco[a.id].saldo_min)}">${fmtH(+PT.banco[a.id].saldo_min, true)}</b><span class="pt-muted">banco de horas hoje</span></div>` : ''}
      <div class="pt-acoes"><button class="btn primary" onclick="ptAbrirFicha('${esc(a.id)}','${c.diaSel}')">Abrir ficha completa</button></div></div></div>`;
  }
  // todos os alunos: cada dia mostra o total de horas e quantos vieram
  const hoje = hojeD(); const porAluno = {};
  c.regs.forEach(r => (porAluno[r.aluno_id] = porAluno[r.aluno_id] || []).push(r));
  const porAlunoDia = {}; Object.keys(porAluno).forEach(id => porAlunoDia[id] = agruparPorDia(porAluno[id]));
  const resumoDia = d => {
    const k = chaveDia(d); let mins = 0, vieram = 0, prob = 0, faltas = 0; const linhas = [];
    ativos.forEach(a => {
      const regs = (porAlunoDia[a.id] || {})[k] || []; const cc = calcDia(regs, d < hoje); const meta = metaDia(a, d);
      const p = cc.mot.length && !c.revisadosTodos.has(a.id + '|' + k);
      if(regs.length){ vieram++; mins += cc.mins; }
      if(p) prob++;
      if(meta > 0 && !regs.length && d < hoje && temDiasFixos(a)) faltas++;
      if(regs.length || (meta > 0 && d <= hoje && temDiasFixos(a))) linhas.push({ a, regs, cc, meta, p });
    });
    return { mins, vieram, prob, faltas, linhas };
  };
  const prim = c.mes, ult = new Date(prim.getFullYear(), prim.getMonth() + 1, 0);
  const feriadoDe = d => (PT.pausas || []).find(p => !p.aluno_id && chaveDia(d) >= p.inicio && chaveDia(d) <= p.fim);
  let cel = ''; for(let i = 0; i < prim.getDay(); i++) cel += '<span></span>';
  for(let d = new Date(prim); d <= ult; d = somaDias(d, 1)){
    const k = chaveDia(d); const r = d > hoje ? null : resumoDia(d); const fer = feriadoDe(d);
    let cls = '', txt = '';
    if(fer && (!r || !r.vieram)){ cls = 'fer'; txt = 'feriado'; }
    else if(r && r.prob){ cls = 'inc'; txt = `${r.vieram}·${fmtH(r.mins)}`; }
    else if(r && r.vieram){ cls = 'ok'; txt = `${r.vieram}·${fmtH(r.mins)}`; }
    if(k === chaveDia(hoje)) cls += ' hoje';
    if(k === c.diaSel) cls += ' sel';
    cel += `<button class="${cls}" onclick="ptCalSel('${k}')" aria-label="Dia ${d.getDate()}"><b>${d.getDate()}</b><small>${txt}</small></button>`;
  }
  const p = c.diaSel.split('-'); const dSel = new Date(+p[0], +p[1] - 1, +p[2]);
  const rs = dSel > hoje ? null : resumoDia(dSel); const ferSel = feriadoDe(dSel);
  const podeAvancar = new Date(prim.getFullYear(), prim.getMonth() + 1, 1) <= hoje;
  const detalhe = !rs ? '<div class="pt-muted">Dia que ainda não chegou.</div>'
    : (rs.linhas.length ? rs.linhas.sort((x, y) => (y.p - x.p) || (y.regs.length - x.regs.length) || x.a.nome.localeCompare(y.a.nome)).map(l => `<div class="pt-item" style="cursor:pointer" onclick="ptAbrirFicha('${esc(l.a.id)}','${c.diaSel}')">
        <div class="q"><b>${esc(l.a.nome)}</b>${l.p ? `<span class="pt-tag am">${esc(l.cc.mot.join(', '))}</span>` : ''}
          <div class="pt-muted" style="font-family:var(--mono)">${l.regs.length ? l.regs.map(r => (l.cc.ign[r.id] ? '~' : '') + (r.tipo === 'entrada' ? 'E ' : 'S ') + hhmm(r.ts)).join(' · ') : (chaveDia(dSel) === chaveDia(hoje) ? '<span class="pt-muted">ainda não bateu</span>' : '<span class="pt-neg">não veio</span>')}</div></div>
        <div style="text-align:right"><b>${fmtH(l.cc.mins)}</b><div class="pt-muted">devia ${fmtH(l.meta)}</div></div></div>`).join('') : '<div class="pt-muted">Ninguém devia vir nem veio neste dia.</div>');
  return seletor + `<div class="pt-grade2"><div class="card">
      <div class="pt-cal-topo"><h3>${MESES[prim.getMonth()]} ${prim.getFullYear()}</h3>
        <button class="btn icon" aria-label="Mês anterior" onclick="ptCalMes(-1)">‹</button><button class="btn icon" aria-label="Próximo mês" onclick="ptCalMes(1)" ${podeAvancar ? '' : 'disabled'}>›</button></div>
      <div class="pt-cal-sem"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
      <div class="pt-cal" style="margin-top:4px">${cel}</div>
      <div class="pt-legenda"><span>Em cada dia: quantos alunos vieram · total de horas</span><span><i style="background:var(--pt-am);border-color:var(--pt-amb)"></i>Tem dia para revisar</span><span><i style="background:var(--panel2);border-color:var(--border)"></i>Feriado</span></div>
    </div>
    <div class="card"><div class="pt-muted" style="letter-spacing:.06em;text-transform:uppercase">${SEMANA_LONGA[dSel.getDay()]}, ${p[2]}/${p[1]}/${p[0]}</div>
      ${ferSel ? `<div class="pt-faixa info" style="margin:8px 0">${esc(ferSel.motivo)}: ninguém deve horas.</div>` : ''}
      ${rs ? `<div style="font-weight:700;font-size:15px;margin:6px 0 4px">${rs.vieram} ${rs.vieram === 1 ? 'aluno veio' : 'alunos vieram'} · ${fmtH(rs.mins)} no total${rs.faltas ? ` · <span class="pt-neg">${rs.faltas} ${rs.faltas === 1 ? 'faltou' : 'faltaram'}</span>` : ''}</div>` : ''}
      ${detalhe}</div></div>`;
}

/* ---------- pedidos de ajuste ---------- */
function nomeAluno(id){ const a = PT.alunos.find(x => x.id === id); return a ? a.nome : id; }
function htmlPedidos(){
  const pend = PT.pedidos.filter(p => p.status === 'pendente');
  const feitos = PT.pedidos.filter(p => p.status !== 'pendente').slice(0, 15);
  const dataBR = s => s ? s.split('-').reverse().join('/') : '—';
  return `<div class="card"><h2>Pedidos de ajuste</h2><p class="hint">Quando o aluno esquece de bater o ponto, ele pede aqui. Ao aprovar, a batida entra sozinha na ficha dele.</p>
    ${pend.length ? pend.map(p => `<div class="pt-item"><div class="q"><b>${esc(nomeAluno(p.aluno_id))}</b>
        <div>${p.tipo_alvo === 'saida' ? 'Saída' : 'Entrada'} em <b>${dataBR(p.data)}</b> às <b>${esc(p.horario || '—')}</b></div>
        ${p.motivo ? `<div class="pt-muted">“${esc(p.motivo)}”</div>` : ''}<div class="pt-muted">pedido em ${new Date(p.criado_em).toLocaleString('pt-BR')}</div></div>
        <div class="pt-acoes" style="margin:0"><button class="btn danger" onclick="ptDecidirPedido('${esc(p.id)}',false)">Recusar</button><button class="btn primary" onclick="ptDecidirPedido('${esc(p.id)}',true)">Aprovar</button></div></div>`).join('')
      : '<div class="vazio">Nenhum pedido esperando.</div>'}</div>
    <div class="card"><h2>Resolvidos recentemente</h2>
    ${feitos.map(p => `<div class="pt-item"><div class="q">${esc(nomeAluno(p.aluno_id))} · ${p.tipo_alvo === 'saida' ? 'saída' : 'entrada'} ${dataBR(p.data)} ${esc(p.horario || '')}</div>
      <span class="${p.status === 'aprovado' ? 'pt-pos' : 'pt-neg'}">${p.status === 'aprovado' ? 'aprovado' : 'recusado'}</span></div>`).join('') || '<div class="vazio">Nada ainda.</div>'}</div>`;
}
window.ptDecidirPedido = async (id, aprovar) => {
  const p = PT.pedidos.find(x => x.id === id); if(!p) return;
  try{
    if(aprovar){
      if(!p.data || !p.horario) throw new Error('Pedido sem data ou horário.');
      const [a, m, d] = p.data.split('-').map(Number); const [h, mi] = p.horario.split(':').map(Number);
      const ts = new Date(a, m - 1, d, h, mi).toISOString();
      await api('pontos_registros', { method:'POST', body:{ id: novoId('r'), aluno_id: p.aluno_id, tipo: p.tipo_alvo === 'saida' ? 'saida' : 'entrada', ts, origem:'ajuste-aprovado' } });
    }
    const extra = Object.assign({}, p.extra || {}, { resolvidoEm: new Date().toISOString(), resolvidoPor: (perfil && (perfil.nome || perfil.email)) || 'Administração' });
    await api(`pontos_pedidos?id=eq.${encodeURIComponent(id)}`, { method:'PATCH', body:{ status: aprovar ? 'aprovado' : 'rejeitado', extra } });
    await api('pontos_atividades', { method:'POST', body:{ texto: `${aprovar ? 'Aprovou' : 'Recusou'} pedido de ajuste de ${nomeAluno(p.aluno_id)} (${p.data} ${p.horario}).` }, prefer:'return=minimal' });
    toast(aprovar ? 'Pedido aprovado. A batida entrou na ficha.' : 'Pedido recusado.', 'ok');
    await carregarTudo();
  }catch(e){ toast(e.message, 'err'); }
};

/* ---------- dias para revisar ---------- */
function htmlRevisar(){
  if(!PT.revisar.length) return '<div class="card"><div class="vazio">Nenhum dia para revisar. Tudo certo!</div></div>';
  return `<div class="card"><h2>Para revisar</h2><p class="hint">Dias com batidas que a conta não consegue resolver sozinha. Abra o dia para corrigir, ou marque "Está certo".</p>
    ${PT.revisar.map(r => `<div class="pt-item"><div class="q"><b>${esc(nomeAluno(r.aluno_id))}</b> · ${r.dia.split('-').reverse().join('/')}
      <div style="color:#7a4a00">${esc((r.motivos || []).join(' · '))}</div><div class="pt-muted" style="font-family:var(--mono)">${esc(r.batidas || '')}</div></div>
      <div class="pt-acoes" style="margin:0"><button class="btn" onclick="ptMarcarRevisado('${esc(r.aluno_id)}','${r.dia}')">Está certo</button>
      <button class="btn primary" onclick="ptAbrirFicha('${esc(r.aluno_id)}','${r.dia}')">Abrir dia</button></div></div>`).join('')}</div>`;
}
window.ptMarcarRevisado = async (alunoId, dia) => {
  try{
    await api('pontos_dias_revisados', { method:'POST', body:{ aluno_id: alunoId, dia }, prefer:'resolution=merge-duplicates,return=minimal' });
    toast('Dia marcado como revisado.', 'ok');
    PT.revisar = PT.revisar.filter(r => !(r.aluno_id === alunoId && r.dia === dia));
    if(PT.ficha) { PT.ficha.revisados.add(dia); desenharFicha(); } else desenharAdmin();
  }catch(e){ toast(e.message, 'err'); }
};

/* ---------- férias e feriados ---------- */
function htmlPausas(){
  const dataBR = s => s.split('-').reverse().join('/');
  return `<div class="card"><h2>Férias e feriados</h2><p class="hint">Nesses dias ninguém fica devendo horas. Use "todos os alunos" para feriado e recesso; atestado ou folga de uma pessoa só, escolha o aluno.</p>
    <form class="pt-form" onsubmit="ptSalvarPausa(event)" style="margin-bottom:12px">
      <div class="field"><label>De</label><input type="date" name="inicio" required></div>
      <div class="field"><label>Até</label><input type="date" name="fim" required></div>
      <div class="field"><label>Motivo</label><input type="text" name="motivo" placeholder="Ex.: Feriado, Recesso, Atestado" required></div>
      <div class="field"><label>Para quem</label><select name="aluno"><option value="">Todos os alunos</option>${PT.alunos.filter(a => a.ativo).map(a => `<option value="${esc(a.id)}">${esc(a.nome)}</option>`).join('')}</select></div>
      <div class="field" style="align-self:end"><button class="btn primary" type="submit" style="width:100%;min-height:42px">Adicionar</button></div>
    </form>
    ${PT.pausas.length ? (() => {
      const hj = chaveDia(hojeD());
      const item = p => `<div class="pt-item"><div class="q"><b>${dataBR(p.inicio)}${p.fim !== p.inicio ? ' a ' + dataBR(p.fim) : ''}</b> · ${esc(p.motivo || '')}${p.automatico ? '<span class="pt-tag in">automático</span>' : ''}
        <div class="pt-muted">${SEMANA_LONGA[new Date(p.inicio + 'T12:00:00').getDay()]} · ${p.aluno_id ? esc(nomeAluno(p.aluno_id)) : 'todos os alunos'}</div></div>
        <button class="btn danger small" onclick="ptApagarPausa(${p.id})">Apagar</button></div>`;
      const prox = PT.pausas.filter(p => p.fim >= hj).sort((a, b) => a.inicio < b.inicio ? -1 : 1);
      const pass = PT.pausas.filter(p => p.fim < hj).sort((a, b) => a.inicio < b.inicio ? 1 : -1);
      return `<div style="font-weight:700;margin:6px 0">Próximos</div>${prox.map(item).join('') || '<div class="pt-muted">Nenhum.</div>'}
        ${pass.length ? `<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700;min-height:32px">Já passaram (${pass.length})</summary>${pass.map(item).join('')}</details>` : ''}`;
    })() : '<div class="vazio">Nenhum período cadastrado.</div>'}
    <p class="pt-muted" style="margin:12px 0 0">Os feriados nacionais e o feriado do estado de São Paulo (9 de julho) entram sozinhos todo ano, inclusive a Sexta-feira Santa. Se a igreja trabalhar em algum deles, é só apagar.</p></div>`;
}
window.ptSalvarPausa = async ev => {
  ev.preventDefault();
  const fd = new FormData(ev.target);
  if(fd.get('fim') < fd.get('inicio')) return toast('A data final é antes da inicial.', 'err');
  try{
    await api('pontos_pausas', { method:'POST', body:{ inicio: fd.get('inicio'), fim: fd.get('fim'), motivo: fd.get('motivo'), aluno_id: fd.get('aluno') || null }, prefer:'return=minimal' });
    toast('Período adicionado.', 'ok'); await carregarTudo();
  }catch(e){ toast(e.message, 'err'); }
};
window.ptApagarPausa = async id => {
  if(!await ptPerguntar('Apagar período?', 'Os alunos voltam a dever horas nesses dias.', 'Apagar')) return;
  try{ await api(`pontos_pausas?id=eq.${id}`, { method:'DELETE' }); toast('Período apagado.', 'ok'); await carregarTudo(); }
  catch(e){ toast(e.message, 'err'); }
};

/* ---------- relatório ---------- */
function htmlRelatorio(){
  const link = PT.linkRelatorio ? `${location.origin}/pontos/relatorio.html?c=${encodeURIComponent(PT.linkRelatorio)}` : '';
  const cardLink = `<div class="card"><h2>Relatório no site (link para compartilhar)</h2>
    <p class="hint">Quem tiver o link vê o relatório no navegador, sem login, e filtra por aluno, setor e período. Os números são sempre os de agora. Não aparecem e-mail, telefone nem aniversário.</p>
    ${PT.linkRelatorio === undefined ? '<div class="pt-muted">Carregando...</div>' : (link ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input type="text" readonly value="${esc(link)}" id="ptLinkRel" style="flex:1 1 320px;width:auto;font-family:var(--mono);font-size:13px" onclick="this.select()">
        <button class="btn primary" onclick="ptCopiarLinkRel()">Copiar link</button><a class="btn" href="${esc(link)}" target="_blank" rel="noopener" style="text-decoration:none">Abrir</a></div>
      <div class="pt-acoes"><button class="btn small" onclick="ptNovoLinkRel(true)">Trocar link</button><button class="btn small danger" onclick="ptDesativarLinkRel()">Desativar link</button></div>
      <p class="pt-muted" style="margin:8px 0 0">"Trocar link" cria um endereço novo e o antigo para de funcionar.</p>`
      : `<button class="btn primary" onclick="ptNovoLinkRel(false)">Criar link do relatório</button>`)}</div>`;
  if(PT.linkRelatorio === undefined){ api('pontos_relatorio_links?select=codigo&ativo=eq.true&order=criado_em.desc&limit=1').then(r => { PT.linkRelatorio = (r && r[0] && r[0].codigo) || null; if(PT.aba === 'relatorio' && !PT.ficha) desenharAdmin(); }).catch(() => { PT.linkRelatorio = null; }); }
  return cardLink + `<div class="card"><h2>Relatório de horas</h2><p class="hint">Planilha do Excel com uma aba de resumo (horas de cada mês, banco de horas e dias para revisar) e uma aba com cada dia trabalhado.</p>
    <div class="pt-form" style="max-width:520px"><div class="field"><label>Meses</label><select id="ptRelMeses"><option value="1">Só este mês</option><option value="3" selected>Últimos 3 meses</option><option value="6">Últimos 6 meses</option></select></div>
    <div class="field" style="align-self:end"><button class="btn primary" style="width:100%;min-height:42px" onclick="ptBaixarRelatorio(this)">Baixar relatório</button></div></div></div>`;
}
window.ptNovoLinkRel = async trocar => {
  if(trocar && !await ptPerguntar('Trocar o link?', 'O link antigo para de funcionar. Quem tinha o antigo vai precisar do novo.', 'Trocar')) return;
  try{ PT.linkRelatorio = await rpc('pontos_relatorio_novo_link', {}); toast('Link criado.', 'ok'); desenharAdmin(); }catch(e){ toast(e.message, 'err'); }
};
window.ptDesativarLinkRel = async () => {
  if(!await ptPerguntar('Desativar o link?', 'Ninguém mais consegue abrir o relatório por esse link.', 'Desativar')) return;
  try{ await api('pontos_relatorio_links?ativo=eq.true', { method:'PATCH', body:{ ativo:false }, prefer:'return=minimal' }); PT.linkRelatorio = null; toast('Link desativado.', 'ok'); desenharAdmin(); }catch(e){ toast(e.message, 'err'); }
};
window.ptCopiarLinkRel = async () => {
  const el = $('ptLinkRel'); if(!el) return;
  try{ await navigator.clipboard.writeText(el.value); }catch(e){ el.select(); try{ document.execCommand('copy'); }catch(e2){} }
  toast('Link copiado.', 'ok');
};
function carregarXLSX(){
  if(window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = erro; document.head.appendChild(s); });
}
window.ptBaixarRelatorio = async btn => {
  const n = +($('ptRelMeses').value || 3);
  btn.disabled = true; const txt = btn.textContent; btn.textContent = 'Gerando...';
  try{
    const XLSX = await carregarXLSX();
    const hoje = hojeD();
    const ini = new Date(hoje.getFullYear(), hoje.getMonth() - (n - 1), 1), fim = somaDias(hoje, 1);
    const regs = []; let off = 0;
    while(true){
      const pag = await api(`pontos_registros?select=id,aluno_id,tipo,ts,origem,par_id&ts=gte.${encodeURIComponent(isoMeiaNoite(somaDias(ini, -1)))}&ts=lt.${encodeURIComponent(isoMeiaNoite(somaDias(fim, 1)))}&order=ts&limit=1000&offset=${off}`);
      regs.push(...(pag || [])); if(!pag || pag.length < 1000) break; off += 1000;
    }
    const porAluno = {}; regs.forEach(r => (porAluno[r.aluno_id] = porAluno[r.aluno_id] || []).push(r));
    const abL = await api(`pontos_abonos?select=aluno_id,dia,minutos,motivo&dia=gte.${chaveDia(ini)}&dia=lt.${chaveDia(fim)}`).catch(() => []);
    const abonos = {}; (abL || []).forEach(x => abonos[x.aluno_id + '|' + x.dia] = (abonos[x.aluno_id + '|' + x.dia] || 0) + +x.minutos);
    const meses = []; for(let i = 0; i < n; i++){ const d = new Date(ini.getFullYear(), ini.getMonth() + i, 1); meses.push({ k: `${d.getFullYear()}-${z(d.getMonth() + 1)}`, nome: `${MESES[d.getMonth()]}/${d.getFullYear()}` }); }
    const resumo = [], dias = [];
    PT.alunos.filter(a => a.ativo || (porAluno[a.id] || []).length).forEach(a => {
      const porDia = agruparPorDia(porAluno[a.id] || []);
      const totMes = {}; let devia = 0, abT = 0;
      for(let d = new Date(ini); d < fim; d = somaDias(d, 1)){
        const k = chaveDia(d); const c = calcDia(porDia[k] || [], d < hoje); const meta = metaDia(a, d);
        const ab = abonos[a.id + '|' + k] || 0; abT += ab;
        devia += meta; totMes[k.slice(0, 7)] = (totMes[k.slice(0, 7)] || 0) + c.mins;
        if((porDia[k] || []).length || ab) dias.push({ 'Nome': a.nome, 'RA': a.ra || '', 'Setor': nomeSetor(a.setor), 'Data': k.split('-').reverse().join('/'),
          'Batidas': (porDia[k] || []).map(r => (r.tipo === 'entrada' ? 'E ' : 'S ') + hhmm(r.ts) + (c.ign[r.id] ? ' (ignorada)' : '')).join('  '),
          'Horas': Math.round(c.mins / 60 * 100) / 100, 'Abono': Math.round(ab / 60 * 100) / 100, 'Devia': Math.round(meta / 60 * 100) / 100, 'Observação': ab ? 'Abono de horas' : c.mot.join(', ') });
      }
      const linha = { 'Nome': a.nome, 'RA': a.ra || '', 'Setor': nomeSetor(a.setor), 'Situação': a.ativo ? 'Ativo' : 'Inativo', 'Carga (h/sem)': a.horas_semana ? +a.horas_semana : '', 'Escala': escalaTexto(a) };
      meses.forEach(m => linha[`${m.nome} (h)`] = Math.round((totMes[m.k] || 0) / 60 * 100) / 100);
      const trab = Object.values(totMes).reduce((s, v) => s + v, 0);
      linha['Total no período (h)'] = Math.round(trab / 60 * 100) / 100;
      linha['Abonos no período (h)'] = Math.round(abT / 60 * 100) / 100;
      linha['Devia no período (h)'] = Math.round(devia / 60 * 100) / 100;
      linha['Saldo do período (h)'] = Math.round((trab + abT - devia) / 60 * 100) / 100;
      const b = PT.banco[a.id]; linha['Banco de horas hoje (h)'] = b ? Math.round(+b.saldo_min / 60 * 100) / 100 : '';
      linha['Dias para revisar'] = PT.revisar.filter(r => r.aluno_id === a.id).length;
      resumo.push(linha);
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), 'Resumo');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dias.length ? dias : [{ Nome: 'Nenhum registro no período' }]), 'Por dia');
    XLSX.writeFile(wb, `pontos-${chaveDia(hoje)}.xlsx`);
    toast('Relatório baixado.', 'ok');
  }catch(e){ toast('Não foi possível gerar o relatório: ' + e.message, 'err'); }
  finally{ btn.disabled = false; btn.textContent = txt; }
};

/* =====================================================================
   ADMIN — ficha do aluno
===================================================================== */
window.ptAbrirFicha = async (id, dia) => {
  const sel = dia ? (() => { const p = dia.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); })() : hojeD();
  PT.ficha = { id, novo: false, mes: inicioMes(sel), diaSel: chaveDia(sel), regs: [], revisados: new Set(), hist: [] };
  $('paginaPontos').innerHTML = '<div class="card"><div class="vazio">Carregando...</div></div>';
  window.scrollTo(0, 0);
  try{ await carregarFicha(id); desenharFicha(); }catch(e){ toast(e.message, 'err'); }
};
window.ptNovoAluno = () => { PT.ficha = { id: null, novo: true, mes: inicioMes(hojeD()), diaSel: chaveDia(hojeD()), regs: [], revisados: new Set(), hist: [] }; desenharFicha(); window.scrollTo(0, 0); };
window.ptVoltar = () => { PT.ficha = null; desenharAdmin(); window.scrollTo(0, 0); };

async function carregarFicha(id, silencioso){
  const f = PT.ficha; if(!f) return;
  const ini = somaDias(f.mes, -1), fim = new Date(f.mes.getFullYear(), f.mes.getMonth() + 1, 2);
  const [regs, rev, hist, abonos] = await Promise.all([
    api(`pontos_registros?select=*&aluno_id=eq.${encodeURIComponent(id)}&ts=gte.${encodeURIComponent(ini.toISOString())}&ts=lt.${encodeURIComponent(fim.toISOString())}&order=ts`),
    api(`pontos_dias_revisados?select=dia&aluno_id=eq.${encodeURIComponent(id)}`),
    PT.modo === 'admin' ? api(`pontos_registros_historico?select=*&aluno_id=eq.${encodeURIComponent(id)}&order=quando.desc&limit=15`).catch(() => []) : Promise.resolve([]),
    api(`pontos_abonos?select=*&aluno_id=eq.${encodeURIComponent(id)}&dia=gte.${chaveDia(ini)}&dia=lt.${chaveDia(fim)}`).catch(() => [])
  ]);
  f.regs = regs || []; f.revisados = new Set((rev || []).map(r => r.dia)); f.hist = hist || [];
  f.abonos = {}; (abonos || []).forEach(x => (f.abonos[x.dia] = f.abonos[x.dia] || []).push(x));
}

// Números do mês aberto no calendário (até hoje, se for o mês atual)
const temDiasFixos = a => !!(a && !a.por_demanda && a.dias_semana && a.dias_semana.length);
function resumoMes(a, f){
  const hoje = hojeD(); const porDia = agruparPorDia(f.regs || []);
  const prim = f.mes, ult = new Date(prim.getFullYear(), prim.getMonth() + 1, 0);
  const fim = ult < hoje ? ult : hoje;
  let devia = 0, trab = 0, ab = 0, faltas = 0;
  for(let d = new Date(prim); d <= fim; d = somaDias(d, 1)){
    const k = chaveDia(d); const c = calcDia(porDia[k] || [], d < hoje); const meta = metaDia(a, d);
    const abd = ((f.abonos || {})[k] || []).reduce((s2, x) => s2 + +x.minutos, 0);
    devia += meta; trab += c.mins; ab += abd;
    if(meta > 0 && !c.mins && !abd && d < hoje && temDiasFixos(a)) faltas++;
  }
  return { devia, trab, ab, saldo: trab + ab - devia, faltas, ateHoje: fim === hoje, nome: MESES[prim.getMonth()] };
}
function htmlResumoMes(a, f){
  if(!f || !f.mes) return '';
  const r = resumoMes(a, f);
  return `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-soft)">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap">
      <b style="text-transform:capitalize">Em ${r.nome}${r.ateHoje ? ' (até hoje)' : ''}</b>
      <span class="${corSaldo(r.saldo)}">${fmtH(r.saldo, true)} no mês</span></div>
    <div class="pt-form" style="margin-top:8px">
      <div class="pt-faixa info" style="margin:0">Devia no mês<br><b>${fmtH(r.devia)}</b></div>
      <div class="pt-faixa info" style="margin:0">Trabalhou no mês<br><b>${fmtH(r.trab)}</b>${r.ab ? `<br><span style="color:#5b21b6">+ ${fmtH(r.ab)} de abono</span>` : ''}</div>
    </div>
    ${r.faltas ? `<div class="pt-muted" style="margin-top:6px">${r.faltas} ${r.faltas === 1 ? 'dia de escala sem nenhuma hora' : 'dias de escala sem nenhuma hora'} neste mês.</div>` : ''}
    <div class="pt-muted" style="margin-top:4px">Troque o mês nas setas do calendário.</div></div>`;
}
function htmlCalendario(a, f, admin, nav){
  const hNav = nav || { sel:'ptSelDia', mes:'ptMes', modo: admin ? 'admin' : 'aluno' };
  const hoje = hojeD();
  const porDia = agruparPorDia(f.regs);
  const prim = f.mes, ult = new Date(prim.getFullYear(), prim.getMonth() + 1, 0);
  let cel = '';
  for(let i = 0; i < prim.getDay(); i++) cel += '<span></span>';
  for(let d = new Date(prim); d <= ult; d = somaDias(d, 1)){
    const k = chaveDia(d); const regs = porDia[k] || []; const passado = d < hoje;
    const c = calcDia(regs, passado); const meta = metaDia(a, d); const pausa = emPausa(a, d);
    const ab = ((f.abonos || {})[k] || []).reduce((s, x) => s + +x.minutos, 0);
    let cls = '', h = '';
    if(d > hoje){ cls = meta ? 'dever' : ''; h = meta ? '' : ''; }
    else if(ab > 0 && !(c.mot.length && !f.revisados.has(k))){ cls = 'abono'; const pres = ((f.abonos || {})[k] || []).every(x => /^beneficio_/.test(x.tipo)); h = pres ? 'presente' : (c.mins ? fmtH(c.mins) + '+ab' : 'abono'); }
    else if(c.mot.length && !f.revisados.has(k)){ cls = 'inc'; h = c.mins ? fmtH(c.mins) : '?'; }
    else if(pausa && !regs.length){ cls = 'fer'; h = 'folga'; }
    else if(meta > 0 && c.mins === 0 && !c.aberto){ if(temDiasFixos(a)){ cls = passado ? 'falta' : 'dever'; h = passado ? '0h' : ''; } }
    else if(c.mins > 0 && meta === 0){ cls = 'extra'; h = fmtH(c.mins); }
    else if(c.mins > 0){ cls = 'ok'; h = c.turnos && ehConservacao(a) ? `${c.turnos}×4h` : fmtH(c.mins); }
    else if(c.aberto){ cls = 'ok'; h = 'aberto'; }
    if(k === chaveDia(hoje)) cls += ' hoje';
    if(k === f.diaSel) cls += ' sel';
    cel += `<button class="${cls}" onclick="${hNav.sel}('${k}')" aria-label="Dia ${d.getDate()}"><b>${d.getDate()}</b><small>${h}</small></button>`;
  }
  const podeAvancar = new Date(prim.getFullYear(), prim.getMonth() + 1, 1) <= hoje;
  return `<div class="card">
    <div class="pt-cal-topo"><h3>${MESES[prim.getMonth()]} ${prim.getFullYear()}</h3>
      <button class="btn icon" aria-label="Mês anterior" onclick="${hNav.mes}(-1)">‹</button><button class="btn icon" aria-label="Próximo mês" onclick="${hNav.mes}(1)" ${podeAvancar ? '' : 'disabled'}>›</button></div>
    <div class="pt-cal-sem"><span>D</span><span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span></div>
    <div class="pt-cal" style="margin-top:4px">${cel}</div>
    <div class="pt-legenda"><span><i style="background:var(--pt-ok);border-color:var(--pt-okb)"></i>Fez as horas</span><span><i style="background:var(--pt-red);border-color:var(--pt-redb)"></i>Faltou</span>
      <span><i style="background:var(--pt-am);border-color:var(--pt-amb)"></i>Para revisar</span><span><i style="background:var(--pt-ex);border-color:var(--pt-exb)"></i>Hora extra</span>
      <span><i style="background:var(--panel2);border-color:var(--border)"></i>Folga/feriado</span><span><i style="background:#f1eafd;border-color:#d6c6f5"></i>Abono / presente</span></div>
  </div>${htmlDia(a, f, porDia, hNav.modo)}`;
}
function htmlDia(a, f, porDia, modo){
  const admin = modo === 'admin';
  const p = f.diaSel.split('-'); const d = new Date(+p[0], +p[1] - 1, +p[2]);
  const regs = porDia[f.diaSel] || []; const hoje = hojeD(); const passado = d < hoje;
  const c = calcDia(regs, passado); const meta = metaDia(a, d); const pausa = emPausa(a, d);
  const abonos = (f.abonos || {})[f.diaSel] || []; const ab = abonos.reduce((s, x) => s + +x.minutos, 0);
  const efeito = d > hoje ? null : c.mins + ab - meta;
  let resumo = pausa ? `${esc(pausa.motivo || 'Folga')}: não deve horas.` : (meta ? `Devia ${fmtH(meta)}` : 'Não é dia de trabalho');
  if(d <= hoje) resumo += regs.length ? ` · fez ${fmtH(c.mins)}${c.aberto ? ' (turno aberto desde ' + hhmm(c.aberto.ts) + ')' : ''}` : (meta && passado ? ' · não veio' : '');
  const problema = c.mot.length && !f.revisados.has(f.diaSel);
  const linhas = regs.map(r => {
    const ign = c.ign[r.id];
    const futuro = new Date(r.ts) > new Date();
    return `<div class="pt-batida ${ign ? 'ign' : ''}"><span class="h">${hhmm(r.ts)}</span><span class="t">${r.tipo === 'entrada' ? 'Entrada' : 'Saída'}</span>
      <span class="o">${ign ? `<span class="pt-tag am">${esc(ign)}</span>` : esc(ORIGEM[r.origem] || r.origem || '')}${r.par_id ? ' · turno' : ''}${futuro ? ' · termina às ' + hhmm(r.ts) : ''}</span>
      ${admin ? `<button class="btn small" onclick="ptEditarBatida('${esc(r.id)}')">Editar</button><button class="btn small danger" onclick="ptApagarBatida('${esc(r.id)}')">Apagar</button>` : ''}</div>`;
  }).join('');
  return `<div class="card">
    <div class="pt-muted" style="letter-spacing:.06em;text-transform:uppercase">${SEMANA_LONGA[d.getDay()]}, ${p[2]}/${p[1]}/${p[0]}</div>
    <div style="font-weight:700;font-size:15px;margin:6px 0 10px">${resumo}</div>
    ${problema ? `<div class="pt-faixa am" style="margin:0 0 10px">Para revisar: ${esc(c.mot.join(', '))}. As batidas riscadas não entram na conta.</div>` : ''}
    ${linhas || '<div class="pt-muted" style="margin-bottom:8px">Nenhuma batida neste dia.</div>'}
    ${abonos.map(x => `<div class="pt-faixa ab" style="margin:0 0 6px">${x.tipo === 'beneficio_domingo' ? `${fmtH(+x.minutos)} de presente · a igreja não abre no domingo e dá essas horas aos alunos da limpeza com 30h` : x.tipo === 'beneficio_segunda' ? `${fmtH(+x.minutos)} de presente · a segunda-feira é dada de presente${x.autorizado_nome ? ' por ' + esc(x.autorizado_nome) : ''}` : `Abono de ${fmtH(+x.minutos)} · ${esc(x.motivo)}${x.autorizado_nome ? ' · autorizado por ' + esc(x.autorizado_nome) : ''}`}
      ${admin ? `<button class="btn small" style="margin-left:auto" onclick="ptTirarAbono(${x.id})">Tirar abono</button>` : ''}</div>`).join('')}
    ${efeito === null ? '' : `<div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid var(--border-soft);font-size:14px"><span>Efeito no banco de horas</span><b class="${corSaldo(efeito)}">${fmtH(efeito, true)}</b></div>`}
    <div class="pt-acoes">
      ${admin ? `<button class="btn" onclick="ptNovaBatida()">+ Batida</button><button class="btn" onclick="ptLancarHoras()">+ Lançar horas</button>
        ${problema ? `<button class="btn primary" onclick="ptMarcarRevisado('${esc(a.id)}','${f.diaSel}')">Está certo</button>` : ''}`
      : modo === 'cal' ? `<button class="btn primary" onclick="ptAbrirFicha('${esc(a.id)}','${f.diaSel}')">Abrir ficha e corrigir</button>`
      : ((!ehConservacao(a) && (problema || (meta && passado && !c.mins))) ? `<button class="btn primary" onclick="ptPedirAjuste()">Pedir ajuste deste dia</button>` : '')}
    </div></div>`;
}
window.ptSelDia = k => { PT.ficha.diaSel = k; desenhar(); };
window.ptMes = async n => {
  const f = PT.ficha; f.mes = new Date(f.mes.getFullYear(), f.mes.getMonth() + n, 1);
  const hoje = hojeD(); f.diaSel = (f.mes.getMonth() === hoje.getMonth() && f.mes.getFullYear() === hoje.getFullYear()) ? chaveDia(hoje) : chaveDia(f.mes);
  try{ await carregarFicha(f.id); desenhar(); }catch(e){ toast(e.message, 'err'); }
};

function alunoDaFicha(){
  const f = PT.ficha;
  if(f.novo) return f.rascunho || (f.rascunho = { id: null, nome: '', ra: '', email: '', setor: ((PT.config.setores || [])[0] || {}).id || '', nivel: 'FAC', bolsa: '', horas_semana: null, dias_semana: [], dias_semana_b: null, semana_a_ref: null, por_demanda: false, ativo: true, telefone: '', observacao: '', inicio_banco: chaveDia(hojeD()) });
  return PT.alunos.find(a => a.id === f.id);
}
function desenharFicha(){
  const el = $('paginaPontos'); const f = PT.ficha; const a = alunoDaFicha();
  if(!a){ PT.ficha = null; return desenharAdmin(); }
  const b = PT.banco[a.id];
  const setores = PT.config.setores || [];
  const diasSel = a.dias_semana || [];
  const ini = (a.nome || '?').split(' ').filter(Boolean); const sigla = ((ini[0] || ' ')[0] + (ini.length > 1 ? ini[ini.length - 1][0] : '')).toUpperCase();
  const alt = !!(a.dias_semana_b && a.dias_semana_b.length);
  el.innerHTML = `
    <button class="btn" onclick="ptVoltar()" style="margin-bottom:12px">‹ Voltar para Pontos</button>
    <div class="card" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
      <span class="pt-ini" style="width:52px;height:52px;font-size:18px;background:var(--accent);color:#fff">${esc(sigla)}</span>
      <div style="flex:1;min-width:200px"><div style="font-size:21px;font-weight:800">${esc(a.nome || 'Novo aluno')}</div>
        <div class="pt-muted">${a.ra ? 'RA ' + esc(a.ra) + ' · ' : ''}${esc(nomeSetor(a.setor))}${a.bolsa ? ' · bolsa ' + esc(a.bolsa) : ''}</div></div>
      ${!f.novo ? `<div class="pt-acoes" style="margin:0">${ehConservacao(a) ? `<button class="btn primary" onclick="ptTurnoPor()">Lançar turno de 4h agora</button>` : `<button class="btn primary" onclick="ptBaterPor()">Bater ponto agora</button>`}</div>` : ''}
    </div>
    <div class="pt-grade2">
      <div>
        ${f.novo ? '' : `<div class="card"><h2>Banco de horas</h2>
          ${b ? `<div class="pt-banco"><b class="${corSaldo(+b.saldo_min)}">${fmtH(+b.saldo_min, true)}</b><span class="pt-muted">${+b.saldo_min < -0.5 ? 'devendo' : (+b.saldo_min > 0.5 ? 'de crédito' : 'em dia')}</span></div>
            <div class="pt-muted" style="margin-top:4px">Total desde ${(b.inicio || '').split('-').reverse().join('/')} até hoje</div>
            <div class="pt-form" style="margin-top:8px"><div class="pt-faixa info" style="margin:0">Devia trabalhar<br><b>${fmtH(+b.meta_min)}</b></div><div class="pt-faixa info" style="margin:0">Trabalhou + abonos<br><b>${fmtH(+b.trabalhado_min)}</b></div></div>
            ${htmlResumoMes(a, f)}
            <div class="pt-acoes"><button class="btn" onclick="ptAbonar()">Abonar horas</button></div>`
          : '<div class="pt-muted">Ainda sem batidas, ou aluno inativo.</div>'}</div>`}
        <form class="card" id="ptFormAluno" onsubmit="ptSalvarAluno(event)">
          <h2>${f.novo ? 'Cadastrar aluno' : 'Dados e escala'}</h2>
          <div class="pt-form" style="margin-top:10px">
            <div class="field" style="grid-column:1/-1"><label>Nome completo</label><input type="text" name="nome" required value="${esc(a.nome || '')}"></div>
            <div class="field"><label>RA</label><input type="text" name="ra" value="${esc(a.ra || '')}"></div>
            <div class="field"><label>E-mail do login</label><input type="email" name="email" value="${esc(a.email || '')}" placeholder="e-mail que o aluno usa"></div>
            <div class="field"><label>Setor</label><select name="setor">${setores.map(s => `<option value="${esc(s.id)}" ${a.setor === s.id ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></div>
            <div class="field"><label>Nível</label><select name="nivel"><option value="EM" ${a.nivel === 'EM' ? 'selected' : ''}>Ensino Médio</option><option value="FAC" ${a.nivel !== 'EM' ? 'selected' : ''}>Faculdade</option></select></div>
            <div class="field"><label>Bolsa</label><input type="text" name="bolsa" value="${esc(a.bolsa || '')}"></div>
            <div class="field"><label>Horas por semana</label><input type="number" name="horas_semana" min="0" max="60" step="0.5" value="${a.horas_semana == null ? '' : +a.horas_semana}"></div>
            <div class="field"><label>Telefone</label><input type="text" name="telefone" value="${esc(a.telefone || '')}"></div>
            <div class="field"><label>Banco de horas desde</label><input type="date" name="inicio_banco" value="${esc(a.inicio_banco || '')}"></div>
          </div>
          ${!f.novo ? `<div class="pt-faixa ${a.user_id ? 'ok' : 'info'}">${a.user_id ? 'Login ligado: o aluno já entra pelo app.' : (a.email ? 'Esperando o aluno criar a conta no app com este e-mail.' : 'Sem e-mail: o aluno ainda não consegue entrar pelo app.')}</div>` : ''}
          <div style="margin:14px 0 6px;font-weight:700">Dias que precisa ir${alt ? ' — semana 1' : ''}</div>
          <div class="pt-dias" data-grupo="a">${DIAS.slice(1).concat('dom').map(d => `<button type="button" class="${diasSel.includes(d) ? 'on' : ''}" data-d="${d}" onclick="this.classList.toggle('on');ptResumoDias()">${DIAS_NOME[d]}</button>`).join('')}</div>
          <div id="ptDiasB" class="${alt ? '' : 'hidden'}"><div style="margin:12px 0 6px;font-weight:700">Dias da semana 2</div>
            <div class="pt-dias" data-grupo="b">${DIAS.slice(1).concat('dom').map(d => `<button type="button" class="${(a.dias_semana_b || []).includes(d) ? 'on' : ''}" data-d="${d}" onclick="this.classList.toggle('on')">${DIAS_NOME[d]}</button>`).join('')}</div>
            <div class="field" style="margin-top:8px"><label>Uma segunda-feira que foi semana 1</label><input type="date" name="semana_a_ref" value="${esc(a.semana_a_ref || '')}"></div></div>
          <div class="pt-faixa info" id="ptResumoDias"></div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:10px">
            <label class="pt-chk"><input type="checkbox" name="alternada" ${alt ? 'checked' : ''} onchange="document.getElementById('ptDiasB').classList.toggle('hidden',!this.checked)"> Escala alternada (semana 1 e semana 2 diferentes)</label>
            <label class="pt-chk"><input type="checkbox" name="por_demanda" ${a.por_demanda ? 'checked' : ''} onchange="ptResumoDias()"> Sem dias fixos (de acordo com a demanda)</label>
            <label class="pt-chk"><input type="checkbox" name="ativo" ${a.ativo ? 'checked' : ''}> Aluno ativo</label>
          </div>
          <div class="field" style="margin-top:10px"><label>Observação</label><textarea name="observacao" rows="2">${esc(a.observacao || '')}</textarea></div>
          <div class="pt-acoes"><button class="btn primary" type="submit">${f.novo ? 'Cadastrar' : 'Salvar dados'}</button></div>
        </form>
      </div>
      <div>${f.novo ? '<div class="card"><div class="vazio">O calendário aparece depois de cadastrar.</div></div>' : htmlCalendario(a, f, true) + htmlHistorico()}</div>
    </div>`;
  ptResumoDias();
}
window.ptResumoDias = () => {
  const form = $('ptFormAluno'); const out = $('ptResumoDias'); if(!form || !out) return;
  const hs = +form.horas_semana.value || 0;
  const dias = Array.from(form.querySelectorAll('[data-grupo="a"] button.on')).map(b => b.dataset.d);
  if(form.por_demanda.checked) out.textContent = hs ? `Sem dias fixos: a carga de ${hs}h é espalhada pela semana (${fmtH(hs * 60 / 7)} por dia).` : 'Cadastre as horas por semana.';
  else if(!dias.length) out.textContent = 'Marque os dias em que o aluno precisa ir.';
  else out.textContent = hs ? `${hs}h ÷ ${dias.length} dia${dias.length > 1 ? 's' : ''} = ${fmtH(hs * 60 / dias.length)} em cada dia marcado. Nos outros dias não deve nada.` : 'Cadastre as horas por semana.';
};
document.addEventListener('input', e => { if(e.target && e.target.name === 'horas_semana' && e.target.closest('#ptFormAluno')) window.ptResumoDias(); });

window.ptSalvarAluno = async ev => {
  ev.preventDefault();
  const f = PT.ficha; const form = ev.target; const fd = new FormData(form);
  const diasA = Array.from(form.querySelectorAll('[data-grupo="a"] button.on')).map(b => b.dataset.d);
  const alt = form.alternada.checked;
  const diasB = alt ? Array.from(form.querySelectorAll('[data-grupo="b"] button.on')).map(b => b.dataset.d) : null;
  const email = (fd.get('email') || '').trim().toLowerCase();
  const corpo = {
    nome: (fd.get('nome') || '').trim(), ra: (fd.get('ra') || '').trim() || null, email: email || null,
    setor: fd.get('setor'), nivel: fd.get('nivel'), bolsa: (fd.get('bolsa') || '').trim() || null,
    horas_semana: fd.get('horas_semana') === '' ? null : +fd.get('horas_semana'),
    telefone: (fd.get('telefone') || '').trim() || null, observacao: (fd.get('observacao') || '').trim() || null,
    inicio_banco: fd.get('inicio_banco') || null,
    dias_semana: diasA.length ? diasA : null, dias_semana_b: alt && diasB && diasB.length ? diasB : null,
    semana_a_ref: alt ? (fd.get('semana_a_ref') || null) : null,
    por_demanda: form.por_demanda.checked, ativo: form.ativo.checked
  };
  if(alt && !corpo.dias_semana_b) return toast('Escala alternada marcada: marque os dias da semana 2, ou desmarque "Escala alternada".', 'err');
  if(alt && !corpo.semana_a_ref){ corpo.semana_a_ref = chaveDia(segundaDa(hojeD())); toast('Esta semana ficou como a semana 1 da escala alternada.', 'ok'); }
  const btn = form.querySelector('[type=submit]'); btn.disabled = true;
  try{
    if(f.novo){
      corpo.id = novoId('s');
      await api('pontos_alunos', { method:'POST', body: corpo });
      await api('pontos_atividades', { method:'POST', body:{ texto: `Cadastrou o aluno ${corpo.nome}.` }, prefer:'return=minimal' });
      toast('Aluno cadastrado.', 'ok');
      PT.ficha = { id: corpo.id, novo: false, mes: inicioMes(hojeD()), diaSel: chaveDia(hojeD()), regs: [], revisados: new Set(), hist: [] };
    }else{
      const antes = PT.alunos.find(a => a.id === f.id);
      if(antes && antes.email && antes.email !== corpo.email && antes.user_id) corpo.user_id = null; // trocou o e-mail: desliga o login antigo
      await api(`pontos_alunos?id=eq.${encodeURIComponent(f.id)}`, { method:'PATCH', body: corpo });
      await api('pontos_atividades', { method:'POST', body:{ texto: `Alterou os dados de ${corpo.nome}.` }, prefer:'return=minimal' });
      toast('Dados salvos.', 'ok');
    }
    await carregarAdmin(); desenharFicha();
  }catch(e){
    const m = /duplicate|unique|23505/i.test(e.message) ? (/email/i.test(e.message) ? 'Esse e-mail já está em outro aluno.' : (/ra/i.test(e.message) ? 'Esse RA já está em outro aluno.' : 'Já existe outro aluno com esse RA ou e-mail.')) : e.message;
    toast(m, 'err');
  }finally{ btn.disabled = false; }
};

function htmlHistorico(){
  const h = PT.ficha.hist || []; if(!h.length) return '';
  const desc = x => { const r = x.depois || x.antes || {}; return `${r.tipo === 'saida' ? 'saída' : 'entrada'} de ${r.ts ? new Date(r.ts).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit' }) : ''}`; };
  return `<div class="card"><details><summary style="cursor:pointer;font-weight:700;min-height:32px">Histórico de mudanças</summary>
    ${h.map(x => `<div class="pt-item"><div class="q">${x.acao === 'criou' ? 'Criou' : x.acao === 'apagou' ? 'Apagou' : 'Mudou'} ${desc(x)}${x.acao === 'mudou' && x.antes && x.depois && x.antes.ts !== x.depois.ts ? ` (era ${hhmm(x.antes.ts)})` : ''}
      <div class="pt-muted">${new Date(x.quando).toLocaleString('pt-BR')}</div></div></div>`).join('')}</details></div>`;
}

/* ---------- abono de horas (horas perdoadas) ---------- */
window.ptAbonar = () => {
  const hoje = chaveDia(somaDias(hojeD(), -1));
  ptFormulario('Abonar horas', `<p class="pt-muted" style="margin-top:0">Perdoa o que o aluno deve no período. Cada dia coberto aparece no calendário como "abono", com o motivo e quem autorizou. As horas a mais que ele já fez são descontadas antes.</p>
    <div class="pt-form"><div class="field"><label>De</label><input type="date" name="ini" required value="${esc((alunoDaFicha() || {}).inicio_banco || '')}"></div>
    <div class="field"><label>Até</label><input type="date" name="fim" required value="${hoje}" max="${chaveDia(hojeD())}"></div></div>
    <div class="field"><label>Motivo</label><input type="text" name="motivo" required value="Horas perdoadas pela administração"></div>`,
    async fd => {
      const r = await rpc('pontos_abonar', { p_aluno: PT.ficha.id, p_inicio: fd.get('ini'), p_fim: fd.get('fim'), p_motivo: fd.get('motivo') });
      toast(r && r.dias ? `Abono de ${fmtH(+r.minutos)} em ${r.dias} dias.` : ((r && r.mensagem) || 'Nada a abonar.'), 'ok');
      await recarregarFicha();
    });
};
window.ptTirarAbono = async id => {
  if(!await ptPerguntar('Tirar o abono deste dia?', 'As horas voltam a contar como devidas.', 'Tirar abono')) return;
  try{ await api(`pontos_abonos?id=eq.${id}`, { method:'DELETE' }); toast('Abono retirado.', 'ok'); await recarregarFicha(); }catch(e){ toast(e.message, 'err'); }
};

/* ---------- mexer nas batidas (admin) ---------- */
function diaSelDate(){ const p = PT.ficha.diaSel.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
window.ptNovaBatida = () => {
  ptFormulario('Nova batida', `<div class="field"><label>Tipo</label><select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></div>
    <div class="field"><label>Dia</label><input type="date" name="dia" required value="${PT.ficha.diaSel}"></div><div class="field"><label>Horário</label><input type="time" name="hora" required></div>`,
    async fd => {
      const [y, m, d] = fd.get('dia').split('-').map(Number); const [h, mi] = fd.get('hora').split(':').map(Number);
      await api('pontos_registros', { method:'POST', body:{ id: novoId('r'), aluno_id: PT.ficha.id, tipo: fd.get('tipo'), ts: new Date(y, m - 1, d, h, mi).toISOString(), origem:'manual-admin' }, prefer:'return=minimal' });
      toast('Batida adicionada.', 'ok'); await recarregarFicha();
    });
};
window.ptLancarHoras = () => {
  ptFormulario('Lançar horas', `<p class="pt-muted" style="margin-top:0">Cria a entrada e a saída juntas. Elas contam inteiras, mesmo se já houver outro turno no mesmo horário.</p>
    <div class="field"><label>Dia</label><input type="date" name="dia" required value="${PT.ficha.diaSel}"></div>
    <div class="pt-form"><div class="field"><label>Entrada</label><input type="time" name="ini" required></div><div class="field"><label>Saída</label><input type="time" name="fim" required></div></div>`,
    async fd => {
      const [y, m, d] = fd.get('dia').split('-').map(Number);
      const [h1, m1] = fd.get('ini').split(':').map(Number), [h2, m2] = fd.get('fim').split(':').map(Number);
      const e = new Date(y, m - 1, d, h1, m1), s = new Date(y, m - 1, d, h2, m2);
      if(s <= e) throw new Error('A saída precisa ser depois da entrada.');
      const par = novoId('p');
      await api('pontos_registros', { method:'POST', body:[
        { id: novoId('r'), aluno_id: PT.ficha.id, tipo:'entrada', ts: e.toISOString(), origem:'manual-admin', par_id: par },
        { id: novoId('r'), aluno_id: PT.ficha.id, tipo:'saida', ts: s.toISOString(), origem:'manual-admin', par_id: par }], prefer:'return=minimal' });
      toast(`Lançadas ${fmtH((s - e) / 6e4)}.`, 'ok'); await recarregarFicha();
    });
};
window.ptEditarBatida = id => {
  const r = PT.ficha.regs.find(x => x.id === id); if(!r) return;
  const d = new Date(r.ts);
  ptFormulario('Editar batida', `<div class="field"><label>Tipo</label><select name="tipo"><option value="entrada" ${r.tipo === 'entrada' ? 'selected' : ''}>Entrada</option><option value="saida" ${r.tipo === 'saida' ? 'selected' : ''}>Saída</option></select></div>
    <div class="field"><label>Dia</label><input type="date" name="dia" required value="${chaveDia(d)}"></div><div class="field"><label>Horário</label><input type="time" name="hora" required value="${hhmm(r.ts)}"></div>
    <p class="pt-muted">A mudança fica guardada no histórico.</p>`,
    async fd => {
      const [y, m, dd] = fd.get('dia').split('-').map(Number); const [h, mi] = fd.get('hora').split(':').map(Number);
      await api(`pontos_registros?id=eq.${encodeURIComponent(id)}`, { method:'PATCH', body:{ tipo: fd.get('tipo'), ts: new Date(y, m - 1, dd, h, mi).toISOString() }, prefer:'return=minimal' });
      toast('Batida alterada.', 'ok'); await recarregarFicha();
    });
};
window.ptApagarBatida = async id => {
  const r = PT.ficha.regs.find(x => x.id === id); if(!r) return;
  const par = r.par_id ? PT.ficha.regs.filter(x => x.par_id === r.par_id) : [r];
  const txt = par.length > 1 ? `Isso apaga o turno inteiro (entrada ${hhmm(par.find(x => x.tipo === 'entrada').ts)} e saída ${hhmm(par.find(x => x.tipo === 'saida').ts)}). Fica guardado no histórico.` : `Apagar a ${r.tipo === 'entrada' ? 'entrada' : 'saída'} das ${hhmm(r.ts)}? Fica guardado no histórico.`;
  if(!await ptPerguntar('Apagar batida?', txt, 'Apagar')) return;
  try{
    for(const x of par) await api(`pontos_registros?id=eq.${encodeURIComponent(x.id)}`, { method:'DELETE' });
    toast('Batida apagada.', 'ok'); await recarregarFicha();
  }catch(e){ toast(e.message, 'err'); }
};
async function recarregarFicha(){
  await carregarFicha(PT.ficha.id);
  try{ const banco = await rpc('pontos_banco_horas', {}); PT.banco = {}; (banco || []).forEach(b => PT.banco[b.aluno_id] = b); }catch(e){}
  desenharFicha();
}

/* ---------- bater ponto / turno (aluno ou pela administração) ---------- */
async function bater(alunoParam){
  let r = await rpc('pontos_bater', { p_aluno: alunoParam || null, p_confirmar: false });
  if(r && r.precisa_confirmar){
    const ok = await ptPerguntar('Bater de novo?', `A última batida foi há menos de 1 minuto. Quer mesmo registrar uma ${r.tipo === 'saida' ? 'saída' : 'entrada'} agora?`, 'Sim, registrar', 'Não, foi engano');
    if(!ok) return null;
    r = await rpc('pontos_bater', { p_aluno: alunoParam || null, p_confirmar: true });
  }
  if(r && r.ok) toast(r.tipo === 'entrada' ? 'Entrada registrada às ' + hhmm(r.ts) + '.' : 'Saída registrada às ' + hhmm(r.ts) + '.', 'ok');
  return r;
}
async function turno(alunoParam){
  let r = await rpc('pontos_lancar_turno', { p_aluno: alunoParam || null, p_horas: 4, p_confirmar: false });
  if(r && r.precisa_confirmar){
    const ok = await ptPerguntar('Registrar outro turno?', r.mensagem || 'Já existe um turno em andamento. Registrar mais um?', 'Sim, mais 4h', 'Não, foi engano');
    if(!ok) return null;
    r = await rpc('pontos_lancar_turno', { p_aluno: alunoParam || null, p_horas: 4, p_confirmar: true });
  }
  if(r && r.ok) toast(`Turno registrado: ${hhmm(r.inicio)} até ${hhmm(r.fim)}.`, 'ok');
  return r;
}
window.ptBaterPor = async () => { try{ await bater(PT.ficha.id); await recarregarFicha(); }catch(e){ toast(e.message, 'err'); } };
window.ptTurnoPor = async () => { try{ await turno(PT.ficha.id); await recarregarFicha(); }catch(e){ toast(e.message, 'err'); } };

/* =====================================================================
   ALUNO
===================================================================== */
async function carregarAluno(){
  const hoje = hojeD();
  if(!PT.beneficioOk){ PT.beneficioOk = true; try{ await rpc('pontos_beneficio_domingo_garantir', { p_aluno: PT.alunoId }); }catch(e){} }
  const semanaPassada = somaDias(hoje, -7);
  const [, eu, banco, bancoAntes, pedidos] = await Promise.all([
    carregarComum(),
    api(`pontos_alunos?select=*&id=eq.${encodeURIComponent(PT.alunoId)}`),
    rpc('pontos_banco_horas', {}),
    rpc('pontos_banco_horas', { p_ate: chaveDia(semanaPassada) }),
    api(`pontos_pedidos?select=*&aluno_id=eq.${encodeURIComponent(PT.alunoId)}&order=criado_em.desc&limit=10`)
  ]);
  PT.eu = (eu && eu[0]) || null;
  PT.alunos = PT.eu ? [PT.eu] : [];
  PT.meuBanco = (banco || [])[0] || null;
  PT.meuBancoAntes = (bancoAntes || [])[0] || null;
  PT.meusPedidos = pedidos || [];
  if(!PT.ficha) PT.ficha = { id: PT.alunoId, novo: false, mes: inicioMes(hoje), diaSel: chaveDia(hoje), regs: [], revisados: new Set(), hist: [] };
  await carregarFicha(PT.alunoId);
}
function desenharAluno(){
  const el = $('paginaPontos'); const a = PT.eu;
  if(!a){ el.innerHTML = '<div class="card"><div class="vazio">Seu cadastro não foi encontrado. Fale com a administração.</div></div>'; return; }
  const hoje = hojeD(); const porDia = agruparPorDia(PT.ficha.regs);
  const cHoje = calcDia(porDia[chaveDia(hoje)] || [], false);
  const metaHoje = metaDia(a, hoje);
  const limpeza = ehConservacao(a);
  const agora = new Date();
  const turnosHoje = (porDia[chaveDia(hoje)] || []).filter(r => r.par_id && r.tipo === 'entrada').map(e => { const s = PT.ficha.regs.find(x => x.par_id === e.par_id && x.tipo === 'saida'); return { e, s }; });
  let blocoBater;
  if(limpeza){
    blocoBater = `<div class="pt-bater"><div class="st">Turnos de hoje: <b style="color:#fff;font-size:18px">${fmtH(cHoje.mins)}</b></div>
      ${turnosHoje.length ? `<div class="pt-turnos">${turnosHoje.map((t, i) => `<div><span>Turno ${i + 1}</span><span>${hhmm(t.e.ts)} até ${t.s ? hhmm(t.s.ts) : '?'}${t.s && new Date(t.s.ts) > agora ? ' · em andamento' : ''}</span></div>`).join('')}</div>` : ''}
      ${turnosHoje.length ? '' : '<div class="info" style="margin:0 0 6px;color:#fff;font-size:15px">Nenhum turno registrado hoje ainda.</div>'}
      <div class="info">Seus turnos são registrados pelo líder da limpeza. ${metaHoje ? `Hoje é dia de trabalho: você deve ${fmtH(metaHoje)}.` : 'Hoje não é dia da sua escala.'}</div></div>`;
  }else{
    const dentro = !!cHoje.aberto;
    blocoBater = `<div class="pt-bater"><div class="st">${dentro ? 'Você está trabalhando desde ' + hhmm(cHoje.aberto.ts) : (cHoje.mins ? `Hoje você já fez ${fmtH(cHoje.mins)}` : 'Você ainda não bateu a entrada hoje')}</div>
      <button class="grande ${dentro ? 'sair' : ''}" onclick="ptMeuPonto(this)">${dentro ? 'Bater saída' : 'Bater entrada'}</button>
      <div class="info">${metaHoje ? `Hoje é dia de trabalho: você deve ${fmtH(metaHoje)}.` : 'Hoje não é dia da sua escala.'}</div>
      <button onclick="ptPedirAjuste()" style="margin-top:12px;min-height:44px;border:1px solid rgba(255,255,255,.4);border-radius:12px;background:none;color:#fff;font:inherit;font-size:15px;font-weight:700;padding:0 18px;cursor:pointer">Esqueci de bater o ponto</button></div>`;
  }
  const b = PT.meuBanco; const saldo = b ? +b.saldo_min : null;
  const antes = PT.meuBancoAntes ? +PT.meuBancoAntes.saldo_min : null;
  let faixa = '';
  if(saldo !== null && antes !== null){
    const dif = saldo - antes;
    if(dif > 0.5) faixa = `<div class="pt-faixa ok">Nos últimos 7 dias seu saldo melhorou ${fmtH(dif)}${saldo < 0 ? ' — você está pagando a sua dívida' : ''}.</div>`;
    else if(dif < -0.5) faixa = `<div class="pt-faixa am">Nos últimos 7 dias seu saldo caiu ${fmtH(-dif)}.</div>`;
  }
  const pedidos = (PT.meusPedidos || []).slice(0, 5);
  el.innerHTML = `
    <div class="pt-topo"><div><div class="pt-sub" style="margin:0">Olá,</div><h2>${esc((a.nome || '').split(' ')[0])}</h2>
      <div class="pt-sub">${esc(nomeSetor(a.setor))} · ${esc(escalaTexto(a))} <span id="ptVivo" class="pt-vivo ${PT.aoVivo ? '' : 'hidden'}"><i></i>ao vivo</span></div></div></div>
    ${blocoBater}
    <div class="pt-grade2">
      <div>
        <div class="card"><h2>Banco de horas</h2>
          ${saldo === null ? '<div class="pt-muted">Ainda sem horas registradas.</div>' : `<div class="pt-banco"><b class="${corSaldo(saldo)}">${fmtH(saldo, true)}</b><span class="pt-muted">${saldo < -0.5 ? `você está devendo ${fmtH(-saldo)}` : (saldo > 0.5 ? 'de crédito' : 'em dia')}</span></div>${faixa}
          <p class="pt-muted" style="margin:10px 0 0">Cada hora a mais que você faz abate a dívida na hora. Nos dias da sua escala, a dívida sobe o quanto você deve no dia.</p>
          ${htmlResumoMes(a, PT.ficha)}`}
        </div>
        ${pedidos.length && !limpeza ? `<div class="card"><h2>Meus pedidos de ajuste</h2>${pedidos.map(p => `<div class="pt-item"><div class="q">${p.tipo_alvo === 'saida' ? 'Saída' : 'Entrada'} ${String(p.data || '').split('-').reverse().join('/')} às ${esc(p.horario || '')}</div>
          <span class="${p.status === 'aprovado' ? 'pt-pos' : p.status === 'pendente' ? 'pt-zero' : 'pt-neg'}">${p.status === 'aprovado' ? 'aprovado' : p.status === 'pendente' ? 'esperando' : 'recusado'}</span></div>`).join('')}</div>` : ''}
      </div>
      <div>${htmlCalendario(a, PT.ficha, false)}</div>
    </div>`;
}
window.ptMeuPonto = async btn => { btn.disabled = true; try{ await bater(null); await carregarTudo(); }catch(e){ toast(e.message, 'err'); } finally{ btn.disabled = false; } };
window.ptMeuTurno = async btn => { btn.disabled = true; try{ await turno(null); await carregarTudo(); }catch(e){ toast(e.message, 'err'); } finally{ btn.disabled = false; } };
window.ptPedirAjuste = () => {
  ptFormulario('Pedir ajuste', `<p class="pt-muted" style="margin-top:0">A administração confere e, se aprovar, a batida entra no seu ponto.</p>
    <div class="field"><label>Dia</label><input type="date" name="dia" required value="${PT.ficha.diaSel}" max="${chaveDia(hojeD())}"></div>
    <div class="pt-form"><div class="field"><label>O que faltou</label><select name="tipo"><option value="entrada">Entrada</option><option value="saida">Saída</option></select></div>
    <div class="field"><label>Horário</label><input type="time" name="hora" required></div></div>
    <div class="field"><label>Motivo</label><textarea name="motivo" rows="2" required placeholder="Ex.: esqueci de bater a saída"></textarea></div>`,
    async fd => {
      await api('pontos_pedidos', { method:'POST', body:{ id: novoId('p'), aluno_id: PT.alunoId, data: fd.get('dia'), tipo_alvo: fd.get('tipo'), horario: fd.get('hora'), motivo: (fd.get('motivo') || '').trim(), status:'pendente' }, prefer:'return=minimal' });
      toast('Pedido enviado para a administração.', 'ok'); await carregarTudo();
    });
};

})();

// Se as abas já foram montadas antes deste arquivo carregar, põe a aba agora
(function(){
  try{
    if(typeof perfil !== 'undefined' && perfil && document.querySelector('#abasTopo button') && !document.querySelector('#abasTopo button[data-culto="pontos"]')){
      window.pontosMontarAba(document.getElementById('abasTopo'));
      try{ montarNavCelular(); }catch(e){}
    }
  }catch(e){}
})();
