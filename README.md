# Unreal Build Studio

Desktop App nativo em **Tauri 2.0 (Rust + React + TypeScript + Tailwind CSS)** para automação completa de builds da **Unreal Engine**, sincronização com **Git/GitHub**, gerenciamento de perfis e publicação automatizada na **Steamworks (SteamPipe / `steamcmd.exe`)**.

## Funcionalidades Principais

- **Hub**:
  - Uma janela só. Cada projeto tem um botão que repete a última ação e um menu com **Build**, **Build + Steam**, **Só Steam** e as listas de várias builds.
  - Branch, pull e versão são escolhidos no próprio card. Unreal, Steam, Git, destino das builds, notificações e agendamento abrem cada um no seu lugar.
  - **Atividade** reúne fila, agendamentos e histórico, e *Tentar de novo* continua da etapa que falhou.
- **GitHub & Branches / Commits**:
  - Fetch remoto (`git fetch --all --prune --tags`), inspeção de working tree, lista de branches locais/remotas e histórico de commits.
  - Integração opcional com API do GitHub (Pull Requests abertos, último release e repositórios privados via PAT no cofre local).
  - Build de qualquer branch sem trocar a branch aberta: outra branch é gerada em uma cópia (`git worktree`), e a pasta onde você trabalha não muda. O pull antes da build é escolhido junto com a branch.
- **Versionamento Avançado**:
  - `Major.Minor.Patch` + `Build #` + sufixo de pré-lançamento + sincronização opcional com `ProjectVersion` em `Config/DefaultGame.ini`.
  - A próxima versão considera as builds do time no Google Drive, e a mesma versão pode ser gerada de novo em outra configuração.
  - Templates personalizáveis de versão e descrição para a Steam.
- **Unreal Engine (UBT / UAT)**:
  - Auto-detecção de instalações da Unreal Engine via Windows Registry / Epic Launcher + suporte a caminhos customizados.
  - Seletor visual de mapas (`.umap`) em `Content/` e `Plugins/**/Content/` (`-MapsToCook`, `-CookAll`, `-CookMapsOnly` ou `DefaultGame.ini`).
  - Suporte a `Win64`, `Linux`, `LinuxArm64`, `Mac`, `Android` e build opcional de **Dedicated Server** na mesma execução.
  - Controle completo de flags do `BuildCookRun` (`-build`, `-cook`, `-stage`, `-package`, `-archive`, `-pak`, `-iostore`, `-compressed`, `-makebinaryconfig`, `-prereqs`, `-distribution`, `-clean`, `-cookincremental`, `-iterativedeploy`, `-nodebuginfo`, `-signpak`, `-UbtArgs`, etc.).
- **Steamworks SDK (SteamPipe)**:
  - Leitura automática da estrutura `tools\ContentBuilder` do Steamworks SDK, geração automática de `app_<AppID>.vdf` e `depot_<DepotID>.vdf` (com múltiplos depots e preview em tempo real).
  - **Steam Guard** (código ou app do celular) só ao conectar a conta: os envios seguintes usam a sessão salva. Detalhes em [docs/SESSAO-STEAM.md](docs/SESSAO-STEAM.md).
  - Envio de builds prontas do histórico, do Google Drive, de uma pasta ou de um `.zip`.
  - Remoção automática opcional de `steam_appid.txt` e exclusão padrão de `.pdb` dos pacotes publicados.
- **Bandeja do Windows & Fluxo Contínuo**:
  - Ícone permanente na bandeja do Windows com menu rápido adaptado aos temas Claro e Escuro (sincronizar Git, executar build, enviar para Steam, pipeline completa, trocar perfil e status ao vivo).
  - Comportamento configurável ao fechar a janela (*Perguntar sempre*, *Minimizar para a bandeja*, *Encerrar*) com proteção automática contra interrupção acidental de builds/uploads ativos.
  - Opção de iniciar com o Windows e iniciar minimizado na bandeja.
- **Cofre Local & Perfis Compartilháveis**:
  - Tudo é salvo automaticamente em `%APPDATA%\UnrealBuildStudio\`.
  - Credenciais sigilosas (Steam Username/Password, GitHub PAT) ficam criptografadas apenas na máquina local via **Windows DPAPI** (`secrets.vault`) e **nunca** são incluídas na exportação `.json` de perfis.
- **Controle de Output, Disco & `.zip`**:
  - Política de retenção (`Substituir build anterior`, `Manter últimas N`, `Manter todas`).
  - Compactação `.zip` opcional pós-build preservando a pasta original intacta.
- **Atalhos Dev & IDEs**:
  - Abrir direto no Unreal Editor, Rider, Visual Studio, VS Code ou IDEs customizadas, além de `Generate Project Files` e `Compilar C++`.

- **Idiomas & Tema**:
  - Interface completa em **Português (BR)** e **Inglês** (incluindo janelas principais, notificações e bandeja do Windows), configurável em *Ajustes → Geral*.
  - Temas **Claro**, **Escuro** e **Preto**, com cor de destaque, em *Ajustes*.

## Integração com IA (MCP)

O app tem um servidor MCP para Claude, Codex, Cursor, Gemini, VS Code e outros clientes. Ligue em **Ajustes > Assistentes de IA (MCP)**. O guia de uso está em [docs/mcp/USO-MCP.md](docs/mcp/USO-MCP.md).

## Instalação e Build

- **Usuários finais (Windows)**: baixe o instalador `Unreal Build Studio_<versão>_x64-setup.exe` diretamente na página de [Releases](https://github.com/spikeleez/unreal-build-studio/releases).
- **Desenvolvimento / Build local**:

```bash
# Modo desenvolvimento (abre a janela desktop nativa)
npm run tauri dev

# Gerar executável + instalador Windows NSIS (*-setup.exe)
npm run tauri build
```

## Releases e Hotfixes

O app tem dois tipos de atualização, ambos entregues pelo atualizador automático:

| Tipo | Quando usar | Versão | Como publicar |
| --- | --- | --- | --- |
| **Release** | Novidades e mudanças grandes | `MAJOR.MINOR.0` | Push da tag `vX.Y.0` (workflow **Release & Auto-Updater**) |
| **Hotfix** | Correções pequenas e rápidas | `MAJOR.MINOR.PATCH` | Merge na `master` com a versão de patch (workflow **Hotfix**) |

Fluxo de um hotfix:

1. Ao corrigir algo pequeno, anote a correção na seção `## [Hotfix pendente]` do `CHANGELOG.md` (opcional, pode ser feito no passo 2).
2. Rode `npm run hotfix -- --title "Resumo" --note "Correção extra"`. O script sobe a versão de patch em `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml` e `Cargo.lock`, e transforma as notas pendentes na seção `## [vX.Y.Z] — Hotfix`. Use `--dry-run` para conferir antes.
3. Faça commit e abra o PR para a `master`. No merge, o workflow **Hotfix** detecta a nova versão de hotfix, gera o instalador assinado e o `latest.json`, e publica a release `vX.Y.Z · Hotfix`.
4. Os apps no canal Estável baixam o hotfix sozinhos. Depois de atualizar, a janela de Patch Notes abre com o selo **HOTFIX**, e todos os hotfixes da versão ficam listados abaixo das notas.
