// Reads the stream-json output of an agent run, also while the run still writes it.
// The rate-limit data comes in stream events of type `rate_limit_event`, in their `rate_limit_info`.

/**
 * @typedef {{ name: string, target: string }} ToolCall
 * @typedef {{ status: string, utilization: number | null, resetsAt: string | null }} RateLimit
 */

/** Every JSON line of a stream. Other lines, and a cut-off last line, are left out. */
export function streamEvents(text) {
  const events = [];
  for (const line of String(text).split(/\r?\n/u)) {
    if (!line.startsWith('{')) {
      continue;
    }
    try {
      events.push(JSON.parse(line));
    } catch {
      continue;
    }
  }
  return events;
}

/** The last `tool_use` block of an assistant message, as its name and a short target; null when it has none. */
function toolCall(event) {
  const content = event.message?.content;
  const block = Array.isArray(content) ? content.findLast((c) => c.type === 'tool_use') : null;
  if (!block) {
    return null;
  }
  const target = block.input?.file_path ?? block.input?.command ?? block.input?.pattern ?? '';
  return {
    name: block.name,
    target: String(target)
      .replaceAll(/\s*\n\s*/gu, ' ')
      .slice(0, 100),
  };
}

/** A `rate_limit_info` in short. The stream gives the reset time in seconds; this gives it as ISO text. */
function rateLimitOf(info) {
  const at = info.resetsAt;
  return {
    status: String(info.status ?? ''),
    utilization: info.utilization ?? null,
    resetsAt: typeof at === 'number' ? new Date(at * 1000).toISOString() : (at ?? null),
  };
}

/** The token counts of a result line; 0 for each count it does not carry. */
function tokens(usage) {
  return {
    input: usage?.input_tokens ?? 0,
    output: usage?.output_tokens ?? 0,
    cacheRead: usage?.cache_read_input_tokens ?? 0,
    cacheWrite: usage?.cache_creation_input_tokens ?? 0,
  };
}

/** The fields of the final result line, with empty values while the stream has none. */
function resultFields(result) {
  return {
    result,
    structured: result?.structured_output ?? null,
    isError: Boolean(result?.is_error),
    resultText: String(result?.result ?? ''),
    costUsd: result?.total_cost_usd ?? 0,
    usage: tokens(result?.usage),
    durationMs: result?.duration_ms ?? null,
    denials: result?.permission_denials ?? [],
  };
}

/**
 * One line of `usage.jsonl`: what an agent run used.
 * @param {ReturnType<typeof readStream>} stream
 * @param {{ t: string, key: string, ticket: number, role: string, model: string, effort: string, limitWaitMs: number }} ctx
 */
export function usageRecord(stream, { t, key, ticket, role, model, effort, limitWaitMs }) {
  const { costUsd, usage, durationMs, rateLimit } = stream;
  return { t, key, ticket, role, model, effort, costUsd, usage, durationMs, limitWaitMs, rateLimit };
}

/** The content of a runner's `<key>.alive` file. */
export function heartbeat(pid, now, cmd) {
  return { pid, t: now.toISOString(), cmd };
}

/** What a stream says so far: its result, the last tool call and the last rate-limit data. */
export function readStream(text) {
  let result = null;
  /** @type {ToolCall | null} */
  let lastTool = null;
  /** @type {RateLimit | null} */
  let rateLimit = null;
  for (const event of streamEvents(text)) {
    if (event.type === 'result') {
      result = event;
    } else if (event.type === 'assistant') {
      lastTool = toolCall(event) ?? lastTool;
    } else if (event.type === 'rate_limit_event' && event.rate_limit_info) {
      rateLimit = rateLimitOf(event.rate_limit_info);
    }
  }
  return { ...resultFields(result), lastTool, rateLimit };
}
