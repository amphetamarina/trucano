# Costuras do fork Trucano

O fork `trucano` é `upstream/main` mais duas coisas: a **marca** (gerada por
`scripts/fork-brand.mjs` a partir de `fork/brand.json`) e as **costuras** abaixo.
Este arquivo é a lista fechada do que pode existir além da marca; o
`scripts/fork-check-seams.mjs` compara a árvore com `upstream/main` e falha se
aparecer arquivo fora da lista, se faltar um arquivo da lista ou se o diff de um
arquivo da lista passar do orçamento.

Como o orçamento é medido: linhas somadas de adição e remoção (`+` e `-`) do
diff **não-marca** contra `upstream/main` (no caso dos arquivos que a marca
também toca, o texto do upstream passa pela marca antes de comparar). Os números
abaixo são os do estado atual; quando o upstream mudar uma costura, o check falha
e pede para revisar e atualizar o orçamento de propósito.

## Costuras da Trajetória

Arquivos do upstream tocados para a Trajetória existir (20 arquivos: os 18 que
não são de idioma mais `locales/en.json` e `locales/pt.json`).

| Arquivo | Por que a Trajetória toca | Orçamento (linhas) |
| --- | --- | ---: |
| `locales/en.json` | Textos da página da Trajetória, aba do hub, botões e Configurações | 88 |
| `locales/pt.json` | Textos da página da Trajetória, aba do hub, botões e Configurações | 88 |
| `src/core/index.ts` | Abre o `TrajectoryStore`, cria o `TrajectoryRecorder` ligado ao toggle/dias e registra os handlers RPC | 71 |
| `src/core/policy-people.ts` | Entradas de acesso para os métodos da Trajetória (stats, apagar e exportar: `admin`) | 10 |
| `src/core/restore.ts` | Backup/restauração passam a incluir `trajectory.db` (e wal/shm) | 12 |
| `src/core/settings-patch.ts` | Aceita `trajectoryEnabled` e `trajectoryRetentionDays` no patch de Configurações | 2 |
| `src/shared/types.ts` | Campos `trajectoryEnabled` e `trajectoryRetentionDays` em `Settings` | 2 |
| `src/core/runs.ts` | Ganchos do recorder no laço de execução das respostas | 32 |
| `src/renderer/src/address.ts` | Rotas `#/trajectory`, `#/trajectory/c/:id` e `#/trajectory/thread/:id/:thread` | 12 |
| `src/renderer/src/App.tsx` | Monta `TrajectoryPage` na aba `trajectory` | 2 |
| `src/renderer/src/components/Conversation.tsx` | Botão da Trajetória nas respostas e threads | 3 |
| `src/renderer/src/components/Pages.tsx` | Monta a seção Trajectory nas Configurações (Workspace) | 2 |
| `src/renderer/src/settings-structure.ts` | Seção Trajectory no grupo Workspace, antes de `workspace-danger` | 4 |
| `src/renderer/src/components/Hubs.tsx` | Aba `trajectory` no hub de operações, escondida com o toggle desligado | 16 |
| `src/renderer/src/store.ts` | Novo tipo de view `trajectory` | 1 |
| `src/renderer/src/styles.css` | Estilos da página da Trajetória (`.traj__*`) | 134 |
| `src/shared/rpc-shapes.ts` | Formatos dos métodos RPC da Trajetória | 10 |
| `src/shared/rpc.ts` | Assinaturas dos métodos RPC da Trajetória | 12 |
| `test/onboarding-ui.test.tsx` | Espera a aba Trajetória na lista de abas (com o toggle ligado no setup) | 8 |
| `test/restore.test.ts` | Prova que o restore leva `trajectory.db` e as notas | 33 |

## Outras costuras do fork

Arquivos do upstream alterados pelo fork fora da Trajetória (identidade,
README e ajustes das stories de tela).

| Arquivo | Por que o fork toca | Orçamento (linhas) |
| --- | --- | ---: |
| `README.md` | Identidade do Trucano, docs da Trajetória e setup Nix | 266 |
| `scripts/screens/lib.mjs` | Ajustes das stories de tela do fork | 4 |
| `scripts/screens.mjs` | Runner das stories de tela do fork | 6 |
| `scripts/screens-tour.mjs` | Correções da story do tour no app do fork | 170 |

## Novos arquivos da Trajetória (ignorados)

Arquivos novos da feature, que não alteram nada do upstream.

- `docs/images/trajectory/tree.png`
- `scripts/screens-trajectory.mjs`
- `src/core/trajectory-db.ts`
- `src/core/trajectory-store.ts`
- `src/core/trajectory.ts`
- `src/renderer/src/components/Trajectory.tsx`
- `src/renderer/src/components/TrajectoryButton.tsx`
- `src/renderer/src/components/TrajectorySettings.tsx`
- `src/renderer/src/trajectory.ts`
- `src/shared/trajectory.ts`
- `test/trajectory-core.test.ts`
- `test/trajectory-db.test.ts`
- `test/trajectory-retention.test.ts`
- `test/trajectory-settings.test.ts`
- `test/trajectory-settings-ui.test.tsx`
- `test/trajectory-runs.test.ts`
- `test/trajectory-ui.test.tsx`

## Novos arquivos do fork (ignorados)

Arquivos novos que não são da Trajetória nem da marca.

- `docs/nix.md`
- `flake.nix`
- `flake.lock`

## Ferramentas do fork e arquivos gerados (ignorados)

- `fork/`
- `scripts/fork-brand.mjs`
- `scripts/fork-check-seams.mjs`
- `scripts/sync-upstream.sh`
- `docs/sync-upstream.md`
- `test/context-budget.json`

Os arquivos puramente de marca (os que `scripts/fork-brand.mjs --apply` gera,
inclusive ícones, `package.json`, `package-lock.json` e o rename
`Tuca.tsx`→`Truca.tsx`) não estão nesta lista: o `fork-check-seams.mjs` os
reconhece sozinho comparando o conteúdo com o upstream passado pela marca, e diz
na saída quantos ignorou. `test/context-budget.json` é regenerado pelo próprio
teste (`test/context-budget.test.ts`), nunca editado à mão.
uantos ignorou. `test/context-budget.json` é regenerado pelo próprio
teste (`test/context-budget.test.ts`), nunca editado à mão.
