import jwt from "jsonwebtoken";
import { query } from "./db.js";

export function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({ message: "Authentication required." });
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await query("SELECT id, name, email FROM users WHERE id = $1", [payload.id]);

    if (!rows[0]) {
      return res.status(401).json({ message: "User no longer exists." });
    }

    req.user = rows[0];
    next();
  } catch {
    res.status(401).json({ message: "Invalid or expired token." });
  }
}

export async function getProjectRole(projectId, userId) {
  const { rows } = await query(
    "SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2",
    [projectId, userId]
  );
  return rows[0]?.role || null;
}

export async function requireProjectMember(req, res, next) {
  const projectId = Number(req.params.projectId || req.params.id);
  const role = await getProjectRole(projectId, req.user.id);

  if (!role) {
    return res.status(403).json({ message: "You are not a member of this project." });
  }

  req.projectRole = role;
  next();
}

export async function requireProjectAdmin(req, res, next) {
  const projectId = Number(req.params.projectId || req.params.id);
  const role = await getProjectRole(projectId, req.user.id);

  if (role !== "Admin") {
    return res.status(403).json({ message: "Admin access required." });
  }

  req.projectRole = role;
  next();
}
