# Brain OS

Brain OS is Maximilian Comfere's distributed network of cognitive agents that maintains his living external memory and reasoning environment within his Obsidian vault.

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env and add your ANTHROPIC_API_KEY
   ```

3. **Set up your vault structure:**
   ```
   /Users/maxcomfere/Library/Mobile Documents/iCloud~md~obsidian/Documents/brain OS/
   ├── inbox/           # Drop zone for new content
   ├── utterances/      # Sealed original thoughts (immutable)
   ├── notes/           # Organized knowledge
   ├── sources/         # External references
   ├── tasks/           # Extracted action items
   ├── summaries/       # Generated reports
   ├── mocs/            # Maps of Content (auto-generated)
   └── system/          # Agent guidance files
   ```

4. **Create guidance files in system/:**
   - `mission_statement.md` - Core mission and identity
   - `gatekeeper.md` - Content filtering guidelines
   - `sealer.md` - Original thought identification rules
   - `linker.md` - Aggressive linking strategies
   - `gardener.md` - Vault maintenance guidelines
   - And other agent role definitions...

5. **Start Brain OS:**
   ```bash
   npm run dev
   ```

## How It Works

Brain OS monitors your `inbox/` folder for new markdown files. When content appears:

1. **Watches** for new `.md` files in inbox
2. **Checks** for completion markers in front matter
3. **Loads** all guidance from `system/` directory  
4. **Gathers** vault context (existing content overview)
5. **Processes** with LLM using all available context
6. **Executes** actions decided by the model:
   - `seal` - Create immutable SHA256-protected blocks for original thoughts
   - `organize` - File external content in appropriate directories
   - `link` - Create aggressive bidirectional connections
   - `extract_tasks` - Pull out actionable items
   - `create_moc` - Generate Maps of Content for topic clusters
   - `discard` - Filter low-value content
7. **Marks** file as processed

## Key Features

- **Adaptive Processing**: No rigid schemas - LLM decides everything
- **Immutable Sealing**: SHA256 hashes protect your original thoughts
- **Aggressive Linking**: Automatically connects related concepts
- **Guidance-Driven**: Behavior controlled by markdown files you write
- **Full Vault Context**: Agent sees your entire knowledge base
- **Resumable**: Marks processed content, continues where it left off

## Agent Roles

Brain OS can act as any combination of specialized agents based on your guidance:

- **Gatekeeper**: Filter low-value content
- **Ingestor**: Capture inputs with metadata
- **Sealer**: Create immutable blocks of original thoughts
- **Linker**: Apply aggressive bidirectional connections
- **Gardener**: Maintain vault health and organization
- **Tasker**: Extract and structure action items
- **Reporter**: Generate summaries and analyses
- **Compiler**: Validate and rebuild derived content
- **Refactorer**: Propose structural improvements
- **Section Spawner**: Auto-create MOCs for topic clusters

The LLM reads your guidance files and acts as whichever agents are needed for each piece of content.