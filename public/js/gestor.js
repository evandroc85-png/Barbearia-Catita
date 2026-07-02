let servicos = [];
let clientes = [];
const DIAS_ORDEM = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('escondido');
  setTimeout(() => el.classList.add('escondido'), 3000);
}

function nomesServicos(marcacao) {
  return (marcacao.servicoIds || [])
    .map((id) => {
      const s = servicos.find((x) => x.id === id);
      const nome = s ? s.nome : 'Serviço';
      return id === marcacao.ofertaServicoId ? `${nome} 🎁` : nome;
    })
    .join(' + ');
}
function nomeCliente(id) {
  const c = clientes.find((x) => x.id === id);
  return c ? c.nome : `Cliente #${id}`;
}

function mudarPainel(id) {
  document.querySelectorAll('.painel').forEach((p) => p.classList.toggle('ativa', p.id === id));
  document.querySelectorAll('.abas-nav button').forEach((b) => b.classList.toggle('ativa', b.dataset.painel === id));
}
document.querySelectorAll('.abas-nav button').forEach((btn) => {
  btn.addEventListener('click', () => {
    mudarPainel(btn.dataset.painel);
    if (btn.dataset.painel === 'painel-pendentes') carregarPendentes();
    if (btn.dataset.painel === 'painel-agenda') carregarAgenda();
    if (btn.dataset.painel === 'painel-servicos') carregarServicos();
  });
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await api.post('/api/auth/logout');
  window.location.href = 'index.html';
});

// ---------- Pedidos pendentes ----------
async function carregarPendentes() {
  const lista = document.getElementById('lista-pendentes');
  const pendentes = await api.get('/api/appointments?estado=pendente');
  document.getElementById('contador-pendentes').textContent = pendentes.length ? `(${pendentes.length})` : '';

  if (pendentes.length === 0) {
    lista.innerHTML = '<p class="vazio">Sem pedidos pendentes.</p>';
    return;
  }
  lista.innerHTML = '';
  pendentes
    .slice()
    .sort((a, b) => `${a.data}${a.horaInicio}`.localeCompare(`${b.data}${b.horaInicio}`))
    .forEach((m) => {
      const div = document.createElement('div');
      div.className = 'marcacao';
      div.innerHTML = `
        <div class="marcacao-info">
          <span class="servico-nome">${escapeHtml(nomeCliente(m.clienteId))} — ${escapeHtml(nomesServicos(m))}</span>
          <div class="marcacao-data">${formatarData(m.data)} às ${m.horaInicio} · ${m.preco.toFixed(2)} €</div>
        </div>
        <div class="marcacao-acoes">
          <button class="botao botao-sucesso botao-pequeno" data-acao="confirmada" data-id="${m.id}">Confirmar</button>
          <button class="botao botao-perigo botao-pequeno" data-acao="rejeitada" data-id="${m.id}">Rejeitar</button>
        </div>
      `;
      lista.appendChild(div);
    });

  lista.querySelectorAll('[data-acao]').forEach((btn) => {
    btn.addEventListener('click', () => mudarEstado(btn.dataset.id, btn.dataset.acao, carregarPendentes));
  });
}

async function mudarEstado(id, estado, aoConcluir) {
  try {
    const resultado = await api.patch(`/api/appointments/${id}/estado`, { estado });
    if (resultado.autoRejeitadas && resultado.autoRejeitadas.length) {
      toast(`Marcação atualizada. ${resultado.autoRejeitadas.length} pedido(s) sobreposto(s) foram rejeitados automaticamente.`);
    } else {
      toast('Marcação atualizada.');
    }
    if (aoConcluir) aoConcluir();
  } catch (err) {
    toast(err.message);
  }
}

// ---------- Agenda ----------
const inputAgendaData = document.getElementById('input-agenda-data');
inputAgendaData.addEventListener('change', carregarAgenda);

async function carregarAgenda() {
  const lista = document.getElementById('lista-agenda');
  if (!inputAgendaData.value) {
    inputAgendaData.value = new Date().toISOString().slice(0, 10);
  }
  const marcacoes = await api.get(`/api/appointments?data=${inputAgendaData.value}`);
  if (marcacoes.length === 0) {
    lista.innerHTML = '<p class="vazio">Sem marcações neste dia.</p>';
    return;
  }
  lista.innerHTML = '';
  marcacoes
    .slice()
    .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio))
    .forEach((m) => {
      const div = document.createElement('div');
      div.className = 'marcacao';
      let acoes = '';
      if (m.estado === 'confirmada') {
        acoes = `
          <button class="botao botao-sucesso botao-pequeno" data-acao="concluida" data-id="${m.id}">Concluída</button>
          <button class="botao botao-perigo botao-pequeno" data-acao="cancelada" data-id="${m.id}">Cancelar</button>
        `;
      }
      div.innerHTML = `
        <div class="marcacao-info">
          <span class="servico-nome">${m.horaInicio} — ${escapeHtml(nomeCliente(m.clienteId))} — ${escapeHtml(nomesServicos(m))}</span>
        </div>
        <div class="marcacao-acoes">
          <span class="etiqueta etiqueta-${m.estado}">${ESTADO_LABEL[m.estado]}</span>
          ${acoes}
        </div>
      `;
      lista.appendChild(div);
    });

  lista.querySelectorAll('[data-acao]').forEach((btn) => {
    btn.addEventListener('click', () => mudarEstado(btn.dataset.id, btn.dataset.acao, carregarAgenda));
  });
}

