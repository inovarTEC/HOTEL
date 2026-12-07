# Etapa 4: confirmação de e-mail e recuperação de senha

## O que mudou
- **Cadastro:** a conta nasce *pendente*. O teste de 14 dias só começa quando o gerente toca no link enviado por e-mail (vale 24 horas, uso único). Enquanto não confirmar, o servidor recusa envio de alterações, pagamento e fotos (erro `email_pendente`). A pessoa só vê a tela "Confirme o seu e-mail".
- **E-mails descartáveis** (10minutemail etc.) são recusados. A lista está em `config/descartaveis.js`: para incluir um domínio, acrescente uma linha e publique.
- **Mesma caixa de e-mail:** `joao+1@gmail.com` e `j.oao@gmail.com` valem como o mesmo e-mail de `joao@gmail.com` (Gmail, Outlook, Hotmail, iCloud etc.).
- **Limites:** 5 cadastros por hora por endereço de internet; reenvio do link 3 por hora por conta; recuperação de senha 3 por hora por e-mail.
- **Cota do Brevo (300/dia):** cadastros e reenvios páram em 200 e-mails no dia; os 80 restantes ficam para recuperar senha.
- **Reenvio e correção** na própria tela: "Reenviar link" e "Digitou o e-mail errado?".
- **Esqueci minha senha:** na tela de entrada. Resposta sempre igual, exista a conta ou não. O link vale 1 hora, uso único, e derruba as sessões abertas.
- **Conta nunca confirmada:** o mesmo e-mail pode se cadastrar de novo (a conta pendente é apagada); contas pendentes com mais de 7 dias são apagadas sozinhas.
- **Contas que já existem** viram "confirmadas" pela migração. A equipe confirma ao aceitar o código do gerente.

## Para publicar
1. Brevo: criar a conta, verificar o e-mail remetente (e SPF/DKIM se tiver domínio).
2. Variáveis na Netlify: `BREVO_API_KEY`, `BREVO_SENDER` (e-mail verificado) e, se quiser, `BREVO_SENDER_NAME`. Depois, Trigger deploy.
3. Teste real: criar conta com e-mail seu, receber o link, confirmar; depois "Esqueci minha senha".

## No computador (`npm run local`)
Nenhum e-mail é enviado: o link de confirmação (ou de nova senha) aparece no terminal. Copie e cole no navegador.

## Ainda não foi testado
- Envio real pelo Brevo e entrega (caixa de entrada x spam).
- Os testes novos (`test/email.test.js`) e os ajustados precisam rodar com `npm test` no seu computador: o ambiente onde foram escritos não tinha Postgres.
