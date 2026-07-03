let servicos = [];
const servicosSelecionados = new Set();
let dataSelecionada = null;
let horaSelecionada = null;
let fidelidadeAtual = null;

const ICONE_CATEGORIA = {
  Cabelo: '💇',
  Barba: '🪒',
  Facial: '🧖',
  'Mãos e Pés': '💅',
};
function iconeServico(servico) {
  return ICONE_CATEGORIA[servico.categoria] || '✂️';
}

const MES_LABEL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const DIA_SEMANA_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_VISIVEIS = 21;

const grelhaServicos = document.getElementById('grelha-servicos');
const resumoSelecao = document.getElementById('resumo-selecao');
const cartaoOferta = document.getElementById('cartao-oferta');
const usarOfertaEl = document.getElementById('usar-oferta');
const ofertaEscolhaWrap = document.getElementById('oferta-escolha-wrap');
const ofertaServicoEl = document.getElementById('oferta-servico');
const diaTira = document.getElementById('dia-tira');
const diaTiraMes = document.getElementById('dia-tira-mes');
const grelhaSlots = document.getElementById('grelha-slots');
const btnReservar = document.getElementById('btn-reservar');
const reservaErro = document.getElementById('reserva-erro');

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('escondido');
  setTimeout(() => el.classList.add('escondido'), 3000);
}

function servicosSelecionadosOrdenados() {
  return servicos.filter((s) => servicosSelecionados.has(s.id));
}

function atualizarBotaoReservar() {
  const ofertaValida = !usarOfertaEl.checked || !!ofertaServicoEl.value;
  btnReservar.disabled = !(servicosSelecionados.size > 0 && dataSelecionada && horaSelecionada && ofertaValida);
}

function renderServicos() {
  grelhaServicos.innerHTML = '';
  servicos.forEach((s) => {
    const selecionado = servicosSelecionados.has(s.id);
    const div = document.createElement('button');
    div.type = 'button';
    div.className = 'servico-opcao' + (selecionado ? ' selecionado' : '');
    div.innerHTML = `
      <span class="servico-icone">${iconeServico(s)}</span>
      <span class="servico-texto">
        <span class="nome">${escapeHtml(s.nome)}</span>
        <span class="detalhe">${s.duracaoMin} min · <span class="preco">${formatarPreco(s.preco)}</span></span>
      </span>
      <span class="servico-marca">${selecionado ? '✓' : '›'}</span>
    `;
    div.addEventListener('click', () => alternarServico(s.id));
    grelhaServicos.appendChild(div);
  });
}

function alternarServico(id) {
  if (servicosSelecionados.has(id)) {
    servicosSelecionados.delete(id);
  } else {
    servicosSelecionados.add(id);
  }
  horaSelecionada = null;
  renderServicos();
  atualizarResumoSelecao();
  atualizarCartaoOferta();
  carregarSlots();
  atualizarBotaoReservar();
}

function atualizarResumoSelecao() {
  const escolhidos = servicosSelecionadosOrdenados();
  if (escolhidos.length === 0) {
    resumoSelecao.classList.add('escondido');
    return;
  }
  const duracao = escolhidos.reduce((soma, s) => soma + s.duracaoMin, 0);
  const preco = escolhidos.reduce((soma, s) => soma + s.preco, 0);
  resumoSelecao.classList.remove('escondido');
  resumoSelecao.innerHTML = `${escolhidos.length} serviço(s) selecionado(s) · ${duracao} min · <strong>${formatarPreco(preco)}</strong>`;
}

function atualizarCartaoOferta() {
  const elegiveis = servicosSelecionadosOrdenados().filter((s) => s.contaParaFidelidade);
  const podeOferta = elegiveis.length > 0 && fidelidadeAtual && fidelidadeAtual.ofertasDisponiveis > 0;

  cartaoOferta.style.display = podeOferta ? 'block' : 'none';
  if (!podeOferta) {
    usarOfertaEl.checked = false;
    ofertaEscolhaWrap.classList.add('escondido');
    return;
  }

  ofertaServicoEl.innerHTML = elegiveis
    .map((s) => `<option value="${s.id}">${escapeHtml(s.nome)}</option>`)
    .join('');
}

usarOfertaEl.addEventListener('change', () => {
  ofertaEscolhaWrap.classList.toggle('escondido', !usarOfertaEl.checked);
  atualizarBotaoReservar();
});
ofertaServicoEl.addEventListener('change', atualizarBotaoReservar);

