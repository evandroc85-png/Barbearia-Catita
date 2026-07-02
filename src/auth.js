function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ erro: 'Sessão não iniciada.' });
  }
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.userId) {
      return res.status(401).json({ erro: 'Sessão não iniciada.' });
    }
    if (req.session.role !== role) {
      return res.status(403).json({ erro: 'Sem permissão para esta ação.' });
    }
    next();
  };
}

module.exports = { requireLogin, requireRole };
