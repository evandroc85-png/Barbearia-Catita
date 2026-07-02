let servicos = [];
let servicoSelecionadoId = null;
let horaSelecionada = null;
let fidelidadeAtual = null;

const grelhaServicos = document.getElementById('grelha-servicos');
const cartaoOferta = document.getElementById('cartao-oferta');
const usarOfertaEl = document.getElementById('usar-oferta');
const inputData = document.getElementById('input-data');
const grelhaSlots = document.getElementById('grelha-slots');
const btnReservar = document.getElementById('btn-reservar');
const reservaErro = document.getElementById('reserva-erro');

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('escondido');
  setTimeout(() => el.classList.add('escondido'), 3000);
}

function atualizarBotaoReservar() {
  btnReservar.disabled = !(servicoSelecionadoId && inputData.value && horaSelecionada);
}

function renderServicos() {
  grelhaServicos.innerHTML = '';
  servicos.forEach((s) => {
    const div = document.createElement('button');
    div.type = 'button';
    div.className = 'servico-opcao' + (s.id === servicoSelecionadoId ? ' selecionado' : '');
    div.innerHTML = `
      <span class="nome">${escapeHtml(s.nome)}</span>
      <span class="detalhe">${s.duracaoMin} min</span>
      <span class="preco">${s.preco.toFixed(2)} €</span>
    `;
    div.addEventListener('click', () => selecionarServico(s.id));
    grelhaServicos.appendChild(div);
  });
}

function selecionarServico(id) {
  servicoSelecionadoId = id;
  horaSelecionada = null;
  renderServicos();
  const servico = servicos.find((s) => s.id === id);
  const podeOferta = servico && servico.contaParaFidelidade && fidelidadeAtual && fidelidadeAtual.ofertasDisponiveis > 0;
  cartaoOferta.style.display = podeOferta ? 'block' : 'none';
  if (!podeOferta) usarOfertaEl.checked = false;
  carregarSlots();
  atualizarBotaoReservar();
}

async function carregarSlots() {
  grelhaSlots.innerHTML = '';
  if (!servicoSelecionadoId || !inputData.value) {
    grelhaSlots.innerHTML = '<p class="vazio">Escolhe primeiro o serviço e o dia.</p>';
    return;
  }
  grelhaSlots.innerHTML = '<p class="vazio">A carregar horários...</p>';
  try {
    const { slots } = await api.get(`/api/appointments/slots?servicoId=${servicoSelecionadoId}&data=${inputData.value}`);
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

inputData.addEventListener('change', () => {
  horaSelecionada = null;
  carregarSlots();
  atualizarBotaoReservar();
});

btnReservar.addEventListener('click', async () => {
  mostrarErro(reservaErro, '');
  btnReservar.disabled = true;
  try {
    await api.post('/api/appointments', {
      servicoId: servicoSelecionadoId,
      data: inputData.value,
      horaInicio: horaSelecionada,
      usarOferta: usarOfertaEl.checked,
    });
    toast('Pedido de marcação enviado! Aguarda confirmação da barbearia.');
    servicoSelecionadoId = null;
    horaSelecionada = null;
    inputData.value = '';
    usarOfertaEl.checked = false;
    cartaoOferta.style.display = 'none';
    renderServicos();
    grelhaSlots.innerHTML = '<p class="vazio">Escolhe primeiro o serviço e o dia.</p>';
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

async function carregarMarcacoes() {
  const lista = document.getElementById('lista-marcacoes');
  const marcacoes = await api.get('/api/appointments');
  if (marcacoes.length === 0) {
    lista.innerHTML = '<p class="vazio">Ainda não tens marcações.</p>';
    return;
  }
  lista.innerHTML = '';
  marcacoes
    .slice()
    .reverse()
    .forEach((m) => {
      const servico = servicos.find((s) => s.id === m.servicoId);
      const nomeServico = servico ? servico.nome : 'Serviço';
      const div = document.createElement('div');
      div.className = 'marcacao';
      const podeCancelar = ['pendente', 'confirmada'].includes(m.estado);
      div.innerHTML = `
        <div class="marcacao-info">
          <span class="servico-nome">${escapeHtml(nomeServico)}${m.ehOferta ? ' 🎁' : ''}</span>
          <div class="marcacao-data">${formatarData(m.data)} às ${m.horaInicio}</div>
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

  const hoje = new Date().toISOString().slice(0, 10);
  inputData.min = hoje;

  servicos = await api.get('/api/services');
  await carregarFidelidade();
  renderServicos();
})();
