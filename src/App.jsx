import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  LogOut,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users
} from "lucide-react";
import { api, clearToken, getToken, setToken } from "./api";

const emptyTask = {
  title: "",
  description: "",
  dueDate: "",
  priority: "Medium",
  assignedTo: ""
};

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      const payload = mode === "signup" ? form : { email: form.email, password: form.password };
      const result = await api(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setToken(result.token);
      onAuth(result.user);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div>
          <p className="eyebrow">Team Task Manager</p>
          <h1>Projects, tasks, roles, and progress in one focused workspace.</h1>
        </div>
        <form onSubmit={submit} className="form">
          <div className="segmented">
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>
              Login
            </button>
            <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>
              Sign up
            </button>
          </div>
          {mode === "signup" && (
            <label>
              Name
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
              minLength={6}
            />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="primary" type="submit">
            {mode === "signup" ? "Create account" : "Login"}
          </button>
        </form>
      </section>
    </main>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <article className={`stat ${tone}`}>
      <div className="stat-icon">
        <Icon size={20} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [users, setUsers] = useState([]);
  const [projectForm, setProjectForm] = useState({ name: "", description: "" });
  const [taskForm, setTaskForm] = useState(emptyTask);
  const [memberEmail, setMemberEmail] = useState("");
  const [error, setError] = useState("");

  const selectedProject = useMemo(
    () => projects.find((item) => item.id === selectedId),
    [projects, selectedId]
  );
  const isAdmin = project?.role === "Admin";

  async function loadProjects() {
    const data = await api("/projects");
    setProjects(data);
    if (!selectedId && data[0]) {
      setSelectedId(data[0].id);
    }
  }

  async function loadDashboard() {
    setDashboard(await api("/dashboard"));
  }

  async function loadProject(id) {
    if (!id) return;
    const [projectData, taskData] = await Promise.all([
      api(`/projects/${id}`),
      api(`/projects/${id}/tasks`)
    ]);
    setProject(projectData);
    setTasks(taskData);
  }

  useEffect(() => {
    if (getToken()) {
      loadProjects().then(loadDashboard).catch(() => clearToken());
      api("/users").then(setUsers).catch(() => {});
      setUser({ authenticated: true });
    }
  }, []);

  useEffect(() => {
    loadProject(selectedId).catch((err) => setError(err.message));
  }, [selectedId]);

  async function createProject(event) {
    event.preventDefault();
    setError("");
    try {
      await api("/projects", { method: "POST", body: JSON.stringify(projectForm) });
      setProjectForm({ name: "", description: "" });
      await loadProjects();
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function addMember(event) {
    event.preventDefault();
    setError("");
    try {
      await api(`/projects/${selectedId}/members`, {
        method: "POST",
        body: JSON.stringify({ email: memberEmail })
      });
      setMemberEmail("");
      await loadProject(selectedId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeMember(userId) {
    await api(`/projects/${selectedId}/members/${userId}`, { method: "DELETE" });
    await loadProject(selectedId);
  }

  async function createTask(event) {
    event.preventDefault();
    setError("");
    try {
      await api(`/projects/${selectedId}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          ...taskForm,
          assignedTo: taskForm.assignedTo ? Number(taskForm.assignedTo) : null
        })
      });
      setTaskForm(emptyTask);
      await loadProject(selectedId);
      await loadProjects();
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(taskId, status) {
    await api(`/tasks/${taskId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    await loadProject(selectedId);
    await loadDashboard();
  }

  async function deleteTask(taskId) {
    await api(`/tasks/${taskId}`, { method: "DELETE" });
    await loadProject(selectedId);
    await loadProjects();
    await loadDashboard();
  }

  function logout() {
    clearToken();
    setUser(null);
    setProjects([]);
    setSelectedId(null);
  }

  if (!user) {
    return <AuthScreen onAuth={(authUser) => { setUser(authUser); loadProjects(); loadDashboard(); api("/users").then(setUsers); }} />;
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <ClipboardList />
          <span>TaskFlow</span>
        </div>
        <form className="quick-create" onSubmit={createProject}>
          <input
            placeholder="Project name"
            value={projectForm.name}
            onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
            required
          />
          <textarea
            placeholder="Description"
            value={projectForm.description}
            onChange={(e) => setProjectForm({ ...projectForm, description: e.target.value })}
          />
          <button className="primary" type="submit">
            <Plus size={16} /> Project
          </button>
        </form>
        <nav className="project-list">
          {projects.map((item) => (
            <button
              key={item.id}
              className={item.id === selectedId ? "active" : ""}
              onClick={() => setSelectedId(item.id)}
            >
              <span>{item.name}</span>
              <small>{item.done_count}/{item.task_count} done</small>
            </button>
          ))}
        </nav>
        <button className="ghost" onClick={logout}>
          <LogOut size={16} /> Logout
        </button>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">{selectedProject?.role || "Workspace"}</p>
            <h1>{selectedProject?.name || "Create your first project"}</h1>
            <p className="subtitle">Plan work, assign owners, and keep the team moving without the spreadsheet chaos.</p>
          </div>
          {selectedProject?.role === "Admin" && (
            <span className="role-pill">
              <Shield size={16} /> Admin
            </span>
          )}
        </header>

        {dashboard && (
          <section className="stats-grid">
            <Stat icon={ClipboardList} label="Total tasks" value={dashboard.total_tasks} tone="mint" />
            <Stat icon={BarChart3} label="In progress" value={dashboard.progress_tasks} tone="violet" />
            <Stat icon={CheckCircle2} label="Done" value={dashboard.done_tasks} tone="lime" />
            <Stat icon={CalendarClock} label="Overdue" value={dashboard.overdue_tasks} tone="coral" />
          </section>
        )}

        {error && <p className="error">{error}</p>}

        {project && (
          <div className="content-grid">
            <section className="panel">
              <div className="panel-heading">
                <h2>Tasks</h2>
                <span>{tasks.length}</span>
              </div>
              <div className="task-board">
                {["To Do", "In Progress", "Done"].map((status) => (
                  <div className="lane" key={status}>
                    <div className="lane-title">
                      <h3>{status}</h3>
                      <span>{tasks.filter((task) => task.status === status).length}</span>
                    </div>
                    {tasks.filter((task) => task.status === status).length === 0 && (
                      <div className="empty-lane">No tasks here yet</div>
                    )}
                    {tasks.filter((task) => task.status === status).map((task) => (
                      <article className="task-card" key={task.id}>
                        <div>
                          <strong>{task.title}</strong>
                          <p>{task.description}</p>
                        </div>
                        <div className="task-meta">
                          <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                          <span>{new Date(task.due_date).toLocaleDateString()}</span>
                          <span>{task.assigned_to_name || "Unassigned"}</span>
                        </div>
                        <div className="task-actions">
                          <select value={task.status} onChange={(e) => updateStatus(task.id, e.target.value)}>
                            <option>To Do</option>
                            <option>In Progress</option>
                            <option>Done</option>
                          </select>
                          {isAdmin && (
                            <button className="icon-button danger" title="Delete task" onClick={() => deleteTask(task.id)}>
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                ))}
              </div>
            </section>

            <aside className="right-rail">
              {isAdmin && (
                <section className="panel">
                  <h2>New task</h2>
                  <form className="form" onSubmit={createTask}>
                    <input
                      placeholder="Title"
                      value={taskForm.title}
                      onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
                      required
                    />
                    <textarea
                      placeholder="Description"
                      value={taskForm.description}
                      onChange={(e) => setTaskForm({ ...taskForm, description: e.target.value })}
                    />
                    <input
                      type="date"
                      value={taskForm.dueDate}
                      onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })}
                      required
                    />
                    <select
                      value={taskForm.priority}
                      onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value })}
                    >
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                    </select>
                    <select
                      value={taskForm.assignedTo}
                      onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                    >
                      <option value="">Unassigned</option>
                      {project.members.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                    </select>
                    <button className="primary" type="submit">
                      <Plus size={16} /> Task
                    </button>
                  </form>
                </section>
              )}

              <section className="panel">
                <h2>Members</h2>
                {isAdmin && (
                  <form className="inline-form" onSubmit={addMember}>
                    <input
                      type="email"
                      placeholder="Email"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      required
                    />
                    <button className="icon-button" title="Add member" type="submit">
                      <UserPlus size={18} />
                    </button>
                  </form>
                )}
                <div className="members">
                  {project.members.map((member) => (
                    <div className="member" key={member.id}>
                      <div>
                        <strong>{member.name}</strong>
                        <span>{member.email}</span>
                      </div>
                      <small>{member.role}</small>
                      {isAdmin && member.role !== "Admin" && (
                        <button className="icon-button danger" title="Remove member" onClick={() => removeMember(member.id)}>
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              {dashboard?.tasks_per_user?.length > 0 && (
                <section className="panel">
                  <h2>Tasks per user</h2>
                  <div className="bars">
                    {dashboard.tasks_per_user.map((item) => (
                      <div key={item.name}>
                        <span>{item.name}</span>
                        <div>
                          <i style={{ width: `${Math.max(10, item.count * 18)}px` }} />
                        </div>
                        <strong>{item.count}</strong>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </aside>
          </div>
        )}
      </section>
    </main>
  );
}

export default App;
