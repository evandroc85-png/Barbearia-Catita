const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');

const authRoutes = require('./src/routes/auth');
const serviceRoutes = require('./src/routes/services');
const appointmentRoutes = require('./src/routes/appointments');
const settingsRoutes = require('./src/routes/settings');
const loyaltyRoutes = require('./src/routes/loyalty');

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(path.join(DATA_DIR, 'services.json'))) {
  require('./src/seed');
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(
  session({
    name: 'barbearia.sid',
    secret: process.env.SESSION_SECRET || 'dev-secret-troca-em-producao',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

// Cabeçalhos de segurança básicos.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/loyalty', loyaltyRoutes);

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Barbearia Catita a correr em http://localhost:${PORT}`);
});
