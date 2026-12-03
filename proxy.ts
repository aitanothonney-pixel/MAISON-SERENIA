import { NextResponse, type NextRequest } from 'next/server';

// Détecte le pays du visiteur (en-tête géo de Vercel) et pose un cookie devise :
// Suisse -> CHF, partout ailleurs -> EUR.
// Le paramètre ?devise=CHF (ou EUR) force la devise : il est utilisé par les liens
// du flux Google Merchant Center (/feed.xml), pour que Google voie les prix en CHF
// même quand son robot visite le site depuis l'étranger.
export function proxy(request: NextRequest) {
  const country =
    request.headers.get('x-vercel-ip-country') ||
    request.headers.get('cf-ipcountry') ||
    '';
  const forced = request.nextUrl.searchParams.get('devise')?.toUpperCase();
  const currency =
    forced === 'CHF' || forced === 'EUR'
      ? forced
      : country.toUpperCase() === 'CH' ? 'CHF' : 'EUR';

  const res = NextResponse.next();
  res.cookies.set('mss-currency', currency, {
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
    sameSite: 'lax',
  });
  return res;
}

export const config = {
  // Pages uniquement : les fichiers statiques (photos du catalogue, PDF, flux, robots…) et l'API
  // n'ont pas besoin du cookie. Chaque appel du proxy compte dans le temps de calcul facturé.
  matcher: ['/((?!api/|_next/|catalog/|docs/|favicon.ico|robots.txt|sitemap.xml|feed.xml).*)'],
};
