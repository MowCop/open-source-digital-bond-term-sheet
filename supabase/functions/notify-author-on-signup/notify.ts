export type Signup = { name: string; organization: string; email: string; signedUpAt: string; deliveries: Record<string, boolean> };
export type NotifyDependencies = {
  claim: (userId: string, token: string) => Promise<Signup | null>;
  record: (userId: string, token: string, slot: string) => Promise<void>;
  finish: (userId: string, token: string) => Promise<void>;
  send: (template: string, to: string, options: { idempotencyKey: string; templateData: Record<string, string> }) => Promise<unknown>;
};
// userId comes only from getUser(), never from the request body.
export async function notifySignup(userId: string, author: string, fallback: string, deps: NotifyDependencies) {
  const token = crypto.randomUUID();
  const signup = await deps.claim(userId, token);
  if (!signup) return { ok: true, duplicate: true };
  const recipients = [
    ['author', author, 'signup-notification', `signup-${userId}`],
    ['fallback', fallback, 'signup-notification', `signup-fallback-${userId}`],
    ['ack', signup.email, 'signup-acknowledgement', `signup-ack-${userId}`],
  ];
  let failed = false;
  try {
    for (const [slot, to, template, key] of recipients) {
      if (signup.deliveries[slot]) continue;
      try {
        // Do not send the author two copies when both configured addresses coincide.
        if (slot !== 'fallback' || author.toLowerCase() !== fallback.toLowerCase()) {
          await deps.send(template, to, { idempotencyKey: key, templateData: { name: signup.name, organization: signup.organization, email: signup.email, signedUpAt: signup.signedUpAt } });
        } else if (!signup.deliveries.author) { failed = true; continue; }
        await deps.record(userId, token, slot);
        signup.deliveries[slot] = true;
      } catch { failed = true; }
    }
  } finally { await deps.finish(userId, token); }
  return { ok: !failed, retry: failed };
}
