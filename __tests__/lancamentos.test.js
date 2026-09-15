// Testa a lógica real de rateio, importada direto de Código.gs (não uma cópia
// isolada) — assim uma mudança na fórmula de divisão quebra o teste de verdade.
const { calcularRateio_, defaultPercentForResp_ } = require('../Código.gs');

describe('defaultPercentForResp_ — percentual padrão por responsável', () => {
  test('Afonso → 100%', () => {
    expect(defaultPercentForResp_('Afonso')).toBe(100);
  });

  test('Mariana → 0%', () => {
    expect(defaultPercentForResp_('Mariana')).toBe(0);
  });

  test('Casal (ou qualquer outro valor) → 50%', () => {
    expect(defaultPercentForResp_('Casal')).toBe(50);
    expect(defaultPercentForResp_('Emprestimo')).toBe(50);
  });
});

describe('calcularRateio_ — divisão de valores entre o casal', () => {
  test('Casal 50/50', () => {
    const r = calcularRateio_(100, defaultPercentForResp_('Casal'));
    expect(r.vlrAfonso).toBe(50);
    expect(r.vlrMariana).toBe(50);
  });

  test('pctAfonso explícito de 60% divide 60/40', () => {
    const r = calcularRateio_(100, 60);
    expect(r.vlrAfonso).toBe(60);
    expect(r.vlrMariana).toBe(40);
  });

  test('resp=Afonso → 100% Afonso', () => {
    const r = calcularRateio_(200, defaultPercentForResp_('Afonso'));
    expect(r.vlrAfonso).toBe(200);
    expect(r.vlrMariana).toBe(0);
  });

  test('resp=Mariana → 100% Mariana', () => {
    const r = calcularRateio_(150, defaultPercentForResp_('Mariana'));
    expect(r.vlrAfonso).toBe(0);
    expect(r.vlrMariana).toBe(150);
  });

  test('pctAfonso=0 força tudo para Mariana', () => {
    const r = calcularRateio_(300, 0);
    expect(r.vlrAfonso).toBe(0);
    expect(r.vlrMariana).toBe(300);
  });

  test('arredondamento: soma das partes sempre fecha com o valor original', () => {
    const r = calcularRateio_(100, 33);
    expect(r.vlrAfonso + r.vlrMariana).toBe(100);
  });
});
