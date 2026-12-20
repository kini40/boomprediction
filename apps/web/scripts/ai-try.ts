// Manual check of the assistant against the real model and data: npx tsx scripts/ai-try.ts "question" ["question" ...]
import { generateReply } from '../src/server/services/ai';
import { run } from './run';
run(async () => {
for (const q of process.argv.slice(2)) {
  const t = Date.now();
  const r = await generateReply({ question: q, history: [] });
  console.log(`\n=== ${q}\n[${r.source}, ${((Date.now() - t) / 1000).toFixed(1)}s, ${r.cards.length} cards]\n${r.content}`);
}
});
