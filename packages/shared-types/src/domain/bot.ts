/** Wire DTO for a Bot (project-scoped, full CRUD). */
export interface Bot {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}
