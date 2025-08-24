import chokidar, { FSWatcher } from 'chokidar';
import pLimit from 'p-limit';
import * as path from 'path';
import * as fs from 'fs/promises';
import { loadBrainOSConfig } from './config.js';
import { processWithBrainOS } from './llm.js';

const cfg = loadBrainOSConfig();
const limit = pLimit(1);
const processingFiles = new Map<string, NodeJS.Timeout>();
const currentlyProcessing = new Set<string>();

class BrainOSAgent {
  private vaultPath: string;
  private inboxPath: string;
  private systemPath: string;
  private guidanceCache = new Map<string, string>();

  constructor() {
    this.vaultPath = cfg.vaultPath;
    this.inboxPath = path.join(this.vaultPath, 'inbox');
    this.systemPath = path.join(this.vaultPath, 'system/prompts');
  }

  async start() {
    console.log('🧠 Brain OS starting...');
    await this.loadGuidance();
    this.startInboxWatcher();
    console.log('✅ Brain OS ready. Monitoring inbox for new content...');
  }

  private async loadGuidance() {
    try {
      const mdFiles = await this.findMarkdownFilesRecursive(this.systemPath);
      
      for (const filePath of mdFiles) {
        const content = await fs.readFile(filePath, 'utf-8');
        const relativePath = path.relative(this.systemPath, filePath);
        const guidanceName = relativePath.replace(/\.md$/, '').replace(/[/\\]/g, '_');
        this.guidanceCache.set(guidanceName, content);
        console.log(`📋 Loaded guidance: ${guidanceName}`);
      }
    } catch (error) {
      console.warn('⚠️  Could not load guidance files:', error);
    }
  }

  private async findMarkdownFilesRecursive(dirPath: string): Promise<string[]> {
    const files: string[] = [];
    
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        
        if (entry.isFile() && entry.name.endsWith('.md')) {
          files.push(fullPath);
        } else if (entry.isDirectory()) {
          const subFiles = await this.findMarkdownFilesRecursive(fullPath);
          files.push(...subFiles);
        }
      }
    } catch (error) {
      // Skip directories that can't be read
    }
    
    return files;
  }

  private startInboxWatcher() {
    const watcher: FSWatcher = chokidar.watch(this.inboxPath, {
      ignored: ['**/.*', '**/.DS_Store'],
      ignoreInitial: false,
      persistent: true
    });

    watcher
      .on('add', (filePath: string) => this.scheduleProcessing(filePath))
      .on('change', (filePath: string) => this.scheduleProcessing(filePath))
      .on('error', (error: unknown) => console.error('📁 Inbox watcher error:', error));

    console.log(`👀 Watching inbox: ${this.inboxPath}`);
  }

  private scheduleProcessing(filePath: string) {
    // Only process markdown files
    if (!filePath.endsWith('.md')) return;

    // Clear existing timeout for this file
    const existingTimeout = processingFiles.get(filePath);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
    }

    // Schedule processing with debounce
    const timeout = setTimeout(() => {
      processingFiles.delete(filePath);
      limit(() => this.processInboxFile(filePath)).catch(error => {
        console.error(`❌ Error processing ${filePath}:`, error);
      });
    }, cfg.debounceMs);

    processingFiles.set(filePath, timeout);
  }

  private async processInboxFile(filePath: string) {
    console.log(`🔍 Processing: ${path.basename(filePath)}`);

    // Check if currently being processed
    if (currentlyProcessing.has(filePath)) {
      console.log(`🔄 Already being processed: ${path.basename(filePath)}`);
      return;
    }

    try {
      // Mark as currently processing
      currentlyProcessing.add(filePath);
      
      const content = await fs.readFile(filePath, 'utf-8');
      
      // Check if already processed
      if (this.isAlreadyProcessed(content)) {
        console.log(`⏭️  Already processed: ${path.basename(filePath)}`);
        return;
      }

      // Check for completion marker in front matter
      if (!this.isFileComplete(content)) {
        console.log(`⏸️  File not complete: ${path.basename(filePath)}`);
        return;
      }

      // Gather vault context and process with LLM
      const vaultContext = await this.gatherVaultContext();
      const guidance = this.getAllGuidance();
      
      await this.processWithLLM(filePath, content, guidance, vaultContext);
      
      // Mark as processed ONLY after LLM processing is completely done
      await this.markAsProcessed(filePath, content);

    } catch (error) {
      console.error(`❌ Failed to process ${filePath}:`, error);
    } finally {
      // Always remove from processing set when done
      currentlyProcessing.delete(filePath);
    }
  }

  private isAlreadyProcessed(content: string): boolean {
    return content.includes('<!-- BRAIN_OS_PROCESSED') || 
           content.includes('brain_os_processed: true');
  }

  private isFileComplete(content: string): boolean {
    // LLM will figure out completion - look for any reasonable completion indicators
    const frontMatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
    if (frontMatterMatch) {
      const frontMatter = frontMatterMatch[1];
      // Look for various completion indicators
      return frontMatter.includes('status: complete') ||
             frontMatter.includes('complete: true') ||
             frontMatter.includes('ready: true') ||
             frontMatter.includes('brain_os_ready: true');
    }
    
    // If no front matter, assume complete (LLM will handle it)
    return true;
  }

  private getAllGuidance(): string {
    const allGuidance = Array.from(this.guidanceCache.entries())
      .map(([name, content]) => `## ${name.toUpperCase()}\n\n${content}`)
      .join('\n\n---\n\n');
    
    return `# BRAIN OS GUIDANCE\n\n${allGuidance}`;
  }

  private async gatherVaultContext(): Promise<string> {
    // For now, return basic context - we'll expand this
    const directories = ['utterances', 'notes', 'sources', 'tasks', 'summaries', 'mocs'];
    const context = [];
    
    for (const dir of directories) {
      const dirPath = path.join(this.vaultPath, dir);
      try {
        const files = await fs.readdir(dirPath).catch(() => []);
        context.push(`${dir.toUpperCase()}: ${files.length} files`);
      } catch {
        context.push(`${dir.toUpperCase()}: directory not found`);
      }
    }
    
    return `# VAULT CONTEXT\n\n${context.join('\n')}`;
  }

  private async processWithLLM(filePath: string, content: string, guidance: string, vaultContext: string) {
    console.log(`🧠 LLM processing: ${path.basename(filePath)}`);
    console.log(`📝 Content length: ${content.length} chars`);
    console.log(`📋 Guidance sections: ${this.guidanceCache.size}`);
    
    try {
      await processWithBrainOS({
        filePath,
        content,
        guidance,
        vaultContext
      });

      console.log(`✅ Brain OS processing completed for ${path.basename(filePath)}`);

    } catch (error) {
      console.error(`❌ LLM processing failed for ${path.basename(filePath)}:`, error);
    }
  }

  private async markAsProcessed(filePath: string, content: string) {
    const timestamp = new Date().toISOString();
    const processedMarker = `\n\n<!-- BRAIN_OS_PROCESSED: ${timestamp} -->\n`;
    const updatedContent = content + processedMarker;
    
    // Temporarily ignore this file to prevent re-triggering
    const existingTimeout = processingFiles.get(filePath);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
    }
    
    await fs.writeFile(filePath, updatedContent, 'utf-8');
    console.log(`✅ Marked as processed: ${path.basename(filePath)}`);
    
    // Remove from processing queue to prevent re-processing
    processingFiles.delete(filePath);
  }
}

// Start Brain OS
const brainOS = new BrainOSAgent();
brainOS.start().catch(error => {
  console.error('💥 Brain OS startup failed:', error);
  process.exit(1);
});