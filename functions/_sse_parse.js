/* _sse_parse.js — SSE frame parsing for the Gemini streaming transport.
 *
 * WHY THIS FILE EXISTS: the parser used to live inline in functions/api/ai/[[path]].js and split
 * frames on "\n\n". Google's SSE frames are delimited with CRLF ("\r\n\r\n"), which does NOT
 * contain "\n\n" as a substring — the \r sits between the two newlines. So the split never fired,
 * the buffer grew without bound, and NOT ONE delta was ever emitted: the stream closed having sent
 * only {"done":true}. That is the "empty stream / blank answer" that took live streaming down and
 * was wrongly attributed to an upstream fault.
 *
 * Pulled out here so the framing can be unit-tested against both LF and CRLF without importing the
 * whole API handler (and its several dozen dependencies).
 */

/* Split a decoder buffer into complete SSE frames. Returns the complete frames plus the trailing
 * partial frame, which the caller must carry into the next read. Tolerates LF and CRLF. */
export function sseFrames(buf) {
  const frames = String(buf).split(/\r?\n\r?\n/);
  const rest = frames.pop();          // last element is always the incomplete tail ("" if buf ended on a boundary)
  return { frames, rest };
}

function frameJson(frame) {
  const data = String(frame).split(/\r?\n/).filter((l) => l.indexOf("data:") === 0).map((l) => l.slice(5).trim()).join("");
  if (!data || data === "[DONE]") return null;
  try { return JSON.parse(data); } catch (e) { return null; }
}
/* Gemini's usageMetadata from one SSE frame, or null. The streamed response carries it on the final
 * chunk (earlier chunks may carry partial counts; the caller keeps the last one it sees). */
export function sseFrameUsage(frame) {
  const j = frameJson(frame);
  if (j && j.usageMetadata) return j.usageMetadata;
  // OpenAI-format stream (Runware): usage rides the last chunk when stream_options.include_usage is set.
  const u = j && j.usage;
  if (!u) return null;
  const out = { promptTokenCount: u.prompt_tokens || 0, candidatesTokenCount: u.completion_tokens || 0,
           thoughtsTokenCount: (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens) || 0,
           totalTokenCount: u.total_tokens || 0 };
  const cached = u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens;
  if (cached) out.cachedContentTokenCount = cached;
  return out;
}

/* Hidden reasoning text in one OpenAI-format frame (delta.reasoning_content / delta.reasoning), or "".
 * Never shown to the user — sseFrameText above returns content only — but a reasoning delta is a
 * life sign: a thinking model streams reasoning before its first content token, and the first-token
 * guard must not abort it for silence it is not keeping. */
export function sseFrameReasoning(frame) {
  const j = frameJson(frame);
  if (!j || !Array.isArray(j.choices)) return "";
  const d = j.choices[0] && j.choices[0].delta;
  if (!d) return "";
  if (typeof d.reasoning_content === "string" && d.reasoning_content) return d.reasoning_content;
  if (typeof d.reasoning === "string" && d.reasoning) return d.reasoning;
  return "";
}

export function sseFrameFinish(frame) {
  const j = frameJson(frame);
  if (!j) return "";
  if (Array.isArray(j.choices) && j.choices[0] && j.choices[0].finish_reason) return String(j.choices[0].finish_reason);
  if (Array.isArray(j.candidates) && j.candidates[0] && j.candidates[0].finishReason) return String(j.candidates[0].finishReason);
  return "";
}

export function sseFrameError(frame) {
  const j = frameJson(frame);
  if (!j || typeof j !== "object") return null;
  if (j.error) return { message: String(j.error.message || j.error.code || j.error) };
  if (Array.isArray(j.errors) && j.errors.length) {
    const e = j.errors[0] || {};
    return { message: String(e.message || e.code || "runware error") };
  }
  return null;
}

/* Extract the generated text from one Gemini SSE frame. Returns "" for keep-alives, comments,
 * [DONE], malformed JSON, and any frame carrying no text part — a bad frame must never break the
 * stream, only contribute nothing. */
export function sseFrameText(frame) {
  const data = String(frame)
    .split(/\r?\n/)
    .filter((l) => l.indexOf("data:") === 0)
    .map((l) => l.slice(5).trim())
    .join("");
  if (!data || data === "[DONE]") return "";
  let j;
  try { j = JSON.parse(data); } catch (e) { return ""; }
  // OpenAI-format chunk (Runware): choices[0].delta.content. reasoning_content is never shown.
  if (j && Array.isArray(j.choices)) {
    const d = j.choices[0] && j.choices[0].delta;
    return d && typeof d.content === "string" ? d.content : "";
  }
  const cand = j.candidates && j.candidates[0];
  const parts = cand && cand.content && cand.content.parts;
  return parts ? parts.map((p) => p.text || "").join("") : "";
}
