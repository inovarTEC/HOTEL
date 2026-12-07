# Hotel Task: roteiro de testes da etapa 1 (cerca de 15 minutos)

Prepare: `npm run local` e abra `http://localhost:8888`. Use duas janelas (ou uma janela anônima) para simular dois aparelhos.

## 1. Gerente
1. **Criar conta do hotel** com nome do hotel, seu nome, e-mail e senha de 8 caracteres ou mais. **Esperado:** entra direto, sem chamados nem pessoas de exemplo.
2. Percorra as abas e os blocos de Gestão. **Esperado:** nada de erro; listas vazias.
3. Equipe > Cadastrar pessoa (uma camareira, com WhatsApp). **Esperado:** abre a ficha com o bloco "Acesso ao sistema".
4. Toque em **Criar acesso**. **Esperado:** aparece o código `XXXX-XXXX` e o botão de WhatsApp.

## 2. Camareira (outra janela)
1. **Tenho um código**, digite o código e escolha uma senha. **Esperado:** entra com as abas Início, Limpezas, Problema, Escala e Histórico.
2. **Sair** e entrar de novo com o celular e a senha. **Esperado:** entra.
3. Errar a senha 5 vezes. **Esperado:** mensagem de muitas tentativas; o código certo em outro aparelho continua entrando.
4. Registre um problema. **Esperado:** o gerente vê o chamado na janela dele em até 15 segundos (ou ao tocar em Atualizar, em Gestão).

## 3. Permissões
1. Em Gestão (gerente) suspenda o acesso da camareira. **Esperado:** na janela dela, a sessão termina e o login volta a ser recusado.
2. Reative o acesso e gere um novo código. **Esperado:** ela entra com a senha nova.
3. Tente suspender o único gerente. **Esperado:** o servidor recusa.

## 4. Convidado
1. Como gerente, abra um chamado e gere o link de convidado.
2. Abra o link em janela anônima. **Esperado:** só aparece esse chamado, sem login.
3. Toque em "Tenho interesse". **Esperado:** o gerente vê a resposta no chamado.

## 5. Dois hotéis
1. Crie outra conta de hotel em outra janela anônima. **Esperado:** nenhum dado do primeiro hotel aparece.

## Limites conhecidos
- Plano e cobrança ainda são só de exibição (etapa 4).
- Se o gerente esquecer a própria senha, ainda não há recuperação por e-mail (etapa 8).
- Cada sincronização envia o documento inteiro; o envio só do que mudou vem na etapa 2.
