## [v2.2.0] — Integração com IA (MCP), Destinos de Armazenamento e Canais

### Novidades

- **Servidor MCP**: Claude, Codex, Cursor, Gemini, VS Code e outros clientes MCP agora podem consultar e configurar o app. Ligue em **Configurações > MCP**. O guia está em `docs/mcp/USO-MCP.md`.
  - **Leitura**: ambiente, projetos, perfis, histórico e logs, saídas e uso de disco, Variants, fila e agendamentos.
  - **Perfis**: criar, editar, duplicar, importar e exportar. Toda edição pode ser desfeita.
  - **Builds**: iniciar, acompanhar com progresso, cancelar, pré-voo e prévia dos comandos. Fila e agendamentos também.
  - **Saídas**: presets de organização, prévia do layout e limpeza de builds antigas.
  - **Config Variants**: criar Variants e alterar chaves `[Seção] Chave=Valor` direto pelo MCP, sempre dentro de `Build/Variants` e mantendo a codificação do `.ini`.
  - **Diagnóstico**: comparação entre duas builds, com tempo por estágio, tamanho e avisos novos.
  - **Prompts prontos**: configurar projeto novo, otimizar builds, organizar saídas, preparar release na Steam e auditar perfis.
- **Segurança do MCP**:
  - Builds, uploads para a Steam, agendamentos, exclusões e mudanças nas configurações globais pedem aprovação numa janela do app.
  - Builds locais podem ficar com "Sempre permitir" por perfil, e dá para revogar depois. Steam e nuvem pedem confirmação sempre.
  - Senhas, tokens e URLs de webhook nunca são enviados. Tudo que o modelo chama fica no log de atividade.
- **Configurar clientes MCP automaticamente**: o app detecta Claude Desktop, Cursor, Gemini CLI, Codex e VS Code e grava a configuração com um clique. Ele mostra antes o que vai mudar e guarda uma cópia do arquivo anterior.
- **Destinos de armazenamento**: cadastre outros discos e pastas do Dropbox, Google Drive ou OneDrive (detectadas automaticamente) e escolha no perfil para onde copiar cada build.
  - A cópia repete o layout de pastas da saída.
  - Cada destino tem a própria retenção e filtro de canais.
  - Uma falha na cópia vira aviso e não derruba a build.
- **Canais e novos tokens de saída**:
  - O perfil ganha um canal (`steam`, `internal`, `qa`, `release`, editáveis em Configurações), com os tokens `{Channel}`, `{SteamBranch}` e `{Target}`.
  - Presets prontos de organização de pastas.
- **Token `{Stage}`**: o estágio da versão (`dev`, `alpha`, `beta`, `rc.1`) agora é um token próprio. `{Version}` passou a ser só o número, então `v{Version}_{Config}` não vira mais `-dev-Development`.
  - Um token vazio leva junto o separador vizinho.
  - Perfis e configs de repositório existentes são migrados para manter os nomes de pasta atuais.

### Correções

- **Submódulos**: o pipeline sempre sincroniza e atualiza os submódulos quando o repositório tem `.gitmodules`. Se a atualização falhar, a build segue com um aviso no log. Um submódulo em outro commit não aborta mais a build nem entra no auto-stash.
