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
  const initialPrompt = buildProcessingPrompt(request);
  
  console.log(`🧠 Starting Brain OS processing for: ${request.filePath}`);
  
  let conversationHistory: string[] = [];
  let iterationCount = 0;
  const maxIterations = 10; // Prevent infinite loops
  
  while (iterationCount < maxIterations) {
    iterationCount++;
    console.log(`🔄 Iteration ${iterationCount}`);
    
    // Build cumulative prompt with conversation history
    const currentPrompt = buildCumulativePrompt(initialPrompt, conversationHistory);
    
    const response = await callOllama(currentPrompt);
    console.log(`📝 LLM Response (${response.length} chars):`);
    console.log(`${response}`);
    console.log(`--- End of LLM Response ---`);
    
    // Add LLM response to conversation history
    conversationHistory.push(`ITERATION ${iterationCount} - LLM RESPONSE:\n${response}`);
    
    // Parse tool calls from response
    const toolCalls = parseToolCalls(response);
    
    if (toolCalls.length === 0) {
      console.log(`💭 No tool calls - LLM is thinking/planning`);
      
      // Check if LLM indicates it's truly done
      if (isLLMFinished(response)) {
        console.log(`✅ LLM indicates processing is complete`);
        break;
      }
      
      console.log(`🔄 Continuing conversation - LLM may call tools in next iteration`);
      continue;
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
    
    // Add tool results to conversation history
    if (toolResults.length > 0) {
      conversationHistory.push(`TOOL RESULTS:\n${toolResults.join('\n')}`);
    }
  }
  
  if (iterationCount >= maxIterations) {
    console.warn(`⚠️  Reached maximum iterations (${maxIterations})`);
  }
  
  console.log(`🎉 Brain OS processing completed in ${iterationCount} iterations`);
}

function buildCumulativePrompt(initialPrompt: string, conversationHistory: string[]): string {
  if (conversationHistory.length === 0) {
    return initialPrompt;
  }
  
  return `${initialPrompt}

# CONVERSATION HISTORY
${conversationHistory.join('\n\n---\n\n')}

# CONTINUE YOUR WORK
Based on your previous analysis and any tool results above, continue with your processing. If you have a plan, execute the next step. If you need to call tools, use the format shown earlier.

At the end of every response, create an actonable plan so that you can continue your work.`;
}

function isLLMFinished(response: string): boolean {
  const finishedIndicators = [
    'processing complete',
    'task completed',
    'finished processing',
    'work is done',
    'analysis complete',
    'no further action needed',
    'successfully processed'
  ];
  
  const lowerResponse = response.toLowerCase();
  return finishedIndicators.some(indicator => lowerResponse.includes(indicator));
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
          temperature: 0.2, // Lower temperature for more consistent tool calling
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

# YOUR MISSION

${request.guidance}

# CRITICAL TOOL USAGE RULES:
1. ALWAYS use relative paths (e.g., "system/sealer.md" NOT "/Users/.../system/sealer.md")
2. NO [[WikiLink]] syntax in paths - use actual file paths  
3. NO wildcards (*) - list directories then process individual files
4. write_file() requires STRING content, not objects
5. ALWAYS explore before acting - use get_vault_structure() or list_directory() first

# DISCOVERY-FIRST WORKFLOW:
Step 1: get_vault_structure() - see what directories exist
Step 2: list_directory("system") - see what guidance files exist  
Step 3: list_directory("inbox") - see what files need processing
Step 4: THEN read specific files and process them

Start by exploring the vault structure to understand what exists.



`;
}
