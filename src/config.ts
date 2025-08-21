import 'dotenv/config';
import { z } from 'zod';

export const BrainOSConfig = z.object({
  vaultPath: z.string().default('/Users/maxcomfere/Library/Mobile Documents/iCloud~md~obsidian/Documents/brain OS/'),
  
  // Processing behavior
  debounceMs: z.coerce.number().int().positive().default(2000),
  
  // Ollama settings
  ollamaUrl: z.string().default('http://localhost:11434'),
  ollamaModel: z.string().default('llama3.1:8b'),
  
  // Agent identity
  agentName: z.string().default('Brain OS'),
  agentEmail: z.string().default('brainos@maxcomfere.com'),
});

export type BrainOSConfigT = z.infer<typeof BrainOSConfig>;

export function loadBrainOSConfig(): BrainOSConfigT {
  return BrainOSConfig.parse({
    vaultPath: process.env.VAULT_PATH,
    debounceMs: process.env.DEBOUNCE_MS,
    ollamaUrl: process.env.OLLAMA_URL,
    ollamaModel: process.env.OLLAMA_MODEL,
    agentName: process.env.AGENT_NAME,
    agentEmail: process.env.AGENT_EMAIL,
  });
}