function renderDiaTira() {
  diaTira.innerHTML = '';
  const hoje = new Date();
  hoje.setUTCHours(0, 0, 0, 0);
  let mesMostrado = null;

  for (let i = 0; i < DIAS_VISIVEIS; i++) {
    const dia = new Date(hoje);
    dia.setUTCDate(dia.getUTCDate() + i);
    const dataStr = dia.toISOString().slice(0, 10);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dia-btn' + (dataStr === dataSelecionada ? ' selecionado' : '');
    btn.innerHTML = `
      <span class="dia-semana">${DIA_SEMANA_CURTO[dia.getUTCDay()]}</span>
      <span class="dia-numero">${dia.getUTCDate()}</span>
    `;
    btn.addEventListener('click', () => selecionarDia(dataStr));
    diaTira.appendChild(btn);

    if (dataStr === dataSelecionada) mesMostrado = dia;
  }

  const referencia = mesMostrado || hoje;
  diaTiraMes.textContent = `${MES_LABEL[referencia.getUTCMonth()]} ${referencia.getUTCFullYear()}`;
}

function selecionarDia(dataStr) {
  dataSelecionada = dataStr;
  horaSelecionada = null;
  renderDiaTira();
  carregarSlots();
  atualizarBotaoReservar();
}

async function carregarSlots() {
  grelhaSlots.innerHTML = '';
  if (servicosSelecionados.size === 0 || !dataSelecionada) {
    grelhaSlots.innerHTML = '<p class="vazio">Escolhe primeiro o(s) serviço(s) e o dia.</p>';
    return;
  }
  grelhaSlots.innerHTML = '<p class="vazio">A carregar horários...</p>';
  try {
    const idsParam = [...servicosSelecionados].join(',');
    const { slots } = await api.get(`/api/appointments/slots?servicoIds=${idsParam}&data=${dataSelecionada}`);
    if (slots.length === 0) {
      grelhaSlots.innerHTML = '<p class="vazio">Sem horários livres nesse dia. Escolhe outro dia.</p>';
      return;
    }
    grelhaSlots.innerHTML = '';
    slots.forEach((hora) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'slot-btn';
      btn.textContent = hora;
      btn.addEventListener('click', () => {
        horaSelecionada = hora;
        document.querySelectorAll('.slot-btn').forEach((b) => b.classList.remove('selecionado'));
        btn.classList.add('selecionado');
        atualizarBotaoReservar();
      });
      grelhaSlots.appendChild(btn);
    });
  } catch (err) {
    grelhaSlots.innerHTML = `<p class="vazio">${escapeHtml(err.message)}</p>`;
  }
}

btnReservar.addEventListener('click', async () => {
  mostrarErro(reservaErro, '');
  btnReservar.disabled = true;
  try {
    await api.post('/api/appointments', {
      servicoIds: [...servicosSelecionados],
      data: dataSelecionada,
      horaInicio: horaSelecionada,
      ofertaServicoId: usarOfertaEl.checked ? parseInt(ofertaServicoEl.value, 10) : null,
    });
    toast('Pedido de marcação enviado! Aguarda confirmação da barbearia.');
    servicosSelecionados.clear();
    horaSelecionada = null;
    dataSelecionada = null;
    usarOfertaEl.checked = false;
    ofertaEscolhaWrap.classList.add('escondido');
    cartaoOferta.style.display = 'none';
    renderServicos();
    atualizarResumoSelecao();
    renderDiaTira();
    grelhaSlots.innerHTML = '<p class="vazio">Escolhe primeiro o(s) serviço(s) e o dia.</p>';
    await carregarFidelidade();
    mudarPainel('painel-marcacoes');
    await carregarMarcacoes();
  } catch (err) {
    mostrarErro(reservaErro, err.message);
    carregarSlots();
  } finally {
    atualizarBotaoReservar();
  }
});

function nomesServicos(marcacao) {
  return (marcacao.servicoIds || [])
    .map((id) => {
      const servico = servicos.find((s) => s.id === id);
      const nome = servico ? servico.nome : 'Serviço';
      return id === marcacao.ofertaServicoId ? `${nome} 🎁` : nome;
    })
    .join(' + ');
}

function atualizarContadorSugestoes(marcacoes) {
  const badge = document.getElementById('contador-sugestoes');
  const n = marcacoes.filter((m) => m.estado === 'sugerida').length;
  badge.textContent = n || '';
  badge.classList.toggle('escondido', n === 0);
}

