# Team Task Manager

A full-stack collaborative task management app with authentication, projects, project roles, task assignment, status tracking, and dashboard metrics.

## Stack

- React + Vite frontend
- Node.js + Express REST API
- PostgreSQL database
- JWT authentication
- Railway-ready deployment

## Local Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` from `.env.example` and set:

   ```bash
   DATABASE_URL=postgresql://...
   JWT_SECRET=...
   ```

3. Start both frontend and backend:

   ```bash
   npm run dev
   ```

The API runs on `http://localhost:3000` and Vite runs on `http://localhost:5173`.

## Railway Deployment

1. Create a Railway project.
2. Add a PostgreSQL service.
3. Add these variables to the web service:
   - `DATABASE_URL` from Railway Postgres
   - `JWT_SECRET` with a strong random value
   - `NODE_ENV=production`
4. Deploy this repository. Railway uses `railway.json`:
   - Build: `npm install && npm run build`
   - Start: `npm start`

The server auto-creates the required database tables on startup.
