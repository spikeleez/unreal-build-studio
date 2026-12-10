# Plano: servidor MCP no Unreal Build Studio

> Status: aprovado (decisões na seção 9). Implementação começa depois da release 2.1.0.
> Base: `master` em v2.0.3. Variants está sendo feito em paralelo e entra aqui como dependência.

## 1. Objetivo

Permitir que qualquer cliente MCP (Claude Desktop/Code, Codex, Cursor, Gemini CLI, VS Code, etc.) controle o ambiente de build do app com o mesmo poder que a UI tem:

- ler, criar, editar, duplicar, exportar e importar perfis;
- analisar logs e histórico para sugerir e aplicar otimizações;
- padronizar a organização das saídas (chaves/pastas) para HD, SSD e pastas de nuvem sincronizadas (Dropbox, Google Drive, OneDrive);
- escolher Variants (`<Projeto>/Variants/<Nome>/Config/*.ini`);
- rodar pré-voo, pipelines, fila e agendamentos, e acompanhar o progresso;
- tudo com **controle total, mas seguro**: nada destrutivo ou que publica na Steam acontece sem confirmação explícita do usuário dentro do app.

Fora de escopo: o app não vai embutir um modelo de IA. Ele só expõe um servidor MCP; quem pensa é o cliente que o usuário já usa.

## 2. Decisões de arquitetura

### 2.1 Onde o servidor roda

O servidor MCP roda **dentro do processo do app** (Tauri), reaproveitando `AppState`, `storage`, `vault`, `run_launcher`, `queue_dispatcher` e os eventos já existentes. Assim:

- a UI e o MCP veem o mesmo estado (perfil salvo pelo MCP aparece na hora na UI);
- só existe um caminho para iniciar build (`run_launcher::launch_pipeline`), então fila, histórico, tray e notificações continuam funcionando sem duplicar lógica;
- segredos (DPAPI) nunca saem do processo.

### 2.2 Transportes

| Transporte | Para quem | Como |
|---|---|---|
| **stdio (ponte)** | Claude Desktop, Codex, Gemini CLI, Cursor, qualquer cliente | O cliente executa `UnrealBuildStudio.exe --mcp`. Esse processo não abre janela: ele se conecta ao app que já está rodando pelo **named pipe** (mesma infra de `single_instance.rs`, com um pipe próprio `…-mcp`) e só repassa JSON-RPC. Se o app não estiver aberto, ele o inicia em modo tray e espera o pipe. |
| **Streamable HTTP** (opcional, fase 5) | Clientes que preferem URL | `http://127.0.0.1:<porta>/mcp`, só loopback, com token Bearer gerado pelo app e guardado no vault. Desligado por padrão. |

Por que stdio + pipe primeiro: todos os clientes suportam stdio, não abre porta de rede, e a autenticação fica implícita (só o mesmo usuário Windows acessa o pipe, com ACL do usuário atual).

### 2.3 SDK

