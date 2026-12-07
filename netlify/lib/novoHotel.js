import { vazio } from './perms.js';
import { assinaturaDoc } from './plans.js';

const CATALOGO = [
  { id: 'eletrica', nome: 'Elétrica', itens: [{ n: 'Lâmpada queimada', p: 3 }, { n: 'Tomada sem energia', p: 2 }, { n: 'Chuveiro elétrico não esquenta', p: 2 }, { n: 'Disjuntor desarmando', p: 1 }] },
  { id: 'hidraulica', nome: 'Hidráulica', itens: [{ n: 'Vazamento', p: 1 }, { n: 'Descarga com defeito', p: 2 }, { n: 'Ralo entupido', p: 2 }, { n: 'Torneira pingando', p: 3 }] },
  { id: 'ar', nome: 'Ar-condicionado', itens: [{ n: 'Não liga', p: 2 }, { n: 'Não gela', p: 2 }, { n: 'Pinga água', p: 3 }, { n: 'Barulho', p: 3 }] },
  { id: 'tv', nome: 'TV e internet', itens: [{ n: 'TV sem sinal', p: 2 }, { n: 'Wi-Fi sem sinal', p: 2 }, { n: 'Controle com defeito', p: 3 }] },
  { id: 'moveis', nome: 'Móveis e portas', itens: [{ n: 'Fechadura ou porta', p: 2 }, { n: 'Gaveta ou cama quebrada', p: 3 }, { n: 'Janela ou cortina', p: 3 }] },
  { id: 'piscina', nome: 'Piscina', itens: [{ n: 'Água turva', p: 2 }, { n: 'Bomba ou filtro', p: 1 }, { n: 'Iluminação', p: 3 }] },
];


// Documento inicial de um hotel real: sem hóspedes, chamados ou valores de exemplo.
export function novoHotel({ hotel, nome, trialEnd, agora = new Date() }) {
  const d = vazio();
  d.hotel = { nome: hotel, limpo: true };
  d.pessoas = [{ id: 'p1', nome, papel: 'gerente', titulo: 'Gerente', dias: [1, 2, 3, 4, 5], ini: '08:00', fim: '17:00', cr: 1, u: 1 }];
  d.catalogo = CATALOGO.map((c) => ({ ...c, u: 1 }));
  d.assinatura = [assinaturaDoc({ trial_end: trialEnd, confirmado: !!trialEnd }, agora)];
  return d;
}
