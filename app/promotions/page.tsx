import Link from 'next/link';
import { Price } from '@/lib/currency';
import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
import { products, nice99 } from '@/lib/products';

export const metadata = {
  alternates: { canonical: 'https://maison-serenia.com/promotions' },
  title: 'Promotions | Maison Serenia',
  description: 'Découvrez tous les produits en promotion — jusqu’à −30% sur la collection Bubble.',
};

export default function PromotionsPage() {
  // Produits en promotion : toute la collection Bubble (−30%)
  // Ordre d'affichage : Bubble rouges, puis Bubble blancs, puis les autres coloris (ordre d'origine conservé)
  const colorRank = (name: string) => {
    const n = name.toLowerCase();
    if (n.includes('rouge')) return 0;
    if (n.includes('blanc')) return 1;
    return 2;
  };
  const items = products
    .filter((p) => p.name.includes('Bubble'))
    .sort((a, b) => colorRank(a.name) - colorRank(b.name));

  return (
    <main className="bg-white min-h-screen" style={{ fontFamily: 'var(--font-dm-sans)' }}>
      {/* Hero — bannière Black Friday centrée, avec la photo de la bannière Mon Intérieur IA */}
      <section className="relative overflow-hidden bg-black text-white h-[680px] flex items-center justify-center">
        <Image
          src="/catalog/99H4L0sP.jpg"
          alt="Salon avec canapé Bubble rouge"
          fill
          preload
          sizes="100vw"
          className="object-cover object-[50%_45%] md:object-[50%_40%]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 md:hidden"
          style={{ background: 'radial-gradient(ellipse 85% 60% at 50% 50%, rgba(0,0,0,0.84) 0%, rgba(0,0,0,0.64) 70%, rgba(0,0,0,0.45) 100%)' }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 hidden md:block"
          style={{ background: 'radial-gradient(ellipse 58% 62% at 50% 50%, rgba(0,0,0,0.8) 0%, rgba(0,0,0,0.6) 60%, rgba(0,0,0,0.4) 100%)' }}
        />
        <Link
          href="/"
          className="absolute top-8 left-6 md:top-10 md:left-[88px] z-10 text-xs uppercase tracking-widest text-white/80 hover:text-white transition-colors"
        >
          ← Retour à l&apos;accueil
        </Link>
        <div className="relative z-10 w-full max-w-[1280px] mx-auto px-6 md:px-16 lg:px-[88px] py-16 flex flex-col items-center text-center">
          <div className="flex items-center gap-3 md:gap-[18px]">
            <span className="block w-7 md:w-14 h-px bg-[#7F6A52]" />
            <p className="text-[11px] tracking-[0.5em] uppercase text-[#D8C9B5] indent-[0.5em]">Black Friday</p>
            <span className="block w-7 md:w-14 h-px bg-[#7F6A52]" />
          </div>
          <p className="mt-4 text-[11px] tracking-[0.35em] uppercase text-white/80 indent-[0.35em]">Jusqu&apos;à</p>
          <p
            className="text-[120px] md:text-[190px] leading-[0.95] font-semibold text-[#D8C9B5]"
            style={{ fontFamily: 'var(--font-cinzel, Georgia, serif)' }}
          >
            −30%
          </p>
          <h1
            className="mt-[18px] max-w-[760px] text-[22px] md:text-[34px] leading-[1.25] font-semibold"
            style={{ fontFamily: 'var(--font-pdp-inter-tight, system-ui, sans-serif)' }}
          >
            PROFITEZ DÈS MAINTENANT DE NOS OFFRES SUR LE BLACK FRIDAY
          </h1>
          <p className="mt-[18px] max-w-[520px] text-neutral-200 text-[15px] md:text-base leading-[1.7]">
            Sur toute la collection Salon Bubble, dans la limite des stocks disponibles.
          </p>
          <div className="mt-[30px] flex flex-col items-center gap-[18px]">
            <a
              href="#promo-grid"
              className="group inline-flex items-center gap-3 bg-white text-black px-9 py-4 text-sm font-semibold uppercase tracking-[0.2em] hover:bg-[#7F6A52] hover:text-white transition-colors"
            >
              Voir les produits <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </a>
            <p className="text-[11px] tracking-[0.3em] uppercase text-[#A68A6D]">
              {items.length} produit{items.length > 1 ? 's' : ''} en promotion
            </p>
          </div>
        </div>
      </section>

      {/* Grid */}
      <section id="promo-grid" className="scroll-mt-24 max-w-7xl mx-auto px-6 lg:px-10 py-14">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5 md:gap-8">
          {items.map((product) => {
            const promoPrice = nice99(Math.round(product.price * 0.7));
            return (
              <Link key={product.id} href={`/products/${product.id}`} className="group block">
                <div className="relative aspect-[4/3] overflow-hidden bg-white mb-3 p-4">
                  <Image
                    src={product.images[0]}
                    alt={product.name}
                    fill
                    sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                    className="object-contain"
                  />
                  <div className="absolute top-3 left-3 bg-black text-white text-[9px] font-bold tracking-widest uppercase px-2 py-0.5">
                    −30%
                  </div>
                </div>
                <p className="text-[10px] tracking-[0.25em] uppercase text-neutral-500 mb-1">{product.category}</p>
                <h2 className="titre-produit text-black group-hover:underline">
                  {product.name}
                </h2>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className="text-sm font-semibold text-black"><Price value={promoPrice} /></span>
                  <span className="text-xs text-neutral-500 line-through"><Price value={product.price} /></span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </main>
  );
}
