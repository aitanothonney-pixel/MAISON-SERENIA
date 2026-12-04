import { describe, it, expect } from 'vitest';
import {
  ajouterJours,
  clesBuckets,
  dateValide,
  debutBucket,
  instantZurich,
  libelleBucket,
  parserPeriode,
} from '../lib/analytics/periodes';

describe('calendrier de Zurich', () => {
  it('minuit à Zurich : UTC+1 en hiver, UTC+2 en été', () => {
    expect(instantZurich(2026, 12, 1).toISOString()).toBe('2026-11-30T23:00:00.000Z');
    expect(instantZurich(2026, 6, 10).toISOString()).toBe('2026-06-09T22:00:00.000Z');
  });

  it('passage à l’heure d’été (29 mars 2026)', () => {
    expect(instantZurich(2026, 3, 29).toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(instantZurich(2026, 3, 30).toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });

  it('passage à l’heure d’hiver (25 octobre 2026)', () => {
    expect(instantZurich(2026, 10, 25).toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(instantZurich(2026, 10, 26).toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });
});

describe('débuts de bucket et séquences', () => {
  it('semaine : commence le lundi à 00 h (Zurich), même pour un dimanche soir', () => {
    expect(debutBucket(new Date('2026-06-14T21:00:00Z'), 'week').toISOString()).toBe('2026-06-07T22:00:00.000Z');
  });

  it('mois : premier jour à 00 h, y compris le 1er janvier après un 31 décembre tardif', () => {
    expect(debutBucket(new Date('2026-12-31T23:30:00Z'), 'month').toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(debutBucket(new Date('2026-12-15T12:00:00Z'), 'month').toISOString()).toBe('2026-11-30T23:00:00.000Z');
  });

  it('jours : une séquence qui franchit le nouvel an', () => {
    const jours = clesBuckets(new Date('2026-12-30T23:00:00Z'), new Date('2027-01-02T23:00:00Z'), 'day');
    expect(jours.map((d) => d.toISOString())).toEqual([
      '2026-12-30T23:00:00.000Z',
      '2026-12-31T23:00:00.000Z',
      '2027-01-01T23:00:00.000Z',
    ]);
  });

  it('semaines : lundis successifs', () => {
    const semaines = clesBuckets(new Date('2026-12-28T23:00:00Z'), new Date('2027-01-12T23:00:00Z'), 'week');
    expect(semaines.map((d) => d.toISOString())).toEqual([
      '2026-12-27T23:00:00.000Z',
      '2027-01-03T23:00:00.000Z',
      '2027-01-10T23:00:00.000Z',
    ]);
  });
});

describe('dates et libellés', () => {
  it('dates : validation exacte et arithmétique sans décalage', () => {
    expect(dateValide('2026-02-28')).toBe(true);
    expect(dateValide('2026-02-29')).toBe(false);
    expect(dateValide('2026-6-1')).toBe(false);
    expect(ajouterJours('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('libellés en français, dans le fuseau de Zurich', () => {
    expect(libelleBucket(new Date('2026-06-09T22:00:00Z'), 'day')).toMatch(/10/);
    expect(libelleBucket(new Date('2026-05-31T22:00:00Z'), 'month')).toMatch(/juin 2026/);
    expect(libelleBucket(new Date('2026-06-07T22:00:00Z'), 'week')).toMatch(/^Semaine du 8/);
  });
});

describe('paramètres de période', () => {
  const maintenant = new Date('2026-12-04T10:00:00Z'); // vendredi 4 décembre, Zurich

  it('par défaut : 30 derniers jours', () => {
    expect(parserPeriode(new URLSearchParams(), maintenant)).toMatchObject({ granularite: 'day', du: '2026-11-05', au: '2026-12-04' });
  });

  it('semaine par défaut : 12 semaines, à partir du lundi', () => {
    expect(parserPeriode(new URLSearchParams('granularite=week'), maintenant)).toMatchObject({
      granularite: 'week', du: '2026-09-14', au: '2026-12-04',
    });
  });

  it('mois par défaut : 12 mois, à partir du premier jour du mois', () => {
    expect(parserPeriode(new URLSearchParams('granularite=month'), maintenant)).toMatchObject({
      granularite: 'month', du: '2026-01-01', au: '2026-12-04',
    });
  });

  it('période personnalisée : bornes incluses, fin exclue à minuit (Zurich)', () => {
    const p = parserPeriode(new URLSearchParams('du=2026-06-10&au=2026-06-12'), maintenant);
    expect('erreur' in p).toBe(false);
    if (!('erreur' in p)) {
      expect(p.debut.toISOString()).toBe('2026-06-09T22:00:00.000Z');
      expect(p.fin.toISOString()).toBe('2026-06-12T22:00:00.000Z');
    }
  });

  it('refuse les paramètres invalides', () => {
    expect(parserPeriode(new URLSearchParams('granularite=year'), maintenant)).toHaveProperty('erreur');
    expect(parserPeriode(new URLSearchParams('du=2026-02-31'), maintenant)).toHaveProperty('erreur');
    expect(parserPeriode(new URLSearchParams('du=2026-06-12&au=2026-06-10'), maintenant)).toHaveProperty('erreur');
    expect(parserPeriode(new URLSearchParams('du=2024-01-01&au=2026-06-10'), maintenant)).toHaveProperty('erreur');
  });
});
