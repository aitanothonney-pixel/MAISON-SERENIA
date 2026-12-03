import { products, nice99 } from '@/lib/products';
import { categoryToSlug } from '@/lib/collections';
import { isSoldOut } from '@/lib/soldout';
import { descriptionCourte, sansDescriptif } from '@/lib/descriptifs';
import ProductClient from './product-client';
import { productInter, productInterTight } from '@/lib/product-fonts';
import { notFound } from 'next/navigation';

const BASE = 'https://maison-serenia.com';

// Les images du catalogue sont désormais servies en local (/catalog/...).
// Les métadonnées sociales et les données structurées exigent une URL absolue.
const toAbsolute = (src: string) => (src.startsWith('http') ? src : `${BASE}${src}`);

// Fiches pré-générées au build (une par produit) : pas de calcul serveur à chaque visite
export function generateStaticParams() {
  return products.map((p) => ({ id: String(p.id) }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = products.find(p => p.id === Number(id));
  // Produit retiré ou inconnu : page 404 du site, en noindex (titre « Page introuvable »).
  if (!product) notFound();
  const desc = descriptionCourte(product).slice(0, 155);
  return {
    title: `${product.name} | Maison Serenia`,
    description: desc,
    alternates: { canonical: `${BASE}/products/${product.id}` },
    openGraph: {
      title: product.name,
      description: desc,
      type: 'website',
      url: `${BASE}/products/${product.id}`,
      images: [{ url: toAbsolute(product.images[0]), alt: product.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title: product.name,
      description: desc,
      images: [toAbsolute(product.images[0])],
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = products.find(p => p.id === Number(id));
  // Produit retiré du catalogue ou identifiant inconnu : page 404 du site, non indexable.
  if (!product) notFound();

  // Date de validité du prix (1 an), requise par Google pour les offres.
  const priceValidUntil = `${new Date().getFullYear() + 1}-12-31`;

  const jsonLd = product
    ? {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        image: product.images.map(toAbsolute),
        description: descriptionCourte(product),
        category: product.category,
        material: sansDescriptif(product) ? undefined : product.material,
        brand: { '@type': 'Brand', name: 'Maison Serenia' },
        offers: {
          '@type': 'Offer',
          url: `${BASE}/products/${product.id}`,
          priceCurrency: 'CHF',
          price: (product.name.includes('Bubble') ? nice99(Math.round(product.price * 0.7)) : product.price).toString(),
          priceValidUntil,
          availability: isSoldOut(product.id) ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: 'Maison Serenia' },
        },
      }
    : null;

  const breadcrumbLd = product
    ? {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Accueil', item: BASE },
          { '@type': 'ListItem', position: 2, name: product.category, item: `${BASE}/collections/${categoryToSlug(product.category)}` },
          { '@type': 'ListItem', position: 3, name: product.name, item: `${BASE}/products/${product.id}` },
        ],
      }
    : null;

  return (
    <div className={`${productInter.variable} ${productInterTight.variable}`}>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      <ProductClient params={params} />
    </div>
  );
}
