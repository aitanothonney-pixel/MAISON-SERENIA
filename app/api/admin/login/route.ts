import { checkPassword, setSessionCookie, clearSessionCookie, adminConfigured } from '@/lib/adminAuth';
import { cleClient, creerLimiteur } from '@/lib/limiteur';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Anti-devinette du mot de passe : 8 échecs au plus par client, sur 15 minutes
const echecs = creerLimiteur({ fenetreMs: 15 * 60_000 });
const MAX_ECHECS = 8;

export async function POST(req: Request) {
  if (!adminConfigured()) {
    return Response.json({ error: 'config', message: 'ADMIN_PASSWORD non défini sur le serveur.' }, { status: 500 });
  }
  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }

  const cle = cleClient(req);
  if (echecs.total(cle) >= MAX_ECHECS) {
    return Response.json(
      { error: 'trop_de_tentatives', message: 'Trop de tentatives. Réessayez dans 15 minutes.' },
      { status: 429 },
    );
  }
  if (!checkPassword(typeof body.password === 'string' ? body.password : '')) {
    echecs.compter(cle);
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  echecs.reinitialiser(cle);
  await setSessionCookie();
  return Response.json({ ok: true });
}

export async function DELETE() {
  await clearSessionCookie();
  return Response.json({ ok: true });
}
