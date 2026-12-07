// Única fonte de preços, limites e prazos. O servidor confere o valor pago com esta tabela
// e o build embute uma cópia no aplicativo (js/planos.js).
export const PLANOS = {
  app: 'hotel',
  testeDias: 14,
  carenciaDias: 7,
  testeNivel: 'profissional',
  periodos: {
    mensal: { meses: 1, rotulo: 'Mensal' },
    semestral: { meses: 6, rotulo: 'Semestral' },
    anual: { meses: 12, rotulo: 'Anual' },
  },
  niveis: {
    essencial: { nome: 'Essencial', quartos: 15, func: 5, armaz: '5 GB', man: 'Básica', est: 'Não', rel: 'Básicos', aut: 'Básicas', precos: { mensal: 99, semestral: 505, anual: 950 } },
    profissional: { nome: 'Profissional', quartos: 50, func: 20, armaz: '20 GB', man: 'Completa', est: 'Sim', rel: 'Avançados', aut: 'Completas', precos: { mensal: 249, semestral: 1270, anual: 2390 } },
    premium: { nome: 'Premium', quartos: 150, func: 60, armaz: '60 GB', man: 'Completa', est: 'Sim', rel: 'Avançados', aut: 'Completas', precos: { mensal: 499, semestral: 2545, anual: 4790 } },
  },
};
