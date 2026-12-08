## [v2.0.3] — Organização de Pastas, Branch no Agendamento e Correções de Interface

### Novidades

- **Organização automática das pastas de build**: escolha uma pasta raiz de saída na tela de **Saída, Disco & .zip** e ative o agrupamento automático por chaves `{}` (padrão `{Date}-{Platform}-v{Version}`), reunindo a pasta da build e o `.zip` dentro da mesma pasta de release.
- **Tokens e formatos flexíveis de saída**: configure `{Date}` em formatos como `DD-MM-AAAA` (`07-12-2026`), `{Platform}` (`Win64`, `PC` ou `Windows`), subpastas com `/`, tokens `{Day}`, `{Month}`, `{Year}`, `{Time}`, `{ProjectName}`, `{Config}`, `{Version}`, `{Build}`, `{Branch}`, `{ShortCommit}` e prévia ao vivo da estrutura de pastas antes da execução.
- **Limpeza inteligente na retenção**: além da pasta e do `.zip` antigos, a retenção remove pastas pai de organização que ficarem vazias após a limpeza.
- **Seleção de branch e personalização no agendamento**: selecione no editor de agendamentos qual **branch do GitHub/Git** deve ser compilada (com botão **Atualizar do GitHub** para carregar as branches do repositório) e personalize configuração Unreal (`Development`, `Shipping`, `DebugGame`, `Test`), modo de compilação/cook, compactação `.zip`, envio ao SteamPipe e branch Steam sem alterar o perfil salvo.
- **Refinamentos no agendamento**: opção **Somente se houver novos commits** em agendamentos por horário fixo e intervalo, atalhos rápidos de dias (`Todos os dias`, `Seg–Sex`, `Fim de semana`), estimativa da próxima execução, duplicação de agendamentos e proteção contra duplicatas na fila considerando os overrides configurados.

### Correções

- **Modal de agendamento em página rolada**: `ForgeModal` agora é renderizado via portal em `document.body` com rolagem contida (`overscroll-contain`), evitando que o modal fique preso ou cortado abaixo do cabeçalho quando `ElasticScrollArea` está rolada.
- **Overflow de badges e caminhos longos**: badges de status (como o espaço livre em caminhos extensos e atalhos do Google Drive) agora truncam com reticências dentro dos cards e exibem o caminho completo no hover (`title`).
- **Responsividade nas janelas de `1120×720` e `1280×720`**: revisão de grids, tabelas e quebras de texto em Histórico, Código & Versão, Visão Geral, Perfis, Steam & Depots, Mapas, Webhooks, Automações, Execução/Logs, Perfil do Usuário e Configurações, além de rolagem interna nos modais da bandeja.
