const api = {
  async _fetch(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    let body = null;
    try {
      body = await res.json();
    } catch (e) {
      body = null;
    }
    if (!res.ok) {
      const erro = (body && body.erro) || 'Ocorreu um erro. Tenta novamente.';
      throw new Error(erro);
    }
    return body;
  },

  get(url) {
    return this._fetch(url);
  },
  post(url, data) {
    return this._fetch(url, { method: 'POST', body: JSON.stringify(data || {}) });
  },
  put(url, data) {
    return this._fetch(url, { method: 'PUT', body: JSON.stringify(data || {}) });
  },
  patch(url, data) {
    return this._fetch(url, { method: 'PATCH', body: JSON.stringify(data || {}) });
  },
  del(url) {
    return this._fetch(url, { method: 'DELETE' });
  },
};

async function exigirSessao(roleEsperado) {
  try {
    const user = await api.get('/api/auth/eu');
    if (roleEsperado && user.role !== roleEsperado) {
      window.location.href = user.role === 'gestor' ? 'gestor.html' : 'cliente.html';
      return null;
    }
    return user;
  } catch (e) {
    window.location.href = 'index.html';
    return null;
  }
}

function mostrarErro(el, mensagem) {
  el.textContent = mensagem;
  el.classList.toggle('escondido', !mensagem);
}

function escapeHtml(texto) {
  const div = document.createElement('div');
  div.textContent = texto == null ? '' : String(texto);
  return div.innerHTML;
}

function formatarData(dataStr) {
  const [ano, mes, dia] = dataStr.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarPreco(valor) {
  return `${Number(valor).toLocaleString('pt-AO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} Kz`;
}

const DIA_LABEL = { dom: 'Domingo', seg: 'Segunda', ter: 'Terça', qua: 'Quarta', qui: 'Quinta', sex: 'Sexta', sab: 'Sábado' };
const ESTADO_LABEL = {
  pendente: 'Pendente',
  sugerida: 'Novo horário sugerido',
  confirmada: 'Confirmada',
  rejeitada: 'Rejeitada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};
