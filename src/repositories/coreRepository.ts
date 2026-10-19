import { z } from 'zod';
import {
  idSchema,
  nameSchema,
  projectInputSchema,
  type Project,
  type ProjectInput,
  type Workspace,
} from '../domain/core';
import { AppError } from '../infrastructure/errors';
import type { SqlClient } from './sqliteNoteRepository';

const workspaceRow = z.object({
  id: idSchema,
  name: nameSchema,
  root_path: z.string().max(4096).nullable(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  deleted_at: z.string().datetime({ offset: true }).nullable(),
});
const projectRow = z.object({
  id: idSchema,
  workspace_id: idSchema,
  name: nameSchema,
  description: z.string().max(2000).nullable(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  deleted_at: z.string().datetime({ offset: true }).nullable(),
});
const mapWorkspace = (r: z.infer<typeof workspaceRow>): Workspace => ({
  id: r.id,
  name: r.name,
  rootPath: r.root_path,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});
const mapProject = (r: z.infer<typeof projectRow>): Project => ({
  id: r.id,
  workspaceId: r.workspace_id,
  name: r.name,
  description: r.description,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
});

export class CoreRepository {
  constructor(private readonly db: SqlClient) {}

  async listWorkspaces(): Promise<Workspace[]> {
    const rows = await this.db.select<unknown[]>(
      'SELECT * FROM workspaces WHERE deleted_at IS NULL ORDER BY updated_at DESC,id',
    );
    return rows.map((row) => mapWorkspace(workspaceRow.parse(row)));
  }

  async createWorkspace(name: string, rootPath: string | null = null): Promise<Workspace> {
    const validatedName = nameSchema.parse(name);
    const validatedPath = rootPath === null ? null : z.string().trim().min(1).max(4096).parse(rootPath);
    const id = crypto.randomUUID();
    await this.db.execute('INSERT INTO workspaces(id,name,root_path) VALUES($1,$2,$3)', [
      id,
      validatedName,
      validatedPath,
    ]);
    return mapWorkspace(
      workspaceRow.parse((await this.db.select<unknown[]>('SELECT * FROM workspaces WHERE id=$1', [id]))[0]),
    );
  }

  async listProjects(workspaceId: string): Promise<Project[]> {
    const id = idSchema.parse(workspaceId);
    const rows = await this.db.select<unknown[]>(
      'SELECT * FROM projects WHERE workspace_id=$1 AND deleted_at IS NULL ORDER BY updated_at DESC,id',
      [id],
    );
    return rows.map((row) => mapProject(projectRow.parse(row)));
  }

  async listAllProjects(): Promise<Project[]> {
    const rows = await this.db.select<unknown[]>(
      'SELECT * FROM projects WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE,id',
    );
    return rows.map((row) => mapProject(projectRow.parse(row)));
  }

  async createProject(input: ProjectInput): Promise<Project> {
    const parsed = projectInputSchema.parse(input);
    const id = crypto.randomUUID();
    try {
      await this.db.execute('INSERT INTO projects(id,workspace_id,name,description) VALUES($1,$2,$3,$4)', [
        id,
        parsed.workspaceId,
        parsed.name,
        parsed.description ?? null,
      ]);
    } catch (error) {
      throw new AppError('storage', '项目无法创建，请确认工作区存在且仍有效。', error);
    }
    return mapProject(
      projectRow.parse((await this.db.select<unknown[]>('SELECT * FROM projects WHERE id=$1', [id]))[0]),
    );
  }

  async setProjectDeleted(id: string, deleted: boolean, expectedUpdatedAt: string): Promise<Project> {
    const projectId = idSchema.parse(id);
    const expected = z.string().datetime({ offset: true }).parse(expectedUpdatedAt);
    if (typeof deleted !== 'boolean') throw new AppError('invalid_input', '删除状态无效。');
    const result = await this.db.execute(
      "UPDATE projects SET deleted_at=CASE WHEN $1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=$2 AND updated_at=$3",
      [deleted ? 1 : 0, projectId, expected],
    );
    if (result.rowsAffected !== 1) throw new AppError('conflict', '项目已在其他位置发生变化，请刷新后重试。');
    return mapProject(
      projectRow.parse((await this.db.select<unknown[]>('SELECT * FROM projects WHERE id=$1', [projectId]))[0]),
    );
  }
}