Usar o SDK oficial em Rust, crate [`rmcp`](https://docs.rs/crate/rmcp) (linha 3.x), com `#[tool]`/`#[tool_router]` e schemas gerados por `schemars` a partir dos próprios structs de `models.rs`. A versão exata do crate e da revisão da especificação MCP serão fixadas no primeiro PR, depois de checar a compatibilidade com o Tokio já usado pelo Tauri.

### 2.4 Módulos novos (backend)

```
src-tauri/src/mcp/
  mod.rs              // start/stop do servidor, registro no setup do Tauri
  transport_pipe.rs   // servidor do named pipe (lado app)
  bridge.rs           // modo --mcp: stdio <-> pipe (lado cliente)
  server.rs           // impl ServerHandler: lista tools/resources/prompts
  approval.rs         // trait ApprovalGate + implementação via janela do app
  audit.rs            // log de auditoria de chamadas MCP
  policy.rs           // McpPolicy: o que é permitido, o que exige aprovação
  tools/
    environment.rs    // engines, IDEs, projeto, Steam SDK
    profiles.rs       // CRUD, patch, export/import, validação
    outputs.rs        // layout, padrões de chave, destinos de armazenamento
    variants.rs       // depende do PR de Variants
    pipeline.rs       // pré-voo, start, cancel, status, logs
    queue.rs          // fila e agendamentos
    history.rs        // histórico, logs, limpeza de artefatos
```

Princípios (SOLID):

- **Uma camada de serviço compartilhada.** Hoje a lógica dos comandos está dentro dos `#[tauri::command]` em `lib.rs`. A fase 1 extrai essa lógica para `services/*` (ex.: `ProfileService`, `PipelineService`) e tanto os comandos Tauri quanto as tools MCP viram adaptadores finos. Sem isso teríamos código duplicado entre UI e MCP.
- **Cada grupo de tools é um módulo** que implementa um trait `McpToolGroup` (registra suas tools e declara o nível de risco de cada uma). Adicionar ferramentas no futuro = novo módulo, sem mexer no servidor.
- **`ApprovalGate` é uma abstração**: a implementação padrão abre uma janela de confirmação do app; testes usam uma implementação que aprova/nega automaticamente.

### 2.5 Sincronização com a UI

- Toda escrita feita pelo MCP emite eventos (`profiles-changed`, `settings-changed`, além dos já existentes `build-queue-changed`, `build-schedules-changed`, `pipeline-started`). O frontend escuta via `useTauriEvent` e recarrega.
- **Conflito com rascunho da UI**: `useProfilesState` tem `dirtyDraft`. Se o usuário estiver editando o mesmo perfil, a UI mostra um aviso "Este perfil foi alterado por um agente MCP" com opções *Recarregar* / *Manter o meu*. Para evitar escrita cega, as tools de escrita recebem `expectedUpdatedAt` (o `updated_at` lido antes); se mudou, a tool devolve erro de conflito e o modelo relê.
- Novo `BuildTriggerKind::Mcp` com o nome do cliente (`clientInfo.name`), para o histórico, tray e webhooks mostrarem "Iniciado por Claude via MCP".

## 3. Segurança e controle

Cada tool tem um **nível de risco**, refletido nas anotações MCP (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) e aplicado pelo app (não dependemos do cliente respeitar as anotações).

| Nível | Exemplos | Comportamento padrão |
|---|---|---|
| `read` | listar perfis, ler log, preview de layout | livre |
| `write` | salvar perfil, mudar padrão de saída, enfileirar build | livre, com auditoria e undo (snapshot anterior guardado) |
| `run` | iniciar pipeline local, compilar | confirmação no app por padrão; o usuário pode marcar "Sempre permitir" por perfil |
| `destructive` | apagar perfil, apagar artefatos, limpar histórico | **sempre** confirmação no app |
| `publish` | upload Steam, `setlive` em branch, cópia para pasta de nuvem | **sempre** confirmação no app, mostrando AppID, branch, depots e destinos |

Regras fixas:

1. **Segredos nunca saem.** Nenhuma tool devolve senha, usuário Steam completo, PAT do GitHub ou URL de webhook. Só o status mascarado (como `get_profile_secrets_status` já faz). Também não existe tool para gravar segredos: isso continua só na UI.
2. **Confirmação acontece no app**, numa janela própria (reaproveitando o padrão de `open_prompt_window` do tray), com resumo do que vai acontecer e botões Aprovar/Negar. Se o cliente suportar *elicitation* do MCP, a mensagem também aparece lá, mas a aprovação que vale é a do app.
3. **Caminhos restritos.** Tools que leem/escrevem arquivo só aceitam caminhos dentro de: pasta do projeto, raízes de saída configuradas e pasta de dados do app. `write_text_file`/`read_text_file` atuais **não** serão expostos como estão.
4. **Steam Guard**: o código continua sendo digitado só pelo usuário na UI/tray.
5. **Configurações → MCP** (tela nova): ligar/desligar o servidor, escolher nível máximo permitido (ex.: "só leitura"), política de confirmação por nível, lista de clientes que já conectaram, log de auditoria e botão "Desfazer" da última alteração.
6. **Auditoria** em `data_dir/mcp-audit.jsonl`: horário, cliente, tool, argumentos (sem segredos), resultado, aprovado por quem.

## 4. Superfície MCP

Nomes em `snake_case` com prefixo de domínio, para o modelo achar fácil. Entre parênteses, o comando atual que será reaproveitado.

### 4.1 Ambiente (read)

- `env_get_overview`: engines, IDEs, Steam SDK, pasta de builds padrão, versão do app (`discover_engines`, `discover_ides`, `inspect_steam_sdk`, `get_global_settings`).
- `env_rescan` (write) (`rescan_environment`).
- `project_inspect`: targets, mapas, plataformas, se tem pasta `Variants` (`inspect_project`).
- `settings_get` (read) / `settings_patch` (write, com aprovação no app): configurações globais (`get_global_settings`, `save_global_settings`), por JSON Merge Patch. Campos de segredo e a própria política do MCP ficam fora do patch.

### 4.2 Perfis

- `profiles_list` / `profiles_get` (read) (`list_profiles`, `storage::get_profile`).
- `profiles_create` (write): a partir de um `.uproject`, já preenchendo defaults (`create_profile`).
- `profiles_patch` (write): **JSON Merge Patch** sobre o perfil, com `expectedUpdatedAt`. É melhor para o modelo do que mandar o perfil inteiro, evita apagar campos sem querer. Valida com o pré-voo antes de salvar e devolve os avisos.
- `profiles_duplicate` (write) (`duplicate_profile`).
- `profiles_delete` (destructive) (`delete_profile`).
- `profiles_export` (read): devolve o envelope assinado (`export_profile_json`), opcionalmente salvando em um caminho permitido.
- `profiles_import` (write): recebe JSON ou caminho (`import_profile_json`).
- `profiles_diff` (read): diferença entre dois perfis ou entre o perfil e o último snapshot.
- `profiles_undo_last_change` (write): restaura o snapshot salvo antes da última escrita via MCP.
- `profiles_schema` (read): JSON Schema do `BuildProfile` com descrição de cada campo, para o modelo saber o que pode mexer.

### 4.3 Saídas e organização (HD, SSD, nuvem)

Hoje o layout é `outputRootDir` + `organizationPattern` + `folderNamePattern` + `zipNamePattern`, com tokens `{ProjectName} {Config} {Platform} {Version} {Build} {Branch} {ShortCommit} {Date} {Day} {Month} {Year} {Time} {FolderName} {GroupName}` (`output_mgr.rs`).

Tools:

- `outputs_preview_layout` (read): mostra o caminho final para um perfil (`preview_output_layout`, `preview_output_paths`), opcionalmente com padrões propostos antes de salvar.
- `outputs_list_presets` / `outputs_apply_preset` (read/write): presets de organização prontos (ver abaixo).
- `outputs_get_disk_usage` (read) (`get_disk_volume_info`).
- `outputs_cleanup` (destructive) (`delete_build_artifacts`), com simulação (`dryRun: true`) por padrão.
- `storage_targets_list` / `storage_targets_save` (write): destinos de armazenamento (seção 5).

Novos tokens necessários: `{Variant}`, `{Channel}`, `{SteamBranch}`, `{Target}`.

`{Channel}` vem de uma lista configurável nas Configurações, com os padrões `steam`, `internal`, `qa` e `release`. Cada perfil escolhe o seu canal.

Preset recomendado ("Padrão organizado"):

```
<Raiz>/{ProjectName}/{Channel}/{Platform}/{Variant}/{Year}-{Month}/v{Version}+b{Build}_{Config}_{ShortCommit}
zip: {ProjectName}_{Channel}_{Platform}_{Variant}_v{Version}+b{Build}_{Config}.zip
```

Ordenação natural por versão dentro de cada mês, sem caracteres problemáticos para Dropbox/Drive (sem `:`, `?`, `*`, espaços no fim), e cada nível responde uma pergunta (qual jogo, para quem, qual plataforma, qual variante, quando).

### 4.4 Variants (depende do PR de Variants)

- `variants_list` (read): Variants encontrados em `<Projeto>/Variants/*`.
- `variants_preview_merge` (read): mostra o `.ini` final (base do projeto + campos sobrescritos pela Variant) sem gerar build.
- `variants_create` / `variants_set_key` (write): cria uma Variant ou altera uma chave (`[Seção] Chave=Valor`) dentro dela. Escreve só dentro de `Variants/`.
- `profiles_patch` passa a aceitar a Variant selecionada no perfil.

Os nomes finais seguem o modelo de dados que o PR de Variants definir.

### 4.5 Pipeline

- `pipeline_preflight` (read) (`run_preflight_check`): o modelo deve chamar antes de rodar.
- `pipeline_preview_commands` (read): comando do Unreal e VDF da Steam (`preview_unreal_command`, `preview_steam_vdf`).
- `pipeline_start` (run, ou publish se o modo incluir Steam ou upload para nuvem) (`run_launcher::launch_pipeline`, com `BuildTrigger` MCP). Devolve `runId` na hora, sem bloquear.
- `pipeline_status` (read): estágio atual, progresso, últimas N linhas de log (`is_pipeline_running` + estado do run).
- `pipeline_cancel` (run) (`cancel_pipeline`).
- Progresso em tempo real via **notificações de progresso do MCP** quando o cliente manda `progressToken`; senão, o modelo consulta `pipeline_status`.

### 4.6 Fila e agendamentos

- `queue_get`, `queue_enqueue`, `queue_remove`, `queue_move`, `queue_pause` (`queue_dispatcher::*`).
- `schedules_list`, `schedules_save`, `schedules_set_enabled`, `schedules_delete` (destructive), `schedules_run_now` (`build_scheduler::*`).

### 4.7 Histórico e diagnóstico

- `history_list` (read) com filtros (perfil, status, período).
- `history_get_log` (read): log paginado (`read_build_log_file`) e resumo de erros (`summarize_build_log`).
- `history_compare_runs` (read): duração por estágio, tamanho de saída, avisos novos entre duas builds. Base para "otimizar a build".
- `history_pin`, `history_delete` (destructive), `history_clear` (destructive).

### 4.8 Resources

- `ubs://profiles/{id}`: perfil (sem segredos).
- `ubs://history/{id}/log`: log de uma build.
- `ubs://schema/profile`: schema comentado.
- `ubs://docs/output-tokens`: tabela de tokens de saída e presets.
- `ubs://project/{profileId}/variants`.

### 4.9 Prompts (atalhos prontos no cliente)

- `configurar_projeto_novo`: dado um `.uproject`, inspeciona, cria perfil, propõe saída e Steam, roda pré-voo.
- `otimizar_builds`: analisa as últimas N builds e propõe mudanças (flags, mapas, retenção, zip), mostrando diff antes de aplicar.
- `organizar_saidas`: propõe e aplica um padrão de chaves e destino de armazenamento.
- `preparar_release_steam`: pré-voo + preview do VDF + checklist, termina pedindo confirmação de publish.
- `auditar_perfis`: aponta perfis inconsistentes, duplicados ou com caminhos inexistentes.

## 5. Destinos de armazenamento (HD, SSD, nuvem)

Hoje só existe `outputRootDir`. Proposta: um conceito de **StorageTarget** global, que os perfis referenciam.

```
StorageTarget { id, label, kind, rootPath, retention, channelFilter }
kind = LocalDisk | SyncedFolder(Dropbox|GoogleDrive|OneDrive)
```

- **Nuvem = pasta sincronizada, sem API.** Detecta as pastas locais do Dropbox, Google Drive para desktop e OneDrive (registro/arquivos de config dos clientes) e trata como disco local. O cliente de sincronização faz o upload. Zero credenciais novas, funciona já.
- O pipeline ganha um estágio opcional **"Copiar para destinos"** depois do zip: copia a saída para 1..N destinos (ex.: SSD rápido para testes + Dropbox para o time), cada um com sua retenção.
- Tools: `storage_targets_detect` (read), `storage_targets_list`, `storage_targets_save` (write), e cópia para nuvem conta como `publish` na política.

## 6. Configuração nos clientes

A tela Configurações → MCP terá botões "Copiar configuração" que geram o trecho pronto para cada cliente. Exemplo (stdio):

```json
{
  "mcpServers": {
    "unreal-build-studio": {
      "command": "C:\\Program Files\\Unreal Build Studio\\UnrealBuildStudio.exe",
      "args": ["--mcp"]
    }
  }
}
```

Variações por cliente: Claude Desktop (`claude_desktop_config.json`), Claude Code (`claude mcp add`), Cursor (`.cursor/mcp.json`), Codex (`config.toml`), Gemini CLI (`settings.json`), VS Code (`.vscode/mcp.json`). O app pode escrever a config automaticamente para os clientes detectados, com confirmação.

## 7. Fases e PRs

Cada PR é independente e pequeno o bastante para revisar e testar sozinho. A ordem evita conflitos: as fases mexem em arquivos diferentes, e `lib.rs` só é tocado para registrar coisas.

| # | PR | Conteúdo | Depende de |
|---|---|---|---|
| 1 | **Camada de serviços** | Extrai a lógica dos comandos de `lib.rs` para `services/` (perfis, settings, histórico, pipeline). Comandos Tauri viram adaptadores. Sem mudança de comportamento; testes unitários dos serviços. | nada |
| 2 | **Núcleo MCP (só leitura)** | `rmcp`, modo `--mcp`, pipe dedicado, `server.rs`, `policy.rs`, `audit.rs`. Tools `env_*`, `project_inspect`, `profiles_list/get/schema/export`, `history_list/get_log`, `outputs_preview_layout`, resources. Tela Configurações → MCP básica (liga/desliga, copiar config). | 1 |
| 3 | **Escrita de perfis + aprovação** | `ApprovalGate` com janela no app, `profiles_create/patch/duplicate/import/delete/undo/diff`, `expectedUpdatedAt`, snapshots, evento `profiles-changed`, aviso de conflito na UI. | 2 |
| 4 | **Pipeline, fila e agendamentos** | `pipeline_*`, `queue_*`, `schedules_*`, `BuildTriggerKind::Mcp`, notificações de progresso, confirmação de `publish` para Steam. | 3 |
| 5 | **Saídas e destinos** | Novos tokens (`{Variant}`, `{Channel}`, `{SteamBranch}`, `{Target}`), presets, `StorageTarget` com `SyncedFolder` e detecção de Dropbox/Drive/OneDrive, estágio "Copiar para destinos", tools `outputs_*` e `storage_targets_*`. | 4 (e Variants para `{Variant}`) |
| 6 | **Variants via MCP** | `variants_*` sobre o modelo do PR de Variants. | 3 + PR de Variants |
| 7 | **Prompts e polimento** | Prompts da seção 4.9, `history_compare_runs`, escrita automática da config nos clientes, transporte HTTP opcional, documentação de uso. | 4, 5 |

Release sugerida: fases 1 a 4 já entregam valor ("configurar e rodar builds pelo Claude/Codex/Cursor"); 5 a 7 podem sair numa versão seguinte se a 2.1.0 precisar fechar antes.

## 8. Testes

- Serviços (fase 1): testes unitários em Rust, no padrão atual (inline / temp crate via `#[path]`).
- Tools MCP: testes de integração com cliente `rmcp` em memória (transport duplex), usando um `ApprovalGate` falso.
- Política: teste por nível garantindo que `destructive`/`publish` nunca executam sem aprovação e que nenhuma resposta contém segredos (varredura no JSON de saída).
- Manual: roteiro com Claude Desktop, Codex e Cursor no Windows (criar perfil, patch, pré-voo, build local, tentativa de upload negada e aprovada).

## 9. Decisões

1. **Builds locais pedem confirmação.** `pipeline_start` em modo local passa pela janela de aprovação por padrão. Na janela existe "Sempre permitir para este perfil", que fica salvo na política do MCP e pode ser revogado em Configurações → MCP. `destructive` e `publish` continuam sempre pedindo confirmação.
2. **Nuvem só por pasta sincronizada.** Sem upload por API e sem credenciais novas. O app aponta para a pasta local do Dropbox, Google Drive ou OneDrive, e o cliente de sincronização faz o resto.
3. **Canais padrão:** `steam`, `internal`, `qa` e `release`, numa lista editável.
4. **O MCP pode editar as configurações globais** via `settings_patch`, sempre com aprovação no app. Segredos e a política do MCP ficam fora.