async function carregarMarcacoes() {
  const lista = document.getElementById('lista-marcacoes');
  const marcacoes = await api.get('/api/appointments');
  atualizarContadorSugestoes(marcacoes);

  if (marcacoes.length === 0) {
    lista.innerHTML = '<p class="vazio">Ainda não tens marcações.</p>';
    return;
  }
  lista.innerHTML = '';
  marcacoes
    .slice()
    .reverse()
    .forEach((m) => {
      const div = document.createElement('div');

      if (m.estado === 'sugerida' && m.sugestao) {
        div.className = 'marcacao marcacao-sugestao';
        div.innerHTML = `
          <div class="marcacao-info">
            <span class="servico-nome">${escapeHtml(nomesServicos(m))}</span>
            <div class="marcacao-data">Pedido original: ${formatarData(m.data)} às ${m.horaInicio}</div>
          </div>
          <p class="sugestao-texto">🕓 A barbearia sugere <strong>${formatarData(m.sugestao.data)} às ${m.sugestao.horaInicio}</strong> em vez disso.</p>
          <div class="marcacao-acoes">
            <button class="botao botao-sucesso botao-pequeno" data-aceitar="${m.id}">Aceitar novo horário</button>
            <button class="botao botao-perigo botao-pequeno" data-rejeitar-sugestao="${m.id}">Rejeitar</button>
          </div>
        `;
        lista.appendChild(div);
        return;
      }

      div.className = 'marcacao';
      const podeCancelar = ['pendente', 'confirmada'].includes(m.estado);
      div.innerHTML = `
        <div class="marcacao-info">
          <span class="servico-nome">${escapeHtml(nomesServicos(m))}</span>
          <div class="marcacao-data">${formatarData(m.data)} às ${m.horaInicio} · ${formatarPreco(m.preco)}</div>
        </div>
        <div class="marcacao-acoes">
          <span class="etiqueta etiqueta-${m.estado}">${ESTADO_LABEL[m.estado]}</span>
          ${podeCancelar ? `<button class="botao botao-secundario botao-pequeno" data-cancelar="${m.id}">Cancelar</button>` : ''}
        </div>
      `;
      lista.appendChild(div);
    });

  lista.querySelectorAll('[data-cancelar]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Cancelar esta marcação?')) return;
      try {
        await api.del(`/api/appointments/${btn.dataset.cancelar}`);
        toast('Marcação cancelada.');
        await carregarMarcacoes();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  lista.querySelectorAll('[data-aceitar]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.patch(`/api/appointments/${btn.dataset.aceitar}/sugestao`, { aceitar: true });
        toast('Novo horário confirmado!');
        await carregarMarcacoes();
        await carregarFidelidade();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  lista.querySelectorAll('[data-rejeitar-sugestao]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Rejeitar este horário? Podes pedir uma nova marcação noutro horário depois.')) return;
      try {
        await api.patch(`/api/appointments/${btn.dataset.rejeitarSugestao}/sugestao`, { aceitar: false });
        toast('Sugestão rejeitada. Já podes pedir outra marcação.');
        await carregarMarcacoes();
      } catch (err) {
        toast(err.message);
      }
    });
  });
}

async function carregarFidelidade() {
  fidelidadeAtual = await api.get('/api/loyalty');
  const meta = fidelidadeAtual.meta;
  const progresso = fidelidadeAtual.progressoCicloAtual;
  const pct = fidelidadeAtual.ofertasDisponiveis > 0 ? 100 : Math.round((progresso / meta) * 100);
  document.getElementById('fidelidade-barra').style.width = `${pct}%`;
  document.getElementById('fidelidade-oferta').style.display = fidelidadeAtual.ofertasDisponiveis > 0 ? 'flex' : 'none';
  document.getElementById('fidelidade-texto').textContent =
    fidelidadeAtual.ofertasDisponiveis > 0
      ? `Tens ${fidelidadeAtual.ofertasDisponiveis} oferta(s) grátis por resgatar!`
      : `${progresso} de ${meta} serviços concluídos neste ciclo. Faltam ${meta - progresso} para a próxima oferta grátis.`;
}

function mudarPainel(id) {
  document.querySelectorAll('.painel').forEach((p) => p.classList.toggle('ativa', p.id === id));
  document.querySelectorAll('.abas-nav button').forEach((b) => b.classList.toggle('ativa', b.dataset.painel === id));
}

document.querySelectorAll('.abas-nav button').forEach((btn) => {
  btn.addEventListener('click', () => {
    mudarPainel(btn.dataset.painel);
    if (btn.dataset.painel === 'painel-marcacoes') carregarMarcacoes();
    if (btn.dataset.painel === 'painel-fidelidade') carregarFidelidade();
  });
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await api.post('/api/auth/logout');
  window.location.href = 'index.html';
});

(async function iniciar() {
  const user = await exigirSessao('cliente');
  if (!user) return;
  document.getElementById('nome-utilizador').textContent = user.nome;

  renderDiaTira();

  servicos = await api.get('/api/services');
  await carregarFidelidade();
  renderServicos();
  const marcacoes = await api.get('/api/appointments');
  atualizarContadorSugestoes(marcacoes);
})();
