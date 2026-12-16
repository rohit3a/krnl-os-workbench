// The verify skill's a11y journey with two wide code blocks and a table in the chat feed it checks (QH-19).
import fs from 'node:fs';
import path from 'node:path';

export default async (args) => {
  const { rpc, state, page } = args;
  const wide = 'const answer = await fetch("/api/health").then((r) => r.json()); console.log("a long line that runs past the edge of the message column", answer);';
  for (const name of ['first', 'second']) {
    await rpc('mutation', 'messages:send', { channelId: state.ids.channelId, body: `The ${name} snippet:\n\n\`\`\`\n${wide}\n\`\`\`` });
  }
  await rpc('mutation', 'messages:send', { channelId: state.ids.channelId, body: '| Venue | Seats |\n|---|---|\n| Hall A | 120 |' });
  const mod = await import(path.resolve(process.env.WB_A11Y ?? '.claude/skills/verify/journeys/a11y.mjs'));
  const phone = page.viewportSize().width < 768;
  const out = process.env.ATLAS_VERIFY_OUT || '.verify/evidence';
  try {
    await mod.default(args);
    fs.writeFileSync(path.join(out, `a11y-${phone ? 'phone' : 'desktop'}.json`), JSON.stringify({ ok: true }));
  } catch (e) {
    fs.writeFileSync(path.join(out, `a11y-${phone ? 'phone' : 'desktop'}.json`), JSON.stringify({ ok: false, error: e.message }, null, 2));
    throw e;
  }
};
