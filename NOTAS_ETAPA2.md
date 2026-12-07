# Etapa 2: envio só do que mudou e estoque por movimentações

## O que mudou
- **Envio em lote, só o que mudou:** cada alteração entra numa fila guardada no aparelho e vai ao servidor em até 8 segundos, junto com as outras. Antes saía o banco inteiro a cada gravação.
- **Recebimento só do que mudou:** o servidor marca cada registro com a versão em que mudou (`sv`). O aparelho guarda a última versão que viu e pede só o que veio depois. A primeira carga continua inteira.
- **Sem internet:** a fila fica no aparelho, aparece o aviso "n a enviar" no topo e o envio é retomado sozinho ao voltar a conexão, ao voltar para o app ou a cada 30 segundos. Ao sair da conta com itens na fila, o app pergunta antes.
- **Consulta de novidades:** a cada 30 segundos, e só com o app aberto na tela (antes era a cada 2 segundos, sempre).
- **Estoque por movimentações:** o saldo agora é a abertura mais as entradas e saídas. Dois aparelhos consumindo ao mesmo tempo somam as baixas em vez de uma sobrescrever a outra. Itens antigos ganham a abertura automaticamente quando o gerente abre o app.
- Removido o envio do documento inteiro (`/api/sync` agora só aceita mudanças) e as contas de estoque feitas à mão em cada tela.

## Ainda fica para depois
- Fotos continuam dentro dos registros (etapa 3). Cada envio é limitado a 3 MB por lote.
- Se o servidor recusar uma alteração (por exemplo, tirar o único gerente), ela fica só no aparelho até a próxima carga completa (botão Atualizar em Gestão).
