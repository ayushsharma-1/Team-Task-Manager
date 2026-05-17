import { z } from "zod";

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(120)
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

export const projectSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional().default("")
});

export const addMemberSchema = z.object({
  email: z.string().trim().email()
});

export const taskSchema = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(2000).optional().default(""),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  priority: z.enum(["Low", "Medium", "High"]),
  assignedTo: z.number().int().positive().nullable().optional()
});

export const taskStatusSchema = z.object({
  status: z.enum(["To Do", "In Progress", "Done"])
});

export function validate(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.errors.map((err) => err.message).join(", ");
    const error = new Error(message);
    error.status = 400;
    throw error;
  }
  return parsed.data;
}
