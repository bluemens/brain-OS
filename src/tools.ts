import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { loadBrainOSConfig } from './config.js';

const cfg = loadBrainOSConfig();

export interface ToolCall {
  name: string;
  args: Record<string, any>;
}

export interface ToolResult {
  success: boolean;
  result?: any;
  error?: string;
}

export class BrainOSTools {
  private vaultPath: string;

  constructor() {
    this.vaultPath = cfg.vaultPath;
  }

  private validatePath(inputPath: string): string {
    // Resolve relative path within vault
    const fullPath = path.resolve(this.vaultPath, inputPath);
    
    // Ensure path is within vault bounds
    if (!fullPath.startsWith(this.vaultPath)) {
      throw new Error(`Path outside vault not allowed: ${inputPath}`);
    }
    
    return fullPath;
  }

  async executeTool(toolCall: ToolCall): Promise<ToolResult> {
    try {
      switch (toolCall.name) {
        // File Operations
        case 'write_file':
          return await this.writeFile(toolCall.args.path, toolCall.args.content);
        case 'read_file':
          return await this.readFile(toolCall.args.path);
        case 'append_to_file':
          return await this.appendToFile(toolCall.args.path, toolCall.args.content);
        case 'delete_file':
          return await this.deleteFile(toolCall.args.path);
        case 'move_file':
          return await this.moveFile(toolCall.args.from_path, toolCall.args.to_path);
        case 'copy_file':
          return await this.copyFile(toolCall.args.from_path, toolCall.args.to_path);

        // Directory Operations
        case 'create_directory':
          return await this.createDirectory(toolCall.args.path);
        case 'list_directory':
          return await this.listDirectory(toolCall.args.path, toolCall.args.recursive);
        case 'delete_directory':
          return await this.deleteDirectory(toolCall.args.path);
        case 'move_directory':
          return await this.moveDirectory(toolCall.args.from_path, toolCall.args.to_path);

        // Search & Discovery
        case 'search_files':
          return await this.searchFiles(toolCall.args.pattern, toolCall.args.directory);
        case 'search_content':
          return await this.searchContent(toolCall.args.query, toolCall.args.directory);
        case 'get_file_info':
          return await this.getFileInfo(toolCall.args.path);

        // Vault-Specific
        case 'hash_content':
          return await this.hashContent(toolCall.args.content);
        case 'get_vault_structure':
          return await this.getVaultStructure();

        default:
          return { success: false, error: `Unknown tool: ${toolCall.name}` };
      }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  // FILE OPERATIONS

  async writeFile(relativePath: string, content: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    // Ensure parent directory exists
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    
    await fs.writeFile(fullPath, content, 'utf-8');
    return { success: true, result: `File written: ${relativePath}` };
  }

  async readFile(relativePath: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    try {
      const content = await fs.readFile(fullPath, 'utf-8');
      return { success: true, result: content };
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `File not found: ${relativePath}` };
      }
      throw error;
    }
  }

  async appendToFile(relativePath: string, content: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    await fs.appendFile(fullPath, content, 'utf-8');
    return { success: true, result: `Content appended to: ${relativePath}` };
  }

