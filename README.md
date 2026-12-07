# Hotel Task

Aplicativo web (PWA) para hotéis: chamados, limpezas, equipe, estoque, finanças e preventiva.

**Etapa 1 pronta:** vários hotéis isolados, login real e permissão checada no servidor.

## Rodar no seu computador (sem Netlify, com banco de verdade)
```
npm install
npm run local        # abre http://localhost:8888
npm test             # testes contra um Postgres real
```

## Publicar na Netlify
Veja `NOTAS_ETAPA1.md` (passo a passo curto, variável `JWT_SECRET`, banco e limites).

## Estrutura
| Pasta/arquivo | O que faz |
|---|---|
| `index.html`, `css/`, `js/` | O aplicativo (telas, regras, dados no aparelho, login) |
| `js/merge.js` | Junção de dados; usada no navegador e no servidor |
| `netlify/functions/api.js` | Entrada única da API (`/api/*`) |
| `netlify/lib/` | Rotas (`handlers.js`), SQL (`repo.js`), permissões (`perms.js`), senha e token (`security.js`) |
| `netlify/database/migrations/` | Tabelas do banco. Nunca edite uma migração antiga: crie outra |
| `build.mjs` | Gera `public/` com cabeçalhos de segurança |
| `scripts/` | Banco e servidor para rodar local |
| `test/` | Testes automáticos |
