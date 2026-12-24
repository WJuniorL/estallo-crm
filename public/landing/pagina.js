{
const $ = (s, c = document) => c.querySelector(s), $$ = (s, c = document) => [...c.querySelectorAll(s)];
const parado = matchMedia('(prefers-reduced-motion:reduce)').matches;
const raiz = document.documentElement;
if (!parado) raiz.classList.add('js');
const icone = (n) => `<svg class="i"><use href="#${n}"/></svg>`;

// ── WhatsApp ────────────────────────────────────────────────────────────
$$('[data-wa]').forEach((a) => {
  const p = a.dataset.wa;
  a.target = '_blank'; a.rel = 'noopener';
  a.href = 'https://wa.me/5577988274601?text=' + encodeURIComponent(p ? `Olá! Tenho interesse no plano ${p} do Estallo CRM.` : 'Olá, gostaria de agendar uma demonstração do Estallo CRM.');
});

// ── Título palavra a palavra e faixa de integrações ─────────────────────
if (!parado) $('#h1').innerHTML = $('#h1').textContent.split(' ').map((p, i) => `<span><i style="--n:${i}">${p}</i></span>`).join(' ');
const conecta = ['WhatsApp', 'Instagram', 'Facebook', 'Google Agenda', 'Meta Ads', 'Google Ads', 'Webhooks', 'API'];
$('#trilho').innerHTML = [...conecta, ...conecta, ...conecta, ...conecta].map((x) => `<span>${x}</span>`).join('');

// ── Entrada das seções ──────────────────────────────────────────────────
const entrou = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  e.target.classList.add('in'); entrou.unobserve(e.target);
  if (e.target.id === 'das') conta();
}), { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
$$('[data-r],[data-v]').forEach((x) => (parado ? x.classList.add('in') : entrou.observe(x)));

// ── O que acompanha a rolagem ───────────────────────────────────────────
const prog = $$('[data-p]'), palco = $('#palco .app'), links = $$('.topo nav a');
let pedido = false;
const lim = (v) => Math.max(0, Math.min(1, v));
function quadro() {
  pedido = false;
  const vh = innerHeight, max = raiz.scrollHeight - vh;
  $('#cab').classList.toggle('r', scrollY > 20);
  $('#cab').style.setProperty('--y', max > 0 ? lim(scrollY / max) : 0);
  let atual = -1;
  links.forEach((a, i) => { if ($(a.hash).getBoundingClientRect().top < vh * 0.4) atual = i; });
  links.forEach((a, i) => a.classList.toggle('on', i === atual));
  if (parado) return;
  palco.style.setProperty('--p', lim(scrollY / (vh * 0.42)).toFixed(3));
  prog.forEach((x) => { const r = x.getBoundingClientRect(); x.style.setProperty('--p', lim((vh * 0.72 - r.top) / r.height).toFixed(3)); });
}
const pede = () => { if (!pedido) { pedido = true; requestAnimationFrame(quadro); } };
addEventListener('scroll', pede, { passive: true }); addEventListener('resize', pede); quadro();

// ── Cenas: só andam quando estão na tela ────────────────────────────────
function cena(alvo, roda) {
  let visivel = false;
  new IntersectionObserver((e) => { visivel = e[0].isIntersecting; }, { threshold: 0.2 }).observe(alvo);
  // Espera em fatias: fora da tela o relógio para, e a cena continua de onde estava.
  const espera = async (ms) => { if (parado) return; let falta = ms; while (falta > 0) { await new Promise((ok) => setTimeout(ok, 60)); if (visivel && !document.hidden) falta -= 60; } };
  roda(espera);
}
const bolha = (de, texto, hora, nome) => {
  const p = document.createElement('div');
  p.className = `m ent${de === 'o' ? ' o' : ''}`;
  p.innerHTML = `${nome ? `<b>${nome}</b>` : ''}${texto}${hora ? `<small>${hora}</small>` : ''}`;
  return p;
};
const digita = async (fio, espera, ms = 1300) => {
  if (parado) return;
  const d = document.createElement('div'); d.className = 'm o dig ent'; d.innerHTML = '<i></i><i></i><i></i>';
  fio.append(d); await espera(ms); d.remove();
};

// Topo: a Inbox de verdade, uma conversa do começo ao fim.
cena($('#palco'), async (espera) => {
  const fio = $('#fio');
  const troca = (id, html, brilha = true) => { const e = $(id); e.innerHTML = html; if (brilha && !parado) { e.classList.remove('muda'); void e.offsetWidth; e.classList.add('muda'); } };
  const etapa = (n, nome, b) => { troca('#le', nome, b); $$('#lt i').forEach((x, i) => x.classList.toggle('on', i <= n)); };
  do {
    fio.replaceChildren();
    troca('#lr', icone('robo') + 'Automático', false); etapa(0, 'Novo lead', false); troca('#ln', 'Responder agora', false);
    $('#hd').textContent = 'Automático'; $('#st').textContent = 'Automático'; $('#pv').textContent = 'Oi! Tem horário na quinta?'; $('#as').textContent = 'Assumir'; $('#as').classList.remove('ja'); $('#bdg').textContent = '3';
    await espera(250);
    fio.append(bolha('i', 'Oi! Tem horário para avaliação na quinta?', '21:47')); await espera(900);
    await digita(fio, espera);
    fio.append(bolha('o', 'Oi, Marina! Tenho sim: 14h30 ou 16h. Qual fica melhor?', '21:47', 'Agente de IA')); await espera(1800);
    fio.append(bolha('i', '16h. E fechando 3 sessões, tem desconto?', '21:49')); $('#pv').textContent = 'E fechando 3 sessões, tem desconto?';
    await espera(700); etapa(1, 'Avaliação marcada'); await espera(700);
    await digita(fio, espera);
    fio.append(bolha('o', 'Quinta às 16h está reservado. Desconto quem define é a Camila, já chamei ela aqui.', '21:49', 'Agente de IA')); await espera(1300);
    const c = document.createElement('div'); c.className = 'pas ent';
    c.innerHTML = `<dl><dt>Motivo</dt><dd>Pedido de desconto</dd><dt>Resumo</dt><dd>Quer 3 sessões. Avaliação na quinta, 16h.</dd></dl><p class="av2">${icone('ok')}O cliente já foi avisado de que uma pessoa vai assumir.</p><button tabindex="-1">Assumir e responder</button>`;
    fio.append(c); $('#hd').textContent = 'Aguardando atendente'; $('#st').textContent = 'Aguardando atendente'; troca('#lr', 'Aguardando atendente');
    await espera(2400);
    const b = $('button', c); b.classList.add('clk'); await espera(260); b.outerHTML = '<p style="margin-top:10px;font-weight:700">Assumida por Camila</p>';
    troca('#lr', '<span class="av" style="background:#f3e1e4">CA</span>Camila'); $('#hd').textContent = 'Camila'; $('#st').textContent = 'Camila'; $('#as').textContent = 'Com você'; $('#as').classList.add('ja'); $('#bdg').textContent = '2';
    await espera(1100);
    await digita(fio, espera, 1100);
    fio.append(bolha('o', 'Oi, Marina! No pacote de 3 consigo uma condição melhor. Te mando a proposta agora.', '08:06', 'Camila')); $('#pv').textContent = 'Te mando a proposta agora.';
    await espera(700); etapa(2, 'Proposta'); await espera(800); troca('#ln', icone('rel') + 'Confirmar quinta, 16h');
    await espera(6500);
  } while (!parado);
});

// ── Otis ────────────────────────────────────────────────────────────────
// Cada pose vem em camadas (corpo, cabeça, olhos, braço que acena). Posições em % da arte.
// A arte da cabeça já traz os olhos acesos. O canvas só cobre os óculos para mexer os olhos;
// se ele não puder desenhar, aparece o Otis normal, nunca de olho apagado.
const RIG = {"oi":{"h":1.0,"olhos":[[32.067,31.267,18.0],[53.4,28.733,14.8]],"ant":[35.13,6.13,11.47],"oc":[31.6,28.267,37.067,17.733],"cot":[69.5,70.5],"piv":[51.93,59.36]},"fala":{"h":1.0,"olhos":[[30.333,29.667,17.6],[50.867,27.533,14.667]],"ant":[33.43,6.33,11.0],"oc":[29.867,27.067,36.133,16.667],"piv":[49.14,56.88]},"pensa":{"h":1.0,"olhos":[[36.133,28.867,17.933],[56.467,24.733,14.467]],"ant":[36.1,6.8,11.0],"oc":[35.667,24.267,35.733,19.667]},"joia":{"h":1.0,"olhos":[[34.467,31.133,17.533],[55.267,29.067,14.733]],"ant":[37.13,6.53,11.87],"oc":[34.0,28.6,36.467,16.867],"piv":[53.33,58.87]},"lista":{"h":1.0,"olhos":[[31.2,30.0,17.6],[51.8,27.733,14.467]],"ant":[33.67,6.23,11.47],"oc":[30.733,27.267,36.0,17.133],"piv":[50.26,57.26]},"coin":{"h":1.0,"olhos":[[29.333,30.8,18.0],[50.2,26.867,15.0]],"ant":[30.53,7.4,12.0],"oc":[28.867,26.4,36.8,19.733],"piv":[50.62,58.25]}};
function criaOtis(el, poses) {
  const img = (n) => `<img src="/landing/otis/${n}.webp" alt="" loading="lazy" decoding="sync">`;
  el.innerHTML = poses.map((p) => {
    const r = RIG[p], olhos = `<canvas class="olhos" style="left:${r.oc[0]}%;top:${r.oc[1]}%;width:${r.oc[2]}%;height:${r.oc[3]}%"></canvas>`;
    const luz = `<i class="luz" style="left:${r.ant[0]}%;top:${r.ant[1]}%;width:${r.ant[2]}%"></i>`;
    return `<div class="po" data-p="${p}">${img(p + '-cor')}<div class="cab"${r.piv ? ` style="transform-origin:${r.piv[0]}% ${r.piv[1]}%"` : ''}>${luz}${r.piv ? img(p + '-cab') : ''}${olhos}</div>${r.cot ? `<img class="braco" src="/landing/otis/${p}-bra.webp" alt="" loading="lazy" decoding="sync" style="transform-origin:${r.cot[0]}% ${r.cot[1]}%">` : ''}</div>`;
  }).join('');
  let pose = '', alvo = null, mouse = null, mouseT = -1e9, ox = 0, oy = 0, visivel = false, solto = 0, sx = 0, sy = 0, piscou = -1e9;
  const arte = {};
  function carrega(p) {
    const lista = ['oc', 'o0', 'o1'].map((n) => { const m = new Image(); m.src = `/landing/otis/${p}-${n}.webp`; return m; });
    Promise.all(lista.map((m) => m.decode())).then(() => { arte[p] = lista; }).catch(() => {});
  }
  function desenha(p, abre) {
    const a = arte[p], c = $('.olhos', no(p)); if (!a) return;
    const r = RIG[p], k = 900 / 100, W = Math.round(r.oc[2] * k), H = Math.round(r.oc[3] * k * r.h);
    if (c.width !== W) { c.width = W; c.height = H; }
    const g = c.getContext('2d'); if (!g) return;
    g.clearRect(0, 0, W, H); g.drawImage(a[0], 0, 0, W, H);
    r.olhos.forEach(([x, y, w], i) => {
      const m = a[i + 1], lw = w * k, lh = lw * m.naturalHeight / m.naturalWidth;
      g.drawImage(m, (x - r.oc[0]) * k + ox * 0.09 * lw, (y - r.oc[1]) * k * r.h + oy * 0.09 * lh + lh * (1 - abre) / 2, lw, lh * abre);
    });
  }
  const no = (p) => $(`[data-p=${p}]`, el);
  function troca(p) { $$('.po', el).forEach((x) => x.classList.toggle('on', x.dataset.p === p)); pose = p; }
  const eu = {
    pose(p) {
      if (p === pose) return;
      if (parado || !pose) return troca(p);
      // Encolhe, troca e volta com um pouco de mola: a troca de pose vira gesto.
      const a = el.animate([{ transform: 'none' }, { transform: 'scale(1.03,.93)' }], { duration: 110, easing: 'ease-in', fill: 'forwards' });
      a.onfinish = () => { troca(p); a.cancel(); el.animate([{ transform: 'scale(1.03,.93)' }, { transform: 'scale(.985,1.025)', offset: 0.4 }, { transform: 'scale(1.005,.995)', offset: 0.72 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' }); if (p === 'oi') eu.acena(); };
      pose = p;
    },
    acena() { const b = $('.braco', no('oi')); if (b && !parado) b.animate([0, -13, 7, -13, 7, 0].map((g) => ({ transform: `rotate(${g}deg)` })), { duration: 1700, easing: 'ease-in-out' }); },
    sim() { if (!parado) $$('.cab', no(pose)).forEach((c) => c.animate([{ translate: '0 0' }, { translate: '0 1.6%' }, { translate: '0 0' }, { translate: '0 1.2%' }, { translate: '0 0' }], { duration: 620 })); },
    pisca() { piscou = performance.now(); },
    olha(x) { alvo = x; }, pensa(v) { el.classList.toggle('pensando', v); }, el,
  };
  troca(poses[0]);
  if (parado) return eu;
  new IntersectionObserver((e, eu2) => { if (e.some((x) => x.isIntersecting)) { eu2.disconnect(); poses.forEach(carrega); } }, { rootMargin: '900px' }).observe(el);
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse = [e.clientX, e.clientY]; mouseT = performance.now(); } }, { passive: true });
  function vive(t) {
    if (!visivel) return;
    const r = el.getBoundingClientRect(), cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.36;
    let q = null;
    // O cursor chama a atenção; parado por 2,5 s, o Otis volta a olhar para o que está acontecendo.
    if (mouse && t - mouseT < 2500) q = mouse; else if (alvo && alvo.isConnected) { const a = alvo.getBoundingClientRect(); q = [a.left + a.width / 2, a.top + a.height / 2]; }
    if (q) { const dx = q[0] - cx, dy = q[1] - cy, d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / 260); sx = dx / d * f; sy = dy / d * f; }
    else if (t > solto) { solto = t + 1500 + Math.random() * 2200; const l = Math.random(); sx = l < 0.4 ? 0 : l < 0.7 ? -0.8 : 0.8; sy = l < 0.4 ? 0 : (Math.random() - 0.5) * 0.7; }
    ox += (sx - ox) * 0.09; oy += (sy - oy) * 0.09;
    const p = no(pose), c = $('.cab', p);
    // Piscada de 170 ms que não fecha por completo: sempre sobra verde.
    const q2 = (t - piscou) / 170, abre = q2 >= 0 && q2 < 1 ? 1 - 0.55 * Math.sin(q2 * Math.PI) : 1;
    desenha(pose, abre);
    if (RIG[pose].piv) c.style.transform = `rotate(${(ox * 3.2 + Math.sin(t / 1300) * 0.7).toFixed(2)}deg) translateY(${(Math.sin(t / 900) * 0.25 + oy * 0.5).toFixed(2)}%)`;
    requestAnimationFrame(vive);
  }
  new IntersectionObserver((e) => { const v = e[0].isIntersecting; if (v && !visivel) { visivel = true; requestAnimationFrame(vive); } visivel = v; }).observe(el);
  (function logo() { setTimeout(() => { if (visivel) eu.pisca(); logo(); }, 3500 + Math.random() * 3500); })();
  return eu;
}

{
  const otis = criaOtis($('#robo-vivo'), ['oi', 'lista', 'fala', 'pensa', 'joia']);
  const quadro = $('#quadro'), palcoO = $('#cenario');
  const diz = (t) => { $('#fala').innerHTML = `<span>${t.split(' ').map((p, i) => `<i style="--n:${i}">${p}</i>`).join(' ')}</span>`; };
  const tela = (ic, nome, lado, corpo) => { quadro.innerHTML = `<div class="qt">${icone(ic)}${nome}<small>${lado}</small></div>${corpo}`; return $('.fio', quadro); };
  const poe = (fio, x) => { fio.append(x); otis.olha(x); return x; };
  const pontos = (fio, liga) => { otis.pensa(liga); $('.dig', fio)?.remove(); if (liga && !parado) { const d = document.createElement('div'); d.className = 'm o dig ent'; d.innerHTML = '<i></i><i></i><i></i>'; poe(fio, d); } };
  const caixa = (html, c) => { const d = document.createElement('div'); d.className = c + ' ent'; d.innerHTML = html; return d; };
  const ARQ = [['PDF', 'Tabela de preços'], ['CSV', 'Horários da equipe'], ['TXT', 'Perguntas de sempre'], ['PDF', 'Regras de troca']];
  // O arquivo sai da lista, faz um arco e entra na tela do peito.
  function engole(i) {
    const li = $$('.arq li', quadro)[i]; if (!li) return;
    otis.olha(li);
    const pronto = () => { if (!li.isConnected) return; li.classList.add('li'); $('span', li).innerHTML = icone('ok') + 'Aprendido'; otis.sim(); };
    if (parado) return pronto();
    const b = palcoO.getBoundingClientRect(), a = $('u', li).getBoundingClientRect(), o = otis.el.getBoundingClientRect(), v = document.createElement('span');
    v.className = 'voo'; v.textContent = ARQ[i][1]; palcoO.append(v);
    const x0 = a.left - b.left, y0 = a.top - b.top, x1 = o.left - b.left + o.width * 0.535 - v.offsetWidth / 2, y1 = o.top - b.top + o.height * 0.75, alto = Math.min(y0, y1) - 70;
    v.animate([{ transform: `translate(${x0}px,${y0}px)`, opacity: 0 }, { transform: `translate(${x0 - 8}px,${y0 - 6}px)`, opacity: 1, offset: 0.12 }, { transform: `translate(${(x0 + x1) / 2}px,${alto}px) rotate(-6deg)`, offset: 0.55 }, { transform: `translate(${x1}px,${y1}px) scale(.3)`, opacity: 0.9 }], { duration: 950, easing: 'cubic-bezier(.45,.05,.35,1)' }).onfinish = () => { v.remove(); pronto(); };
  }
  let fio;
  const ABAS = [
    { t: 'Aprende com você', p: 'lista', f: 'Me dá a tabela de preços, os horários, as regras da casa. Eu estudo tudo antes de atender.',
      s: [[900, () => { tela('robo', 'Base de conhecimento', 'PDF, CSV ou texto', `<ul class="arq">${ARQ.map(([k, n]) => `<li><u>${k}</u>${n}<span>Na fila</span></li>`).join('')}</ul>`); }], [1250, () => engole(0)], [1250, () => engole(1)], [1250, () => engole(2)], [1250, () => engole(3)], [2300, () => otis.pose('joia')]] },
    { t: 'Atende o cliente', p: 'fala', f: 'Chegou mensagem, eu respondo com o que você me ensinou. Domingo à noite também.',
      s: [[450, () => { fio = tela('inbox', 'Diego Alves', 'Domingo, 22:14', '<div class="fio"></div>'); }], [1000, () => poe(fio, bolha('i', 'Vocês parcelam?', '22:14'))], [1100, () => pontos(fio, true)], [1900, () => { pontos(fio, false); poe(fio, bolha('o', 'Sim, em até 6x no cartão. Quer que eu reserve um horário?', '22:14', 'Agente de IA')); }], [900, () => poe(fio, bolha('i', 'Quero, amanhã cedo', '22:15'))], [1100, () => pontos(fio, true)], [2700, () => { pontos(fio, false); poe(fio, bolha('o', 'Amanhã às 9h está livre. Reservei para você.', '22:15', 'Agente de IA')); otis.sim(); }]] },
    { t: 'Chama uma pessoa', p: 'pensa', f: 'Desconto e reclamação são assunto de gente. Eu paro, resumo a conversa e chamo a equipe.',
      s: [[450, () => { fio = tela('inbox', 'Juliana Prado', 'WhatsApp', '<div class="fio"></div>'); }], [900, () => poe(fio, bolha('i', 'Consegue melhorar o valor?', '15:40'))], [1300, () => pontos(fio, true)], [2700, () => { pontos(fio, false); poe(fio, caixa(`<dl><dt>Motivo</dt><dd>Pedido de desconto</dd><dt>Resumo</dt><dd>Quer fechar hoje. Já viu a proposta.</dd></dl><button tabindex="-1">Assumir e responder</button>`, 'pas')); }], [350, () => $('.pas button', quadro)?.classList.add('clk')], [900, () => { const b = $('.pas button', quadro); if (b) b.outerHTML = '<p style="margin-top:10px;font-weight:700">Assumida por Camila</p>'; otis.pose('joia'); }], [2400, () => poe(fio, bolha('o', 'Oi, Juliana! Consigo sim, vou te explicar.', '15:42', 'Camila'))]] },
    { t: 'Volta a falar', p: 'lista', f: 'O cliente ficou de pensar? Eu anoto o dia e volto a falar com ele. Ninguém precisa lembrar.',
      s: [[800, () => { fio = tela('rel', 'Rafael Lima', 'Retorno agendado', `<div class="dias">${['Seg', 'Ter', 'Qua', 'Qui'].map((d) => `<b>${d}</b>`).join('')}</div><div class="fio"></div>`); marca(0); }], [1500, () => poe(fio, bolha('i', 'Vou pensar e te falo.', 'Seg, 11:02'))], [650, () => marca(1)], [650, () => marca(2)], [700, () => marca(3)], [1900, () => poe(fio, bolha('o', 'Oi, Rafael! Conseguiu pensar no apartamento? Se quiser, marco a visita.', 'Qui, 9:00', 'Agente de IA'))], [2700, () => { poe(fio, bolha('i', 'Quero! Pode ser sábado?', 'Qui, 9:12')); otis.pose('joia'); }]] },
    { t: 'Ajuda você também', p: 'oi', f: 'Com você eu também converso. Pergunta das vendas, pede um funil. Só mexo depois do seu ok.',
      s: [[450, () => { fio = tela('robo', 'Otis', 'Só você vê esta conversa', '<div class="fio"></div>'); }], [900, () => poe(fio, bolha('o', 'Quanto vendemos este mês?'))], [1100, () => { otis.pensa(true); }], [1900, () => { otis.pensa(false); poe(fio, bolha('i', 'R$ 48.600, em 31 negócios ganhos.', '', 'Otis')); }], [1100, () => poe(fio, bolha('o', 'Cria um funil para indicações'))], [2000, () => poe(fio, caixa('<b>Criar funil de vendas</b><p>Indicações: Contato, Conversa, Proposta</p><u>Confirmar</u>', 'ped'))], [320, () => $('.ped u', quadro)?.classList.add('clk')], [2800, () => { const u = $('.ped u', quadro); if (u) u.outerHTML = `<p class="fe">${icone('ok')}Funil criado</p>`; otis.pose('joia'); }]] },
  ];
  function marca(n) { $$('.dias b', quadro).forEach((b, i) => { b.classList.toggle('on', i === n); if (i === n) otis.olha(b); }); }
  $('#abas').innerHTML = ABAS.map((a, i) => `<button aria-pressed="${!i}">${a.t}</button>`).join('');
  const bts = $$('#abas button');
  let rodada = 0, esperaO = async () => {}, escolheu = false;
  async function toca(i) {
    const minha = ++rodada, a = ABAS[i], total = a.s.reduce((n, [ms]) => n + ms, 0); let foi = 0;
    bts.forEach((b, k) => { b.setAttribute('aria-pressed', k === i); b.style.setProperty('--k', 0); });
    const f = $('#abas'); if (f.scrollWidth > f.clientWidth) f.scrollTo({ left: bts[i].offsetLeft - 24, behavior: parado ? 'auto' : 'smooth' });
    $$('.voo').forEach((v) => v.remove()); otis.pensa(false); otis.olha(null); otis.pose(a.p); diz(a.f);
    for (const [ms, faz] of a.s) {
      faz();
      for (let r = ms; r > 0; r -= 60) { await esperaO(parado ? 0 : 60); if (minha !== rodada) return false; if (parado) break; foi += 60; bts[i].style.setProperty('--k', lim(foi / total).toFixed(3)); }
    }
    otis.olha(null); bts[i].style.setProperty('--k', 1);
    return true;
  }
  bts.forEach((b, i) => b.addEventListener('click', () => { escolheu = true; toca(i); }));
  ABAS[0].s[0][1](); diz('Oi, eu sou o Otis. Vou te mostrar como eu trabalho.');
  cena(palcoO, async (espera) => {
    esperaO = espera;
    if (!parado) { await espera(120); otis.el.animate([{ transform: 'translateY(75%)' }, { transform: 'translateY(-3%)', offset: 0.7 }, { transform: 'none' }], { duration: 850, easing: 'cubic-bezier(.2,.7,.2,1)' }); diz('Oi, eu sou o Otis. Vou te mostrar como eu trabalho.'); await espera(650); otis.acena(); await espera(2500); }
    let i = 0;
    // Depois do primeiro clique quem manda é a pessoa: a aba escolhida toca até o fim e para.
    do { if (escolheu || !(await toca(i))) break; i = (i + 1) % ABAS.length; } while (!parado && !escolheu);
  });
  const moeda = criaOtis($('#moeda').appendChild(Object.assign(document.createElement('div'), { className: 'otis' })), ['coin']);
  moeda.olha($('#pl .d'));
}

// ── Funil: as etapas mudam por negócio e os cards andam sozinhos ─────────
const FUNIS = {
  Clínicas: { e: ['Novo lead', 'Avaliação', 'Proposta', 'Ganho'], c: [['Marina Souza', 1800], ['Lucas Dias', 950], ['Carla Nunes', 2100], ['Aline Rocha', 2700], ['Pedro Sá', 1200], ['Bia Costa', 1450], ['Nina Prates', 1100], ['Otávio Reis', 1900]] },
  Imobiliárias: { e: ['Lead do anúncio', 'Visita marcada', 'Proposta', 'Contrato'], c: [['Apto 2 quartos', 320000], ['Casa no Candeias', 540000], ['Sala comercial', 185000], ['Lote 300 m²', 98000], ['Cobertura', 710000], ['Apto garden', 410000], ['Casa em condomínio', 890000], ['Kitnet central', 145000]] },
  Cursos: { e: ['Interessado', 'Consultor', 'Matrícula', 'Aluno'], c: [['Paula Reis', 890], ['Turma da noite', 1290], ['João Melo', 890], ['Rita Alves', 2400], ['Caio Lopes', 1290], ['Lia Torres', 890], ['Igor Pena', 1290], ['Sara Moura', 2400]] },
  Lojas: { e: ['Dúvida', 'Carrinho', 'Pagamento', 'Entregue'], c: [['Pedido da Júlia', 289], ['Kit presente', 459], ['Pedido do Caio', 149], ['Atacado Lima', 3200], ['Pedido da Nina', 210], ['Troca de tamanho', 189], ['Pedido do Davi', 329], ['Kit corporativo', 1850]] },
  Serviços: { e: ['Orçamento', 'Diagnóstico', 'Proposta', 'Fechado'], c: [['Reforma da loja', 8400], ['Site novo', 5200], ['Contrato anual', 12000], ['Manutenção', 1800], ['Projeto elétrico', 6700], ['Consultoria', 3900], ['Mudança de layout', 2600], ['Suporte mensal', 950]] },
};
const PONTOS = ['#f97316', '#ec4899', '#eab308', '#22c55e'], INICIO = [0, 0, 1, 1, 2, 3, 0, 2], TIME = ['Camila', 'Bruno', 'Camila', 'Bruno', 'Camila', 'Bruno', 'Camila', 'Bruno'], SEM = [0, 0, 0, 2, 5, 0, 3, 0];
const reais = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');
const siglas = (n) => n.split(' ').filter((p) => /^[A-Za-zÀ-ú]/.test(p)).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
let volta = 0;
function soma() {
  let total = 0, n = 0;
  $$('#cols .col').forEach((c) => { const l = $$('.ca', c); $('em', c).textContent = l.length; l.forEach((x) => { total += +x.dataset.v; n++; }); });
  $('#kr').innerHTML = `<strong>${n}</strong> leads · <strong>${reais(total)}</strong>`;
}
function monta(nome) {
  volta++;
  const f = FUNIS[nome];
  $('#cols').innerHTML = f.e.map((e, i) => `<div class="col"><h4><i style="background:${PONTOS[i]}"></i>${e}<em></em></h4><ul></ul></div>`).join('');
  const uls = $$('#cols ul');
  f.c.forEach(([t, v], i) => {
    const li = document.createElement('li'); li.className = 'ca'; li.dataset.v = v;
    li.innerHTML = `<div><span class="av">${siglas(t)}</span><b>${t}</b></div>${SEM[i] ? `<span class="sr">Sem resposta há ${SEM[i]} dias</span>` : ''}<footer>${icone('pessoa')}${TIME[i]}<strong>${reais(v)}</strong></footer>`;
    uls[INICIO[i]].append(li);
    if (!parado) li.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 450, delay: i * 60, fill: 'backwards', easing: 'cubic-bezier(.2,.7,.2,1)' });
  });
  soma();
}
function anda(card, para) {
  const todos = $$('#cols .ca'), antes = new Map(todos.map((x) => [x, x.getBoundingClientRect()]));
  const aviso = $('.sr', card); if (aviso) { aviso.className = 'sr bom'; aviso.textContent = 'Respondeu agora'; }
  para.prepend(card);
  todos.forEach((x) => {
    const a = antes.get(x), d = x.getBoundingClientRect(), dx = a.left - d.left, dy = a.top - d.top;
    if (!dx && !dy) return;
    if (x === card) x.classList.add('voa');
    x.animate(x === card
      ? [{ transform: `translate(${dx}px,${dy}px)` }, { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 14}px) rotate(2.5deg)`, offset: 0.5 }, { transform: 'none' }]
      : [{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: x === card ? 950 : 500, easing: 'cubic-bezier(.4,.1,.2,1)' }).onfinish = () => x.classList.remove('voa');
  });
  // O card sai da coluna de origem por cima das outras: sem isso o recorte da lista o esconde.
  $$('#cols ul').forEach((u) => { u.style.overflow = 'visible'; }); setTimeout(() => $$('#cols ul').forEach((u) => { u.style.overflow = ''; }), 960);
  soma();
}
$('#seg').innerHTML = Object.keys(FUNIS).map((n, i) => `<button aria-pressed="${!i}">${n}</button>`).join('');
$$('#seg button').forEach((b) => b.addEventListener('click', () => { $$('#seg button').forEach((x) => x.setAttribute('aria-pressed', x === b)); monta(b.textContent); }));
monta('Clínicas');
if (!parado) cena($('#cols'), async (espera) => {
  for (;;) {
    const minha = volta;
    for (const [de, para] of [[0, 1], [2, 3], [1, 2], [0, 1], [2, 3]]) {
      await espera(2300);
      if (minha !== volta) break;
      const u = $$('#cols ul'), c = u[de].lastElementChild; if (c) anda(c, u[para]);
    }
    await espera(minha === volta ? 3200 : 0);
    if (minha === volta) monta($('#seg [aria-pressed=true]').textContent);
  }
});

// ── IA: a pessoa muda a regra e vê a resposta mudar ─────────────────────
const TEMAS = [
  { t: 'Horários e endereço', ia: true, p: 'Vocês abrem no sábado?', r: 'Abrimos sim, das 8h às 13h. Ficamos no Centro, em frente à praça. Quer que eu reserve um horário?' },
  { t: 'Preços', ia: true, p: 'Quanto custa a avaliação?', r: 'A avaliação é gratuita e leva 30 minutos. Tenho quinta às 16h, pode ser?' },
  { t: 'Descontos', ia: false, p: 'Consegue fazer por menos?', r: 'Para pagamento à vista, o desconto é de 5%. Quer que eu gere a proposta?' },
  { t: 'Reclamações', ia: false, p: 'Meu pedido veio errado.', r: 'Sinto muito por isso. Me manda uma foto do que chegou que eu já abro a troca.' },
];
let vez = 0, tema = 0, mexeu = false;
const cara = (n) => $$('#cara img').forEach((x) => x.classList.toggle('on', x.dataset.c === n));
const lerRegra = (i) => { const li = $$('#reg li')[i], s = $('.sw', li); s.setAttribute('aria-checked', TEMAS[i].ia); $('span', s).textContent = TEMAS[i].ia ? 'IA' : 'Pessoa'; };
async function conversa(i) {
  tema = i; const minha = ++vez, t = TEMAS[i], fio = $('#iaf'), dorme = (ms) => new Promise((ok) => setTimeout(ok, parado ? 0 : ms));
  $$('#reg li').forEach((x, k) => x.classList.toggle('on', k === i));
  cara('neutro'); fio.replaceChildren(bolha('i', t.p, '14:12')); $('#iaq').textContent = 'Automático';
  if (!parado) { const d = document.createElement('div'); d.className = 'm o dig ent'; d.innerHTML = '<i></i><i></i><i></i>'; await dorme(500); if (minha !== vez) return; fio.append(d); cara('pensando'); await dorme(1100); if (minha !== vez) return; d.remove(); }
  if (t.ia) { cara('feliz'); fio.append(bolha('o', t.r, '14:12', 'Agente de IA')); return; }
  cara('atento');
  fio.append(bolha('o', 'Esse assunto é com a nossa equipe. Já chamei a Camila, ela continua com você por aqui.', '14:12', 'Agente de IA'));
  await dorme(900); if (minha !== vez) return;
  const c = document.createElement('div'); c.className = 'pas ent';
  c.innerHTML = `<dl><dt>Motivo</dt><dd>${t.t}</dd><dt>Resumo</dt><dd>${t.p}</dd></dl><p class="av2">${icone('ok')}O cliente já foi avisado de que uma pessoa vai assumir.</p>`;
  fio.append(c); $('#iaq').textContent = 'Aguardando atendente';
}
$('#reg').innerHTML = TEMAS.map((t) => `<li><button class="tm">${t.t}</button><button class="sw" role="switch" aria-label="${t.t}: a IA responde"><span></span><i></i></button></li>`).join('');
$$('#reg li').forEach((li, i) => {
  lerRegra(i);
  $('.tm', li).addEventListener('click', () => { mexeu = true; conversa(i); });
  $('.sw', li).addEventListener('click', () => { mexeu = true; TEMAS[i].ia = !TEMAS[i].ia; lerRegra(i); conversa(i); });
});

conversa(0);
// Passeia pelos assuntos até a pessoa mexer; a partir daí quem manda é ela.
if (!parado) cena($('#ia'), async (espera) => { while (!mexeu) { await espera(5200); if (!mexeu) conversa((tema + 1) % TEMAS.length); } });

// ── Automação rodando ───────────────────────────────────────────────────
cena($('#aut'), async (espera) => {
  const nos = $$('#aut .no'), fio = $('#auf');
  const dia = (t) => { const d = document.createElement('span'); d.className = 'dia ent'; d.textContent = t; return d; };
  const cenas = [
    () => fio.append(dia('Segunda'), bolha('o', 'Marina, segue a proposta do pacote de 3 sessões.', '10:20', 'Camila')),
    () => fio.append(dia('Quarta')), () => {},
    () => fio.append(bolha('o', 'Oi, Marina! Conseguiu ver a proposta? Se ficou alguma dúvida, me conta por aqui.', '10:20', 'Agente de IA')),
    () => fio.append(bolha('i', 'Vi sim! Pode ser na sexta?', '10:34')),
  ];
  // A tarefa nasce da resposta: título, dono, prazo, prioridade e negócio entram um a um.
  const tarefa = () => {
    const c = document.createElement('div'); c.className = 'tar ent';
    const campos = [['Responsável', '<span class="av" style="background:#f3e1e4">CA</span>Camila'], ['Prazo', icone('cal') + 'Hoje, 12:00'], ['Prioridade', '<em>Alta</em>'], ['Negócio', 'Pacote 3 sessões']];
    c.innerHTML = `<header>${icone('ok')}Tarefa criada<small>Automação</small></header><div class="co"><h5><i></i>Confirmar a sexta com a Marina</h5><dl>${campos.map(([t, v], n) => `<div style="--n:${n}"><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
    fio.append(c); const fim = fio.scrollHeight - fio.clientHeight; if (parado) fio.scrollTop = fim; else rola(fio.scrollTop, fim, 600, (v) => { fio.scrollTop = v; });
  };
  do {
    fio.replaceChildren(); nos.forEach((n) => n.classList.remove('ag', 'ok'));
    for (let i = 0; i < nos.length; i++) {
      nos[i].classList.add('ag'); cenas[i]();
      if (i === 4) { await espera(1400); tarefa(); await espera(700); }
      await espera(i === 1 ? 2400 : 1700);
      nos[i].classList.remove('ag'); nos[i].classList.add('ok');
    }
    await espera(6000);
  } while (!parado);
});

// ── Números que contam ──────────────────────────────────────────────────
const mostra = (e, v) => { e.textContent = e.dataset.f === 'r' ? reais(v) : e.dataset.f === 'p' ? v.toFixed(1).replace('.', ',') + '%' : Math.round(v).toLocaleString('pt-BR'); };
const rola = (de, ate, ms, cada) => { const t0 = performance.now(); const f = (t) => { const k = lim((t - t0) / ms); cada(de + (ate - de) * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
function conta() { $$('#das [data-n]').forEach((e) => rola(0, +e.dataset.n, 1500, (v) => mostra(e, v))); }

// ── Planos: mensal, semestral, anual ────────────────────────────────────
// Período inteiro em reais, como em lib/planos/catalogo.ts.
const PRECOS = [[247, 1230, 2134], [447, 2226, 3862], [947, 4716, 8182]], MESES = [1, 6, 12], NOMES = ['', 'por semestre', 'por ano'];
let periodo = 0;
$$('#per button').forEach((b, i) => b.addEventListener('click', () => {
  $$('#per button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $$('#pl article').forEach((a, k) => {
    const alvo = PRECOS[k][i] / MESES[i], de = PRECOS[k][periodo] / MESES[periodo], s = $('.pr span', a);
    const escreve = (v, fim) => { s.textContent = fim && v % 1 ? v.toFixed(2).replace('.', ',') : Math.round(v); };
    if (parado) escreve(alvo, true); else rola(de, alvo, 600, (v) => escreve(v, v === alvo));
    $('.cb', a).textContent = i ? `${reais(PRECOS[k][i])} cobrados ${NOMES[i]}` : '';
  });
  periodo = i;
}));
}
