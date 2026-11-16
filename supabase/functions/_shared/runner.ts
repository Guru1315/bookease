// Generic queue worker used by every automation Edge Function.
//   POST { "log_id": "<uuid>" }  -> process one event (sent by a database trigger via pg_net)
//   POST { "sweep": true }       -> process due/retryable events of this function (sent by pg_cron)
// Every request must carry the Vault-held shared secret (x-automation-secret).
import { admin, corsHeaders, json, PermanentError, reportFunctionError, scrub, verifyAutomationRequest } from "./core.ts";

export interface Claim { skip: boolean; reason?: string; log_id: string; attempt: number; [k: string]: unknown }
export interface Ctx { executionId: string; functionName: string }

interface WorkerOptions {
  functionName: string;
  workflows: string[];
  claimRpc: string;
  handle: (claim: Claim, ctx: Ctx) => Promise<Record<string, unknown> | void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function serveWorker(opts: WorkerOptions) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const executionId = crypto.randomUUID();

    if (!(await verifyAutomationRequest(req))) return json({ error: "Unauthorized" }, 401);

    let body: { log_id?: string; sweep?: boolean };
    try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }

    try {
      let ids: string[] = [];
      if (body.log_id) {
        if (!UUID.test(body.log_id)) return json({ error: "Invalid log_id" }, 400);
        ids = [body.log_id];
      } else if (body.sweep === true) {
        const { data, error } = await admin().rpc("automation_pending", { p_workflows: opts.workflows, p_limit: 25 });
        if (error) throw new Error(`automation_pending: ${error.message}`);
        ids = (data ?? []).map((r: { log_id: string }) => r.log_id);
      } else {
        return json({ error: "Expected log_id or sweep" }, 400);
      }

      const results = [];
      for (const id of ids) results.push(await processOne(id, opts, executionId));
      return json({ execution_id: executionId, function: opts.functionName, processed: results });
    } catch (e) {
      // Unexpected failure of the function itself -> administrator alert (Workflow 6)
      console.error(opts.functionName, executionId, e);
      await reportFunctionError(opts.functionName, executionId, e);
      return json({ error: "Internal error", execution_id: executionId }, 500);
    }
  });
}

async function processOne(id: string, opts: WorkerOptions, executionId: string) {
  const db = admin();
  const { data: claim, error } = await db.rpc(opts.claimRpc, { p_log_id: id });
  if (error) throw new Error(`${opts.claimRpc}: ${error.message}`);
  if (!claim) return { log_id: id, outcome: "not_claimed" };       // already done, leased elsewhere, or backing off
  if ((claim as Claim).skip) return { log_id: id, outcome: "skipped", reason: (claim as Claim).reason };

  try {
    const extra = await opts.handle(claim as Claim, { executionId, functionName: opts.functionName });
    await db.rpc("automation_finish", { p_log_id: id, p_status: "success", p_error: null, p_execution_id: executionId });
    return { log_id: id, outcome: "success", ...(extra ?? {}) };
  } catch (e) {
    const permanent = e instanceof PermanentError;
    console.error(opts.functionName, id, e);
    await db.rpc("automation_finish", {
      p_log_id: id, p_status: permanent ? "permanent_failure" : "failed", p_error: scrub(e), p_execution_id: executionId,
    });
    return { log_id: id, outcome: permanent ? "failed" : "retrying", error: scrub(e) };
  }
}
