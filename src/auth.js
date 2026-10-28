const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

function signToken(user) {
  return jwt.sign(
    { sub: user.id, tenant_id: user.tenant_id, role: user.role },
    SECRET,
    { expiresIn: "8h" }
  );
}

// Reads "Authorization: Bearer <token>" and attaches req.user.
// tenant_id ALWAYS comes from the verified token, never from the request body,
// so one tenant can never ask for another tenant's data.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    const p = jwt.verify(token, SECRET);
    req.user = { id: p.sub, tenant_id: p.tenant_id, role: p.role };
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
  }
}

function requireOwner(req, res, next) {
  if (req.user.role !== "owner") return res.status(403).json({ error: "Owner only" });
  next();
}

module.exports = { signToken, requireAuth, requireOwner };
