/* =====================================================================
   MÉDICOS EM MISSÃO — painel da equipe DENTRO do app da igreja
   (mesma lógica do /medicos-em-missao/admin.html, que continua existindo)
   Usa do app: api, tokenValido, toast, marcarAba, mostrarPagina, perfil,
   sessao, cultoAtual, SUPABASE_URL, SUPABASE_KEY.
===================================================================== */
(function(){
'use strict';
const meuEmail = () => (perfil && perfil.email) || (sessao && sessao.email) || '';

/* ======================================================================
   MÉDICOS EM MISSÃO · painel da equipe
   Mesmo login do app da igreja (mesma sessão salva no navegador). Só quem
   tem "acesso_medicos" no perfil lê e edita — o banco (RLS) também confere.
====================================================================== */
const LINK_FORMULARIO = location.origin + '/medicos-em-missao/';
const MSG_ANTIGA = 'Olá, {nome}! Sua consulta de {especialidade} com {medico} no Médicos em Missão está agendada para {dia}, {data}, no {local}. Você confirma presença? Responda SIM ou NÃO.';
const MSG_PADRAO = 'Olá, {nome}! Sua consulta de {especialidade} com {medico} no Médicos em Missão está agendada para {dia}, {data}, às {horario}, no {local}. Por favor, chegue 1 hora antes, às {chegada}. Você confirma presença? Responda SIM ou NÃO.';
const hhmm = t => t ? String(t).slice(0, 5) : '';
const menosUmaHora = t => { if(!t) return ''; const [h, m] = String(t).split(':').map(Number); const x = (h * 60 + m - 60 + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const MSG_LEMBRETE = 'Olá, {nome}! Lembrete: amanhã, {dia}, {data}, é a sua consulta de {especialidade} no Médicos em Missão, no {local}{hora}. Se não puder ir, responda NÃO para passarmos a vaga para outra pessoa.';
const STATUS = [['pendente','Pendente'],['confirmado','Confirmado'],['nao_respondeu','Não respondeu'],['cancelado','Cancelado']];
const PRAZO_GUARDA_MESES = 6; // LGPD: dados das inscrições são apagados depois desse prazo (o mesmo informado no formulário)
const ORIGEM_ROTULO = { formulario:'FORMULÁRIO', retorno:'RETORNO', prefeitura:'PREFEITURA', nasp:'UNASP' };

let eventos = [], evento = null, medicos = [], inscricoes = [];
let aba = 'mes';
let robo = null, respostas = [], fila = [], filaOk = false;   // WhatsApp do notebook (lembretes e respostas SIM/NÃO)
let T = null;   // corpo da aba (montado ao abrir)

/* ---------------- utilidades ---------------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits = s => String(s || '').replace(/\D/g, '');
const dataBR = iso => { if(!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const diaSemana = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday:'long' }) : '';
const fmtCPF = c => { c = digits(c); return c.length === 11 ? c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : c; };
const fmtTel = t => { t = digits(t); if(t.length < 10) return t; return `(${t.slice(0,2)}) ${t.slice(2, t.length-4)}-${t.slice(-4)}`; };
const hora = ts => ts ? new Date(ts).toLocaleString('pt-BR', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '';
function copiar(t, b){
  const ok = () => { if(!b) return; const o = b.textContent; b.textContent = 'Copiado!'; setTimeout(() => b.textContent = o, 1500); };
  try{ navigator.clipboard.writeText(t).then(ok, () => prompt('Copie:', t)); }catch(e){ prompt('Copie:', t); }
}

/* ---------------- sessão / API ---------------- */
const token = () => tokenValido();

async function carregarTudo(){
  try{
    eventos = await api('mm_eventos?select=*&order=data.desc') || [];
    const sel = document.getElementById('mmSelEvento');
    if(!evento || !eventos.find(e => e.id === evento.id)) evento = eventos.find(e => e.ativo) || eventos[0] || null;
    else evento = eventos.find(e => e.id === evento.id);
    sel.innerHTML = eventos.length ? eventos.map(e => `<option value="${e.id}" ${evento && e.id === evento.id ? 'selected' : ''}>${dataBR(e.data)} · ${esc(e.local || 'sem local')}${e.ativo ? ' (ativo)' : ''}</option>`).join('')
      : '<option>Nenhum evento</option>';
    if(evento){
      [medicos, inscricoes] = await Promise.all([
        api(`mm_medicos?select=*&evento_id=eq.${evento.id}&order=ordem.asc,especialidade.asc`),
        api(`mm_inscricoes?select=*&evento_id=eq.${evento.id}&order=enviado_em.asc`),
      ]);
    }else{ medicos = []; inscricoes = []; }
    await Promise.all([contarVencidas(), carregarWhats()]);
    mostrarAba();
  }catch(e){ T.innerHTML = `<div class="panel"><div class="aviso erro">${esc(e.message)}</div></div>`; }
}
async function carregarWhats(){
  try{ robo = ((await api('mm_whats_robo?select=visto_em,conectado,numero,situacao')) || [])[0] || null; }catch(e){ robo = null; }
  try{ respostas = evento ? (await api(`mm_whats_respostas?select=*&evento_id=eq.${evento.id}&order=recebido_em.desc&limit=300`) || []) : []; }catch(e){ respostas = []; }
  try{ fila = evento ? (await api(`mm_whats_fila?select=*&evento_id=eq.${evento.id}&order=criado_em.desc&limit=1000`) || []) : []; filaOk = true; }catch(e){ fila = []; filaOk = false; }
}
function trocarEvento(id){ evento = eventos.find(e => e.id === id) || null; carregarTudo(); }

async function novoEvento(){
  const ult = eventos[0];
  const novo = await api('mm_eventos', { method:'POST', body:{ data: new Date().toISOString().slice(0, 10), local: ult ? ult.local : '',
    msg_whatsapp: ult ? ult.msg_whatsapp : MSG_PADRAO, whats_prefeitura: ult && ult.whats_prefeitura || '', whats_nasp: ult && ult.whats_nasp || '' } });
  evento = novo[0];
  // copia os médicos do último evento (com os mesmos números), para não digitar tudo de novo
  if(ult){
    const ms = await api(`mm_medicos?select=nome,especialidade,pacientes,ordem&evento_id=eq.${ult.id}`);
    if(ms && ms.length) await api('mm_medicos', { method:'POST', prefer:'return=minimal', body: ms.map(m => Object.assign({}, m, { evento_id: evento.id })) });
  }
  aba = 'mes';
  await carregarTudo();
  toast('Evento criado. Ajuste a data e os médicos.');
}

/* ---------------- regras de triagem e vagas ---------------- */
const ehManual = x => x.origem === 'prefeitura' || x.origem === 'nasp';
const saiu = x => x.status === 'cancelado' || x.status === 'nao_respondeu';
// situação da inscrição do formulário: plano de saúde, duplicada (vale a 1ª do CPF) ou válida
function classe(x){
  if(ehManual(x)) return 'manual';
  if(x.plano_saude) return 'plano';
  const primeira = inscricoes.find(y => !ehManual(y) && digits(y.cpf) === digits(x.cpf));
  if(primeira && primeira.id !== x.id) return 'dup';
  return 'ok';
}
function vagas(m){
  const pref = Math.round(m.pacientes * (evento.pct_prefeitura || 0) / 100);
  const nasp = Math.round(m.pacientes * (evento.pct_nasp || 0) / 100);
  return { pref, nasp, form: Math.max(0, m.pacientes - pref - nasp) };
}
// Fila por especialidade (retornos primeiro, depois por ordem de envio), repartida
// entre os médicos da especialidade na ordem cadastrada. Quem cancelou ou não
// respondeu sai da fila e libera a vaga para o próximo.
function distribuicao(){
  const res = {};
  const porEsp = {};
  medicos.forEach(m => (porEsp[m.especialidade] = porEsp[m.especialidade] || []).push(m));
  // escolhidos pela equipe (medico_id preenchido numa inscrição do formulário) entram primeiro
  const fixo = m => inscricoes.filter(x => !ehManual(x) && x.medico_id === m.id && !saiu(x));
  const fixados = new Set(inscricoes.filter(x => !ehManual(x) && x.medico_id && !saiu(x)).map(x => x.id));
  Object.entries(porEsp).forEach(([esp, ms]) => {
    const ok = inscricoes.filter(x => x.especialidade === esp && classe(x) === 'ok' && !saiu(x) && !fixados.has(x.id));
    const fila = [...ok.filter(x => x.tipo === 'retorno'), ...ok.filter(x => x.tipo !== 'retorno')];
    let pos = 0;
    ms.forEach(m => { const v = vagas(m); const f = fixo(m); const livres = Math.max(0, v.form - f.length);
      res[m.id] = { v, sel: [...f, ...fila.slice(pos, pos + livres)], espera: [] }; pos += livres; });
    if(ms.length) res[ms[ms.length - 1].id].espera = fila.slice(pos);
  });
  return res;
}
function mensagem(x, m){
  let modelo = (evento.msg_whatsapp || '').trim() || MSG_PADRAO;
  if(modelo === MSG_ANTIGA) modelo = MSG_PADRAO;                       // o texto antigo (sem horário) vira o novo
  if(x.horario && !/\{horario\}/.test(modelo)){                       // modelo próprio sem {horario}: acrescenta o horário
    const frase = ' Horário da consulta: {horario}. Por favor, chegue 1 hora antes, às {chegada}.';
    modelo = /Você confirma/.test(modelo) ? modelo.replace(/\s*Você confirma/, frase + ' Você confirma') : modelo + frase;
  }
  if(!x.horario){                                                      // sem horário ainda: tira as partes do horário
    modelo = modelo.replace(/,? às \{horario\}/g, '').replace(/\s*[^.!?]*\{chegada\}[^.!?]*[.!?]/g, '').replace(/\{horario\}/g, '');
  }
  modelo = modelo.replace(/\{horario\}/g, hhmm(x.horario)).replace(/\{chegada\}/g, menosUmaHora(x.horario));
  return modelo.replace(/\{nome\}/g, (x.nome || '').split(' ')[0]).replace(/\{especialidade\}/g, m.especialidade)
    .replace(/\{medico\}/g, m.nome || 'o médico').replace(/\{data\}/g, dataBR(evento.data)).replace(/\{dia\}/g, diaSemana(evento.data))
    .replace(/\{local\}/g, evento.local || '');
}
const linkWA = (x, m) => { let n = digits(x.whatsapp); if(n.length === 10 || n.length === 11) n = '55' + n; return `https://wa.me/${n}?text=${encodeURIComponent(mensagem(x, m))}`; };

/* ---------------- abas ---------------- */
function mostrarAba(){
  document.querySelectorAll('#mmAbas [role=tab]').forEach(b => { b.setAttribute('aria-selected', b.dataset.t === aba); b.classList.toggle('on', b.dataset.t === aba); });
  const pend = respostas.filter(r => r.aviso && !r.visto).length;
  document.getElementById('mmBadgeWA').innerHTML = pend ? `<span class="badge" title="Respostas do WhatsApp para a equipe ver">${pend}</span>` : '';
  if(!evento){ T.innerHTML = `<div class="panel"><div class="vazio">Nenhum evento ainda. Clique em <b>+ Novo evento</b> para começar.</div></div>`; return; }
  ({ mes: abaMes, ins: abaIns, lis: abaLis, ms: abaMs, msg: abaMsg })[aba]();
}

// ---- 1. Evento do mês
function abaMes(){
  let tot = { n:0, pref:0, nasp:0, form:0 };
  const rows = medicos.map(m => { const v = vagas(m), ret = inscricoes.filter(x => x.especialidade === m.especialidade && classe(x) === 'ok' && x.tipo === 'retorno' && !saiu(x)).length;
    tot.n += m.pacientes; tot.pref += v.pref; tot.nasp += v.nasp; tot.form += v.form;
    return `<tr><td><input value="${esc(m.especialidade)}" aria-label="Especialidade" onchange="MM.salvarMedico('${m.id}','especialidade',this.value)"></td>
      <td><input value="${esc(m.nome)}" aria-label="Médico" onchange="MM.salvarMedico('${m.id}','nome',this.value)"></td>
      <td><input type="number" min="0" max="200" value="${m.pacientes}" aria-label="Pacientes" onchange="MM.salvarMedico('${m.id}','pacientes',Math.max(0,+this.value||0))"></td>
      <td class="num">${v.form} <span class="ex">(${Math.min(ret, v.form)} ret.)</span></td><td class="num">${v.pref}</td><td class="num">${v.nasp}</td>
      <td><button class="sbtn perigo" title="Remover médico" aria-label="Remover médico" onclick="MM.removerMedico('${m.id}')">✕</button></td></tr>`; }).join('');
  const pf = evento.pct_prefeitura, pn = evento.pct_nasp, pform = 100 - pf - pn;
  const msg = (q, quem) => `Olá! Segue a distribuição de vagas para ${quem} no Médicos em Missão de ${dataBR(evento.data)}${evento.local ? ', no ' + evento.local : ''}:\n\n` +
    medicos.map(m => `• ${m.especialidade}${m.nome ? ' (' + m.nome + ')' : ''}: ${vagas(m)[q]} vaga(s)`).join('\n') +
    `\n\nPor favor, enviem nome, CPF, data de nascimento e telefone dos pacientes.`;
  T.innerHTML = `
  <div class="panel">
    <h2>Evento</h2>
    <div class="grid2">
      <label class="campo">Data<input type="date" value="${evento.data}" onchange="MM.salvarEvento('data',this.value)"></label>
      <label class="campo">Local<input value="${esc(evento.local)}" placeholder="Ex.: CEVISA" onchange="MM.salvarEvento('local',this.value)"></label>
      <label class="campo">Prefeitura (%)<input type="number" min="0" max="100" value="${pf}" onchange="MM.salvarEvento('pct_prefeitura',+this.value||0)"></label>
      <label class="campo">UNASP (%)<input type="number" min="0" max="100" value="${pn}" onchange="MM.salvarEvento('pct_nasp',+this.value||0)"></label>
    </div>
    <div class="row">
      <label class="tog"><input type="checkbox" ${evento.ativo ? 'checked' : ''} onchange="MM.definirAtivo(this.checked)"> Evento ativo (é o que aparece no formulário)</label>
      <label class="tog"><input type="checkbox" ${evento.inscricoes_abertas ? 'checked' : ''} ${evento.ativo ? '' : 'disabled'} onchange="MM.salvarEvento('inscricoes_abertas',this.checked)"> Inscrições abertas</label>
    </div>
    <div class="row"><span class="ex">Link do formulário:</span><b style="overflow-wrap:anywhere">${esc(LINK_FORMULARIO)}</b>
      <button class="sbtn" onclick="MM.copiar('${esc(LINK_FORMULARIO)}',this)">Copiar link</button>
      <span class="chip ${evento.ativo && evento.inscricoes_abertas ? 'c-ok' : 'c-x'}">${evento.ativo && evento.inscricoes_abertas ? 'Recebendo inscrições' : 'Formulário fechado'}</span></div>
  </div>
  <div class="panel">
    <div class="row" style="justify-content:space-between"><h2>Médicos e vagas</h2><button class="sbtn pri" onclick="MM.novoMedico()">+ Médico</button></div>
    <div class="tw"><table><thead><tr><th>Especialidade</th><th>Médico</th><th>Pacientes</th><th class="num">Formulário ${pform}%</th><th class="num">Prefeitura ${pf}%</th><th class="num">UNASP ${pn}%</th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="vazio">Nenhum médico ainda.</td></tr>'}</tbody>
    <tfoot><tr><th>Total</th><th></th><th>${tot.n}</th><th class="num">${tot.form}</th><th class="num">${tot.pref}</th><th class="num">${tot.nasp}</th><th></th></tr></tfoot></table></div>
    <p class="ex">Os retornos entram dentro das vagas do formulário e são chamados primeiro. Só as especialidades desta tabela aparecem no formulário.</p>
  </div>
  ${painelLgpdHTML()}
  <div class="panel"><div class="row" style="justify-content:space-between"><span class="ex">Apagar este evento remove também os médicos, as inscrições e as listas dele.</span>
    <button class="sbtn perigo" onclick="MM.apagarEvento()">Apagar evento</button></div></div>`;
}
/* ---------------- WhatsApp do notebook ---------------- */
// Botão "WhatsApp" do paciente: a confirmação sai sozinha pelo notebook (fila); "abrir" ainda abre o WhatsApp como antes
function botaoWA(x, m){
  const f = fila.find(y => y.rotulo === 'conf:' + x.id);
  const st = !f ? '' : f.enviado_em ? `enviada ${hora(f.enviado_em)}` : f.erro ? `⚠ ${esc(f.erro)}` : '⏳ na fila do notebook';
  const [cls, rot] = !f ? ['cinza', 'WhatsApp'] : f.enviado_em ? ['', 'Enviado ✓'] : f.erro ? ['erro', 'Não foi'] : ['cinza', 'Enviando…'];
  return `<button class="wa ${cls}" onclick="MM.enviarConfirmacao('${x.id}','${m.id}')" title="${f && f.enviado_em ? 'Já enviada. Clique para mandar de novo.' : 'Manda a confirmação pelo WhatsApp do notebook'}">${rot}</button>
    <span class="wa-st">${st}${st ? ' · ' : ''}<a href="${linkWA(x, m)}" target="_blank" rel="noopener">abrir</a></span>`;
}
async function enviarConfirmacao(id, medicoId){
  const x = inscricoes.find(y => y.id === id), m = medicos.find(y => y.id === medicoId);
  if(!x || !m) return;
  if(digits(x.whatsapp).length < 10){ toast('Esse paciente está sem WhatsApp com DDD.'); return; }
  if(('horario' in x) && !x.horario && !confirm(`${x.nome} ainda está sem horário da consulta. Mandar a confirmação mesmo assim (sem o horário)?`)) return;
  if(!filaOk){ window.open(linkWA(x, m), '_blank', 'noopener'); return; }   // banco ainda sem a fila: abre o WhatsApp como antes
  const f = fila.find(y => y.rotulo === 'conf:' + id);
  if(f && !f.enviado_em && !f.erro){ toast('Já está na fila do notebook.'); return; }
  if(f && f.enviado_em && !confirm(`A confirmação já foi enviada para ${x.nome} às ${hora(f.enviado_em)}. Mandar de novo?`)) return;
  try{
    await api('mm_whats_fila', { method:'POST', prefer:'return=minimal', body:{ evento_id: evento.id, rotulo: 'conf:' + id,
      telefone: digits(x.whatsapp), texto: mensagem(x, m), criado_por: meuEmail() } });
    await carregarWhats(); mostrarAba();
    toast(robo && robo.conectado ? `Confirmação de ${String(x.nome).split(' ')[0]} na fila: sai em instantes.` : 'Na fila: sai quando o notebook conectar.');
  }catch(e){ toast('Não consegui: ' + e.message); }
}
const PARCEIRO = { pref: { rotulo:'Prefeitura', campo:'whats_prefeitura', el:'mpref' }, nasp: { rotulo:'UNASP', campo:'whats_nasp', el:'mnasp' } };
function situacaoEnvio(rotulo){
  const f = fila.find(x => x.rotulo === rotulo);
  if(!f) return '';
  if(f.enviado_em) return `<span class="chip c-ok">Enviada ${hora(f.enviado_em)}</span>`;
  if(f.erro) return `<span class="chip c-x" title="${esc(f.erro)}">Não foi: ${esc(f.erro)}</span>`;
  return `<span class="chip c-gold">Na fila do notebook desde ${hora(f.criado_em)}</span>`;
}
function linhaParceiro(q, rotulo, campo){
  const falta = !(campo in evento);
  return `<div class="row"><b>${rotulo}</b>
    <input value="${esc(fmtTel(evento[campo] || ''))}" placeholder="WhatsApp (com DDD)" inputmode="numeric" style="max-width:190px" ${falta ? 'disabled title="Falta rodar a atualização do banco"' : ''}
      onchange="MM.salvarEvento('${campo}',this.value.replace(/\\D/g,''))">
    <button class="sbtn" onclick="MM.copiar(document.getElementById('${PARCEIRO[q].el}').textContent,this)">Copiar</button>
    <button class="sbtn pri" ${falta ? 'disabled' : ''} onclick="MM.enviarParceiros(['${q}'])">Enviar</button> ${situacaoEnvio(rotulo)}</div>`;
}
async function enviarParceiros(qs){
  const sem = qs.filter(q => digits(evento[PARCEIRO[q].campo]).length < 10);
  if(sem.length){ toast('Coloque o WhatsApp da ' + sem.map(q => PARCEIRO[q].rotulo).join(' e da ') + ' antes de enviar.'); return; }
  const nomes = qs.map(q => PARCEIRO[q].rotulo).join(' e ');
  if(!confirm(`Enviar a mensagem de vagas para ${nomes} pelo WhatsApp do notebook?`)) return;
  try{
    await api('mm_whats_fila', { method:'POST', prefer:'return=minimal', body: qs.map(q => ({ evento_id: evento.id, rotulo: PARCEIRO[q].rotulo,
      telefone: digits(evento[PARCEIRO[q].campo]), texto: document.getElementById(PARCEIRO[q].el).textContent, criado_por: meuEmail() })) });
    await carregarWhats(); mostrarAba();
    toast(robo && robo.conectado ? 'Enviando… sai em até 1 minuto.' : 'Na fila: sai quando o notebook conectar.');
  }catch(e){ toast('Não consegui: ' + e.message); }
}
function statusRoboHTML(){
  if(!robo) return `<span class="chip c-wait">Notebook ainda não configurado</span>`;
  const min = robo.visto_em ? (Date.now() - new Date(robo.visto_em).getTime()) / 60000 : 1e9;
  if(min > 4) return `<span class="chip c-x">Notebook desligado ou sem internet</span> <span class="ex">${robo.visto_em ? 'visto pela última vez ' + hora(robo.visto_em) : 'nunca conectou'}</span>`;
  if(!robo.conectado) return `<span class="chip c-gold">Notebook ligado, WhatsApp desconectado</span> <span class="ex">${esc(robo.situacao)}</span>`;
  return `<span class="chip c-ok">Notebook conectado</span> <span class="ex">WhatsApp ${esc(fmtTel(String(robo.numero).replace(/^55/, '')))}</span>`;
}
function painelLembreteHTML(){
  const falta = !('lembrete_ativo' in evento);
  const horas = Array.from({ length: 12 }, (_, k) => k + 8);
  return `<div class="panel">
    <h2>Lembrete na véspera (WhatsApp)</h2>
    ${falta ? '<div class="aviso erro">Falta rodar a atualização do banco (SQL do WhatsApp) para usar o lembrete.</div>' : ''}
    <div class="row"><b>Situação:</b> ${statusRoboHTML()}</div>
    <div class="row">
      <label class="tog"><input type="checkbox" ${evento.lembrete_ativo ? 'checked' : ''} ${falta ? 'disabled' : ''} onchange="MM.salvarEvento('lembrete_ativo',this.checked)"> Mandar lembrete na véspera para os confirmados</label>
      <label class="tog" style="white-space:nowrap">a partir de <select ${falta ? 'disabled' : ''} onchange="MM.salvarEvento('lembrete_hora',+this.value)">${horas.map(h => `<option value="${h}" ${(evento.lembrete_hora || 10) === h ? 'selected' : ''}>${h}h</option>`).join('')}</select></label>
    </div>
    <label class="campo">Texto do lembrete<textarea rows="3" ${falta ? 'disabled' : ''} onchange="MM.salvarEvento('msg_lembrete',this.value)">${esc(evento.msg_lembrete || MSG_LEMBRETE)}</textarea></label>
    <p class="ex">{hora} vira ", às 09:30. Chegue 1 hora antes, às 08:30" quando o paciente tem horário (e some quando não tem). O notebook manda um por um, com intervalo de 1 a 2 minutos, até as 20h do dia anterior ao evento (${dataBR(evento.data)}). Quem responder NÃO fica como Cancelado e aparece na aba 3 para a equipe.</p>
  </div>`;
}
function infoWhats(x){
  const p = [];
  if(x.whats_resposta) p.push(`💬 “${esc(String(x.whats_resposta).slice(0, 80))}” · ${hora(x.whats_resposta_em)}`);
  if(x.lembrete_enviado_em) p.push(`🔔 lembrete enviado ${hora(x.lembrete_enviado_em)}`);
  return p.length ? `<div class="wz">${p.join('<br>')}</div>` : '';
}
function painelWhatsHTML(){
  const pend = respostas.filter(r => r.aviso && !r.visto);
  const nome = r => { const x = inscricoes.find(y => y.id === r.inscricao_id); return x ? x.nome : 'Paciente'; };
  const doPaciente = respostas.filter(r => !r.de || r.de === 'paciente');
  const ult = doPaciente[0];
  const doClaude = respostas.filter(r => r.de === 'claude').slice(0, 8);
  const aberto = whatsAberto;
  const ok = robo && robo.conectado && robo.visto_em && (Date.now() - new Date(robo.visto_em).getTime()) < 4 * 60000;
  return `<div class="panel wpanel">
    <div class="wcab" role="button" tabindex="0" aria-expanded="${aberto}" title="Clique para abrir ou fechar" onclick="MM.alternarWhats()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
      <b><span class="seta">${aberto ? '▾' : '▸'}</span> Respostas do WhatsApp</b>
      <span class="wcab-dir">${pend.length ? `<span class="wpend" title="${pend.length} mensagem(ns) para a equipe resolver">💬 ${pend.length}</span>` : ''}
        <span class="wbola ${ok ? 'on' : ''}" title="${ok ? 'Notebook conectado' : 'Notebook desligado ou WhatsApp desconectado'}"></span></span>
    </div>
    <div class="wcorpo${aberto ? '' : ' fechado'}"><div class="wdentro">
    <div class="row">${statusRoboHTML()}</div>
    ${pend.length ? `<div class="row" style="justify-content:space-between"><b>${pend.length} para a equipe ver</b><button class="sbtn" onclick="MM.vistoTodos()">Marcar todas como vistas</button></div>
      <div class="wlista">${pend.map(r => `<div class="witem"><div><b>${esc(nome(r))}</b> <span class="ex">· ${esc(fmtTel(String(r.telefone).replace(/^55/, '')))} · ${hora(r.recebido_em)}</span>
        <q>${esc(r.texto)}</q><span class="chip ${r.entendido === 'nao' ? 'c-x' : 'c-gold'}" style="margin-top:6px">${esc(r.acao)}</span>
        ${r.claude_em ? `<div class="ex" style="margin-top:6px">🤖 O Claude viu às ${hora(r.claude_em)} e deixou para a equipe${r.claude_nota ? ': ' + esc(r.claude_nota) : ''}</div>` : ''}</div>
        <button class="sbtn" onclick="MM.vistoResposta('${r.id}')">Visto</button></div>`).join('')}</div>`
      : `<p class="ex">${doPaciente.length ? `Nada pendente. ${doPaciente.length} resposta(s) recebida(s) neste evento; a última às ${hora(ult.recebido_em)}.` : 'Nenhuma resposta recebida ainda neste evento.'}</p>`}
    ${doClaude.length ? `<div><b>Resolvidas pelo Claude</b> <span class="ex">(de hora em hora, das 8h às 20h; confira e corrija se precisar)</span>
      <div class="wlista" style="margin-top:8px">${doClaude.map(r => `<div class="witem"><div><b>${esc(nome(r))}</b> <span class="ex">· ${hora(r.recebido_em)}</span>
        <span class="chip ${r.entendido === 'cancelado' ? 'c-x' : r.entendido === 'confirmado' ? 'c-ok' : 'c-wait'}" style="margin-left:6px">${r.entendido === 'confirmado' ? 'Confirmou' : r.entendido === 'cancelado' ? 'Cancelou' : 'Só respondeu'}</span>
        <div class="ex" style="margin-top:4px">${esc(String(r.acao || '').replace(/^Claude: ?/, ''))}</div>
        ${r.texto && r.texto !== '(sem resposta)' ? `<q>${esc(r.texto)}</q>` : ''}</div></div>`).join('')}</div></div>` : ''}
    </div></div>
  </div>`;
}
let whatsAberto = (() => { try{ return localStorage.getItem('mm.whatsAberto') === '1'; }catch(e){ return false; } })();
function alternarWhats(){
  whatsAberto = !whatsAberto;
  try{ localStorage.setItem('mm.whatsAberto', whatsAberto ? '1' : '0'); }catch(e){}
  const cab = document.querySelector('.wcab'); if(!cab){ mostrarAba(); return; }
  cab.nextElementSibling.classList.toggle('fechado', !whatsAberto);   // abre e fecha suave (sem redesenhar a aba)
  cab.setAttribute('aria-expanded', whatsAberto);
  const seta = cab.querySelector('.seta'); if(seta) seta.textContent = whatsAberto ? '▾' : '▸';
}
async function vistoResposta(id){
  try{ await api(`mm_whats_respostas?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ visto:true } });
    const r = respostas.find(y => y.id === id); if(r) r.visto = true; mostrarAba(); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}
async function vistoTodos(){
  const ids = respostas.filter(r => r.aviso && !r.visto).map(r => r.id); if(!ids.length) return;
  try{ await api(`mm_whats_respostas?id=in.(${ids.join(',')})`, { method:'PATCH', prefer:'return=minimal', body:{ visto:true } });
    respostas.forEach(r => { if(ids.includes(r.id)) r.visto = true; }); mostrarAba(); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}

/* ---------------- LGPD: prazo de guarda e exclusão ---------------- */
function eventosVencidos(){
  const limite = new Date(); limite.setMonth(limite.getMonth() - PRAZO_GUARDA_MESES);
  const lim = limite.toISOString().slice(0, 10);
  return eventos.filter(e => e.data && e.data < lim);
}
let totalVencidas = null;
async function contarVencidas(){
  const venc = eventosVencidos();
  if(!venc.length){ totalVencidas = 0; return; }
  try{
    const r = await api(`mm_inscricoes?select=id&evento_id=in.(${venc.map(e => e.id).join(',')})`);
    totalVencidas = (r || []).length;
  }catch(e){ totalVencidas = null; }
}
function painelLgpdHTML(){
  if(!totalVencidas) return '';   // só aparece quando há inscrições com mais de 6 meses para apagar
  const venc = eventosVencidos();
  const info = totalVencidas === null ? 'Verificando…' : totalVencidas === 0
    ? 'Nenhum dado vencido para apagar.'
    : `<b>${totalVencidas}</b> inscrição(ões) de ${venc.length} evento(s) com mais de ${PRAZO_GUARDA_MESES} meses ainda guardadas.`;
  return `<div class="panel">
    <h2>Privacidade (LGPD)</h2>
    <p class="ex">O formulário informa que os dados são apagados em até ${PRAZO_GUARDA_MESES} meses depois do evento. Os médicos e os números de vagas dos eventos antigos continuam guardados (não são dados pessoais); só as inscrições e as fotos são apagadas.</p>
    <div class="row"><span>${info}</span>
      ${totalVencidas ? `<button class="sbtn perigo" onclick="MM.apagarVencidas()">Apagar dados vencidos</button>` : ''}</div>
  </div>`;
}
async function apagarFotos(caminhos){
  caminhos = caminhos.filter(Boolean);
  if(!caminhos.length) return true;
  try{
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/mm-retornos`, { method:'DELETE',
      headers:{ apikey: SUPABASE_KEY, Authorization: 'Bearer ' + await token(), 'Content-Type':'application/json' },
      body: JSON.stringify({ prefixes: caminhos }) });
    return r.ok;
  }catch(e){ return false; }
}
async function excluirDadosPessoa(id){
  const x = inscricoes.find(y => y.id === id);
  if(!x) return;
  if(!confirm(`Excluir TODOS os dados de ${x.nome || 'esta pessoa'} (inscrição e foto do pedido)? Não dá para desfazer.`)) return;
  try{
    const fotoOk = await apagarFotos([x.foto_retorno]);
    await api(`mm_inscricoes?id=eq.${id}`, { method:'DELETE', prefer:'return=minimal' });
    inscricoes = inscricoes.filter(y => y.id !== id);
    mostrarAba();
    toast(fotoOk ? 'Dados excluídos.' : 'Inscrição excluída, mas a foto não pôde ser apagada. Avise o administrador.');
  }catch(e){ toast('Não consegui excluir: ' + e.message); }
}
async function apagarVencidas(){
  const venc = eventosVencidos();
  if(!venc.length) return;
  if(!confirm(`Apagar as inscrições (nomes, CPF, telefones, endereços e fotos) de ${venc.length} evento(s) com mais de ${PRAZO_GUARDA_MESES} meses? Não dá para desfazer.`)) return;
  try{
    const ids = venc.map(e => e.id).join(',');
    const lista = await api(`mm_inscricoes?select=id,foto_retorno&evento_id=in.(${ids})`) || [];
    const fotoOk = await apagarFotos(lista.map(x => x.foto_retorno));
    await api(`mm_inscricoes?evento_id=in.(${ids})`, { method:'DELETE', prefer:'return=minimal' });
    totalVencidas = 0;
    await carregarTudo();
    toast(fotoOk ? `${lista.length} inscrição(ões) apagadas.` : 'Inscrições apagadas, mas algumas fotos não puderam ser apagadas.');
  }catch(e){ toast('Não consegui apagar: ' + e.message); }
}

async function salvarEvento(campo, valor){
  try{ await api(`mm_eventos?id=eq.${evento.id}`, { method:'PATCH', prefer:'return=minimal', body:{ [campo]: valor } });
    evento[campo] = valor; toast('Salvo.'); if(campo !== 'msg_whatsapp') await carregarTudo(); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}
async function definirAtivo(sim){
  try{
    if(sim) await api('mm_eventos?ativo=eq.true', { method:'PATCH', prefer:'return=minimal', body:{ ativo:false, inscricoes_abertas:false } });
    await api(`mm_eventos?id=eq.${evento.id}`, { method:'PATCH', prefer:'return=minimal', body: sim ? { ativo:true } : { ativo:false, inscricoes_abertas:false } });
    await carregarTudo(); toast(sim ? 'Este é o evento ativo.' : 'Evento desativado.');
  }catch(e){ toast('Não consegui salvar: ' + e.message); }
}
async function apagarEvento(){
  if(!confirm(`Apagar o evento de ${dataBR(evento.data)} com todos os médicos e inscrições? Não dá para desfazer.`)) return;
  try{ await api(`mm_eventos?id=eq.${evento.id}`, { method:'DELETE', prefer:'return=minimal' }); evento = null; await carregarTudo(); toast('Evento apagado.'); }
  catch(e){ toast('Não consegui apagar: ' + e.message); }
}
async function novoMedico(){
  try{ await api('mm_medicos', { method:'POST', prefer:'return=minimal', body:{ evento_id: evento.id, especialidade:'Nova especialidade', nome:'', pacientes:10, ordem: medicos.length } });
    await carregarTudo(); }
  catch(e){ toast('Não consegui adicionar: ' + e.message); }
}
async function salvarMedico(id, campo, valor){
  try{ await api(`mm_medicos?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ [campo]: valor } }); await carregarTudo(); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}
async function removerMedico(id){
  if(!confirm('Remover este médico do evento?')) return;
  try{ await api(`mm_medicos?id=eq.${id}`, { method:'DELETE', prefer:'return=minimal' }); await carregarTudo(); }
  catch(e){ toast('Não consegui remover: ' + e.message); }
}

// ---- 2. Inscrições
let filtroIns = '', tipoIns = 'todas';   // tipoIns: todas | ok | ret | plano | dup
function filtrarTipoIns(t){ tipoIns = tipoIns === t ? 'todas' : t; abaIns(); }
// a lista é redesenhada a cada letra: devolve o cursor para a caixa de busca nova, no mesmo lugar
function buscarIns(el){
  filtroIns = el.value; const pos = el.selectionStart;
  abaIns();
  const n = document.getElementById('buscaIns');
  if(n){ n.focus(); try{ n.setSelectionRange(pos, pos); }catch(e){} }
}
function chipClasse(x){
  const c = classe(x);
  if(c === 'manual') return `<span class="chip c-wait">${ORIGEM_ROTULO[x.origem]}</span>`;
  if(c === 'plano') return '<span class="chip c-x">Excluído · plano de saúde</span>';
  if(c === 'dup') return '<span class="chip c-x">Duplicado</span>';
  return x.tipo === 'retorno' ? '<span class="chip c-gold">Retorno · prioridade</span>' : '<span class="chip c-wait">Formulário</span>';
}
function abaIns(){
  const form = inscricoes.filter(x => !ehManual(x));
  const c = { ok:0, plano:0, dup:0, ret:0 };
  form.forEach(x => { const k = classe(x); c[k]++; if(k === 'ok' && x.tipo === 'retorno') c.ret++; });
  const f = filtroIns.toLowerCase(), fd = digits(filtroIns);
  const doTipo = x => { const k = classe(x); return tipoIns === 'todas' || (tipoIns === 'ret' ? k === 'ok' && x.tipo === 'retorno' : k === tipoIns); };
  const lista = form.filter(doTipo).filter(x => !f || (x.nome || '').toLowerCase().includes(f) || (fd && (digits(x.cpf).includes(fd) || digits(x.whatsapp).includes(fd))) || (x.especialidade || '').toLowerCase().includes(f));
  T.innerHTML = `<div class="panel"><h2>Inscrições recebidas</h2>
    <div class="stats">${[['todas', form.length, 'recebidas'], ['ok', c.ok, 'válidas'], ['ret', c.ret, 'retornos'], ['plano', c.plano, 'com plano de saúde'], ['dup', c.dup, 'duplicadas']]
      .map(([k, n, r]) => `<button class="stat${tipoIns === k ? ' on' : ''}" onclick="MM.filtrarTipoIns('${k}')" aria-pressed="${tipoIns === k}" title="Mostrar só: ${r}"><b>${n}</b><span>${r}</span></button>`).join('')}</div>
    ${tipoIns !== 'todas' ? `<p class="ex">Mostrando só as <b>${{ ok:'válidas', ret:'retornos', plano:'com plano de saúde', dup:'duplicadas' }[tipoIns]}</b> (${lista.length}). <button class="sbtn" style="padding:2px 10px" onclick="MM.filtrarTipoIns('todas')">Mostrar todas</button></p>` : ''}
    <p class="ex">A triagem é automática. O paciente nunca vê estes status. Se alguém pedir para apagar os seus dados (direito previsto na LGPD), use <b>Excluir dados</b>: apaga a inscrição e a foto do pedido, sem volta.</p>
    <input id="buscaIns" type="search" placeholder="Buscar por nome, CPF, telefone ou especialidade" value="${esc(filtroIns)}" oninput="MM.buscarIns(this)" style="padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--fg)">
    <div class="tw"><table><thead><tr><th>Envio</th><th>Nome</th><th>Especialidade</th><th>Tipo</th><th>Situação</th><th>Nascimento</th><th>CPF</th><th>WhatsApp</th><th>Pedido</th><th>Autorização</th><th></th></tr></thead><tbody>
    ${lista.map(x => `<tr><td>${hora(x.enviado_em)}</td><td>${esc(x.nome)}</td><td>${esc(x.especialidade)}</td><td>${x.tipo === 'retorno' ? 'Retorno' : 'Consulta'}</td>
      <td>${chipClasse(x)}</td><td>${dataBR(x.nascimento)}</td><td>${fmtCPF(x.cpf)}</td><td>${fmtTel(x.whatsapp)}</td>
      <td>${x.foto_retorno ? `<button class="sbtn" onclick="MM.verFoto('${esc(x.foto_retorno)}')">Ver foto</button>` : ''}</td>
      <td>${x.consentimento_em ? `<span class="ex" title="Termo ${esc(x.consentimento_versao || '')}">✓ ${hora(x.consentimento_em)}</span>` : '<span class="ex">—</span>'}</td>
      <td><button class="sbtn perigo" title="Excluir os dados desta pessoa (pedido do titular)" onclick="MM.excluirDadosPessoa('${x.id}')">Excluir dados</button></td></tr>`).join('') ||
      '<tr><td colspan="11" class="vazio">Nenhuma inscrição.</td></tr>'}
    </tbody></table></div></div>`;
}
async function verFoto(caminho){
  const janela = window.open('', '_blank');
  try{
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/mm-retornos/${caminho}`, { method:'POST',
      headers:{ apikey: SUPABASE_KEY, Authorization: 'Bearer ' + await token(), 'Content-Type':'application/json' }, body: JSON.stringify({ expiresIn: 600 }) });
    const j = await r.json();
    if(!r.ok) throw new Error(j.message || 'erro');
    janela.location = `${SUPABASE_URL}/storage/v1${j.signedURL || j.signedUrl}`;
  }catch(e){ if(janela) janela.close(); toast('Não consegui abrir a foto: ' + e.message); }
}

// ---- 3. Listas e confirmação
function campoHorario(x){
  const tem = 'horario' in x;
  return `<input type="time" value="${hhmm(x.horario)}" aria-label="Horário da consulta" style="width:116px" ${tem ? '' : 'disabled title="Falta rodar a atualização do banco"'}
    onchange="MM.salvarIns('${x.id}','horario',this.value||null)">${x.horario ? `<div class="wz">chegar ${menosUmaHora(x.horario)}</div>` : ''}`;
}
function selStatus(x){
  return `<select aria-label="Confirmação" onchange="MM.mudarStatus('${x.id}',this.value)">${STATUS.map(([v, n]) => `<option value="${v}" ${x.status === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
}
function abaLis(){
  if(!medicos.length){ T.innerHTML = '<div class="panel"><div class="vazio">Cadastre os médicos na aba 1.</div></div>'; return; }
  const dist = distribuicao();
  T.innerHTML = painelWhatsHTML() + `<div class="row" style="justify-content:flex-end"><span class="ex">Clique na faixa azul do médico para abrir ou fechar a lista.</span>
    <button class="sbtn" onclick="MM.abrirTodosMedicos(true)">Abrir todos</button><button class="sbtn" onclick="MM.abrirTodosMedicos(false)">Fechar todos</button></div>` + medicos.map(m => {
    const { v, sel, espera } = dist[m.id];
    const manuais = o => inscricoes.filter(x => x.origem === o && x.medico_id === m.id);
    const linhaForm = x => `<tr class="${saiu(x) ? 'linha-fora' : ''}"><td>${esc(x.nome)}</td><td>${dataBR(x.nascimento)}</td><td>${fmtCPF(x.cpf)}</td><td>${fmtTel(x.whatsapp)}</td>
      <td>${campoHorario(x)}</td><td>${selStatus(x)}${infoWhats(x)}</td><td>${x.medico_id === m.id ? '<span class="chip c-gold">ESCOLHIDO</span> ' : ''}${ORIGEM_ROTULO[x.origem]}${x.obs ? ' · ' + esc(x.obs) : ''}</td>
      <td style="white-space:nowrap">${botaoWA(x, m)}
        <select class="trocar" aria-label="Trocar por" onchange="MM.trocarPaciente('${x.id}','${m.id}',this.value)"><option value="">Trocar por…</option>${opcoesPacientes(m, x.id)}</select>
        <button class="sbtn perigo" style="padding:6px 10px" title="Retirar da lista" aria-label="Retirar da lista" onclick="MM.retirarPaciente('${x.id}')">✕</button></td></tr>`;
    const linhaManual = (x, o) => `<tr class="linha-reserva">
      <td><input value="${esc(x.nome)}" placeholder="Nome" oninput="MM.salvarDepois('${x.id}','nome',this.value)" onchange="MM.salvarIns('${x.id}','nome',this.value)"></td>
      <td><input type="date" value="${x.nascimento || ''}" onchange="MM.salvarIns('${x.id}','nascimento',this.value||null)"></td>
      <td><input value="${fmtCPF(x.cpf)}" inputmode="numeric" placeholder="CPF" oninput="MM.salvarDepois('${x.id}','cpf',this.value.replace(/\\D/g,''))" onchange="MM.salvarIns('${x.id}','cpf',this.value.replace(/\\D/g,''))"></td>
      <td><input value="${fmtTel(x.whatsapp)}" inputmode="numeric" placeholder="Telefone" oninput="MM.salvarDepois('${x.id}','whatsapp',this.value.replace(/\\D/g,''))" onchange="MM.salvarIns('${x.id}','whatsapp',this.value.replace(/\\D/g,''))"></td>
      <td>${campoHorario(x)}</td><td>${selStatus(x)}${infoWhats(x)}</td><td>${ORIGEM_ROTULO[o]} <button class="sbtn perigo" title="Liberar linha" aria-label="Liberar linha" onclick="MM.removerIns('${x.id}')">✕</button></td>
      <td>${digits(x.whatsapp).length >= 10 ? botaoWA(x, m) :
        (String(x.nome || '').trim() ? '' : `<select class="trocar" aria-label="Usar inscrito do formulário" onchange="MM.usarNaReserva('${m.id}','${o}',this.value,'${x.id}')"><option value="">ou usar inscrito do formulário…</option>${opcoesPacientes(m)}</select>`)}</td></tr>`;
    const vazias = (n, o) => Array.from({ length: Math.max(0, n) }, () => `<tr class="linha-reserva"><td colspan="6" class="ex">Reservado para ${o === 'prefeitura' ? 'a Prefeitura' : 'a UNASP'}</td>
      <td>${ORIGEM_ROTULO[o]}</td><td style="white-space:nowrap"><button class="sbtn" onclick="MM.adicionarManual('${m.id}','${o}')">+ Preencher</button>
        <select class="trocar" aria-label="Usar inscrito do formulário" onchange="MM.usarNaReserva('${m.id}','${o}',this.value)"><option value="">ou usar inscrito do formulário…</option>${opcoesPacientes(m)}</select></td></tr>`).join('');
    const pref = manuais('prefeitura'), nasp = manuais('nasp');
    const preenchida = x => String(x.nome || '').trim().length > 0;
    const ocupadas = sel.length + pref.filter(preenchida).length + nasp.filter(preenchida).length;
    const conf = [...sel, ...pref, ...nasp].filter(x => x.status === 'confirmado').length;
    const fora = inscricoes.filter(x => x.especialidade === m.especialidade && classe(x) === 'ok' && saiu(x));
    const aberto = medicosAbertos.has(m.id);
    return `<div class="panel doc"><div class="mm-doc-cab doc-cab" role="button" tabindex="0" aria-expanded="${aberto}" title="Clique para abrir ou fechar" onclick="MM.alternarMedico(this,'${m.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}"><b><span class="seta">${aberto ? '▾' : '▸'}</span> ${esc(m.especialidade)}${m.nome ? ' · ' + esc(m.nome) : ''}</b><span>${ocupadas} de ${m.pacientes} vagas · ${conf} confirmados</span></div>
      <div class="doc-corpo${aberto ? '' : ' fechado'}"><div class="doc-dentro">
      <div class="tw" style="padding:0 12px"><table><thead><tr><th>Nome</th><th>Nascimento</th><th>CPF</th><th>Telefone</th><th>Horário</th><th>Confirmação</th><th>Obs.</th><th></th></tr></thead>
      <tbody>${sel.map(linhaForm).join('')}
        ${sel.length < v.form ? `<tr><td colspan="8" class="ex">${v.form - sel.length} vaga(s) do formulário ainda sem inscrito.</td></tr>` : ''}
        <tr class="add-pac"><td colspan="8"><label class="tog">+ Adicionar paciente
          <select onchange="MM.adicionarPaciente('${m.id}',this.value)"><option value="">Escolha uma pessoa inscrita…</option>${opcoesPacientes(m)}</select></label></td></tr>
        ${pref.map(x => linhaManual(x, 'prefeitura')).join('')}${vazias(v.pref - pref.length, 'prefeitura')}
        ${nasp.map(x => linhaManual(x, 'nasp')).join('')}${vazias(v.nasp - nasp.length, 'nasp')}
      </tbody></table></div>
      <p class="rod">${espera.length ? `<b>Lista de espera (${espera.length}):</b> ${espera.map(x => esc(x.nome)).join(', ')}.` : 'Sem lista de espera.'}
        ${fora.length ? `<br>Saíram (cancelado ou não respondeu): ${fora.map(x => `${esc(x.nome)} <button class="sbtn" style="padding:2px 8px" onclick="MM.mudarStatus('${x.id}','pendente')">voltar</button>`).join(', ')}` : ''}
        <br>Quem é marcado como "Cancelado" ou "Não respondeu" libera a vaga para o próximo da lista de espera.</p></div></div></div>`;
  }).join('');
}
// cada médico abre e fecha clicando na faixa azul (lembra o que estava aberto neste aparelho)
const medicosAbertos = new Set((() => { try{ return JSON.parse(localStorage.getItem('mm.medicosAbertos') || '[]'); }catch(e){ return []; } })());
function guardarAbertos(){ try{ localStorage.setItem('mm.medicosAbertos', JSON.stringify([...medicosAbertos])); }catch(e){} }
function alternarMedico(cab, id){
  const corpo = cab.nextElementSibling, abrir = corpo.classList.contains('fechado');
  corpo.classList.toggle('fechado', !abrir);
  cab.setAttribute('aria-expanded', abrir);
  const seta = cab.querySelector('.seta'); if(seta) seta.textContent = abrir ? '▾' : '▸';
  if(abrir) medicosAbertos.add(id); else medicosAbertos.delete(id);
  guardarAbertos();
}
function abrirTodosMedicos(sim){
  medicos.forEach(m => sim ? medicosAbertos.add(m.id) : medicosAbertos.delete(m.id));
  guardarAbertos(); abaLis();
}

// ---- escolher / trocar / retirar pacientes manualmente
function opcoesPacientes(m, excetoId){
  const dist = distribuicao();
  const naLista = new Set(Object.values(dist).flatMap(d => d.sel.map(x => x.id)));
  const cand = inscricoes.filter(x => !ehManual(x) && !saiu(x) && x.id !== excetoId && !naLista.has(x.id));
  cand.sort((a, b) => (b.especialidade === m.especialidade) - (a.especialidade === m.especialidade) || String(a.nome).localeCompare(String(b.nome)));
  return cand.map(x => `<option value="${x.id}">${esc(x.nome)}${x.especialidade !== m.especialidade ? ' (inscrito em ' + esc(x.especialidade) + ')' : ''}${classe(x) === 'plano' ? ' · tem plano' : classe(x) === 'dup' ? ' · duplicada' : ''}</option>`).join('');
}
async function fixarPaciente(id, m){
  await api(`mm_inscricoes?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ medico_id: m.id, especialidade: m.especialidade, status:'pendente', atualizado_por: meuEmail() } });
  const x = inscricoes.find(y => y.id === id); if(x){ x.medico_id = m.id; x.especialidade = m.especialidade; x.status = 'pendente'; }
}
async function adicionarPaciente(medicoId, id){
  if(!id) return; const m = medicos.find(x => x.id === medicoId);
  const d = distribuicao()[medicoId], novo = inscricoes.find(y => y.id === id);
  if(d && d.sel.length >= d.v.form){
    const sai = d.sel.filter(x => x.medico_id !== medicoId).slice(-1)[0];
    if(!confirm(`As ${d.v.form} vagas do formulário deste médico já estão ocupadas.\n\n` +
      (sai ? `Se adicionar ${novo ? novo.nome : 'esta pessoa'}, ${sai.nome} volta para a lista de espera.` :
             `Todas já foram escolhidas pela equipe: ${novo ? novo.nome : 'esta pessoa'} ficará acima do número de vagas.`) +
      `\n\nPara usar uma vaga da Prefeitura/UNASP, use "+ Preencher" na linha reservada.\n\nAdicionar mesmo assim?`)){ abaLis(); return; }
  }
  try{ await fixarPaciente(id, m); toast('Paciente adicionado.'); abaLis(); }
  catch(e){ toast('Não consegui adicionar: ' + e.message); }
}
async function retirarSemPerguntar(id){
  const x = inscricoes.find(y => y.id === id);
  const obs = ((x && x.obs ? x.obs + ' · ' : '') + 'Retirado pela equipe').slice(0, 300);
  await api(`mm_inscricoes?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ status:'cancelado', medico_id: null, obs, atualizado_por: meuEmail() } });
  if(x){ x.status = 'cancelado'; x.medico_id = null; x.obs = obs; }
}
async function retirarPaciente(id){
  const x = inscricoes.find(y => y.id === id);
  if(!confirm(`Retirar ${x ? x.nome : 'esta pessoa'} da lista? A vaga vai para o próximo da espera.`)) return;
  try{ await retirarSemPerguntar(id); toast('Retirado.'); abaLis(); }
  catch(e){ toast('Não consegui retirar: ' + e.message); }
}
async function trocarPaciente(saiId, medicoId, entraId){
  if(!entraId) return;
  const m = medicos.find(x => x.id === medicoId), a = inscricoes.find(y => y.id === saiId), b = inscricoes.find(y => y.id === entraId);
  if(!confirm(`Trocar ${a ? a.nome : ''} por ${b ? b.nome : ''}?`)){ abaLis(); return; }
  try{ await retirarSemPerguntar(saiId); await fixarPaciente(entraId, m); toast('Troca feita.'); abaLis(); }
  catch(e){ toast('Não consegui trocar: ' + e.message); abaLis(); }
}
async function mudarStatus(id, st){
  try{ await api(`mm_inscricoes?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ status: st, atualizado_por: meuEmail() } });
    const x = inscricoes.find(y => y.id === id); if(x) x.status = st; mostrarAba(); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}
const _salvando = {};
function salvarDepois(id, campo, valor){
  const k = id + campo; clearTimeout(_salvando[k]);
  const x = inscricoes.find(y => y.id === id); if(x) x[campo] = valor;      // guarda já, para não sumir se a tela redesenhar
  _salvando[k] = setTimeout(() => salvarIns(id, campo, valor, true), 700);
}
async function salvarIns(id, campo, valor, silencioso){
  try{ await api(`mm_inscricoes?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ [campo]: valor, atualizado_por: meuEmail() } });
    const x = inscricoes.find(y => y.id === id); if(x) x[campo] = valor; if(!silencioso) toast('Salvo.'); }
  catch(e){ toast('Não consegui salvar: ' + e.message); }
}
async function adicionarManual(medicoId, origem){
  const m = medicos.find(x => x.id === medicoId);
  try{ const r = await api('mm_inscricoes', { method:'POST', body:{ evento_id: evento.id, medico_id: medicoId, origem, tipo:'consulta', especialidade: m.especialidade, atualizado_por: meuEmail() } });
    inscricoes.push(r[0]); abaLis(); }
  catch(e){ toast('Não consegui adicionar: ' + e.message); }
}
// Coloca um inscrito do formulário na vaga reservada (Prefeitura/UNASP): a inscrição dele vira a linha dessa vaga
async function usarNaReserva(medicoId, origem, id, linhaVaziaId){
  if(!id) return;
  const m = medicos.find(x => x.id === medicoId), x = inscricoes.find(y => y.id === id);
  if(!confirm(`Colocar ${x ? x.nome : 'esta pessoa'} na vaga da ${origem === 'prefeitura' ? 'Prefeitura' : 'UNASP'} de ${m.especialidade}?`)){ abaLis(); return; }
  try{
    if(linhaVaziaId){ await api(`mm_inscricoes?id=eq.${linhaVaziaId}`, { method:'DELETE', prefer:'return=minimal' }); inscricoes = inscricoes.filter(y => y.id !== linhaVaziaId); }
    const obs = ((x && x.obs ? x.obs + ' · ' : '') + 'Inscrito pelo formulário').slice(0, 300);
    await api(`mm_inscricoes?id=eq.${id}`, { method:'PATCH', prefer:'return=minimal', body:{ origem, medico_id: m.id, especialidade: m.especialidade, status:'pendente', obs, atualizado_por: meuEmail() } });
    if(x){ x.origem = origem; x.medico_id = m.id; x.especialidade = m.especialidade; x.status = 'pendente'; x.obs = obs; }
    toast('Colocado na vaga reservada.'); abaLis();
  }catch(e){ toast('Não consegui: ' + e.message); abaLis(); }
}
async function removerIns(id){
  if(!confirm('Liberar esta linha (apagar o nome digitado)?')) return;
  try{ await api(`mm_inscricoes?id=eq.${id}`, { method:'DELETE', prefer:'return=minimal' }); inscricoes = inscricoes.filter(x => x.id !== id); abaLis(); }
  catch(e){ toast('Não consegui apagar: ' + e.message); }
}

// ---- 5. Mensagens (prontas para a Prefeitura/UNASP, confirmação e lembrete)
function abaMsg(){
  const msg = (q, quem) => `Olá! Segue a distribuição de vagas para ${quem} no Médicos em Missão de ${dataBR(evento.data)}${evento.local ? ', no ' + evento.local : ''}:\n\n` +
    medicos.map(m => `• ${m.especialidade}${m.nome ? ' (' + m.nome + ')' : ''}: ${vagas(m)[q]} vaga(s)`).join('\n') +
    `\n\nPor favor, enviem nome, CPF, data de nascimento e telefone dos pacientes.`;
  T.innerHTML = `
  <div class="panel">
    <div class="row" style="justify-content:space-between"><h2>Mensagens prontas</h2>
      <button class="sbtn pri" onclick="MM.enviarParceiros(['pref','nasp'])">Enviar para os dois</button></div>
    ${linhaParceiro('pref', 'Prefeitura', 'whats_prefeitura')}<pre class="msg" id="mpref">${esc(msg('pref','a Prefeitura'))}</pre>
    ${linhaParceiro('nasp', 'UNASP', 'whats_nasp')}<pre class="msg" id="mnasp">${esc(msg('nasp','a UNASP'))}</pre>
    <p class="ex">"Enviar" manda a mensagem pelo WhatsApp do notebook${robo && robo.numero ? ', número ' + esc(fmtTel(String(robo.numero).replace(/^55/, ''))) : ''}. Se o notebook estiver desligado, ela sai assim que ele conectar.</p>
  </div>
  <div class="panel">
    <h2>Mensagem de confirmação (WhatsApp)</h2>
    <label class="campo">Modelo<textarea rows="4" onchange="MM.salvarEvento('msg_whatsapp',this.value)">${esc(!evento.msg_whatsapp || evento.msg_whatsapp === MSG_ANTIGA ? MSG_PADRAO : evento.msg_whatsapp)}</textarea></label>
    <p class="ex">Use {nome}, {especialidade}, {medico}, {dia}, {data}, {local}, {horario} (horário da consulta) e {chegada} (1 hora antes): eles são trocados pelos dados de cada paciente. O horário de cada paciente é colocado na aba 3.</p>
  </div>
  ${painelLembreteHTML()}
`;
}

// ---- 4. Medical Shift
function abaMs(){
  const dist = distribuicao();
  const blocos = medicos.map(m => {
    const lista = [...(dist[m.id] ? dist[m.id].sel : []), ...inscricoes.filter(x => ehManual(x) && x.medico_id === m.id)].filter(x => x.status === 'confirmado');
    const txt = `${m.especialidade}${m.nome ? ' · ' + m.nome : ''}\n` + (lista.length ? lista.map((x, j) =>
      `${j + 1}. ${x.horario ? hhmm(x.horario) + ' · ' : ''}${x.nome} · Nasc. ${dataBR(x.nascimento)} · CPF ${fmtCPF(x.cpf)} · ${fmtTel(x.whatsapp)}`).join('\n') : '(nenhum confirmado ainda)');
    return { m, lista, txt };
  });
  const tudo = blocos.map(b => b.txt).join('\n\n');
  T.innerHTML = `<div class="panel"><div class="row" style="justify-content:space-between"><h2>Pronto para lançar no Medical Shift</h2>
      <button class="sbtn pri" onclick="MM.copiar(document.getElementById('msTudo').textContent,this)">Copiar tudo</button></div>
    <p class="ex">Só aparecem os confirmados (formulário, prefeitura e UNASP), agrupados por médico.</p>
    <pre class="msg hidden" id="msTudo">${esc(tudo)}</pre>
    ${blocos.map((b, k) => `<div class="row" style="justify-content:space-between"><b>${esc(b.m.especialidade)}${b.m.nome ? ' · ' + esc(b.m.nome) : ''} (${b.lista.length})</b>
      <button class="sbtn" onclick="MM.copiar(document.getElementById('ms${k}').textContent,this)">Copiar</button></div><pre class="msg" id="ms${k}">${esc(b.txt)}</pre>`).join('')}
  </div>`;
}

// volta para a aba do navegador: busca de novo (a equipe trabalha em vários aparelhos)
/* ---------------- montagem dentro do app ---------------- */
const CSS_MM = `#paginaMedicos{--line:#DCE2EA;--card:#fff;--fg:#1A2433;--brand:#1D3A5C;--soft:#EEF2F6;--warn:#C62828;--warn-bg:#FDECEC;--gold:#8A6100;--gold-bg:#FDF3D7;--mm-brand:#1D3A5C;--mm-line:#DCE2EA;--mm-soft:#EEF2F6;--mm-muted:#5B6879;--mm-ok:#1E8E4E;--mm-warn:#C62828;--mm-warn-bg:#FDECEC;--mm-gold:#8A6100;--mm-gold-bg:#FDF3D7}
#paginaMedicos > .subabas + .card{margin-top:0;position:relative;z-index:1;border-top-left-radius:0}
#paginaMedicos .subabas .mm-n{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#fff;color:var(--mm-brand);font-size:12px;font-weight:800;margin-right:7px}
#paginaMedicos .subabas button.on .mm-n{background:#E2A33B;color:#1A2433}
#paginaMedicos .mm-topo{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;margin-bottom:6px}
#paginaMedicos .mm-ev{display:grid;gap:4px;font-size:12px;font-weight:700;color:var(--mm-muted);text-transform:none;letter-spacing:0;margin:0}
#paginaMedicos .mm-ev select{min-width:230px;padding:8px 10px;border:1px solid var(--mm-line);border-radius:10px;font:inherit;font-size:15px;font-weight:400;background:#fff;color:inherit}
#paginaMedicos #mmTab{display:grid;gap:14px;margin-top:14px}
#paginaMedicos .panel{background:#fff;border:1px solid var(--mm-line);border-radius:14px;padding:18px;display:grid;gap:14px;min-width:0}
#paginaMedicos .panel h2{font-size:19px;color:var(--mm-brand);margin:0}
#paginaMedicos .row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
#paginaMedicos .grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
#paginaMedicos .campo{display:grid;gap:4px;font-size:13px;color:var(--mm-muted);font-weight:700;text-transform:none;letter-spacing:0;margin:0}
#paginaMedicos .campo input,#paginaMedicos .campo select,#paginaMedicos .campo textarea{font:inherit;font-weight:400;font-size:15px;color:inherit;padding:9px 11px;border:1px solid var(--mm-line);border-radius:10px;background:#fff;width:100%;box-sizing:border-box}
#paginaMedicos .tw{overflow-x:auto}
#paginaMedicos table{border-collapse:collapse;width:100%;font-size:14.5px;font-variant-numeric:tabular-nums}
#paginaMedicos th{text-align:left;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase;color:#7A8697;padding:8px 10px;border-bottom:2px solid var(--mm-line);white-space:nowrap}
#paginaMedicos td{padding:8px 10px;border-bottom:1px solid var(--mm-line);vertical-align:middle}
#paginaMedicos td input,#paginaMedicos td select{font:inherit;font-size:14.5px;padding:6px 8px;border:1px solid var(--mm-line);border-radius:8px;background:#fff;color:inherit;min-width:0;width:100%;box-sizing:border-box}
#paginaMedicos td input[type=number]{width:80px}
#paginaMedicos .num{text-align:right}
#paginaMedicos .chip{display:inline-block;padding:3px 10px;border-radius:99px;font-weight:700;font-size:12.5px;white-space:nowrap}
#paginaMedicos .c-ok{background:var(--mm-ok);color:#fff}
#paginaMedicos .c-x{background:var(--mm-warn-bg);color:var(--mm-warn)}
#paginaMedicos .c-wait{background:var(--mm-soft);color:inherit}
#paginaMedicos .c-gold{background:var(--mm-gold-bg);color:var(--mm-gold)}
#paginaMedicos .sbtn{border:1px solid var(--mm-line);background:#fff;color:inherit;padding:7px 13px;border-radius:999px;font:inherit;font-weight:700;font-size:13.5px;white-space:nowrap;cursor:pointer}
#paginaMedicos .sbtn:hover{background:var(--mm-soft)}
#paginaMedicos .sbtn.pri{background:var(--mm-brand);color:#fff;border-color:var(--mm-brand)}
#paginaMedicos .sbtn.perigo{color:var(--mm-warn)}
#paginaMedicos .sbtn[disabled]{opacity:.55;cursor:default}
#paginaMedicos .wa{display:inline-block;padding:5px 10px;border-radius:8px;background:var(--mm-ok);color:#fff;font-weight:700;font-size:13px;text-decoration:none;white-space:nowrap;border:0;cursor:pointer;font-family:inherit}
#paginaMedicos .wa-st{display:block;font-size:11px;margin-top:3px;white-space:nowrap;color:var(--mm-muted)}
#paginaMedicos .wa-st a{color:var(--mm-muted)}
#paginaMedicos pre.msg{white-space:pre-wrap;background:var(--mm-soft);border-radius:10px;padding:14px;margin:0;font-family:inherit;font-size:14.5px}
#paginaMedicos .stats{display:flex;flex-wrap:wrap;gap:10px}
#paginaMedicos .stat{background:#fff;border:1px solid var(--mm-line);border-radius:14px;padding:12px 16px;min-width:130px}
#paginaMedicos .stat b{display:block;font-size:26px;font-weight:800;color:var(--mm-brand)}
#paginaMedicos .stat span{font-size:13px;color:var(--mm-muted)}
#paginaMedicos .doc{padding:0;overflow:hidden;gap:0}
#paginaMedicos .doc .mm-doc-cab{background:var(--mm-brand);color:#fff;padding:10px 14px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px}
#paginaMedicos .doc .rod{padding:10px 16px 14px;font-size:13px;color:var(--mm-muted)}
#paginaMedicos .doc td{white-space:nowrap;padding:8px 6px}
#paginaMedicos .doc td input{min-width:120px}
#paginaMedicos .doc td:first-child,#paginaMedicos .doc td:nth-child(6){white-space:normal}
#paginaMedicos .doc td:first-child{min-width:150px}
#paginaMedicos .ex{font-size:13px;color:var(--mm-muted)}
#paginaMedicos .vazio{color:var(--mm-muted);text-align:center;padding:24px}
#paginaMedicos .aviso{padding:12px 14px;border-radius:10px;font-size:14.5px}
#paginaMedicos .aviso.erro{background:var(--mm-warn-bg);color:var(--mm-warn)}
#paginaMedicos .aviso.ok{background:var(--mm-soft)}
#paginaMedicos .wz{font-size:12px;color:var(--mm-muted);margin-top:4px;max-width:260px;overflow-wrap:anywhere}
#paginaMedicos .badge{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:#C0392B;color:#fff;font-size:12px;font-weight:800;margin-left:6px}
#paginaMedicos .wlista{display:flex;flex-direction:column;gap:8px}
#paginaMedicos .witem{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--mm-line);border-radius:10px;background:#fff}
#paginaMedicos .witem q{display:block;margin-top:4px;font-style:italic;overflow-wrap:anywhere}
#paginaMedicos .linha-fora td{color:var(--mm-muted);text-decoration:line-through}
#paginaMedicos .linha-reserva td{background:var(--mm-gold-bg)}
#paginaMedicos .tog{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:14.5px;text-transform:none;letter-spacing:0;margin:0;color:inherit}
#paginaMedicos .tog input{width:19px;height:19px}
#paginaMedicos .trocar{font-size:13px;padding:5px 6px;border:1px solid var(--mm-line);border-radius:8px;width:112px;margin:0 4px}
#paginaMedicos .add-pac td{background:#F7F9FB}
#paginaMedicos .add-pac select{font-size:14.5px;padding:7px 10px;border:1px solid var(--mm-line);border-radius:10px;min-width:280px;font-weight:400}
@media (max-width:700px){ #paginaMedicos .panel{padding:14px} #paginaMedicos .panel.doc{padding:0} #paginaMedicos .mm-ev select{min-width:0;width:100%} #paginaMedicos .mm-ev{flex:1 1 100%} }
#paginaMedicos .subabas .rot{max-width:none;opacity:1}
#paginaMedicos .row > input{font:inherit;font-size:14.5px;padding:7px 10px;border:1px solid var(--mm-line);border-radius:10px;background:#fff;color:inherit}
#paginaMedicos .wa.cinza{background:#8A94A3}
#paginaMedicos .wa.erro{background:var(--mm-warn)}
#paginaMedicos .doc-cab{cursor:pointer;user-select:none}
#paginaMedicos .doc-cab:hover{filter:brightness(1.15)}
#paginaMedicos .doc-cab .seta{display:inline-block;width:1em}
#paginaMedicos .wpanel{padding:12px 18px;gap:12px}
#paginaMedicos .wcab{display:flex;align-items:center;justify-content:space-between;gap:10px;cursor:pointer;user-select:none}
#paginaMedicos .wcab b{font-size:16px;color:var(--brand)}
#paginaMedicos .wcab .seta{display:inline-block;width:1em}
#paginaMedicos .wcab-dir{display:inline-flex;align-items:center;gap:10px}
#paginaMedicos .wpend{background:#C0392B;color:#fff;border-radius:99px;padding:2px 10px;font-weight:800;font-size:13px}
#paginaMedicos .wbola{width:10px;height:10px;border-radius:50%;background:#C0392B;display:inline-block}
#paginaMedicos .wbola.on{background:#1E8E4E}
#paginaMedicos .wcorpo{display:grid;gap:12px}
#paginaMedicos .wcorpo.hidden{display:none}
#paginaMedicos .stat{font:inherit;text-align:left;cursor:pointer;color:inherit}
#paginaMedicos .stat:hover{border-color:var(--brand)}
#paginaMedicos .stat.on{background:var(--brand);border-color:var(--brand)}
#paginaMedicos .stat.on b,#paginaMedicos .stat.on span{color:#fff}
@media (hover:hover) and (pointer:fine){
#paginaMedicos select,#paginaMedicos .sbtn,#paginaMedicos .wa,#paginaMedicos .stat,#paginaMedicos .witem,#paginaMedicos .panel.doc,#paginaMedicos .wpanel{transition:transform .28s cubic-bezier(.2,.8,.2,1), box-shadow .28s cubic-bezier(.2,.8,.2,1), background-color .16s ease, border-color .16s ease}
#paginaMedicos select:not(:disabled):hover,#paginaMedicos .sbtn:not([disabled]):hover,#paginaMedicos .wa:hover,#paginaMedicos .stat:hover{transform:scale(var(--flutua,1.035));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16)}
#paginaMedicos .witem:hover,#paginaMedicos .panel.doc:has(> .doc-cab:hover),#paginaMedicos .wpanel:has(> .wcab:hover){transform:translateY(-3px) scale(var(--flutua,1.006));box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16)}
#paginaMedicos .doc-cab:hover{filter:none}
}
#paginaMedicos .doc-corpo,#paginaMedicos .wcorpo{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .38s cubic-bezier(.2,.8,.2,1),opacity .3s ease}
#paginaMedicos .doc-corpo.fechado,#paginaMedicos .wcorpo.fechado{grid-template-rows:0fr;opacity:0}
#paginaMedicos .doc-dentro,#paginaMedicos .wdentro{min-height:0;overflow:hidden}
#paginaMedicos .wpanel{gap:0}
#paginaMedicos .wdentro{display:grid;gap:12px;padding-top:12px}
@media (prefers-reduced-motion:reduce){#paginaMedicos .doc-corpo,#paginaMedicos .wcorpo{transition:none}}
`;
function injetarEstilo(){
  if(document.getElementById('estiloMedicos')) return;
  const st = document.createElement('style'); st.id = 'estiloMedicos'; st.textContent = CSS_MM; document.head.appendChild(st);
}
const ABAS_MM = [['mes', 'Evento do mês'], ['ins', 'Inscrições'], ['lis', 'Listas e confirmação'], ['ms', 'Medical Shift'], ['msg', 'Mensagens']];
function montarPagina(){
  const el = document.getElementById('paginaMedicos');
  el.innerHTML = `
    <div class="subabas" id="mmAbas" role="tablist">${ABAS_MM.map(([k, n], i) => `<button role="tab" data-t="${k}" class="${aba === k ? 'on' : ''}" aria-selected="${aba === k}" onclick="MM.irAba('${k}')"><span class="mm-n">${i + 1}</span><span class="rot">${n}</span>${k === 'lis' ? '<span id="mmBadgeWA"></span>' : ''}</button>`).join('')}</div>
    <div class="card mm-card">
      <div class="mm-topo">
        <div style="flex:1;min-width:200px"><h2>Médicos em Missão</h2></div>
        <label class="mm-ev">Evento<select id="mmSelEvento" onchange="MM.trocarEvento(this.value)"></select></label>
        <button class="btn" onclick="MM.novoEvento()">+ Novo evento</button>
        <button class="btn" onclick="MM.carregarTudo()" title="Buscar de novo">↻ Atualizar</button>
      </div>
      <div id="mmTab"><div class="vazio">Carregando…</div></div>
    </div>`;
  T = document.getElementById('mmTab');
}
function irAba(k){ aba = k; mostrarAba(); }
let timerMM = null;
async function abrirMedicos(){
  injetarEstilo();
  cultoAtual = 'medicos';
  marcarAba('medicos');
  mostrarPagina('medicos');
  if(!document.getElementById('mmTab')) montarPagina();
  await carregarTudo();
  clearInterval(timerMM);
  timerMM = setInterval(() => {   // atualiza sozinho a cada minuto (respostas do WhatsApp), sem atrapalhar quem está digitando
    if(cultoAtual !== 'medicos' || document.visibilityState !== 'visible') return;
    const a = document.activeElement;
    if(a && a.closest && a.closest('#paginaMedicos') && a.matches('input,textarea,select')) return;
    carregarTudo();
  }, 60000);
}
window.abrirMedicos = abrirMedicos;
window.medicosSair = function(){ clearInterval(timerMM); timerMM = null; };
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState === 'visible' && cultoAtual === 'medicos' && document.getElementById('mmTab')
     && !(document.activeElement && document.activeElement.matches('input,textarea,select'))) carregarTudo();
});
/* "flutuar" igual ao do Calendário: itens largos crescem no máximo ~8px de cada lado */
document.addEventListener('mouseover', e => {
  const el = e.target && e.target.closest ? e.target.closest('#paginaMedicos select,#paginaMedicos .sbtn,#paginaMedicos .wa,#paginaMedicos .stat,#paginaMedicos .witem,#paginaMedicos .panel.doc,#paginaMedicos .wpanel') : null;
  if(!el || el.dataset.flutuaW == el.offsetWidth) return;
  const w = el.offsetWidth || 1, h = el.offsetHeight || 1;
  el.style.setProperty('--flutua', Math.min(1.035, 1 + 16 / Math.max(w, h)).toFixed(4));
  el.dataset.flutuaW = w;
}, { passive:true });
window.MM = { abrirTodosMedicos, adicionarManual, adicionarPaciente, alternarMedico, alternarWhats, apagarEvento, apagarVencidas, buscarIns, copiar, definirAtivo, enviarConfirmacao, enviarParceiros, excluirDadosPessoa, filtrarTipoIns, mudarStatus, novoMedico, removerIns, removerMedico, retirarPaciente, salvarDepois, salvarEvento, salvarIns, salvarMedico, trocarPaciente, usarNaReserva, verFoto, vistoResposta, vistoTodos, trocarEvento, novoEvento, carregarTudo, irAba };
})();
