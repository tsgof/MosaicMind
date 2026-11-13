import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';

const reply = z.strictObject({ name: z.string().max(320),
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp']),
  data: z.string().max(41943040).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).nullable();

/** The native picker returns only explicitly chosen, bounded raster bytes. */
export async function pickMarkdownBackdrop(): Promise<File | null> {
  const selected = reply.parse(await invoke('pick_markdown_backdrop'));
  if (!selected) return null;
  const bytes = Uint8Array.from(atob(selected.data), value => value.charCodeAt(0));
  return new File([bytes], selected.name, { type: selected.mime });
}