  async deleteFile(relativePath: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    try {
      await fs.unlink(fullPath);
      return { success: true, result: `File deleted: ${relativePath}` };
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `File not found: ${relativePath}` };
      }
      throw error;
    }
  }

  async moveFile(fromPath: string, toPath: string): Promise<ToolResult> {
    const fullFromPath = this.validatePath(fromPath);
    const fullToPath = this.validatePath(toPath);
    
    // Ensure destination directory exists
    await fs.mkdir(path.dirname(fullToPath), { recursive: true });
    
    await fs.rename(fullFromPath, fullToPath);
    return { success: true, result: `File moved: ${fromPath} -> ${toPath}` };
  }

  async copyFile(fromPath: string, toPath: string): Promise<ToolResult> {
    const fullFromPath = this.validatePath(fromPath);
    const fullToPath = this.validatePath(toPath);
    
    // Ensure destination directory exists
    await fs.mkdir(path.dirname(fullToPath), { recursive: true });
    
    await fs.copyFile(fullFromPath, fullToPath);
    return { success: true, result: `File copied: ${fromPath} -> ${toPath}` };
  }

  // DIRECTORY OPERATIONS

  async createDirectory(relativePath: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    await fs.mkdir(fullPath, { recursive: true });
    return { success: true, result: `Directory created: ${relativePath}` };
  }

  async listDirectory(relativePath: string, recursive: boolean = false): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    try {
      if (recursive) {
        const items = await this.getDirectoryContentsRecursive(fullPath, relativePath);
        return { success: true, result: items };
      } else {
        const items = await fs.readdir(fullPath);
        return { success: true, result: items };
      }
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `Directory not found: ${relativePath}` };
      }
      throw error;
    }
  }

  private async getDirectoryContentsRecursive(fullPath: string, relativePath: string): Promise<string[]> {
    const items: string[] = [];
    const entries = await fs.readdir(fullPath, { withFileTypes: true });
    
    for (const entry of entries) {
      const itemPath = path.join(relativePath, entry.name);
      items.push(itemPath);
      
      if (entry.isDirectory()) {
        const subItems = await this.getDirectoryContentsRecursive(
          path.join(fullPath, entry.name),
          itemPath
        );
        items.push(...subItems);
      }
    }
    
    return items;
  }

  async deleteDirectory(relativePath: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    try {
      await fs.rm(fullPath, { recursive: true, force: true });
      return { success: true, result: `Directory deleted: ${relativePath}` };
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `Directory not found: ${relativePath}` };
      }
      throw error;
    }
  }

  async moveDirectory(fromPath: string, toPath: string): Promise<ToolResult> {
    const fullFromPath = this.validatePath(fromPath);
    const fullToPath = this.validatePath(toPath);
    
    // Ensure parent of destination exists
    await fs.mkdir(path.dirname(fullToPath), { recursive: true });
    
    await fs.rename(fullFromPath, fullToPath);
    return { success: true, result: `Directory moved: ${fromPath} -> ${toPath}` };
  }

  // SEARCH & DISCOVERY

  async searchFiles(pattern: string, directory: string = ''): Promise<ToolResult> {
    const searchPath = this.validatePath(directory);
    const files = await this.findFilesRecursive(searchPath, directory);
    
    const regex = new RegExp(pattern, 'i');
    const matches = files.filter(file => regex.test(path.basename(file)));
    
    return { success: true, result: matches };
  }

  async searchContent(query: string, directory: string = ''): Promise<ToolResult> {
    const searchPath = this.validatePath(directory);
    const files = await this.findFilesRecursive(searchPath, directory);
    const matches: Array<{ file: string; lines: string[] }> = [];
    
    for (const file of files) {
      try {
        const fullPath = this.validatePath(file);
        const content = await fs.readFile(fullPath, 'utf-8');
        const lines = content.split('\n');
        const matchingLines = lines
          .map((line, index) => ({ line, number: index + 1 }))
          .filter(({ line }) => line.toLowerCase().includes(query.toLowerCase()))
          .map(({ line, number }) => `${number}: ${line}`);
        
        if (matchingLines.length > 0) {
          matches.push({ file, lines: matchingLines });
        }
      } catch (error) {
        // Skip files that can't be read as text
      }
    }
    
    return { success: true, result: matches };
  }

  private async findFilesRecursive(fullPath: string, relativePath: string): Promise<string[]> {
    const files: string[] = [];
    
    try {
      const entries = await fs.readdir(fullPath, { withFileTypes: true });
      
      for (const entry of entries) {
        const itemPath = path.join(relativePath, entry.name);
        
        if (entry.isFile()) {
          files.push(itemPath);
        } else if (entry.isDirectory()) {
          const subFiles = await this.findFilesRecursive(
            path.join(fullPath, entry.name),
            itemPath
          );
          files.push(...subFiles);
        }
      }
    } catch (error) {
      // Skip directories that can't be read
    }
    
    return files;
  }

  async getFileInfo(relativePath: string): Promise<ToolResult> {
    const fullPath = this.validatePath(relativePath);
    
    try {
      const stats = await fs.stat(fullPath);
      return {
        success: true,
        result: {
          path: relativePath,
          size: stats.size,
          created: stats.birthtime,
          modified: stats.mtime,
          isFile: stats.isFile(),
          isDirectory: stats.isDirectory()
        }
      };
    } catch (error) {
      if ((error as any).code === 'ENOENT') {
        return { success: false, error: `Path not found: ${relativePath}` };
      }
      throw error;
    }
  }

  // VAULT-SPECIFIC OPERATIONS

  async hashContent(content: string): Promise<ToolResult> {
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    return { success: true, result: hash };
  }

  async getVaultStructure(): Promise<ToolResult> {
    const structure = await this.getDirectoryContentsRecursive(this.vaultPath, '');
    return { success: true, result: structure };
  }
}

// Tool definitions for LLM
export const TOOL_DEFINITIONS = `
AVAILABLE TOOLS:

FILE OPERATIONS:
- write_file(path, content) - Write content to a file (creates directories as needed)
- read_file(path) - Read content from a file
- append_to_file(path, content) - Add content to the end of an existing file
- delete_file(path) - Delete a file
- move_file(from_path, to_path) - Move/rename a file
- copy_file(from_path, to_path) - Copy a file to a new location

DIRECTORY OPERATIONS:
- create_directory(path) - Create a directory (recursive)
- list_directory(path, recursive?) - List directory contents (recursive=true for full tree)
- delete_directory(path) - Delete a directory and all contents
- move_directory(from_path, to_path) - Move/rename a directory

SEARCH & DISCOVERY:
- search_files(pattern, directory?) - Find files matching a pattern (regex)
- search_content(query, directory?) - Find files containing text
- get_file_info(path) - Get file/directory metadata (size, dates, etc.)

VAULT-SPECIFIC:
- hash_content(content) - Generate SHA256 hash for content
- get_vault_structure() - Get complete vault directory structure

TOOL CALL FORMAT (CRITICAL):
<tool>tool_name</tool>
<args>{"arg1": "value1", "arg2": "value2"}</args>

All paths are relative to the vault root. You can call multiple tools in sequence.
`;