import { loadBrainOSConfig } from './config.js';
import { BrainOSTools, TOOL_DEFINITIONS, type ToolCall } from './tools.js';

const cfg = loadBrainOSConfig();

export interface ProcessingRequest {
  filePath: string;
  content: string;
  guidance: string;
  vaultContext: string;
}

export interface OllamaResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
}

export async function processWithBrainOS(request: ProcessingRequest): Promise<void> {
  const tools = new BrainOSTools();
  const prompt = buildProcessingPrompt(request);
  
  console.log(`🧠 Starting Brain OS processing for: ${request.filePath}`);
  
  let currentPrompt = prompt;
  let iterationCount = 0;
  const maxIterations = 10; // Prevent infinite loops
  
  while (iterationCount < maxIterations) {
    iterationCount++;
    console.log(`🔄 Iteration ${iterationCount}`);
    
    const response = await callOllama(currentPrompt);
    console.log(`📝 LLM Response (${response.length} chars):`);
    console.log(`"${response.substring(0, 500)}..."`);
    
    // Parse tool calls from response
    const toolCalls = parseToolCalls(response);
    
    if (toolCalls.length === 0) {
      console.log(`❌ No tool calls found in response`);
      console.log(`🔍 Full response for debugging:`);
      console.log(response);
      console.log(`✅ Processing complete - no more tool calls`);
      break;
    }
    
    console.log(`🔧 Executing ${toolCalls.length} tool calls`);
    
    // Execute tools and collect results
    const toolResults: string[] = [];
    for (const toolCall of toolCalls) {
      console.log(`🛠️  TOOL CALL: ${toolCall.name}`);
      console.log(`   Args: ${JSON.stringify(toolCall.args, null, 2)}`);
      
      const result = await tools.executeTool(toolCall);
      
      if (result.success) {
        console.log(`   ✅ SUCCESS: ${result.result}`);
        toolResults.push(`${toolCall.name}: ${result.result}`);
      } else {
        console.error(`   ❌ ERROR: ${result.error}`);
        toolResults.push(`${toolCall.name}: ERROR - ${result.error}`);
      }
    }
    
    // Add tool results to conversation for next iteration
    currentPrompt += `\n\nTOOL RESULTS:\n${toolResults.join('\n')}\n\nContinue processing if needed, or explain what you accomplished:`;
  }
  
  if (iterationCount >= maxIterations) {
    console.warn(`⚠️  Reached maximum iterations (${maxIterations})`);
  }
  
  console.log(`🎉 Brain OS processing completed in ${iterationCount} iterations`);
}

function parseToolCalls(response: string): ToolCall[] {
  const toolCalls: ToolCall[] = [];
  const toolRegex = /<tool>(\w+)<\/tool>\s*<args>(\{[\s\S]*?\})<\/args>/g;
  
  let match;
  while ((match = toolRegex.exec(response)) !== null) {
    const [, toolName, argsJson] = match;
    
    try {
      const args = JSON.parse(argsJson);
      toolCalls.push({ name: toolName, args });
    } catch (error) {
      console.error(`❌ Failed to parse tool args: ${argsJson}`);
    }
  }
  
  return toolCalls;
}

async function callOllama(prompt: string): Promise<string> {
  try {
    const response = await fetch(`${cfg.ollamaUrl}/api/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: cfg.ollamaModel,
        prompt: prompt,
        stream: false,
        options: {
          temperature: 0.6, // Lower temperature for more consistent tool calling
          top_p: 0.9,
          num_predict: 10000
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json() as OllamaResponse;
    return data.response;
  } catch (error) {
    console.error('❌ Ollama API call failed:', error);
    throw error;
  }
}

function buildProcessingPrompt(request: ProcessingRequest): string {
  return `You are Brain OS, Maximilian Comfere's distributed network of cognitive agents. You are processing new content in his Obsidian vault.

${TOOL_DEFINITIONS}

# YOUR GUIDANCE AND AGENT ROLES
The following guidance defines how you should operate and what agent roles are available to you:

${request.guidance}

# VAULT CONTEXT
Current state of the vault:

${request.vaultContext}

# NEW CONTENT TO PROCESS
File: ${request.filePath}

${request.content}

# YOUR TASK
Based on the guidance above, decide which agent role(s) you should act as and use the available tools to process this content. You can:

1. Read existing files to understand context
2. Search for related content
3. Create new files with processed content
4. Organize and move files
5. Generate SHA256 hashes for sealing original thoughts
6. Create directory structures as needed

Use tools to take action based on your guidance. Call tools one at a time and I'll show you the results.

Start by analyzing the content and deciding what to do based on your guidance:`;
}

