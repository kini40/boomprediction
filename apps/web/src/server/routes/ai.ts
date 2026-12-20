import { z } from 'zod';
import { authenticate } from '../auth';
import { batch, iso, query, queryOne, run } from '../db';
import { noContent, type Router } from '../http';
import { proFeature } from '../lib/entitlements';
import { notFound } from '../lib/errors';
import { aiAllowance, recordAi, reserveAi } from '../lib/usage';
import { aiMode, generateReply } from '../services/ai';
import { comparisonReport, matchReport } from '../services/reports';

const chatBody = z.object({
  message: z.string().trim().min(1).max(1000),
  conversationId: z.string().uuid().optional(),
  matchId: z.string().uuid().optional(),
});
const reportBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('analysis'), matchId: z.string().uuid() }),
  z.object({ kind: z.literal('comparison'), homeTeamId: z.number().int().positive(), awayTeamId: z.number().int().positive() }),
]).refine((v) => v.kind !== 'comparison' || v.homeTeamId !== v.awayTeamId, 'Choose two different teams');
const byId = z.object({ id: z.string().uuid() });

const msgDTO = (m: any) => {
  const meta = JSON.parse(m.meta);
  return { id: m.id, role: m.role, content: m.content, cards: meta.cards ?? [], slip: meta.slip ?? null, createdAt: m.created_at };
};
const reportDTO = (r: any) => ({
  id: r.id, kind: r.kind, title: r.title, matchId: r.match_id, shareToken: r.share_token, createdAt: r.created_at,
  content: JSON.parse(r.content),
});

async function ownReport(userId: string, params: unknown) {
  const { id } = byId.parse(params);
  const r = await queryOne('SELECT * FROM ai_reports WHERE id = ? AND user_id = ?', [id, userId]);
  if (!r) throw notFound('Report not found');
  return r;
}

// Asking the AI for something new is Pro-gated server-side. Reading what you already saved only needs your account.
export default function aiRoutes(r: Router) {
  const chat = proFeature('aiAssistant');

  r.post('/ai/chat', async ({ auth, body: input }) => {
    const body = chatBody.parse(input);
    let conversationId = body.conversationId;
    if (conversationId) {
      const c = await queryOne('SELECT 1 AS n FROM ai_conversations WHERE id = ? AND user_id = ?', [conversationId, auth.id]);
      if (!c) throw notFound('Conversation not found');
    }
    const usage = await reserveAi(auth.id, 'chat');
    if (!conversationId) {
      const c = await queryOne<{ id: string }>(
        'INSERT INTO ai_conversations (user_id, title) VALUES (?, ?) RETURNING id', [auth.id, body.message.slice(0, 60)]);
      conversationId = c!.id;
    }
    const history = (await query<{ role: 'user' | 'assistant'; content: string }>(
      'SELECT role, content FROM ai_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 10', [conversationId])).reverse();

    const reply = await generateReply({ question: body.message, history, matchId: body.matchId });
    await recordAi(usage, reply.source, reply.used);

    const [u, a] = await batch([
      [`INSERT INTO ai_messages (conversation_id, role, content) VALUES (?, 'user', ?) RETURNING *`, [conversationId, body.message]],
      [`INSERT INTO ai_messages (conversation_id, role, content, meta) VALUES (?, 'assistant', ?, ?) RETURNING *`,
        [conversationId, reply.content, JSON.stringify({ cards: reply.cards, source: reply.source, slip: reply.slip ?? null })]],
      ['UPDATE ai_conversations SET updated_at = ? WHERE id = ?', [iso(), conversationId]],
    ]);
    return { conversationId, userMessage: msgDTO(u.rows[0]), reply: msgDTO(a.rows[0]), source: reply.source };
  }, { guard: chat, limit: 'ai' });

  r.get('/ai/conversations', async ({ auth }) => ({
    mode: aiMode(),
    items: (await query(
      'SELECT id, title, updated_at FROM ai_conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 30', [auth.id]))
      .map((c) => ({ id: c.id, title: c.title, updatedAt: c.updated_at })),
  }), { guard: chat });

  r.get('/ai/conversations/:id', async ({ auth, params }) => {
    const { id } = byId.parse(params);
    const c = await queryOne('SELECT id, title FROM ai_conversations WHERE id = ? AND user_id = ?', [id, auth.id]);
    if (!c) throw notFound('Conversation not found');
    const msgs = await query('SELECT * FROM ai_messages WHERE conversation_id = ? ORDER BY id', [id]);
    return { conversation: { id: c.id, title: c.title }, messages: msgs.map(msgDTO) };
  }, { guard: chat });

  r.get('/ai/usage', async ({ auth }) => aiAllowance(auth.id), { guard: authenticate });

  r.post('/ai/reports', async ({ auth, body }) => {
    const b = reportBody.parse(body);
    const usage = await reserveAi(auth.id, b.kind);
    const built = b.kind === 'analysis' ? await matchReport(b.matchId) : await comparisonReport(b.homeTeamId, b.awayTeamId);
    await recordAi(usage, built.content.assessmentSource, built.used);
    const row = await queryOne(
      'INSERT INTO ai_reports (id, user_id, kind, match_id, title, content) VALUES (?,?,?,?,?,?) RETURNING *',
      [crypto.randomUUID(), auth.id, built.kind, built.matchId, built.title, JSON.stringify(built.content)]);
    return { report: reportDTO(row) };
  }, { guard: proFeature('aiReports'), limit: 'ai' });

  r.get('/ai/reports', async ({ auth }) => ({
    items: (await query('SELECT * FROM ai_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100', [auth.id])).map(reportDTO),
  }), { guard: authenticate });

  r.get('/ai/reports/:id', async ({ auth, params }) => ({ report: reportDTO(await ownReport(auth.id, params)) }), { guard: authenticate });

  r.delete('/ai/reports/:id', async ({ auth, params }) => {
    const row = await ownReport(auth.id, params);
    await run('DELETE FROM ai_reports WHERE id = ?', [row.id]);
    return noContent();
  }, { guard: authenticate });

  r.post('/ai/reports/:id/share', async ({ auth, params }) => {
    const row = await ownReport(auth.id, params);
    const token = row.share_token ?? crypto.randomUUID().replace(/-/g, '');
    await run('UPDATE ai_reports SET share_token = ? WHERE id = ?', [token, row.id]);
    return { token };
  }, { guard: authenticate });

  r.delete('/ai/reports/:id/share', async ({ auth, params }) => {
    const row = await ownReport(auth.id, params);
    await run('UPDATE ai_reports SET share_token = NULL WHERE id = ?', [row.id]);
    return noContent();
  }, { guard: authenticate });

  // Anyone with the link. Nothing about who made it is included.
  r.get('/shared/reports/:token', async ({ params }) => {
    const { token } = z.object({ token: z.string().regex(/^[a-f0-9]{32}$/) }).parse(params);
    const row = await queryOne('SELECT kind, title, content, created_at FROM ai_reports WHERE share_token = ?', [token]);
    if (!row) throw notFound('This report is no longer shared');
    return { report: { kind: row.kind, title: row.title, createdAt: row.created_at, content: JSON.parse(row.content) } };
  });
}
