// Bundle each Edge Function into one self-contained ESM file (npm: imports stay external for Deno).
// Used for single-file deploys (Dashboard editor / MCP). The CLI can deploy the sources directly instead.
import { build } from "esbuild";

const fns = [
  "send-appointment-confirmation", "send-appointment-reminder", "generate-and-send-invoice",
  "send-overdue-payment-reminder", "send-daily-business-report", "handle-automation-errors", "invoice-pdf", "resend-webhook",
];
for (const fn of fns) {
  await build({
    entryPoints: [`supabase/functions/${fn}/index.ts`], bundle: true, format: "esm", platform: "neutral",
    target: "esnext", minify: true, legalComments: "none", external: ["npm:*"], outfile: `supabase/.bundles/${fn}.js`, logLevel: "error",
  });
  console.log("bundled", fn);
}
