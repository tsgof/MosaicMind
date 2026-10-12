import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { idSchema } from '../domain/core';

const returnedPathSchema = z.string().min(1).max(4096);

export async function ensureProjectDirectory(projectId: string): Promise<string> {
  const id = idSchema.parse(projectId);
  const path: unknown = await invoke('create_project_directory', {
    projectId: id,
  });
  return returnedPathSchema.parse(path);
}
