// src/utils/validacaoConfig.test.js
// Testes automáticos do Gerenciamento de Parâmetros (planilha GP-xx).
// Rodar com: npm test
import { describe, it, expect } from 'vitest';
import {
  validarConfig,
  converterNumero,
  LIMITES,
  FAIXAS_SEGURAS_EMBRAPA,
  validarRiscoEmbrapa,
  validarConfigEspecie,
} from './validacaoConfig';

const valido = { temp_alvo: '37.5', alerta_temperatura: '39', umid_alvo: '60', viragem_automatica: true };
const com = (alt) => validarConfig({ ...valido, ...alt });
const temErro = (r, campo) => Boolean(r.erros[campo]);

describe('Gerenciamento de Parâmetros — validação', () => {
  it('GP-02/GP-14: aceita vários valores válidos e devolve números', () => {
    const r = com({ temp_alvo: '38', umid_alvo: '65', alerta_temperatura: '40' });
    expect(r.erros).toEqual({});
    expect(r.valores).toEqual({ temp_alvo: 38, umid_alvo: 65, alerta_temperatura: 40, viragem_automatica: true });
  });

  it('GP-02: aceita vírgula como separador decimal', () => {
    expect(com({ temp_alvo: '37,8' }).valores.temp_alvo).toBe(37.8);
  });

  it.each(['temp_alvo', 'alerta_temperatura', 'umid_alvo'])('GP-05: bloqueia %s vazio', (campo) => {
    expect(temErro(com({ [campo]: '' }), campo)).toBe(true);
    expect(temErro(com({ [campo]: '   ' }), campo)).toBe(true);
  });

  it.each(['abc', '37.5.1', '--3', '3e2', '+5', '.', '-'])('GP-06: rejeita entrada não numérica "%s"', (txt) => {
    expect(Number.isNaN(converterNumero(txt))).toBe(true);
    expect(temErro(com({ umid_alvo: txt }), 'umid_alvo')).toBe(true);
  });

  it.each(Object.keys(LIMITES))('GP-07: bloqueia %s abaixo do mínimo e informa a faixa', (campo) => {
    const { min, max } = LIMITES[campo];
    const r = com({ [campo]: String(min - 0.1) });
    expect(r.erros[campo]).toContain(String(min));
    expect(r.erros[campo]).toContain(String(max));
  });

  it.each(Object.keys(LIMITES))('GP-08: bloqueia %s acima do máximo e informa a faixa', (campo) => {
    const { min, max } = LIMITES[campo];
    const r = com({ [campo]: String(max + 0.1) });
    expect(r.erros[campo]).toContain(String(min));
    expect(r.erros[campo]).toContain(String(max));
  });

  it.each(['temp_alvo', 'umid_alvo'])('GP-09: aceita %s exatamente no mínimo', (campo) => {
    expect(temErro(com({ [campo]: String(LIMITES[campo].min) }), campo)).toBe(false);
  });

  it('GP-09: aceita alerta de temperatura exatamente no mínimo quando a temperatura alvo é menor', () => {
    const r = com({ temp_alvo: '35', alerta_temperatura: '35.1' });
    expect(r.erros).toEqual({});
  });

  it.each(Object.keys(LIMITES))('GP-10: aceita %s exatamente no máximo', (campo) => {
    const r = com({ [campo]: String(LIMITES[campo].max) });
    expect(temErro(r, campo)).toBe(false);
  });

  it('GP-11: bloqueia alerta de temperatura menor ou igual à temperatura alvo', () => {
    expect(temErro(com({ temp_alvo: '38', alerta_temperatura: '38' }), 'alerta_temperatura')).toBe(true);
    expect(temErro(com({ temp_alvo: '38', alerta_temperatura: '37' }), 'alerta_temperatura')).toBe(true);
    expect(temErro(com({ temp_alvo: '38', alerta_temperatura: '38.1' }), 'alerta_temperatura')).toBe(false);
  });

  it('GP-23: valores são arredondados nas casas definidas (sem lixo de ponto flutuante)', () => {
    expect(com({ temp_alvo: '37.55' }).valores.temp_alvo).toBe(Number((37.55).toFixed(1)));
    expect(com({ umid_alvo: '60.7' }).valores.umid_alvo).toBe(61);
  });
});

describe('Faixas seguras Embrapa — alertas visuais', () => {
  it('retorna avisos quando temperatura/umidade saem da faixa segura', () => {
    const avisos = validarRiscoEmbrapa({ temp_alvo: '36.0', alerta_temperatura: '38.5', umid_alvo: '90' });
    expect(avisos.temp_alvo).toContain('Risco embrionário');
    expect(avisos.alerta_temperatura).toContain('Risco embrionário');
    expect(avisos.umid_alvo).toContain('Risco embrionário');
  });

  it('não retorna avisos dentro da faixa segura da Embrapa', () => {
    const avisos = validarRiscoEmbrapa({ temp_alvo: '37.5', alerta_temperatura: '37.8', umid_alvo: '60' });
    expect(avisos).toEqual({});
  });

  it('validarConfig inclui avisos sem bloquear valores tecnicamente válidos', () => {
    const r = com({ temp_alvo: '36.4', alerta_temperatura: '38.2', umid_alvo: '44' });
    expect(r.erros).toEqual({});
    expect(r.avisos.temp_alvo).toContain(`${FAIXAS_SEGURAS_EMBRAPA.temperatura.min}°C`);
    expect(r.avisos.umid_alvo).toContain(`${FAIXAS_SEGURAS_EMBRAPA.umidade.min}%`);
  });
});

describe('Validação de configuração por espécie', () => {
  const especieValida = {
    nome: 'Galinha Teste',
    diasTotais: '21',
    diaTransferencia: '18',
    incubacao: { tempMin: '37.5', tempIdeal: '37.7', tempMax: '37.8', umidMin: '55', umidIdeal: '58', umidMax: '60', viragemAtiva: true, intervaloViragemMinutos: '60' },
    eclosao: { tempMin: '36.8', tempIdeal: '37.0', tempMax: '37.2', umidMin: '65', umidIdeal: '70', umidMax: '75', viragemAtiva: false, intervaloViragemMinutos: '0' },
  };

  it('aceita configuração de espécie válida', () => {
    const r = validarConfigEspecie(especieValida);
    expect(r.erros).toEqual({});
    expect(r.valores.diasTotais).toBe(21);
    expect(r.valores.diaTransferencia).toBe(18);
  });

  it('bloqueia dia de transferência maior que dias totais', () => {
    const r = validarConfigEspecie({ ...especieValida, diaTransferencia: '22' });
    expect(r.erros.diaTransferencia).toContain('não pode ser maior');
  });

  it('bloqueia faixas invertidas e gera avisos Embrapa na fase', () => {
    const r = validarConfigEspecie({
      ...especieValida,
      incubacao: { ...especieValida.incubacao, tempMin: '38.0', tempIdeal: '37.7', umidIdeal: '90' },
    });
    expect(r.erros['incubacao.tempMin']).toBeTruthy();
    expect(r.avisos.incubacao.umidIdeal).toContain('Risco embrionário');
  });
});
