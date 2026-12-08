/* Mapa da igreja (prévia em construção) — só aparece para o Aquila.
   Campus desenhado -> clique na igreja -> salas -> Secretaria mostra o que dá para resolver lá.
   Tudo aqui ainda é exemplo; nada é gravado no banco. */
(function(){
  const GROUND = "<svg viewBox=\"20 30 640 390\" style=\"position: absolute; inset: 0; width: 100%; height: 100%\" aria-hidden=\"true\">\n      <polygon points=\"57.5,100.0 118.1,135.0 118.1,105.0 57.5,70.0\" fill=\"#E9E6DE\"></polygon><polygon points=\"170.1,105.0 118.1,135.0 118.1,105.0 170.1,75.0\" fill=\"#D3CFC4\"></polygon><polygon points=\"109.5,40.0 170.1,75.0 118.1,105.0 57.5,70.0\" fill=\"#FBFAF6\"></polygon><polygon points=\"343.3,45 646.4,220 334.6,400 31.5,225\" fill=\"#D8CFC0\"></polygon>\n      <polygon points=\"217.7,267.5 252.4,287.5 196.1,320 161.4,300\" fill=\"#A9A39A\"></polygon>\n      <polygon points=\"150,290 90,302 126,338\" fill=\"#C8674A\"></polygon>\n      <polygon points=\"205,330 262,340 196,372\" fill=\"#C8674A\"></polygon>\n      <polygon points=\"128,262 158,279 132,292 102,276\" fill=\"#E0452F\"></polygon>\n      <polygon points=\"262,312 290,328 266,341 238,325\" fill=\"#E0452F\"></polygon>\n      <polygon points=\"480,300 512,283 544,300 512,317\" fill=\"#3F8A55\"></polygon>\n      <polygon points=\"490,300 512,289 534,300 512,311\" fill=\"#E0452F\"></polygon>\n      <g stroke=\"#6B4A2E\" stroke-width=\"3\" stroke-linecap=\"round\">\n        <line x1=\"70\" y1=\"235\" x2=\"73\" y2=\"192\"></line>\n        <line x1=\"120\" y1=\"322\" x2=\"123\" y2=\"279\"></line>\n        <line x1=\"300\" y1=\"388\" x2=\"303\" y2=\"345\"></line>\n        <line x1=\"440\" y1=\"362\" x2=\"443\" y2=\"319\"></line>\n        <line x1=\"565\" y1=\"262\" x2=\"568\" y2=\"219\"></line>\n        <line x1=\"612\" y1=\"304\" x2=\"615\" y2=\"261\"></line>\n      </g>\n      <g fill=\"#2E7D4A\">\n        <ellipse cx=\"73\" cy=\"192\" rx=\"16\" ry=\"4\" transform=\"rotate(20 73 192)\"></ellipse><ellipse cx=\"73\" cy=\"192\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 73 192)\"></ellipse><ellipse cx=\"73\" cy=\"192\" rx=\"14\" ry=\"4\" transform=\"rotate(80 73 192)\"></ellipse>\n        <ellipse cx=\"123\" cy=\"279\" rx=\"16\" ry=\"4\" transform=\"rotate(20 123 279)\"></ellipse><ellipse cx=\"123\" cy=\"279\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 123 279)\"></ellipse><ellipse cx=\"123\" cy=\"279\" rx=\"14\" ry=\"4\" transform=\"rotate(80 123 279)\"></ellipse>\n        <ellipse cx=\"303\" cy=\"345\" rx=\"16\" ry=\"4\" transform=\"rotate(20 303 345)\"></ellipse><ellipse cx=\"303\" cy=\"345\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 303 345)\"></ellipse><ellipse cx=\"303\" cy=\"345\" rx=\"14\" ry=\"4\" transform=\"rotate(80 303 345)\"></ellipse>\n        <ellipse cx=\"443\" cy=\"319\" rx=\"16\" ry=\"4\" transform=\"rotate(20 443 319)\"></ellipse><ellipse cx=\"443\" cy=\"319\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 443 319)\"></ellipse><ellipse cx=\"443\" cy=\"319\" rx=\"14\" ry=\"4\" transform=\"rotate(80 443 319)\"></ellipse>\n        <ellipse cx=\"568\" cy=\"219\" rx=\"16\" ry=\"4\" transform=\"rotate(20 568 219)\"></ellipse><ellipse cx=\"568\" cy=\"219\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 568 219)\"></ellipse><ellipse cx=\"568\" cy=\"219\" rx=\"14\" ry=\"4\" transform=\"rotate(80 568 219)\"></ellipse>\n        <ellipse cx=\"615\" cy=\"261\" rx=\"16\" ry=\"4\" transform=\"rotate(20 615 261)\"></ellipse><ellipse cx=\"615\" cy=\"261\" rx=\"16\" ry=\"4\" transform=\"rotate(-25 615 261)\"></ellipse><ellipse cx=\"615\" cy=\"261\" rx=\"14\" ry=\"4\" transform=\"rotate(80 615 261)\"></ellipse>\n      </g>\n    </svg>";
  const IGREJA = "<svg viewBox=\"115 120 350 235\" style=\"width: 100%; height: 100%; display: block\" aria-hidden=\"true\">\n        <polygon points=\"170.1,175 455.9,130 317.3,155\" fill=\"#E9EBEE\"></polygon>\n        <polygon points=\"377.9,295 455.9,130 317.3,155\" fill=\"#CDD2D8\"></polygon>\n        <polygon points=\"170.1,175 377.9,295 317.3,155\" fill=\"#F5F6F7\"></polygon>\n        <g stroke=\"#B4BAC1\" stroke-width=\"1.5\"><line x1=\"317.3\" y1=\"155\" x2=\"455.9\" y2=\"130\"></line><line x1=\"317.3\" y1=\"155\" x2=\"377.9\" y2=\"295\"></line><line x1=\"317.3\" y1=\"155\" x2=\"170.1\" y2=\"175\"></line></g>\n        <polygon points=\"377.9,315 455.9,150 455.9,130 377.9,295\" fill=\"#4E7E96\"></polygon>\n        <g stroke=\"#F4F2EC\" stroke-width=\"2.5\"><line x1=\"397.4\" y1=\"273.8\" x2=\"397.4\" y2=\"253.8\"></line><line x1=\"416.9\" y1=\"232.5\" x2=\"416.9\" y2=\"212.5\"></line><line x1=\"436.4\" y1=\"191.3\" x2=\"436.4\" y2=\"171.3\"></line></g>\n        <polygon points=\"303.5,155 317.3,163 317.3,153 303.5,145\" fill=\"#E9ECEF\"></polygon>\n        <polygon points=\"331.2,155 317.3,163 317.3,153 331.2,145\" fill=\"#A3AAB2\"></polygon>\n        <polygon points=\"317.3,137 331.2,145 317.3,153 303.5,145\" fill=\"#F6F7F8\"></polygon>\n        <polygon points=\"122.5,212.5 347.6,342.5 347.6,307.5 122.5,177.5\" fill=\"#ECE9E1\"></polygon>\n        <polygon points=\"386.6,320 347.6,342.5 347.6,307.5 386.6,285\" fill=\"#D3CFC4\"></polygon>\n        <polygon points=\"161.4,155 386.6,285 347.6,307.5 122.5,177.5\" fill=\"#FBFAF6\"></polygon>\n        \n        <polygon points=\"191.8,217.5 295.7,277.5 295.7,260.5 191.8,200.5\" fill=\"#ECE9E1\"></polygon><polygon points=\"334.6,255.0 295.7,277.5 295.7,260.5 334.6,238.0\" fill=\"#D3CFC4\"></polygon><polygon points=\"230.7,178.0 334.6,238.0 295.7,260.5 191.8,200.5\" fill=\"#FBFAF6\"></polygon><polygon points=\"200.4,219.5 287.0,269.5 287.0,259.5 200.4,209.5\" fill=\"#5E8FA6\"></polygon><line x1=\"248.0\" y1=\"188.0\" x2=\"209.1\" y2=\"210.5\" stroke=\"#E2DED4\" stroke-width=\"1.5\"></line><line x1=\"265.4\" y1=\"198.0\" x2=\"226.4\" y2=\"220.5\" stroke=\"#E2DED4\" stroke-width=\"1.5\"></line><line x1=\"282.7\" y1=\"208.0\" x2=\"243.7\" y2=\"230.5\" stroke=\"#E2DED4\" stroke-width=\"1.5\"></line><line x1=\"300.0\" y1=\"218.0\" x2=\"261.0\" y2=\"240.5\" stroke=\"#E2DED4\" stroke-width=\"1.5\"></line><line x1=\"317.3\" y1=\"228.0\" x2=\"278.4\" y2=\"250.5\" stroke=\"#E2DED4\" stroke-width=\"1.5\"></line><polygon points=\"148.4,221.5 321.7,321.5 321.7,299.5 148.4,199.5\" fill=\"#4E7E96\"></polygon>\n        <g stroke=\"#ECE9E1\" stroke-width=\"2\"><line x1=\"183.1\" y1=\"241.5\" x2=\"183.1\" y2=\"219.5\"></line><line x1=\"217.7\" y1=\"261.5\" x2=\"217.7\" y2=\"239.5\"></line><line x1=\"252.4\" y1=\"281.5\" x2=\"252.4\" y2=\"259.5\"></line><line x1=\"287\" y1=\"301.5\" x2=\"287\" y2=\"279.5\"></line></g>\n        <polygon points=\"191.7,227.5 278.3,277.5 261,287.5 174.4,237.5\" fill=\"#FFFFFF\"></polygon>\n        <polygon points=\"174.4,237.5 261,287.5 261,290.5 174.4,240.5\" fill=\"#D8D4CA\"></polygon>\n        <g stroke=\"#F4F2EC\" stroke-width=\"2.5\"><line x1=\"180.5\" y1=\"264\" x2=\"180.5\" y2=\"241\"></line><line x1=\"258.4\" y1=\"309\" x2=\"258.4\" y2=\"290\"></line></g>\n        <g stroke=\"#E9E6DE\" stroke-width=\"4\" stroke-linecap=\"square\"><line x1=\"313\" y1=\"342.5\" x2=\"313\" y2=\"250\"></line><line x1=\"302\" y1=\"268\" x2=\"324\" y2=\"268\"></line></g>\n      </svg>";
    const SALAS = [
    { id:'secretaria', nome:'Secretaria', left:'17%', top:'52%' },
    { id:'gabinete', nome:'Salas pastorais', left:'22%', top:'35%', desc:'Ficam lá dentro, passando pela Secretaria. Marcar uma conversa com o pastor, pedir visita ou oração.' },
    { id:'templo', nome:'Templo', left:'67%', top:'37%', foto:'/assets/mapa/templo.jpg', legenda:'Imagem do projeto da reforma, vista do palco.', desc:'Palco na ponta do triângulo, quatro blocos de cadeiras e a mesa de som no meio. Banheiros nos dois cantos perto da entrada. Horários dos cultos, programação da semana e transmissões ao vivo.' },
    { id:'transmissao', nome:'Comunicação', left:'57%', top:'60%', desc:'Sala da equipe de comunicação e mídia, na parede do fundo do templo, com um vidro grande para ver a igreja. A mesa de som fica no meio das cadeiras. Escala de voluntários, manual da sala e pedidos de projeção.' },
    { id:'museu', nome:'Museu', left:'73%', top:'79%', desc:'Museu de Ciências Naturais, com dois andares (o 2º andar é "Origens e Design Inteligente"), na ponta do prédio da frente. Ao lado fica a exposição "Digitais do Criador", no hall.' },
    { id:'enfermaria', nome:'Enfermaria', left:'62%', top:'93%', desc:'Sala com cadeiras de rodas, uma mesa e uma janela grande, no corredor dos fundos.' },
    { id:'maes', nome:'Sala das Mães', left:'38%', top:'43%', desc:'Sala para mães com bebês acompanharem o culto, na parede do fundo do templo.' },
    { id:'hall', nome:'Hall de entrada', left:'58%', top:'74%', foto:'/assets/mapa/hall.jpg', desc:'O grande hall logo na entrada: paredes de vidro do chão ao teto, porta de vidro no meio, piso com faixas cinza, o piano e as plantas. Daqui se chega às salas. Achados e perdidos, informações para visitantes e acolhimento.' }
  ];
  const SERVICOS = [
    ['Declaração de membro','Documento que mostra que você é membro desta igreja.','nome completo e documento com foto'],
    ['Transferência de membro','Trazer sua carta de outra igreja ou levar para outra.','nome da outra igreja e cidade'],
    ['Atualizar meus dados','Mudar endereço, telefone ou e-mail no cadastro.','os dados novos'],
    ['Pedido de batismo','Deixar seu nome para estudar e marcar o batismo.','nome e telefone'],
    ['Casamento no templo','Ver datas livres e as regras para usar o templo.','datas que vocês preferem'],
    ['Reservar uma sala','Usar uma sala para reunião, ensaio ou estudo.','dia, horário e quantas pessoas']
  ];
  const BASE = { templo:'#F3E9D6', secretaria:'#E4EFE3', gabinete:'#E6ECF3', hall:'#F4EEE4', transmissao:'#EDE5F0', maes:'#F6E3EA', museu:'#EFE9D2', enfermaria:'#E3F0F2' };
  let tela = 'campus', sala = null;

  function estilo(){
    if(document.getElementById('mpiEstilo')) return;
    const st = document.createElement('style'); st.id = 'mpiEstilo';
    st.textContent = `
    .mpi-cena{position:relative;width:100%;max-width:1000px;margin:0 auto;aspect-ratio:640/390}
    .mpi-cena>svg{position:absolute;inset:0;width:100%;height:100%}
    .mpi-igreja{position:absolute;left:14.84%;top:23.08%;width:54.69%;height:60.26%;padding:0;border:0;background:transparent;cursor:pointer;
      transition:transform .28s cubic-bezier(.2,.8,.2,1),filter .28s cubic-bezier(.2,.8,.2,1)}
    .mpi-igreja svg{width:100%;height:100%;display:block}
    .mpi-igreja:hover{transform:scale(1.035);filter:drop-shadow(0 3px 10px rgba(20,32,52,.10)) drop-shadow(0 10px 32px rgba(20,32,52,.16))}
    .mpi-pin{position:absolute;transform:translate(-50%,-100%);font:inherit;font-size:14px;font-weight:600;border:0;border-radius:12px;
      padding:10px 14px;min-height:44px;white-space:nowrap;cursor:pointer;background:#fff;color:#1E2A22;box-shadow:0 2px 6px rgba(20,32,52,.12);
      transition:transform .28s cubic-bezier(.2,.8,.2,1),box-shadow .28s cubic-bezier(.2,.8,.2,1)}
    .mpi-pin:hover{transform:translate(-50%,-100%) scale(1.035);box-shadow:0 0 0 1px rgba(20,32,52,.04),0 3px 10px rgba(20,32,52,.10),0 10px 32px rgba(20,32,52,.16)}
    .mpi-pin.on{background:#1E2A22;color:#fff}
    .mpi-campus{background:#6FA373;border-radius:18px;padding:24px 16px 32px}
    .mpi-campus h2{color:#fff;text-align:center;margin:0}
    .mpi-campus p{color:#F2F7EF;text-align:center;margin:6px 0 14px}
    .mpi-dentro{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}
    .mpi-planta{flex:999 1 520px;min-width:0}
    .mpi-planta-box{position:relative;width:100%;aspect-ratio:360/245;background:#EFE8DA;border-radius:18px}
    .mpi-planta-box>svg{position:absolute;inset:0;width:100%;height:100%}
    .mpi-painel{flex:1 1 340px;min-width:0;max-width:520px}
    .mpi-serv{border:1px solid var(--borda,#E6DFD1);border-radius:14px;padding:12px 14px;display:flex;gap:12px;align-items:flex-start;justify-content:space-between;margin-top:10px}
    .mpi-serv b{display:block;font-size:15px}
    .mpi-serv span{display:block;font-size:14px;color:var(--muted,#4F5C53);margin-top:2px}
    .mpi-serv small{display:block;color:#6A4A30;margin-top:4px}
    .mpi-tag{font-size:12px;font-weight:600;color:#8A4B2E;background:#F7E3D8;padding:5px 10px;border-radius:999px}`;
    document.head.appendChild(st);
  }
  const cor = id => sala === id ? '#F2C14E' : BASE[id];

  function desenhar(){
    const el = document.getElementById('mapaIgrejaConteudo'); if(!el) return;
    const atual = SALAS.find(s => s.id === sala);
    const topo = `<div class="card"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
      <div style="flex:1;min-width:200px;"><h2>Mapa da igreja</h2>
      <p class="hint" style="margin:4px 0 0;">Campus${tela === 'igreja' ? ' › Igreja' : ''}${atual ? ' › ' + atual.nome : ''}</p></div>
      <span class="mpi-tag">Em construção · só você vê</span>
      ${tela === 'igreja' ? '<button class="btn" id="mpiVoltar">← Voltar</button>' : ''}</div></div>`;
    if(tela === 'campus'){
      el.innerHTML = topo + `<div class="mpi-campus"><h2>Bem-vindo ao campus</h2><p>Toque na igreja para entrar e ver as salas.</p>
        <div class="mpi-cena">${GROUND}
          <button class="mpi-igreja" id="mpiEntrar" aria-label="Entrar na igreja">${IGREJA}</button>
          <button class="mpi-pin" id="mpiEntrar2" style="left:46.4%;top:25%;background:#1E2A22;color:#fff">Igreja UNASP EC · entrar</button>
        </div></div>`;
      el.querySelector('#mpiEntrar').onclick = el.querySelector('#mpiEntrar2').onclick = () => { tela = 'igreja'; sala = null; desenhar(); };
      return;
    }
    let painel;
    if(!sala) painel = `<h2>Escolha uma sala</h2><p class="hint">Toque num dos nomes no desenho. Comece pela Secretaria para ver um exemplo completo.</p>`;
    else if(sala === 'secretaria') painel = `<h2>Secretaria</h2><p style="margin:4px 0 6px;">Fica no hall, numa sala de vidro com parede de madeira. A secretária recebe as pessoas nas cadeiras de espera; lá para dentro ficam as salas pastorais.</p><p class="hint" style="margin:0 0 8px;">Atendimento: [DIAS E HORÁRIO] · Telefone: [TELEFONE]</p>
      <b>O que você pode resolver aqui</b>` + SERVICOS.map(s => `<div class="mpi-serv"><div><b>${s[0]}</b><span>${s[1]}</span><small>Leve: ${s[2]}</small></div>
      <button class="btn small primary" onclick="toast('Exemplo: o pedido ainda não é enviado.')">Pedir</button></div>`).join('');
    else painel = `<h2>${atual.nome}</h2>${atual.foto ? `<img src="${atual.foto}" alt="Foto do ${atual.nome}" style="width:100%;border-radius:12px;display:block;margin:8px 0 10px;">` : ''}${atual.legenda ? `<p class="hint" style="margin:-4px 0 8px;">${atual.legenda}</p>` : ''}<p>${atual.desc}</p><p class="hint">Conteúdo desta sala ainda a definir.</p>`;
    el.innerHTML = topo + `<div class="mpi-dentro"><div class="mpi-planta"><div class="mpi-planta-box">${PLANTA()}
      ${SALAS.map(s => `<button class="mpi-pin${sala === s.id ? ' on' : ''}" data-sala="${s.id}" style="left:${s.left};top:${s.top}">${s.nome}</button>`).join('')}
      </div></div><div class="mpi-painel card">${painel}</div></div>`;
    el.querySelectorAll('[data-sala]').forEach(b => b.onclick = () => { sala = b.dataset.sala; desenhar(); });
    el.querySelector('#mpiVoltar').onclick = () => { if(sala){ sala = null; } else { tela = 'campus'; } desenhar(); };
  }
  function PLANTA(){ return `<svg viewBox="110 120 360 245" style="position: absolute; inset: 0; width: 100%; height: 100%" aria-hidden="true">
        <polygon points="170.1,195 455.9,150 455.9,136 170.1,181" fill="#D8D2C4"></polygon>
        <polygon points="161.4,190 170.1,195 170.1,181 161.4,176" fill="#D8D2C4"></polygon>
        <polygon points="161.4,190 122.5,212.5 122.5,198.5 161.4,176" fill="#E7E1D4"></polygon>
        <polygon points="122.5,212.5 347.6,342.5 347.6,352.5 122.5,222.5" fill="#CFC7B6"></polygon>
        <polygon points="347.6,342.5 386.6,320 386.6,330 347.6,352.5" fill="#BDB4A2"></polygon>
        <polygon points="377.9,315 455.9,150 455.9,160 377.9,325" fill="#BDB4A2"></polygon>
        <polygon points="170.1,195 377.9,315 455.9,150" fill="${cor("templo")}"></polygon><polygon points="415.9,156.3 445.0,173.1 455.9,150.0" fill="#D9D3C7"></polygon><polygon points="348.9,168.0 424.7,211.8 445.0,173.1 415.9,156.3" fill="#FFFFFF" stroke="#D9D4CA" stroke-width="1"></polygon><polygon points="209.9,197.0 243.6,216.4 352.1,182.5 335.6,173.0" fill="#24304A"></polygon><polygon points="251.1,220.7 288.5,242.3 374.0,195.1 355.7,184.6" fill="#24304A"></polygon><polygon points="295.9,246.7 333.4,268.3 396.0,207.8 377.7,197.3" fill="#24304A"></polygon><polygon points="340.8,272.6 374.5,292.0 416.1,219.4 399.6,209.9" fill="#24304A"></polygon><polygon points="300.0,228.0 312.1,235.0 305.2,239.0 293.1,232.0" fill="#8C8372"></polygon><polygon points="171.8,196.0 192.6,208.0 199.5,192.0" fill="#CFCAC0"></polygon><polygon points="376.2,314.0 355.4,302.0 383.1,298.0" fill="#CFCAC0"></polygon><polygon points="239.4,220.0 265.4,235.0 252.4,242.5 226.4,227.5" fill="${cor("maes")}" stroke="#8C8372" stroke-width="1.5"></polygon><polygon points="308.7,260.0 334.6,275.0 321.6,282.5 295.7,267.5" fill="${cor("transmissao")}" stroke="#8C8372" stroke-width="1.5"></polygon>
        <polygon points="142.4,201.0 229.0,251.0 209.1,262.5 122.5,212.5" fill="${cor("secretaria")}"></polygon>
        <polygon points="161.4,190.0 248.0,240.0 229.0,251.0 142.4,201.0" fill="${cor("gabinete")}"></polygon>
        <polygon points="248.0,240.0 386.6,320.0 347.6,342.5 209.1,262.5" fill="${cor("hall")}"></polygon>
        
        <g><line x1="228.1" y1="273.5" x2="269.7" y2="297.5" stroke="#6FA8C4" stroke-width="3"></line><line x1="300.9" y1="315.5" x2="345.9" y2="341.5" stroke="#6FA8C4" stroke-width="3"></line><line x1="271.4" y1="298.5" x2="299.1" y2="314.5" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="3 2"></line></g><g><polygon points="268.0,256.5 273.2,259.5 242.0,277.5 236.8,274.5" fill="#C9C2B6"></polygon><polygon points="280.1,263.5 285.3,266.5 254.1,284.5 248.9,281.5" fill="#C9C2B6"></polygon><polygon points="292.2,270.5 297.4,273.5 266.2,291.5 261.0,288.5" fill="#C9C2B6"></polygon><polygon points="304.3,277.5 309.5,280.5 278.4,298.5 273.2,295.5" fill="#C9C2B6"></polygon><polygon points="316.5,284.5 321.6,287.5 290.5,305.5 285.3,302.5" fill="#C9C2B6"></polygon><polygon points="326.0,301.0 330.3,303.5 326.0,306.0 321.6,303.5" fill="#FFFFFF" stroke="#BDB4A2" stroke-width="0.8"></polygon><polygon points="360.6,321.0 364.9,323.5 360.6,326.0 356.3,323.5" fill="#FFFFFF" stroke="#BDB4A2" stroke-width="0.8"></polygon><polygon points="312.1,309.0 316.5,311.5 312.1,314.0 307.8,311.5" fill="#FFFFFF" stroke="#BDB4A2" stroke-width="0.8"></polygon><polygon points="346.8,329.0 351.1,331.5 346.8,334.0 342.4,331.5" fill="#FFFFFF" stroke="#BDB4A2" stroke-width="0.8"></polygon><circle cx="326.0" cy="293.0" r="3.6" fill="#2F6B45"></circle><circle cx="360.6" cy="313.0" r="3.6" fill="#2F6B45"></circle><circle cx="298.3" cy="309.0" r="3.6" fill="#2F6B45"></circle><circle cx="346.8" cy="337.0" r="3.6" fill="#2F6B45"></circle><circle cx="265.4" cy="260.0" r="3.6" fill="#2F6B45"></circle><path d="M257.6 281.0 c 7 -4 14 -1 13 4 c -1 4 -9 6 -15 3 z" fill="#1B1B1B"></path></g>
        
        
        <g stroke="#8C8372" stroke-width="2.5" fill="none">
          <polygon points="170.1,195 377.9,315 455.9,150"></polygon>
          <line x1="161.4" y1="190" x2="170.1" y2="195"></line>
          <line x1="142.4" y1="201.0" x2="229.0" y2="251.0"></line>
          <line x1="248.0" y1="240.0" x2="209.1" y2="262.5"></line>
          
        </g>
        <g fill="#6B6252"><polygon points="156.2,213.0 182.2,228.0 177.9,230.5 151.9,215.5" fill="#FFFFFF" stroke="#8C8372" stroke-width="1"></polygon><polygon points="184.8,241.5 206.5,254.0 203.0,256.0 181.4,243.5" fill="#A9784A"></polygon><polygon points="178.8,205.0 190.9,212.0 184.8,215.5 172.7,208.5" fill="#A9784A"></polygon><polygon points="196.1,215.0 208.2,222.0 202.1,225.5 190.0,218.5" fill="#A9784A"></polygon><polygon points="217.7,227.5 229.9,234.5 223.8,238.0 211.7,231.0" fill="#A9784A"></polygon></g>
      <polygon points="352.0,300.0 386.6,320.0 367.5,331.0 332.9,311.0" fill="${cor("museu")}" stroke="#8C8372" stroke-width="2"></polygon><polygon points="332.9,311.0 367.5,331.0 347.6,342.5 313.0,322.5" fill="${cor("enfermaria")}" stroke="#8C8372" stroke-width="2"></polygon><polygon points="334.6,318.0 346.8,325.0 341.6,328.0 329.4,321.0" fill="#FFFFFF" stroke="#8C8372" stroke-width="0.8"></polygon></svg>`; }

  window.abrirMapaIgreja = function(){
    estilo();
    cultoAtual = 'mapa';
    marcarAba('mapa');
    mostrarPagina('mapa');
    desenhar();
  };
})();
