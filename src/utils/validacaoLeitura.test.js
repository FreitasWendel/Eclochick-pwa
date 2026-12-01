import { describe, expect, it } from 'vitest';
import {
  converterLeituraSimulada,
  obterLimitesOperacionaisLeitura,
  validarLeituraSensor,
} from './validacaoLeitura.js';

const limitesGalinha = obterLimitesOperacionaisLeitura(null);

describe('validarLeituraSensor', () => {
  it.each([
    [37.5, 0],
    [37.8, 100],
  ])('aceita leituras numéricas dentro dos limites (%s °C, %s%%)', (temperatura, umidade) => {
    expect(validarLeituraSensor({ temperatura, umidade }, limitesGalinha)).toEqual([]);
  });

  it.each([
    [36.4, 60],
    [37.9, 60],
    [1_000_000, 60],
    [10_000_000, 60],
  ])('rejeita temperatura fora da faixa operacional (%s °C)', (temperatura, umidade) => {
    expect(validarLeituraSensor({ temperatura, umidade }, limitesGalinha))
      .toEqual(expect.arrayContaining([
        expect.stringContaining('Temperatura fora da faixa operacional'),
      ]));
  });

  it.each([-0.1, 100.1, 1_000_000, 10_000_000])(
    'rejeita umidade fora de 0%% a 100%% (%s%%)',
    (umidade) => {
      expect(validarLeituraSensor({ temperatura: 37.5, umidade }, limitesGalinha))
        .toContain('Umidade deve estar entre 0% e 100%.');
    }
  );

  it.each([NaN, Infinity, -Infinity, '', '37.5', null, true, false])(
    'rejeita temperatura não numérica ou não finita (%s)',
    (temperatura) => {
      expect(validarLeituraSensor({ temperatura, umidade: 60 }, limitesGalinha))
        .toContain('Temperatura deve ser um número finito.');
    }
  );

  it.each([NaN, Infinity, -Infinity, '', '60', null, true, false])(
    'rejeita umidade não numérica ou não finita (%s)',
    (umidade) => {
      expect(validarLeituraSensor({ temperatura: 37.5, umidade }, limitesGalinha))
        .toContain('Umidade deve ser um número finito.');
    }
  );

  it('rejects missing fields and non-object input', () => {
    expect(validarLeituraSensor({ temperatura: 37.5 }, limitesGalinha))
      .toContain('Umidade deve ser um número finito.');
    expect(validarLeituraSensor(null, limitesGalinha))
      .toEqual(['A leitura dos sensores deve ser um objeto válido.']);
  });

  it('uses the active cycle species and phase for temperature limits', () => {
    expect(obterLimitesOperacionaisLeitura({ especie: 'pato', faseAtual: 'eclosao' }))
      .toMatchObject({ fase: 'eclosao', tempMin: 36.5, tempMax: 37.0 });
  });
});

describe('converterLeituraSimulada', () => {
  it('parses decimal input from number fields into numeric values', () => {
    expect(converterLeituraSimulada('37,5', '60')).toEqual({
      leitura: { temperatura: 37.5, umidade: 60 },
      erros: [],
    });
  });

  it.each(['', ' ', 'texto', '1e7', 'Infinity'])(
    'rejects empty or non-decimal field input (%s)',
    (valor) => {
      expect(converterLeituraSimulada(valor, '60').erros.length).toBeGreaterThan(0);
    }
  );
});
