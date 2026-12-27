# Usando o Unreal Build Studio pelo MCP

O Unreal Build Studio tem um servidor MCP (Model Context Protocol). Com ele, Claude, Codex, Cursor, Gemini, VS Code e outros clientes MCP podem consultar e configurar o app: perfis, ambiente, histórico, saídas, destinos de armazenamento, Config Variants, fila, agendamentos e pipelines.

## 1. Ligar o servidor

1. Abra **Ajustes > Assistentes de IA (MCP)** e ligue **Deixar assistentes usarem o app**. Vem desligado.
2. O app passa a ouvir no canal local `\\.\pipe\UnrealBuildStudio-mcp-<usuário>`. Só o seu usuário do Windows acessa esse canal.
3. Os clientes iniciam `unreal-build-studio.exe --mcp`, que é uma ponte stdio para esse canal. Se o app estiver fechado, a ponte abre o app na bandeja.

Se o servidor estiver desligado, a ponte termina na hora com a mensagem "o servidor MCP está desativado".

## 2. Conectar um cliente

Em **Ajustes > Assistentes de IA (MCP)**:

- **Conectar**: grava a entrada `unreal-build-studio` nos clientes encontrados.
  - Claude Desktop, Cursor, Gemini CLI, Codex e VS Code.
  - Só essa entrada é alterada. Uma cópia do arquivo anterior fica ao lado, com a extensão `.ubs-backup`.
  - "Aponta para uma versão antiga do app" aparece quando o app mudou de pasta. Clique em **Atualizar**.
  - "Não consegui ler o arquivo dele" aparece quando o arquivo tem comentários (JSONC). Nesse caso use o trecho para copiar.
- **Configurar à mão**: copia o trecho pronto de cada cliente. No Claude Code é o comando `claude mcp add --scope user ...`.

Reinicie o cliente depois de configurar.

## 3. O que o modelo pode fazer

| Nível | O que acontece | Ferramentas |
| --- | --- | --- |
| Leitura | Roda direto | `env_*`, `project_inspect`, `profiles_list/get/template/export/diff`, `history_list/get_log/compare_runs`, `outputs_preview_layout/list_presets/list_packages/get_disk_usage/cleanup_plan`, `pipeline_status/preflight/preview_commands/wait`, `queue_get`, `schedules_list`, `settings_get`, `storage_targets_list/detect`, `variants_list/preview`, `versions_get` |
| Escrita | Roda direto e é reversível | `profiles_create/duplicate/import/patch/undo_last_change`, `outputs_apply_preset`, `queue_move/remove/clear/set_paused`, `variants_create/set_entry/remove_entry/select` |
| Sensível | Pede aprovação no app | `pipeline_start/cancel`, `queue_enqueue`, `schedules_save/set_enabled/run_now`, `settings_patch`, `storage_targets_save/delete` |
| Destrutiva | Pede aprovação, sem "Sempre permitir" | `profiles_delete`, `schedules_delete`, `outputs_cleanup` |

Detalhes:

- **Perfis**
  - Toda edição por `profiles_patch` guarda uma cópia, e `profiles_undo_last_change` desfaz (até 20 por perfil).
  - A edição exige o `updatedAt` lido antes, então uma alteração sua não é sobrescrita sem querer.
- **Aprovações**
  - Aparecem numa janela do app com o resumo do que vai acontecer e expiram em 5 minutos.
  - Se o alvo mudar enquanto a janela está aberta (por exemplo, o perfil ganhou upload para a Steam), nada é executado.
- **Builds locais**
  - A janela de aprovação oferece "Sempre permitir" para o perfil.
  - Os perfis liberados aparecem em **Ajustes > Assistentes de IA (MCP)**, onde dá para revogar.
  - Upload para a Steam, cópia para pasta de nuvem e agendamentos sempre pedem confirmação.
- **Várias builds de uma vez**
  - `pipeline_start` e `queue_enqueue` aceitam `sequenceId`, a sequência salva no botão do projeto, e rodam todas as builds dela.
  - Para só enviar à Steam, `outputs_list_packages` lista as builds prontas e `source` diz qual delas vai.
  - `source` em um modo que compila entrega essa build (.zip, Drive e Steam) sem compilar de novo. É assim que
    uma build que falhou no envio continua de onde parou.
  - `pipeline_cancel` para a sequência inteira. Com `onlyCurrent`, para só a build atual e segue para a próxima.
- **Config Variants**
  - As ferramentas escrevem só dentro de `Build/Variants` do projeto.
  - Elas mantêm a codificação e o layout do `.ini`.
- **Segredos** (senha da Steam, PAT do GitHub, URLs de webhook) nunca são enviados ao cliente.
- **Configurações globais**
  - Mudam só com aprovação.
  - O bloco `mcp` (ligar o servidor e os perfis liberados) não pode ser alterado pelo modelo.

Tudo que o modelo chama fica registrado em `mcp-audit.jsonl`, na pasta de dados do app. As últimas chamadas aparecem em **Ajustes > Assistentes de IA (MCP) > Últimos pedidos**.

## 4. Prompts prontos

Nos clientes que suportam prompts MCP, eles aparecem como comandos. No Claude Code, por exemplo, como `/mcp__unreal-build-studio__otimizar_builds`.

| Prompt | Argumentos | Para quê |
| --- | --- | --- |
| `configurar_projeto_novo` | `uprojectPath` | Inspeciona o projeto, cria o perfil, propõe saídas e Steam e roda o pré-voo. |
| `otimizar_builds` | `profileId`, `runs` | Compara as últimas builds (tempo por estágio, tamanho, avisos) e propõe mudanças com números. |
| `organizar_saidas` | `profileId` (opcional) | Layout de pastas, canais, discos e nuvem, retenção e limpeza. |
| `preparar_release_steam` | `profileId`, `steamBranch` (opcional) | Pré-voo, prévia dos comandos, o que mudou desde o último release e o upload com aprovação. |
| `auditar_perfis` | (nenhum) | Caminhos que não existem mais, perfis duplicados, Variants e agendamentos órfãos. |

## 5. Recursos

- `ubs://profiles/{id}`: o perfil em JSON, sem segredos.
- `ubs://history/{id}/log`: o log de uma build.

## 6. Exemplos de pedidos

- "Lista meus perfis e me diz qual build falhou por último e por quê."
- "Compara a última build do perfil Demo com a anterior e explica por que ficou mais lenta."
- "Cria uma Variant SemSteam que troca o DefaultPlatformService para Null e seleciona ela no perfil Demo."
- "Organiza as saídas por canal e manda as builds de QA também para o Google Drive, mantendo só as 3 últimas lá."
- "Roda o perfil Demo só até o Unreal e me avisa quando terminar." (pede aprovação no app)

## 7. Problemas comuns

- **"o servidor MCP está desativado"**: ligue em **Ajustes > Assistentes de IA (MCP)**.
- **O cliente não mostra as ferramentas**: reinicie o cliente depois de configurar e confira se o caminho do executável é o atual. Se o app mudou de pasta, a entrada aparece como "Desatualizado".
- **Uma aprovação não apareceu**: a janela de aprovação abre dentro do app. Abra o app pela bandeja para responder. Pedidos sem resposta expiram em 5 minutos e o modelo recebe a recusa.
- **Testar a ponte**: rode `node scripts/mcp-smoke.mjs "<caminho do exe>"`. Use `--writes` só contra uma cópia dos dados do app.
