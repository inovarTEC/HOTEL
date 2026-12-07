# Etapa 1: o que mudou e como publicar

## O que ficou pronto
- **Vários hotéis:** cada hotel tem o próprio documento no banco. Um hotel nunca lê nem grava no outro (teste automático).
- **Login real:** e-mail e senha para o gerente; celular ou e-mail para a equipe, com código de acesso gerado pelo gerente (vale 7 dias, uso único).
- **Sessão em cookie HttpOnly** (o JavaScript não enxerga o token). Trocar a senha ou suspender a pessoa derruba as sessões na hora.
- **Permissão no servidor por perfil:** o papel vem da tabela `users`. Camareira, profissional, recepção e supervisor só gravam as listas do seu trabalho; plano, equipe e finanças são do gerente (ou só do servidor, no caso do plano). Salários e financeiro nem chegam ao aparelho de quem não é gerente.
- **Convidado externo:** link de um chamado só, sem login; o servidor entrega apenas aquele chamado e aceita só as ações que o convidado pode fazer.
- **Proteções:** senha com scrypt, limite de tentativas por aparelho/login, verificação de origem nos pedidos que gravam, CSP sem `unsafe-inline` em scripts, SQL parametrizado.
- **Removido do app (sem sobras):** escolha de perfil na tela inicial, dados de exemplo, `server.js`, restaurar/zerar dados, plano alterável pelo próprio app, IP de rede local no QR.

## Publicar na Netlify
1. Repositório novo no GitHub com esta pasta (sem `node_modules`, `public`, `.local-pg`).
2. Site novo na Netlify ligado ao repositório. O banco (Netlify Database) é criado com o site; as tabelas vêm das migrações no deploy.
3. Em Environment variables, crie **`JWT_SECRET`** com 32 caracteres ou mais, aleatório. Nunca coloque no GitHub.
4. Deploy. Abra o site, **Criar conta do hotel** e faça o roteiro de `ROTEIRO_DE_TESTES.md`.

## Ainda não foi testado
- Netlify Database e o deploy real: os testes rodam em Postgres de verdade, mas fora da Netlify.
- Tamanho: a função da Netlify aceita corpo de cerca de 6 MB; hoje fotos ficam dentro do documento (etapa 3 resolve).

## Atenção ao plano
O app já traz seus próprios planos em `js/regras.js` (`R.PLANOS`): Essencial 15 quartos e 5 pessoas (R$ 99), Profissional 50 e 20 (R$ 249), Premium 150 e 60 (R$ 499). A tabela de preços que sugerimos na conversa tem limites diferentes. Decidir qual vale na etapa 4.

## Próxima etapa
Etapa 2: fila local e envio só do que mudou, estoque por movimentações.
