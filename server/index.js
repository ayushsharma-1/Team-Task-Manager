import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import { initDb, query, transaction } from "./db.js";
import { getProjectRole, requireAuth, requireProjectAdmin, requireProjectMember, signToken } from "./auth.js";
import {
  addMemberSchema,
  loginSchema,
  projectSchema,
  signupSchema,
  taskSchema,
  taskStatusSchema,
  validate
} from "./validators.js";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/api/auth/signup", async (req, res, next) => {
  try {
    const data = validate(signupSchema, req.body);
    const passwordHash = await bcrypt.hash(data.password, 12);
    const { rows } = await query(
      "INSERT INTO users (name, email, password_hash) VALUES ($1, LOWER($2), $3) RETURNING id, name, email",
      [data.name, data.email, passwordHash]
    );
    const user = rows[0];
    res.status(201).json({ user, token: signToken(user) });
  } catch (error) {
    if (error.code === "23505") {
      error.status = 409;
      error.message = "An account with this email already exists.";
    }
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const data = validate(loginSchema, req.body);
    const { rows } = await query("SELECT * FROM users WHERE email = LOWER($1)", [data.email]);
    const user = rows[0];
    const valid = user ? await bcrypt.compare(data.password, user.password_hash) : false;

    if (!valid) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    res.json({
      user: { id: user.id, name: user.name, email: user.email },
      token: signToken(user)
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/users", requireAuth, async (_req, res, next) => {
  try {
    const { rows } = await query("SELECT id, name, email FROM users ORDER BY name ASC");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects", requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT p.id, p.name, p.description, pm.role,
        COUNT(t.id)::int AS task_count,
        COUNT(t.id) FILTER (WHERE t.status = 'Done')::int AS done_count
       FROM projects p
       JOIN project_members pm ON pm.project_id = p.id
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE pm.user_id = $1
       GROUP BY p.id, pm.role
       ORDER BY p.created_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects", requireAuth, async (req, res, next) => {
  try {
    const data = validate(projectSchema, req.body);
    const project = await transaction(async (tx) => {
      const projectResult = await tx(
        "INSERT INTO projects (name, description, created_by) VALUES ($1, $2, $3) RETURNING *",
        [data.name, data.description, req.user.id]
      );
      const createdProject = projectResult.rows[0];
      await tx(
        "INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'Admin')",
        [createdProject.id, req.user.id]
      );
      return createdProject;
    });
    res.status(201).json({ ...project, role: "Admin", task_count: 0, done_count: 0 });
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects/:id", requireAuth, requireProjectMember, async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const project = await query(
      `SELECT p.id, p.name, p.description, pm.role
       FROM projects p
       JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2
       WHERE p.id = $1`,
      [projectId, req.user.id]
    );
    const members = await query(
      `SELECT u.id, u.name, u.email, pm.role
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = $1
       ORDER BY pm.role ASC, u.name ASC`,
      [projectId]
    );
    res.json({ ...project.rows[0], members: members.rows });
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects/:id/members", requireAuth, requireProjectAdmin, async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const data = validate(addMemberSchema, req.body);
    const userResult = await query("SELECT id FROM users WHERE email = LOWER($1)", [data.email]);

    if (!userResult.rows[0]) {
      return res.status(404).json({ message: "No user with that email exists yet." });
    }

    await query(
      `INSERT INTO project_members (project_id, user_id, role)
       VALUES ($1, $2, 'Member')
       ON CONFLICT (project_id, user_id) DO NOTHING`,
      [projectId, userResult.rows[0].id]
    );
    res.status(201).json({ message: "Member added." });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/projects/:id/members/:userId", requireAuth, requireProjectAdmin, async (req, res, next) => {
  try {
    const projectId = Number(req.params.id);
    const userId = Number(req.params.userId);

    if (userId === req.user.id) {
      return res.status(400).json({ message: "Admins cannot remove themselves." });
    }

    await query("DELETE FROM project_members WHERE project_id = $1 AND user_id = $2 AND role = 'Member'", [
      projectId,
      userId
    ]);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/projects/:projectId/tasks", requireAuth, requireProjectMember, async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    const role = await getProjectRole(projectId, req.user.id);
    const params = [projectId];
    let assignedFilter = "";

    if (role !== "Admin") {
      params.push(req.user.id);
      assignedFilter = "AND t.assigned_to = $2";
    }

    const { rows } = await query(
      `SELECT t.*, creator.name AS created_by_name, assignee.name AS assigned_to_name
       FROM tasks t
       JOIN users creator ON creator.id = t.created_by
       LEFT JOIN users assignee ON assignee.id = t.assigned_to
       WHERE t.project_id = $1 ${assignedFilter}
       ORDER BY t.due_date ASC, t.created_at DESC`,
      params
    );
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

app.post("/api/projects/:projectId/tasks", requireAuth, requireProjectAdmin, async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    const data = validate(taskSchema, req.body);

    if (data.assignedTo) {
      const role = await getProjectRole(projectId, data.assignedTo);
      if (!role) {
        return res.status(400).json({ message: "Task assignee must be a project member." });
      }
    }

    const { rows } = await query(
      `INSERT INTO tasks (project_id, title, description, due_date, priority, assigned_to, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [projectId, data.title, data.description, data.dueDate, data.priority, data.assignedTo || null, req.user.id]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/tasks/:taskId/status", requireAuth, async (req, res, next) => {
  try {
    const taskId = Number(req.params.taskId);
    const data = validate(taskStatusSchema, req.body);
    const taskResult = await query("SELECT project_id, assigned_to FROM tasks WHERE id = $1", [taskId]);
    const task = taskResult.rows[0];

    if (!task) {
      return res.status(404).json({ message: "Task not found." });
    }

    const role = await getProjectRole(task.project_id, req.user.id);
    const canUpdate = role === "Admin" || task.assigned_to === req.user.id;

    if (!canUpdate) {
      return res.status(403).json({ message: "You can only update assigned tasks." });
    }

    const { rows } = await query(
      "UPDATE tasks SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
      [data.status, taskId]
    );
    res.json(rows[0]);
  } catch (error) {
    next(error);
  }
});

app.delete("/api/tasks/:taskId", requireAuth, async (req, res, next) => {
  try {
    const taskId = Number(req.params.taskId);
    const taskResult = await query("SELECT project_id FROM tasks WHERE id = $1", [taskId]);
    const task = taskResult.rows[0];

    if (!task) {
      return res.status(404).json({ message: "Task not found." });
    }

    const role = await getProjectRole(task.project_id, req.user.id);
    if (role !== "Admin") {
      return res.status(403).json({ message: "Admin access required." });
    }

    await query("DELETE FROM tasks WHERE id = $1", [taskId]);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.get("/api/dashboard", requireAuth, async (req, res, next) => {
  try {
    const { rows } = await query(
      `WITH visible_tasks AS (
        SELECT t.*
        FROM tasks t
        JOIN project_members pm ON pm.project_id = t.project_id
        WHERE pm.user_id = $1 AND (pm.role = 'Admin' OR t.assigned_to = $1)
      )
      SELECT
        (SELECT COUNT(*)::int FROM visible_tasks) AS total_tasks,
        (SELECT COUNT(*)::int FROM visible_tasks WHERE status = 'To Do') AS todo_tasks,
        (SELECT COUNT(*)::int FROM visible_tasks WHERE status = 'In Progress') AS progress_tasks,
        (SELECT COUNT(*)::int FROM visible_tasks WHERE status = 'Done') AS done_tasks,
        (SELECT COUNT(*)::int FROM visible_tasks WHERE due_date < CURRENT_DATE AND status != 'Done') AS overdue_tasks`
      ,
      [req.user.id]
    );

    const perUser = await query(
      `SELECT COALESCE(u.name, 'Unassigned') AS name, COUNT(t.id)::int AS count
       FROM tasks t
       JOIN project_members pm ON pm.project_id = t.project_id
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE pm.user_id = $1 AND (pm.role = 'Admin' OR t.assigned_to = $1)
       GROUP BY u.name
       ORDER BY count DESC, name ASC`,
      [req.user.id]
    );

    res.json({ ...rows[0], tasks_per_user: perUser.rows });
  } catch (error) {
    next(error);
  }
});

app.use(express.static(path.join(__dirname, "..", "dist")));
app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "dist", "index.html"));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(error.status || 500).json({ message: error.message || "Something went wrong." });
});

const port = process.env.PORT || 3000;

initDb()
  .then(() => {
    app.listen(port, () => console.log(`Server running on port ${port}`));
  })
  .catch((error) => {
    console.error("Failed to initialize database", error);
    process.exit(1);
  });
