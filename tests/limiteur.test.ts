import { describe, it, expect } from 'vitest';
import { cleClient, creerLimiteur, memeOrigine } from '../lib/limiteur';

describe('limiteur de débit', () => {
  it('compte dans la fenêtre, puis repart à zéro après', () => {
    const l = creerLimiteur({ fenetreMs: 1000 });
    expect(l.compter('a', 0)).toBe(1);
    expect(l.compter('a', 500)).toBe(2);
    expect(l.compter('a', 1500)).toBe(1);
  });

  it('total sans incrémenter ; réinitialisation efface le compteur', () => {
    const l = creerLimiteur({ fenetreMs: 1000 });
    l.compter('b', 0);
    l.compter('b', 0);
    expect(l.total('b', 10)).toBe(2);
    expect(l.total('b', 10)).toBe(2);
    l.reinitialiser('b');
    expect(l.total('b', 10)).toBe(0);
  });

  it('les clés sont indépendantes', () => {
    const l = creerLimiteur({ fenetreMs: 1000 });
    l.compter('c', 0);
    l.compter('c', 0);
    expect(l.total('d', 0)).toBe(0);
  });
});

describe('empreinte client et origine', () => {
  const requete = (en: Record<string, string>) => new Request('https://maison-serenia.com/api/x', { headers: en });

  it('la dernière adresse de x-forwarded-for sert d’empreinte, sans l’adresse en clair', () => {
    const a = cleClient(requete({ 'x-forwarded-for': '203.0.113.7' }));
    const b = cleClient(requete({ 'x-forwarded-for': '198.51.100.1, 203.0.113.7' }));
    expect(a).toBe(b);
    expect(a).not.toContain('203.0.113.7');
  });

  it('des adresses différentes donnent des empreintes différentes', () => {
    expect(cleClient(requete({ 'x-forwarded-for': '203.0.113.7' }))).not.toBe(
      cleClient(requete({ 'x-forwarded-for': '203.0.113.8' })),
    );
  });

  it('origine : accepte seulement le même hôte', () => {
    const ok = new Request('https://maison-serenia.com/api/x', {
      method: 'POST',
      headers: { origin: 'https://maison-serenia.com', host: 'maison-serenia.com' },
    });
    const autre = new Request('https://maison-serenia.com/api/x', {
      method: 'POST',
      headers: { origin: 'https://evil.example', host: 'maison-serenia.com' },
    });
    const sans = new Request('https://maison-serenia.com/api/x', { method: 'POST' });
    expect(memeOrigine(ok)).toBe(true);
    expect(memeOrigine(autre)).toBe(false);
    expect(memeOrigine(sans)).toBe(false);
  });
});
