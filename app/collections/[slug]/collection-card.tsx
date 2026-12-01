'use client';

import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { nice99, type Product } from '@/lib/products';
import { formatPrice, useCurrency } from '@/lib/currency';
import { VIGNETTES } from '@/lib/vignettes';
import { isSoldOut } from '@/lib/soldout';
import { cardOptionsOf } from '@/lib/card-options';
import { indicesGalerie } from '@/lib/galerie';

// Sur la carte : 4 photos d'options, puis une pastille par coloris restant
const THUMBS = 4;
const MAX_DOTS = 24;

function swatchStyle(sw?: string | [string, string]): CSSProperties | undefined {
  if (!sw) return undefined;
  return Array.isArray(sw)
    ? { background: `linear-gradient(90deg, ${sw[0]} 50%, ${sw[1]} 50%)` }
    : { background: sw };
}

// Un mot long (« Transparent ») peut être coupé par un tiret quand la case de l'option est trop étroite
const coupeMotsLongs = (texte: string) => texte.replace(/[A-Za-zÀ-ÿ]{9,}/g, (mot) => `${mot.slice(0, 5)}­${mot.slice(5)}`);

// position : 'lcp' = première carte (préchargée), 'eager' = cartes visibles dès l'ouverture, undefined = lazy
export function CollectionCard({ product, position }: { product: Product; position?: 'lcp' | 'eager' }) {
  const cur = useCurrency();
  const [idx, setIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // Une vignette ou une pastille ouvre la fiche de son format, sans passer par le lien de la carte
  const ouvre = (e: ReactMouseEvent | ReactKeyboardEvent, url: string) => {
    e.preventDefault();
    e.stopPropagation();
    router.push(url);
  };
  const isBubble = product.name.includes('Bubble');
  const soldOut = isSoldOut(product.id);
  const promoPrice = isBubble ? nice99(Math.round(product.price * 0.7)) : product.price;
  // Canapés : vignettes 4:3 déjà recadrées sur le canapé, elles remplissent le cadre sans fond ajouté
  const vignettes = VIGNETTES[product.id]?.filter((v): v is string => v !== null);
  // Fiche par coloris : la carte montre les photos du premier format, pas toutes les photos de la fiche
  const images = vignettes ?? indicesGalerie(product, product.sizes?.[0]?.label).map((i) => product.images[i]);
  const contain = !vignettes && (isBubble || product.imageFit === 'contain' || product.category === 'Été');

  // Toutes les options (tailles ou coloris) du produit : photo et prix de chacune, sur la carte
  const options = cardOptionsOf(product);
  const shown = options?.slice(0, THUMBS) ?? [];
  const rest = options?.slice(THUMBS) ?? [];
  const restDots = rest.filter((o) => o.swatch).slice(0, MAX_DOTS);
  const prices = options?.map((o) => o.price) ?? [];
  const variedPrices = new Set(prices).size > 1;
  const fromPrice = variedPrices ? Math.min(...prices) : null;

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== idx) setIdx(i);
  };

  return (
    <Link href={`/products/${product.id}`} className="group flex h-full flex-col border border-neutral-200 hover:border-neutral-400 hover:shadow-[0_14px_40px_rgba(0,0,0,0.09)] transition-all duration-500">
      <div className="relative aspect-[4/3] overflow-hidden bg-white">
        {/* Carrousel défilable horizontalement */}
        <div
          ref={scrollRef}
          onScroll={onScroll}
          tabIndex={0} role="region" aria-label="Photos du produit" className="flex h-full w-full overflow-x-auto snap-x snap-mandatory scrollbar-hide"
          style={{ scrollbarWidth: 'none' }}
        >
          {images.map((img, i) => (
            <div key={i} className={`relative w-full h-full flex-shrink-0 snap-center ${contain ? 'p-4' : ''}`}>
              <Image
                src={img}
                alt={`${product.name} ${i + 1}`}
                fill
                preload={position === 'lcp' && i === 0}
                fetchPriority={position && i === 0 ? 'high' : 'auto'}
                loading={position && i === 0 ? 'eager' : undefined}
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                className={contain ? 'object-contain' : 'object-cover'}
              />
            </div>
          ))}
        </div>

        {soldOut && (
          <div className="absolute top-3 left-3 bg-white text-black text-[9px] font-bold tracking-widest uppercase px-2 py-0.5 z-10 pointer-events-none">
            Rupture de stock
          </div>
        )}
        {isBubble && (
          <div className="absolute top-3 left-3 bg-black text-white text-[9px] font-bold tracking-widest uppercase px-2 py-0.5 z-10 pointer-events-none">
            −30%
          </div>
        )}

      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between mb-1">
          <p className="text-[10px] tracking-[0.25em] uppercase text-neutral-500">{product.category}</p>
        </div>
        <h2 className="titre-produit text-black group-hover:underline">
          {product.name}
        </h2>
        <div className="flex items-baseline gap-2 mt-1.5">
          {fromPrice !== null && <span className="text-[11px] text-neutral-500">dès</span>}
          <span className="text-sm font-semibold text-black">{formatPrice(fromPrice ?? promoPrice, cur)}</span>
          {isBubble && (
            <span className="text-xs text-neutral-500 line-through">{formatPrice(product.price, cur)}</span>
          )}
        </div>

        {options && (
          <div className="mt-auto pt-5">
            <ul className="grid grid-cols-4 gap-2">
              {shown.map((o, i) => (
                <li key={o.key} className="min-w-0 cursor-pointer" role="link" tabIndex={0} aria-label={`Voir ${o.label}`} onClick={(e) => ouvre(e, o.href)} onKeyDown={(e) => { if (e.key === 'Enter') ouvre(e, o.href); }}>
                  <div className={`relative aspect-square overflow-hidden border bg-[#F3EFE8] ${i === 0 ? 'border-black' : 'border-neutral-200'}`}>
                    {o.image ? <Image src={o.image} alt="" fill sizes="90px" className="object-cover" /> : <span aria-hidden="true" className="absolute inset-0" style={swatchStyle(o.swatch)} />}
                  </div>
                  <div className="mt-1.5 hidden min-h-[2.5em] md:block">
                    <p className="line-clamp-2 text-[10.5px] leading-tight text-black">{coupeMotsLongs(o.label)}</p>
                  </div>
                  <p className={`hidden min-h-[2.5em] text-[10.5px] leading-tight text-neutral-500 md:block ${variedPrices ? '' : 'invisible'}`}>
                    {formatPrice(o.price, cur)}
                  </p>
                </li>
              ))}
            </ul>
            {/* Hauteur fixe : les vignettes restent sur la même ligne d'une carte à l'autre */}
            <div className="mt-2.5 flex h-[44px] flex-wrap content-start items-center gap-x-1.5 gap-y-1.5 overflow-hidden">
              {rest.length > 0 && (
                <span className="mr-1 whitespace-nowrap text-[10px] uppercase tracking-[0.12em] text-neutral-500">
                  + {rest.length} autres {restDots.length > 0 ? 'coloris' : 'options'}
                </span>
              )}
              {restDots.map((o) => (
                <span key={o.key} role="link" tabIndex={0} title={o.label} aria-label={`Voir ${o.label}`} onClick={(e) => ouvre(e, o.href)} onKeyDown={(e) => { if (e.key === 'Enter') ouvre(e, o.href); }} className="h-2.5 w-2.5 cursor-pointer rounded-full shadow-[inset_0_0_0_1px_rgba(52,50,47,0.14)]" style={swatchStyle(o.swatch)} />
              ))}
            </div>
          </div>
        )}
      </div>
    </Link>
  );
}
