const bcrypt = require('bcryptjs');
const db = require('./db');

const GESTOR_EMAIL = 'gestor@barbearia.pt';
const GESTOR_PASSWORD = 'barbearia123';

function seed() {
  const users = db.read('users');
  if (!users.some((u) => u.email === GESTOR_EMAIL)) {
    users.push({
      id: db.nextId(users),
      nome: 'Gestor da Barbearia Catita',
      email: GESTOR_EMAIL,
      telefone: '',
      passwordHash: bcrypt.hashSync(GESTOR_PASSWORD, 10),
      role: 'gestor',
      criadoEm: new Date().toISOString(),
    });
    db.write('users', users);
  }

  const services = db.read('services');
  if (services.length === 0) {
    const base = [
      { nome: 'Corte de Cabelo', categoria: 'Cabelo', duracaoMin: 30, preco: 5000, contaParaFidelidade: true },
      { nome: 'Corte Infantil', categoria: 'Cabelo', duracaoMin: 30, preco: 4000, contaParaFidelidade: true },
      { nome: 'Barba', categoria: 'Barba', duracaoMin: 20, preco: 3000, contaParaFidelidade: true },
      { nome: 'Corte + Barba', categoria: 'Cabelo', duracaoMin: 45, preco: 7500, contaParaFidelidade: true },
      { nome: 'Limpeza Facial', categoria: 'Facial', duracaoMin: 30, preco: 6000, contaParaFidelidade: true },
      { nome: 'Pedicure', categoria: 'Mãos e Pés', duracaoMin: 40, preco: 5000, contaParaFidelidade: true },
      { nome: 'Manicure', categoria: 'Mãos e Pés', duracaoMin: 30, preco: 4000, contaParaFidelidade: true },
    ];
    base.forEach((s, i) => services.push({ id: i + 1, ativo: true, ...s }));
    db.write('services', services);
  }

  const settings = db.read('settings');
  if (Array.isArray(settings) || Object.keys(settings).length === 0) {
    const abertoPadrao = { aberto: true, inicio: '09:00', fim: '19:00' };
    db.write('settings', {
      horarioFuncionamento: {
        dom: { aberto: false, inicio: '09:00', fim: '19:00' },
        seg: { aberto: false, inicio: '09:00', fim: '19:00' },
        ter: { ...abertoPadrao },
        qua: { ...abertoPadrao },
        qui: { ...abertoPadrao },
        sex: { ...abertoPadrao },
        sab: { aberto: true, inicio: '09:00', fim: '17:00' },
      },
      servicosParaOferta: 10,
    });
  }

  const appointments = db.read('appointments');
  if (!Array.isArray(appointments)) db.write('appointments', []);

  console.log('Seed concluído. Conta de gestor:', GESTOR_EMAIL, '/', GESTOR_PASSWORD);
}

seed();

module.exports = seed;
