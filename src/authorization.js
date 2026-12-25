const ROLES = Object.freeze({
  STUDENT: "mahasiswa",
  ADMIN: "admin",
});

function parseAdminEmails(value = "") {
  return new Set(
    value
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

function roleForEmail(email, adminEmails) {
  return adminEmails.has(email.trim().toLowerCase())
    ? ROLES.ADMIN
    : ROLES.STUDENT;
}

function requireAuth(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({ error: "Authentication required" });
  }

  return next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session?.user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (req.session.user.role !== role) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }

    return next();
  };
}

module.exports = {
  ROLES,
  parseAdminEmails,
  requireAuth,
  requireRole,
  roleForEmail,
};
