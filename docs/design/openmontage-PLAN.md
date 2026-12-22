# OpenMontage na Cinemex: motor à parte + funções que faltam

## Contexto

O Gui quer o OpenMontage dentro da Cinemex. A 12/12 só entraram ideias, com código nosso: 6 pipelines, custos e revisão pós-render. Escolheu agora **as duas** vias: motor verdadeiro à parte e, depois, o que falta com código nosso. Usos: explainers/motion, montagem com stock real, trailers com IA, footage de clientes.

Limites:
- OpenMontage é AGPL-3.0 e o repo Cinemex é público. **Nenhum código, prompt ou skill é copiado.** A Cinemex só lança processos e lê ficheiros. Isto reduz o risco de licença, mas não é parecer jurídico.
- O OpenMontage não tem orquestrador próprio: quem o conduz é um agente (Claude Code), que precisa de terminal e escrita.
- Disco C: 24 GB livres (99 % cheio).

## Fase 1: instalar o motor e provar que funciona

1. `tools/install-openmontage.ps1` (código nosso): clona o commit `4daa056` para `%LOCALAPPDATA%\Cinemex\openmontage`, fora do repo. Cria venv com Python 3.12, instala `requirements.txt`, `piper-tts` e `npm ci` em `remotion-composer`. Para se houver menos de 10 GB livres. Não instala os extras de GPU.
2. Correr o preflight e o demo sem chaves (`render_demo.py`). Usar o ffmpeg completo de `electron/bin.cjs`, não o de `~/.raea/bin`.
3. Prova técnica: um `claude -p` nessa pasta chega à primeira aprovação, para e retoma com `--resume`. **Se falhar, paro e volto ao Gui antes de fazer UI.**

## Fase 2: ponte e página "OpenMontage"

**Mock primeiro**, com o "sim" do Gui antes do código da UI.

- `electron/openmontage.cjs` (novo):
  - instalar/estado, começar, responder, cancelar, listar projetos e importar;
  - reutiliza `findClaude`, `buildChildEnv`, `createStreamParser` e `redact` de `electron/claude-chat.cjs`; o chat atual fica como está, sem ferramentas de sistema;
  - lê `projects/<id>/project.json`, `checkpoint_*.json`, `events.jsonl` e `renders/`; valida que os caminhos ficam dentro do projeto.
- Página nova `src/components/OpenMontagePage.tsx` + `src/openmontageActions.ts`, ligada em `src/App.tsx` e no tipo `Page` de `src/store.ts`:
  - pedido, tipo de vídeo, formato, vídeos da Média como fonte;
  - etapas ao vivo, storyboard por cena, botões **Aprovar** e **Pedir mudanças**, parar;
  - **Pôr na timeline**: vídeo final numa pista, ou assets separados (planos, narração, música) segundo `edit_decisions`. O que não tiver equivalente aparece numa lista de avisos.
- O que entra na timeline é copiado para `Vídeos\Cinemex OpenMontage\<projeto>`.
- MCP em `electron/mcp.cjs` e `src/mcpHandler.ts`: `openmontage_start`, `openmontage_status`, `openmontage_reply`, `openmontage_import`.

### Permissões e dinheiro

- O agente do motor corre comandos no PC. Usa `--permission-mode auto`, só com settings do projeto e sem os MCP do Gui (`--strict-mcp-config`). O que precisar de autorização é recusado e aparece na página. Nunca `bypassPermissions`. Isto não é uma sandbox.
- Chaves de APIs pagas são retiradas do ambiente do processo. Começa só com ferramentas grátis/locais.
- Trailers com IA: o Gui liga a chave na página. Orçamento do motor em modo `cap`, com aprovação do custo antes de gerar, e gasto registado em `electron/costs.cjs`.
- Cada produção gasta do limite da subscrição Claude.

## Fase 3: o que falta, com código nosso

1. **Stock grátis**: `electron/stockfree.cjs` com Archive.org, NASA e Wikimedia Commons. Só licenças que permitam uso comercial e alterações; guarda autor, licença e link. Entra como alternativa ao Pexels em `broll:plan` (`electron/main.cjs`, `electron/broll.cjs`), e os créditos aparecem em Entregar, como já acontece com a música.
2. **Storyboard com aprovação** em `documentario`, `trailer-ia` e `explainer`: miniatura, texto, duração e custo por cena; trocar ou refazer uma cena. O componente visual é o mesmo da fase 2.
3. **Alerta "parece slideshow"**: `src/lib/slideshow.js`, regras nossas sobre a timeline (planos parados seguidos, durações iguais, excesso de texto, repetição). Aparece na revisão final como aviso, não bloqueia.
4. **Pipelines novos** em `src/lib/pipelines.js` + `src/pipelineActions.ts`:
   - Podcast: melhores momentos → enquadrar → legendas → shorts;
   - Gravação de ecrã: tirar pausas → zooms → legendas → exportar.

## Ordem e GitHub

`git pull --ff-only origin main` antes de começar. Fases 1 → 2 → 3, um commit por fase e push para `main` do repo **público** `Eliteagy/cinemex`. Antes de cada push, procurar nomes de clientes, caminhos pessoais e segredos. O plano fica também em `docs/design/openmontage-PLAN.md`; memória atualizada no fim.

## Verificação

- Testes novos: `test/openmontage.test.mjs` (args, ambiente sem chaves, caminhos, checkpoints, importação), `test/stockfree.test.mjs`, `test/slideshow.test.mjs`, e casos novos em `test/pipelines.test.mjs`.
- Por fase: `pnpm test`, `node --check` em cada `electron/*.cjs`, `pnpm build`.
- Testes reais, com aprovações do Gui:
  1. explainer curto da Elite Agency, sem APIs pagas;
  2. montagem de 30 s com stock grátis;
  3. talking head com um vídeo que o Gui indicar;
  4. trailer só até ao ecrã de custo; gerar depende de chave e do OK do Gui.
- Cada resultado entra na timeline, é exportado para uma pasta de teste e passa no `electron/qc.cjs`.
- A app tem de ser reiniciada pelo Gui para carregar o código novo. Ver a página no ecrã só com autorização dele; sem ela, digo o que ficou por verificar.
