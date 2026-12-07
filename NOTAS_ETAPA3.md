# Etapa 3: cobrança, fotos, termos, instalação e cópia dos dados

## O que mudou
- **Planos e Mercado Pago:** preços e limites ficam só em `config/planos.js` (o servidor confere o valor pago com ele). Checkout Pro, aviso (webhook) com assinatura conferida, consulta do pagamento na API, valor e moeda conferidos, liberação uma única vez, reembolso desfaz.
- **Teste grátis de 14 dias** (com os limites do Profissional), **7 dias de tolerância** depois do vencimento; depois disso o envio de alterações é bloqueado (leitura e cópia dos dados continuam). Hotéis já criados ganham 14 dias a partir desta atualização.
- **Limites no servidor:** quartos e pessoas do plano são conferidos em cada envio, não só na tela.
- **Fotos fora dos dados:** a foto é reduzida no celular, enviada ao armazenamento (Netlify Blobs) e o registro guarda só o link. Fotos antigas ou tiradas sem internet sobem sozinhas depois. Cada hotel só alcança as próprias fotos.
- **Termos de Uso e Política de Privacidade** (`termos.html`, `privacidade.html`) com aceite obrigatório no cadastro, guardado no banco.
- **Instalação e uso sem sinal:** ícones, manifesto completo e service worker. O app abre sem internet e continua gravando na fila.
- **Cópia dos dados:** o gerente baixa um arquivo completo na tela do Plano.

## Para publicar
1. Variáveis na Netlify: `JWT_SECRET` (já criada), `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET`.
2. Mercado Pago: aplicação nova (Checkout Pro) com notificação em `https://SEU-SITE/api/mp-webhook`, evento **Pagamentos**; a assinatura secreta da aplicação vai em `MP_WEBHOOK_SECRET`.
3. Compra de teste com as credenciais de teste antes de usar as de produção.
4. Em `termos.html` e `privacidade.html`, preencher os trechos entre colchetes (razão social, CNPJ, contatos, comarca, política de reembolso) e **mandar um advogado revisar**.

## Valores usados (podem ser mudados em `config/planos.js`)
Mantive os três planos que o app já tinha, com os mesmos limites (Essencial 15 quartos/5 pessoas, Profissional 50/20, Premium 150/60). Mensal: R$ 99, 249 e 499. Semestral com cerca de 15% de desconto (505, 1.270 e 2.545) e anual com cerca de 20% (950, 2.390 e 4.790).

## Ainda não foi testado
- Mercado Pago e Netlify Blobs reais (os testes usam um Mercado Pago e um armazenamento simulados; o banco é Postgres de verdade).
- Cupons e indicação não foram incluídos.
- Sem limite de espaço por plano nas fotos ainda; a tela mostra o armazenamento do plano só como informação.