// ---------- Serviços ----------
async function carregarServicos() {
  servicos = await api.get('/api/services?all=1');
  const corpo = document.getElementById('tabela-servicos-corpo');
  corpo.innerHTML = '';
  servicos.forEach((s) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(s.nome)}</td>
      <td>${s.duracaoMin} min</td>
      <td>${s.preco.toFixed(2)} €</td>
      <td>${s.contaParaFidelidade ? 'Sim' : 'Não'}</td>
      <td>${s.ativo ? 'Ativo' : 'Inativo'}</td>
      <td><button class="botao botao-secundario botao-pequeno" data-toggle="${s.id}">${s.ativo ? 'Desativar' : 'Ativar'}</button></td>
    `;
    corpo.appendChild(tr);
  });
  corpo.querySelectorAll('[data-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const s = servicos.find((x) => x.id === parseInt(btn.dataset.toggle, 10));
      try {
        await api.put(`/api/services/${s.id}`, { ativo: !s.ativo });
        carregarServicos();
      } catch (err) {
        toast(err.message);
      }
    });
  });
}

document.getElementById('form-servico').addEventListener('submit', async (e) => {
  e.preventDefault();
  const erroEl = document.getElementById('servico-erro');
  mostrarErro(erroEl, '');
  try {
    await api.post('/api/services', {
      nome: document.getElementById('servico-nome').value,
      categoria: document.getElementById('servico-categoria').value,
      duracaoMin: document.getElementById('servico-duracao').value,
      preco: document.getElementById('servico-preco').value,
      contaParaFidelidade: document.getElementById('servico-fidelidade').checked,
    });
    e.target.reset();
    document.getElementById('servico-fidelidade').checked = true;
    toast('Serviço adicionado.');
    carregarServicos();
  } catch (err) {
    mostrarErro(erroEl, err.message);
  }
});

// ---------- Horário ----------
let settingsAtual = null;

async function carregarHorario() {
  settingsAtual = await api.get('/api/settings');
  const container = document.getElementById('lista-horario');
  container.innerHTML = '';
  DIAS_ORDEM.forEach((dia) => {
    const h = (settingsAtual.horarioFuncionamento && settingsAtual.horarioFuncionamento[dia]) || { aberto: false, inicio: '09:00', fim: '19:00' };
    const div = document.createElement('div');
    div.className = 'linha-horario';
    div.innerHTML = `
      <span class="dia-label">${DIA_LABEL[dia]}</span>
      <label class="checkbox-linha"><input type="checkbox" data-dia="${dia}" data-campo="aberto" ${h.aberto ? 'checked' : ''}/> Aberto</label>
      <input type="time" data-dia="${dia}" data-campo="inicio" value="${h.inicio}" />
      <span>até</span>
      <input type="time" data-dia="${dia}" data-campo="fim" value="${h.fim}" />
    `;
    container.appendChild(div);
  });
  document.getElementById('servicos-para-oferta').value = settingsAtual.servicosParaOferta || 10;
}

document.getElementById('btn-guardar-horario').addEventListener('click', async () => {
  const erroEl = document.getElementById('horario-erro');
  mostrarErro(erroEl, '');
  const horarioFuncionamento = {};
  DIAS_ORDEM.forEach((dia) => {
    horarioFuncionamento[dia] = {
      aberto: document.querySelector(`[data-dia="${dia}"][data-campo="aberto"]`).checked,
      inicio: document.querySelector(`[data-dia="${dia}"][data-campo="inicio"]`).value,
      fim: document.querySelector(`[data-dia="${dia}"][data-campo="fim"]`).value,
    };
  });
  try {
    await api.put('/api/settings', {
      horarioFuncionamento,
      servicosParaOferta: document.getElementById('servicos-para-oferta').value,
    });
    toast('Horário guardado.');
  } catch (err) {
    mostrarErro(erroEl, err.message);
  }
});

(async function iniciar() {
  const user = await exigirSessao('gestor');
  if (!user) return;
  document.getElementById('nome-utilizador').textContent = user.nome;

  servicos = await api.get('/api/services?all=1');
  clientes = await api.get('/api/auth/clientes');
  await carregarPendentes();
  await carregarHorario();
})();
